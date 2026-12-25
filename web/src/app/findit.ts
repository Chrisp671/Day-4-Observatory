/**
 * Find it (DEC-074, SEAM-005): far away it is an arrow and two words, close up
 * it is a picture of what the eye should see, and at the spot it says so.
 *
 * This file joins four parts that do not know each other: the tracker
 * (app/tracker.ts), the sky (app/findsky.ts), the picture (ui/skyview.ts) and
 * the camera (app/camera.ts). The top half is pure and tested beside this file;
 * the bottom half is thin DOM, driven by scripts/findit.mjs.
 *
 * Nothing here is stored or sent. Sensors, camera and drawing stop together,
 * on every way out and whenever the page is hidden.
 */
import "../styles/findit.css";
import { PANEL, THEME } from "../ui/theme";
import { compassWord, gazeOver, windowPainter, type Pane, type WindowPicture } from "../ui/window";
import { closenessFor, defaultLens, edgeArrow, newSkyMemory, paintSky, project, type Rect, type Room } from "../ui/skyview";
import { cameraBackdrop } from "./camera";
import { fmt12 } from "./clock12";
import { drawMoon } from "./experience";
import { findSky } from "./findsky";
import { guide } from "./pointing";
import type {
  CameraState, FindItOptions, Lens, LineUpResult, MountFindIt, SkyLight, SkyMoment, SkyThing, Tracker, TrackerReading, Trust, Vec3, View,
} from "./findit-contract";
import type { FinderState, SkyDirection, SkyTarget } from "./tonight-contract";
import { startTracker } from "./tracker";
import { verseForFinding, VERSE_VERSION } from "./verse";

/* ————— directions ————— */

const RAD = Math.PI / 180;
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const vecOf = (d: SkyDirection): Vec3 => {
  const level = Math.cos(d.altitudeDeg * RAD);
  return [Math.sin(d.azimuthDeg * RAD) * level, Math.cos(d.azimuthDeg * RAD) * level, Math.sin(d.altitudeDeg * RAD)];
};
const between = (a: Vec3, b: Vec3): number => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) / RAD;
export const apartDeg = (a: SkyDirection, b: SkyDirection): number => between(vecOf(a), vecOf(b));
/** How far the middle of the screen is from a place in the sky. */
export const offDeg = (view: View, d: SkyDirection): number => between(view.forward, vecOf(d));

/** Where the phone points, for the words. Aimed at the feet or overhead the
 * camera has no bearing of its own, so the top of the screen lends it one. */
export function aimOf(view: View): SkyDirection {
  let [east, north] = view.forward;
  const high = view.forward[2];
  const level = Math.hypot(east, north), clear = Math.sin(15 * RAD);
  if (level < clear) {
    const ease = (1 - level / clear) * (high < 0 ? 1 : -1);
    east += view.up[0] * ease;
    north += view.up[1] * ease;
  }
  return { azimuthDeg: (Math.atan2(east, north) / RAD + 360) % 360, altitudeDeg: Math.atan2(high, level) / RAD };
}

/* ————— far, close, found ————— */

export type Stage = "far" | "close" | "found";

/** [come in under, go out over], in degrees. The gap between the two is what
 * keeps a shaking hand from making the screen flap. */
const CLOSE_BAND = [25, 30] as const;
/** An honest hit is as wide as the thing that measures it. */
const FOUND_BAND: Readonly<Record<Trust, readonly [number, number]>> = {
  "lined-up": [5, 9], compass: [8, 13], unsure: [14, 19],
};

export function stageAt(was: Stage, off: number, trust: Trust): Stage {
  const [hit, miss] = FOUND_BAND[trust];
  if (off < (was === "found" ? miss : hit)) return "found";
  return off < (was === "far" ? CLOSE_BAND[0] : CLOSE_BAND[1]) ? "close" : "far";
}

/** How much more there must be to do the other way before the words change over. */
const OTHER_WAY = 1.4;
/** One movement at a time, whichever covers more sky; and the one already begun
 * (`was`, the words on the screen) until the other is clearly the greater, or a
 * thing that lies aslant would have the words swap with every sway. */
export function moveWords(view: View, target: SkyDirection, stage: Stage, trust: Trust, was = ""): string {
  if (stage === "found") return trust === "unsure" ? "Look around here" : "Look here";
  const { turnDeg, raiseDeg } = guide(aimOf(view), target);
  const across = Math.abs(turnDeg) * Math.cos(target.altitudeDeg * RAD), up = Math.abs(raiseDeg);
  const turning = /right|left/.test(was) ? across * OTHER_WAY > up : /high|low|raise/i.test(was) ? across > up * OTHER_WAY : across > up;
  if (turning) {
    const side = turnDeg > 0 ? "right" : "left";
    return Math.abs(turnDeg) < 30 ? `A little to the ${side}` : `Turn ${side}`;
  }
  if (up < 30) return raiseDeg > 0 ? "A little higher" : "A little lower";
  return raiseDeg > 0 ? "Raise the phone" : "Lower the phone";
}

/** Far away the arrow says exactly what the words say, one movement at a time.
 * Clockwise from straight up, and leaning with a tilted phone, so that "right"
 * on the glass stays right in the world. */
export function wordDeg(words: string, view: View): number {
  const plain = /right/.test(words) ? 90 : /left/.test(words) ? -90 : /lower/i.test(words) ? 180 : 0;
  // Held flat, a phone has no lean to speak of.
  return Math.hypot(view.right[2], view.up[2]) < 0.25 ? plain : plain + Math.atan2(view.right[2], view.up[2]) / RAD;
}

/* ————— looking around ————— */

/** What stands in the middle of the glass, or null for open sky. A world wins
 * over a star, and a star over the shape it belongs to, when both are near. */
export function underMiddle(view: View, m: SkyMoment): { readonly target: SkyTarget | null; readonly title: string } | null {
  let best: { readonly target: SkyTarget | null; readonly title: string } | null = null, least = 1;
  const offer = (target: SkyTarget | null, title: string, off: number, within: number): void => {
    if (off / within < least) { least = off / within; best = { target, title }; }
  };
  for (const t of m.things) if (t.target.kind !== "constellation") offer(t.target, t.title, offDeg(view, t.direction), 8);
  if (best !== null) return best;
  for (const s of m.stars) if (s.name !== "") offer(null, s.name, offDeg(view, s.direction), 3.5);
  if (best !== null) return best;
  for (const f of m.figures) {
    const to = f.lines.flat().map((d) => offDeg(view, d));
    if (to.length > 0) offer({ kind: "constellation", name: f.name }, f.title, Math.min(...to), 6);
  }
  return best;
}

/** By day the names stop well short of the Sun, so that none leads to it. */
export function clearSky(m: SkyMoment): SkyMoment {
  if (m.sun === null) return m;
  const ok = (d: SkyDirection): boolean => clearOfSun(d, m.sun);
  return { ...m, things: offered(m), stars: m.stars.filter((s) => ok(s.direction)), figures: m.figures.filter((f) => f.lines.every((l) => l.every(ok))) };
}

const FACING = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"] as const;
export const facingWords = (view: View): string => FACING[Math.round((((aimOf(view).azimuthDeg % 360) + 360) % 360) / 45) % 8]!;
export const DAYLIGHT_WORDS = "It is up there now, hidden behind the daylight.";
export const LOOK_LINED_UP = "Lined up. The names will follow.";

/** Bad news about the compass is believed at once; good news has to last. */
export function trustKeeper(): (now: number, trust: Trust) => Trust {
  let shown: Trust | null = null;
  let since: number | null = null;
  return (now, trust) => {
    if (shown === "unsure" && trust === "compass") {
      since ??= now;
      if (now - since < 1500) return shown;
    }
    since = null;
    return (shown = trust);
  };
}

/* ————— the Sun ————— */

const SUN_NEAR = [25, 28] as const;
/** By day nothing is offered nearer to the Sun than this. */
export const SUN_CLEAR_DEG = 35;
export const SUN_WORDS = "The Sun is close to here. Do not look at it.";
/** The same warning where the compass is too poor to say it is close. */
export const SUN_MAYBE_WORDS = "The Sun may be close to here. Do not look at it.";

/** How far magnetic north, which every phone's compass follows, may be from
 * true north where people live. The page does not correct it. */
const DECLINATION_DEG = 20;
/** How far out the bearing may be. Without a line-up nobody vouches for it. */
export const doubtDeg = (trust: Trust, accuracyDeg: number | null): number =>
  trust === "lined-up" ? 0 : trust === "unsure" || accuracyDeg === null ? 180 : accuracyDeg + DECLINATION_DEG;

/** Could the phone be pointing near the Sun, if its bearing were out by up to
 * `doubt` degrees? Its height is not in doubt: gravity gives that. A warning too
 * many costs nothing. */
export function sunNear(was: boolean, view: View, sun: SkyDirection | null, doubt = 0): boolean {
  if (sun === null) return false;
  const [east, north, up] = view.forward;
  const aim: SkyDirection = { azimuthDeg: Math.atan2(east, north) / RAD, altitudeDeg: Math.atan2(up, Math.hypot(east, north)) / RAD };
  const round = Math.abs(nearestTurn(0, aim.azimuthDeg - sun.azimuthDeg));
  return apartDeg({ azimuthDeg: Math.max(0, round - doubt), altitudeDeg: aim.altitudeDeg }, { azimuthDeg: 0, altitudeDeg: sun.altitudeDeg }) < SUN_NEAR[was ? 1 : 0];
}
export const clearOfSun = (d: SkyDirection, sun: SkyDirection | null): boolean => sun === null || apartDeg(d, sun) >= SUN_CLEAR_DEG;
export const offered = (m: SkyMoment): readonly SkyThing[] => m.things.filter((t) => clearOfSun(t.direction, m.sun));

/* ————— what can be found, and why not ————— */

/** "The Moon" in the middle of a sentence. */
export const inline = (title: string): string => title.replace(/^The /, "the ");
/** "Southeast, high up" inside a sentence. */
const lowered = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
export const sameTarget = (a: SkyTarget, b: SkyTarget): boolean => a.kind === b.kind && a.name === b.name;

export interface Block {
  readonly title: string;
  readonly line: string;
  readonly action: "location" | "list" | "";
}

/** Why there can be no finding at all just now, or null. */
export function blocked(live: boolean, known: boolean): Block | null {
  if (!live) {
    return {
      title: "The page is showing another time",
      line: "Your phone can only point at the sky as it is right now. Close this, press Now, and come back.",
      action: "",
    };
  }
  if (!known) {
    return {
      title: "We do not know where you are yet",
      line: "The sky is different in every place. Set your location, and your phone can help you find things.",
      action: "location",
    };
  }
  return null;
}

/** Why this one thing cannot be found now, or null. */
export function thingBlocked(thing: SkyThing | null, m: SkyMoment): Block | null {
  if (thing === null) return { title: "We cannot find that one", line: "Here is what is up now instead.", action: "list" };
  const name = inline(thing.title), up = thing.title;
  if (thing.direction.altitudeDeg < 3) return { title: `${up} is not up right now`, line: "It is below the horizon, or too low to see.", action: "list" };
  if (!clearOfSun(thing.direction, m.sun)) {
    return { title: `${up} is too close to the Sun`, line: "Looking for it now could hurt your eyes. Wait for a time when the Sun is down.", action: "list" };
  }
  if (!m.dark && !m.things.some((t) => sameTarget(t.target, thing.target))) {
    return { title: "The sky is still too bright", line: `You cannot see ${name} in this light. Come back when it is dark.`, action: "list" };
  }
  return null;
}

/** The kind words over an empty or a short list; "" when none are needed. */
export function listLine(m: SkyMoment, count: number): string {
  if (count > 0) return m.dark ? "" : "It is not dark yet, so only the brightest things can be seen.";
  return m.dark
    ? "Nothing easy to find is up just now. The sky keeps turning, so look again in an hour or two."
    : "The sky is too bright just now. Come back when it is dark, and there will be things to find.";
}

/* ————— lining up ————— */

/** What the viewer may line up on: the easiest sure lights first, and then the
 * thing being found, if it is one light that stands clear of overhead. The
 * middle of a shape is no light: a phone centred on what looks like the middle
 * would turn a good compass into a sky that is surely wrong. With neither Moon
 * nor bright planet up, the brightest stars stand in, by name. */
export function anchorsFor(m: SkyMoment, target: SkyThing | null): readonly SkyThing[] {
  const may = offered(m), sure = may.filter((t) => t.anchor).slice(0, 4);
  const out = sure.length > 0 ? sure : may.filter((t) => t.light.startsWith("The star ") &&
    t.direction.altitudeDeg >= 10 && t.direction.altitudeDeg <= 75).slice(0, 3);
  const own = target !== null && target.light !== "" && !out.some((t) => sameTarget(t.target, target.target)) &&
    target.direction.altitudeDeg >= 8 && target.direction.altitudeDeg <= 78 && clearOfSun(target.direction, m.sun);
  return own ? [...out, target] : out;
}

export const LINED_UP = "Lined up. The arrow and the picture will follow.";
/** Every light worth lining up on is well up, so this is not a question. */
export const TOO_LOW_WORDS = "Your phone points at the ground. Hold it up to the sky, then tap again.";
/** With `was`, a hint that need not flicker in a hand held near the limit. */
export const atTheGround = (view: View, was?: boolean): boolean =>
  aimOf(view).altitudeDeg < (was === undefined ? -15 : was ? -12 : -18);
/** `higher`: the light stands above where the phone points, not below. */
export function lineUpWords(result: LineUpResult, title: string, higher = true): string {
  const it = inline(title);
  switch (result) {
    case "ok": return LINED_UP;
    case "too-far": return `Your phone thinks ${it} is far from there. Is that surely ${it}? If it is, tap again.`;
    case "wrong-height": return `${title} is much ${higher ? "higher" : "lower"} than where your phone points, so that is a different light.`;
    case "too-high": return `${title} is too high for this. Please use something lower in the sky.`;
    case "no-reading": return "Your phone has not felt which way it points yet. Move it gently, then tap again.";
  }
}

/* ————— one thing to say at a time ————— */

export const UNSURE_WORDS = "Your compass is unsure. Keep it from metal, or line it up.";
export const UNSURE_ALONE_WORDS = "Your compass is unsure. Keep it from metal, and look all around.";
/** No "can you see it?": the big button below would seem to be the answer. */
export const offerWords = (light: string): string => `Line up on ${light} first? Then the arrow will be truer.`;
export const LOST_WORDS = "The line-up was lost. Do it again?";
export const CAMERA_WORDS = "The camera picture stays on this phone. It is not recorded.";

export type NoticeId = "sun" | "news" | "lost" | "unsure" | "camera-dark" | "offer" | "guessed";
export interface Notice {
  readonly id: NoticeId;
  readonly text: string;
  /** The button beside it, or "". */
  readonly yes: string;
  readonly no: string;
}
export interface NoticeInput {
  readonly sun: "" | "near" | "maybe";
  /** Fresh news, already worded: a line-up that worked, a camera refused. */
  readonly news: string;
  readonly lost: boolean;
  readonly trust: Trust;
  /** The phone itself says its compass is poor. Many never say. */
  readonly poor: boolean;
  /** "Not now" was said. It is asked once, and never again. */
  readonly declined: boolean;
  readonly cameraInTheDark: boolean;
  /** What could be lined up on, in the middle of a sentence, or "". */
  readonly light: string;
  /** It is worth bringing up unasked, over a compass that says it is good. */
  readonly offer: boolean;
  readonly guessed: string;
}

export function noticeFor(s: NoticeInput): Notice | null {
  const say = (id: NoticeId, text: string, yes = "", no = ""): Notice => ({ id, text, yes, no });
  if (s.sun !== "") return say("sun", s.sun === "near" ? SUN_WORDS : SUN_MAYBE_WORDS);
  // Ahead of the news, which may still be that the line-up worked.
  if (s.lost) return say("lost", LOST_WORDS, "Yes, line it up", "Not now");
  if (s.news !== "") return say("news", s.news);
  if (s.trust === "unsure" && !s.declined) {
    if (s.light === "") return say("unsure", UNSURE_ALONE_WORDS, "", "All right");
    return say("unsure", s.poor ? UNSURE_WORDS : offerWords(s.light), "Yes, line it up", "Not now");
  }
  if (s.cameraInTheDark) return say("camera-dark", "It is dark, so the camera shows little. Turn it off?", "Yes, turn it off", "Keep it");
  if (s.offer && s.light !== "" && s.trust === "compass" && !s.declined) return say("offer", offerWords(s.light), "Yes, line it up", "Not now");
  if (s.guessed !== "") return say("guessed", `We are guessing you are near ${s.guessed}.`, "Set my location", "It is right");
  return null;
}

export function cameraNews(state: CameraState): string {
  if (state === "denied") return "The camera was not allowed. That is all right. The drawn sky still works.";
  if (state === "unavailable") return "No camera could be used here. The drawn sky still works.";
  return "";
}

/* ————— hands shake; words and arrows should not ————— */

/** The angle equal to `next` that is nearest `prev`, so an arrow crossing
 * straight down turns a little instead of spinning all the way round. */
export const nearestTurn = (prev: number, next: number): number => prev + ((((next - prev) % 360) + 540) % 360) - 180;

/** Lets a word change only once the new one has held for `holdMs`, and never
 * sooner than `gapMs` after the last change. A word that cannot wait is taken
 * `atOnce`, and is remembered, so that no older word comes back after it. */
export function steady(holdMs: number, gapMs = 0): (now: number, word: string, atOnce?: boolean) => string {
  let shown: string | null = null;
  let at = 0;
  let rival = "";
  let rivalAt = 0;
  return (now, word, atOnce = false) => {
    if (shown === null || word === shown || atOnce) {
      if (word !== shown) at = now;
      rival = "";
      return (shown = word);
    }
    if (word !== rival) {
      rival = word;
      rivalAt = now;
    }
    if (now - rivalAt >= holdMs && now - at >= gapMs) {
      shown = word;
      at = now;
      rival = "";
    }
    return shown;
  };
}

/** What to say while the phone is not guiding; null once it is. */
export function finderTrouble(state: FinderState): { readonly title: string; readonly line: string } | null {
  switch (state) {
    case "running": return null;
    case "starting": return { title: "Starting", line: "If your phone asks to use motion, choose Allow. Hold it flat for a moment, then raise it to the sky." };
    case "denied": return { title: "Motion was not allowed", line: "That is all right. These words will get you there." };
    case "unsupported": return { title: "No compass here", line: "This device has no compass we can use. These words will get you there." };
    case "silent": return { title: "The compass is quiet", line: "Hold the phone flat for a moment, then raise it. If nothing changes, these words will get you there." };
  }
}

/** The same, while looking around: how to bring the names back. */
export function lookTrouble(state: FinderState): string {
  return state === "starting" ? finderTrouble(state)!.line
    : state === "silent" ? "Hold the phone flat for a moment, then raise it, and the names will come back. If not, tap “Find something”."
      : "Names need to know where the phone points. Tap “Find something” and we will tell you where to look.";
}

/** Passes each line on once, when it changes. "" is passed on too: it means
 * stop, and a voice in the middle of a line has to hear it. */
export function teller(pass: (text: string) => void): (text: string) => void {
  let told = "";
  return (text) => {
    if (text === told) return;
    told = text;
    pass(text);
  };
}

/* ————— the screen ————— */

const NS = "http://www.w3.org/2000/svg";
/** The arrow at the edge, across, in px. */
const SMALL = 84;
/** How far short of the thing it stands, leaving room for its light and name. */
const SHORT = 104;
/** It may come this near, if another light is in the way of standing there. */
const SHORTEST = 86;
/** On its side, the dark behind the buttons is this high (findit.css). */
const FOOT = 84;
/** Half the arrow, across and along, on its -100..100 drawing. */
const HALF = [66, 86] as const;
const MIDDLE = "It is in the middle";
/** How long fresh news stays, and how long a camera may show nothing much. */
const NEWS_MS = 7000;
const DARK_CAMERA_MS = 6000;

export const mountFindIt: MountFindIt = (doc, host) => {
  const win = doc.defaultView as Window & typeof globalThis;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
    const e = doc.createElement(tag);
    if (cls !== "") e.className = cls;
    if (text !== "") e.textContent = text;
    return e;
  };
  const button = (id: string, cls: string, text: string, press: () => void): HTMLButtonElement => {
    const b = el("button", cls, text);
    b.type = "button";
    if (id !== "") b.id = id;
    b.addEventListener("click", press);
    return b;
  };
  const put = (e: HTMLElement, text: string): boolean => {
    if (e.textContent === text) return false;
    e.textContent = text;
    return true;
  };
  const drawing = (cls: string, box: string, shapes: readonly (readonly [tag: string, attrs: Readonly<Record<string, string>>])[]): SVGSVGElement => {
    const svg = doc.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", box);
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", cls);
    for (const [tag, attrs] of shapes) {
      const s = doc.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
      svg.append(s);
    }
    return svg;
  };

  const dialog = el("dialog", "fi");
  dialog.id = "findit";
  dialog.setAttribute("aria-labelledby", "fi-title");

  const video = el("video", "fi-video");
  video.setAttribute("aria-hidden", "true");
  video.tabIndex = -1;
  // Every frame passes under this in red light, the first one too.
  const cam = el("div", "fi-cam");
  cam.append(video, el("div", "fi-redden"));
  const canvas = el("canvas", "fi-sky");
  canvas.setAttribute("aria-hidden", "true");

  const arrow = drawing("fi-arrow", "-100 -100 200 200", [
    ["path", { d: "M0 -86 L66 -10 L27 -10 L27 78 L-27 78 L-27 -10 L-66 -10 Z" }],
  ]);
  const ring = drawing("fi-ring", "-100 -100 200 200", [["circle", { r: "92" }]]);
  const cross = drawing("fi-cross", "-100 -100 200 200", [
    ["circle", { r: "44" }],
    ["path", { d: "M0 -92 V-22 M0 22 V92 M-92 0 H-22 M22 0 H92" }],
  ]);

  const title = el("h2", "fi-title");
  title.id = "fi-title";
  title.tabIndex = -1;
  const shut = button("fi-close", "fi-plain", "Close", () => (screen === "line" ? endLine() : screen === "joy" ? leave() : back ? toList() : fromLook && screen === "list" ? startLook() : leave()));
  const head = el("div", "fi-head");
  head.append(title, shut);
  // The status line speaks for these, on change only; the eye sees them live.
  const words = el("p", "fi-words");
  words.setAttribute("aria-hidden", "true");
  const steps = el("ol", "fi-steps");
  const hintText = el("span");
  const hint = el("p", "fi-hint");
  hint.append(drawing("fi-raise", "0 0 34 40", [
    ["path", { d: "M10 13 h13 a2 2 0 0 1 2 2 v21 a2 2 0 0 1 -2 2 h-13 a2 2 0 0 1 -2 -2 v-21 a2 2 0 0 1 2 -2 Z" }],
    ["path", { d: "M10.5 7 L16.5 1.5 L22.5 7" }],
  ]), hintText);
  const top = el("div", "fi-top");
  top.append(head, words, steps, hint);

  const body = el("div", "fi-body");

  const noticeText = el("p", "");
  const noticeYes = button("fi-yes", "fi-quiet", "", () => answer(true));
  const noticeNo = button("fi-no", "fi-plain", "", () => answer(false));
  const noticeRow = el("div", "fi-answers");
  noticeRow.append(noticeYes, noticeNo);
  const notice = el("div", "fi-notice");
  notice.append(noticeText, noticeRow);

  const other = button("fi-other", "fi-quiet", "", () => nextAnchor());
  const main = button("fi-main", "fi-go", "", () => pressMain());
  const line = button("fi-line", "fi-plain", "Line it up", () => (screen === "line" ? endLine() : startLine()));
  const redder = button("fi-red", "fi-plain fi-toggle", "Red light", () => setRed(!red));
  const camera = button("fi-camera", "fi-plain fi-toggle", "Camera", () => toggleCamera());
  const verse = el("p", "fi-verse");
  verse.hidden = true;
  const row = el("div", "fi-row");
  row.append(line, redder, camera);
  const foot = el("div", "fi-foot");
  // The steps say "tap", so the first button down is the one they mean.
  foot.append(notice, verse, main, other, row);

  const status = el("p", "fi-status");
  status.setAttribute("role", "status");
  dialog.append(cam, canvas, ring, cross, arrow, top, body, foot, status);
  doc.body.append(dialog);

  const sky = findSky();
  const themeTag = doc.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  /** A phone on its side: words to the left, ways on to the right (findit.css). */
  const wide = win.matchMedia("(max-height: 520px) and (min-width: 640px)");
  const calm = win.matchMedia("(prefers-reduced-motion: reduce)");

  /* — what a visit remembers — */
  let session: { readonly onDone: FindItOptions["onDone"]; readonly say: FindItOptions["say"]; readonly plain: boolean; readonly next: string; found: boolean } | null = null;
  /** "stop" is a kind reason and nothing else: no sensors run behind it. */
  let screen: "list" | "find" | "line" | "look" | "stop" | "joy" | "later" = "list";
  /** The moment being shown when it is not this one. */
  let when: number | null = null;
  /** How many have been found since the page was opened: it turns the verses. */
  let finds = 0;
  /** What lining up, or a pause, goes back to. */
  let over: "find" | "look" = "find";
  /** The list was reached from looking around, so its way back is there. */
  let fromLook = false;
  let target: SkyTarget | null = null;
  let thing: SkyThing | null = null;
  /** Came from the list, so the way out of finding is back to it. */
  let back = false;
  let red = false;
  let pageTheme: string | null = null;
  let clock = 0;
  let listed = "";
  let seenIt = "";

  let tracker: Tracker | null = null;
  let sensor: FinderState = "starting";
  let reading: TrackerReading | null = null;
  let trust: Trust = "unsure";
  let keep = trustKeeper();
  let wasLined = false;
  let lost = false;
  /** "Not now" is an answer for the whole visit to the page. */
  let declined = false;
  let placeOk = false;
  let paused = false;

  let stage: Stage = "far";
  let near = false;
  let maybe = false;
  let low = false;
  let shownClose = 0;
  /** What the painter carries from frame to frame, for this opening only. */
  let memory = newSkyMemory();
  let angle = 0;
  /** How far back along its line the arrow stands, to be off another light. */
  let slid = 0;
  let slideTo = 0;
  let frame = 0;
  let lastDraw = 0;
  let news = "";
  let newsUntil = 0;
  let saidNotice = "";
  let shown = steady(250);
  let heard = steady(700, 2200);
  let quietUntil = 0;

  let anchor: SkyTarget | null = null;
  /** Set when "too far" was answered: the next tap means it. */
  let sureOf: { readonly target: SkyTarget; readonly after: number } | null = null;
  let lineNote = "";

  let camState: CameraState = "off";
  let camSince = 0;
  let camExplained = false;
  let camKept = false;
  /** Turned off by the viewer this visit. Nothing but the viewer turns it on again. */
  let camRefused = false;
  const backdrop = cameraBackdrop(win, video, (state) => {
    camState = state;
    camSince = win.performance.now();
    const bad = cameraNews(state);
    if (bad !== "") tellNews(bad);
    dialog.classList.toggle("cam", state === "on");
    camera.setAttribute("aria-pressed", String(state === "on" || state === "starting"));
    if (dialog.open) draw();
  });

  /** What was found is shown as it stood then: the sky about it does not move on without it. */
  let foundAt = 0;
  const at = (): number => when ?? (screen === "joy" ? foundAt : host.at());
  const moment = (): SkyMoment => sky.moment(at(), host.station());
  /** The figure being looked for is drawn even when it is too faint to be among
   * the easy ones: that is when a picture helps most. */
  let drawn: { readonly of: SkyMoment; readonly with: SkyMoment } | null = null;
  function pictured(m: SkyMoment): SkyMoment {
    if (target?.kind !== "constellation" || !m.dark || m.figures.some((f) => f.name === target?.name)) return m;
    if (drawn?.of === m) return drawn.with;
    const figure = sky.figure(target.name, at(), host.station());
    drawn = { of: m, with: figure === null ? m : { ...m, figures: [...m.figures, figure] } };
    return drawn.with;
  }
  const moonLook = (): SkyLight["moon"] => sky.light(at(), host.station()).moon;
  const known = (): boolean => !host.guessed() || host.placeName() !== "";
  const now = (): number => win.performance.now();
  const aiming = (): boolean => screen === "find" || screen === "line" || screen === "look";
  /** To a screen reader, and to the caller's voice. */
  const tell = teller((text) => {
    put(status, text);
    session?.say?.(text);
  });
  function tellNews(text: string): void {
    news = text;
    newsUntil = now() + NEWS_MS;
  }

  function lose(): void {
    lost = true;
    // Old good news, and now untrue.
    if (news === LINED_UP) news = "";
  }

  /* — sensors — */
  function startSensors(): void {
    stopSensors();
    paused = false;
    sensor = "starting";
    tracker = startTracker(win, (r) => {
      if (paused || !dialog.open) return;
      reading = r;
      if (sensor !== "running") sensor = "running";
      trust = keep(now(), r.trust);
      if (wasLined && trust !== "lined-up") lose();
      wasLined = trust === "lined-up";
      if (wasLined) lost = false;
      // Found: the picture stands still. The sensors run on only to keep the line-up.
      if (screen !== "joy") wake();
    }, (s) => {
      sensor = s;
      // Old readings say nothing about where the phone points now.
      if (s !== "running") {
        reading = null;
        if (wasLined) lose();
        wasLined = false;
      }
      if (dialog.open && !paused) draw();
    });
  }
  function stopSensors(): void {
    const t = tracker;
    tracker = null;
    t?.stop();
    if (wasLined) lose();
    wasLined = false;
    reading = null;
    trust = "unsure";
    keep = trustKeeper();
    win.cancelAnimationFrame(frame);
    frame = 0;
  }
  /** Draw soon, and only while there is something to follow. */
  function wake(): void {
    if (frame !== 0 || paused || doc.hidden || !dialog.open || (!aiming() && screen !== "joy" && screen !== "later")) return;
    // Less motion means one step a second, not none.
    if (calm.matches && now() - lastDraw < 950) return;
    frame = win.requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
  }

  /* — light — */
  function setRed(on: boolean): void {
    red = on;
    redder.setAttribute("aria-pressed", String(on));
    dialog.classList.toggle("red", on);
    if (dialog.open) draw();
  }

  /* — the camera — */
  function toggleCamera(): void {
    if (camState === "on" || camState === "starting") {
      camRefused = true;
      backdrop.stop();
      return;
    }
    camKept = camRefused = false;
    if (!camExplained) tellNews(CAMERA_WORDS);
    camExplained = true;
    void backdrop.start();
    draw();
  }

  /* — coming in — */
  function show(next: typeof screen): void {
    screen = next;
    dialog.dataset["screen"] = next;
    stillSince = 0;
    still.forget();
    const pointing = next === "find" || next === "line" || next === "look";
    const working = pointing || next === "joy" || next === "later";
    verse.hidden = next !== "joy";
    redder.hidden = shut.hidden = next === "later";
    body.hidden = working;
    words.hidden = !working;
    hint.hidden = !working || next === "joy";
    steps.hidden = next !== "line";
    dialog.classList.remove("low");
    main.hidden = !working;
    line.hidden = camera.hidden = !pointing;
    row.hidden = next === "later";
    other.hidden = next !== "line";
    if (!pointing) {
      notice.hidden = true;
      backdrop.stop();
      arrow.style.opacity = ring.style.opacity = "0";
    }
    if (!working) {
      win.cancelAnimationFrame(frame);
      frame = 0;
      // Nothing of the last hunt stays behind a list or a refusal.
      canvas.width = canvas.height = 0;
    }
    body.scrollTop = 0;
  }
  const focusTitle = (): void => title.focus({ preventScroll: true });

  function toStop(b: Block): void {
    stopSensors();
    show("stop");
    put(title, b.title);
    put(shut, back ? "Back" : "Close");
    const box = el("div", "fi-reason");
    box.append(el("p", "", b.line));
    if (b.action === "location") box.append(button("fi-place", "fi-go", "Set my location", goPlace));
    if (b.action === "list") box.append(button("fi-list-open", "fi-go", "See what is up now", toList));
    body.replaceChildren(box);
    tell("");
    focusTitle();
  }
  function goPlace(): void {
    leave();
    host.chooseLocation();
  }

  function toList(): void {
    back = false;
    const b = blocked(host.live(), known());
    if (b !== null) return toStop(b);
    show("list");
    target = thing = null;
    put(title, "What would you like to find?");
    put(shut, fromLook ? "Back" : "Close");
    listed = "";
    fillList();
    tell(seenIt);
    focusTitle();
  }
  function fillList(): void {
    const m = moment();
    const things = offered(m);
    const guess = host.guessed() ? host.placeName() : "";
    const key = JSON.stringify([m.dark, guess, seenIt, things.map((t) => [t.title, t.where, t.lookFor])]);
    if (key === listed) return;
    listed = key;
    const held = body.contains(doc.activeElement) ? doc.activeElement?.id ?? "" : "";
    const out: HTMLElement[] = [];
    if (seenIt !== "") out.push(el("p", "fi-seen", seenIt));
    const kind = listLine(m, things.length);
    if (kind !== "") out.push(el("p", "fi-kind", kind));
    if (things.length > 0) {
      const ul = el("ul", "fi-list");
      for (const t of things) {
        const b = button(`fi-${t.target.kind}-${t.target.name}`.replace(/\s+/g, "-"), "fi-thing", "", () => {
          back = true;
          seenIt = "";
          find(t.target);
        });
        b.append(el("span", "fi-name", t.title), el("span", "fi-where", t.where), el("span", "fi-look", t.lookFor));
        const li = el("li");
        li.append(b);
        ul.append(li);
      }
      out.push(ul);
    }
    if (guess !== "") {
      const p = el("div", "fi-guess");
      p.append(el("p", "", `We are guessing you are near ${guess}.`), button("fi-place", "fi-quiet", "Set my location", goPlace));
      out.push(p);
    }
    body.replaceChildren(...out);
    if (held !== "") (doc.getElementById(held) ?? title).focus({ preventScroll: true });
  }

  /** Inside the tap that asked: a phone gives its sensors to nothing later. */
  function find(t: SkyTarget): void {
    target = t;
    drawn = null;
    thing = sky.thing(t, host.at(), host.station());
    const b = blocked(host.live(), known()) ?? thingBlocked(thing, moment());
    if (b !== null) return toStop(b);
    // Going from one thing to the next keeps a good line-up.
    if (tracker === null || sensor === "denied" || sensor === "unsupported" || sensor === "silent") startSensors();
    startFinding();
    // Whoever came with the camera on goes on with it.
    if (fromLook && !camRefused && camState === "off") toggleCamera();
    focusTitle();
  }
  /** The camera, and the name of everything in it. Inside the tap, as `find` is. */
  function startLook(): void {
    target = thing = null;
    over = "look";
    fromLook = back = false;
    const b = blocked(host.live(), known());
    if (b !== null) return toStop(b);
    if (tracker === null || sensor !== "running") startSensors();
    show("look");
    arrow.style.opacity = ring.style.opacity = "0";
    shown = steady(300);
    heard = steady(900, 2600);
    saidNotice = "";
    put(shut, "Close");
    if (!camRefused && camState !== "on" && camState !== "starting") toggleCamera();
    draw();
    focusTitle();
  }
  function startFinding(): void {
    over = "find";
    show("find");
    stage = "far";
    shownClose = slid = slideTo = 0;
    shown = steady(250);
    heard = steady(700, 2200);
    saidNotice = "";
    put(shut, back ? "Back" : "Close");
    draw();
  }

  /* — lining up — */
  const anchors = (): readonly SkyThing[] => anchorsFor(moment(), thing);
  const chosen = (): SkyThing | null => {
    const all = anchors();
    return all.find((a) => anchor !== null && sameTarget(a.target, anchor)) ?? all[0] ?? null;
  };
  function startLine(): void {
    if (anchors().length === 0) {
      tellNews("There is nothing bright enough up now to line up on.");
      draw();
      return;
    }
    news = "";
    sureOf = null;
    lineNote = "";
    show("line");
    draw();
    focusTitle();
  }
  function decline(): void {
    declined = true;
    lost = false;
    // An old line-up nobody trusts is no better than the compass.
    if (trust === "unsure") tracker?.clearLineUp();
  }
  function endLine(): void {
    // Leaving without lining up is an answer, whatever was asked.
    if (trust !== "lined-up") decline();
    sureOf = null;
    show(over);
    draw();
    focusTitle();
  }
  function nextAnchor(): void {
    const all = anchors(), it = chosen();
    if (it === null) return;
    anchor = all[(all.indexOf(it) + 1) % all.length]!.target;
    sureOf = null;
    lineNote = "";
    draw();
  }
  function tapMiddle(): void {
    const it = chosen();
    if (it === null) return endLine();
    const mine = sureOf !== null && sameTarget(sureOf.target, it.target) ? sureOf : null;
    // A bounce of the same finger is not a second opinion.
    if (mine !== null && now() < mine.after) return;
    const truth = sky.thing(it.target, host.at(), host.station())?.direction ?? it.direction;
    if (reading !== null && atTheGround(reading.view)) {
      sureOf = null;
      lineNote = TOO_LOW_WORDS;
      tell(lineNote);
      return draw();
    }
    const result = tracker === null || reading === null ? "no-reading" : tracker.lineUp(truth, mine !== null);
    lineNote = lineUpWords(result, it.light, reading !== null && truth.altitudeDeg > aimOf(reading.view).altitudeDeg);
    sureOf = result === "too-far" ? { target: it.target, after: now() + 700 } : null;
    if (result === "ok") {
      lost = false;
      wasLined = true;
      trust = "lined-up";
      keep = trustKeeper();
      show(over);
      stage = "far";
      tellNews(over === "look" ? LOOK_LINED_UP : LINED_UP);
      saidNotice = "";
      focusTitle();
    } else {
      tell(lineNote);
    }
    draw();
  }

  function pressMain(): void {
    if (paused) {
      // This tap is what lets an iPhone start its sensors again.
      paused = false;
      if (over === "look") return startLook();
      startSensors();
      startFinding();
      focusTitle();
      return;
    }
    if (screen === "line") return tapMiddle();
    if (screen === "look") {
      toList();
      fromLook = dialog.dataset["screen"] === "list";
      put(shut, fromLook ? "Back" : "Close");
      return;
    }
    if (screen === "later") return leave();
    if (screen === "find") {
      if (session !== null) session.found = true;
      if (session?.plain !== true && thing !== null && thing.target.kind !== "spot") return startJoy();
      if (!back) return leave();
    }
    if (screen === "joy" && session?.next !== "") return leave();
    // More to find: the line-up is still good, so the sensors are left alone.
    seenIt = `You found ${inline(thing?.title ?? "it")}. What next?`;
    toList();
  }

  /* — found — */
  /** What was found lights up star by star, and a verse is said over it. */
  function startJoy(): void {
    if (thing === null) return;
    foundAt = host.at();
    thing = sky.thing(thing.target, foundAt, host.station()) ?? thing;
    const { target: it, title: name } = thing, v = verseForFinding(it.kind, it.name, finds++);
    show("joy");
    dialog.dataset["stage"] = "joy";
    put(title, name);
    put(words, "You found it.");
    put(shut, "Close");
    put(main, session !== null && session.next !== "" ? session.next : "Find another");
    verse.replaceChildren(el("span", "", `“${v.text}”`), el("cite", "", `${v.reference} · ${VERSE_VERSION}`));
    try {
      win.navigator.vibrate?.([25, 90, 25, 90, 45]);
    } catch {
      // The stars light up all the same.
    }
    tell(`You found ${inline(name)}. ${v.text} ${v.reference}.`);
    draw();
    focusTitle();
  }
  /** The sky as it will stand at another time tonight. Nothing is pointed. */
  function startLater(t: SkyTarget): void {
    target = t;
    drawn = null;
    thing = sky.thing(t, at(), host.station());
    const b = (known() ? null : blocked(true, false)) ?? thingBlocked(thing, moment());
    if (b !== null || thing === null) return toStop(b ?? { title: "We cannot find that one", line: "", action: "" });
    show("later");
    dialog.dataset["stage"] = "later";
    put(title, thing.title);
    put(words, `At ${fmt12(at())}, look ${lowered(thing.where)}`);
    put(hintText, thing.lookFor);
    put(main, "Back");
    tell(`${words.textContent ?? ""}. ${thing.lookFor}`);
    draw();
    focusTitle();
  }
  function answer(yes: boolean): void {
    const id = notice.dataset["id"] as NoticeId | undefined;
    if (id === "guessed") {
      if (yes) return goPlace();
      placeOk = true;
    } else if (id === "camera-dark") {
      if (yes) {
        camRefused = true;
        backdrop.stop();
      }
      camKept = !yes;
    } else if (yes) {
      return startLine();
    } else {
      decline();
    }
    draw();
    focusTitle();
  }

  /* — the picture — */
  const dpr = (): number => Math.min(2, win.devicePixelRatio || 1);
  function sized(w: number, h: number): CanvasRenderingContext2D | null {
    const [pw, ph] = [Math.round(w * dpr()), Math.round(h * dpr())];
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    return canvas.getContext("2d");
  }
  const blank = (ctx: CanvasRenderingContext2D | null): void => {
    ctx?.setTransform(1, 0, 0, 1, 0, 0);
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  };

  /* — the picture for whoever is not pointing: the sky over their own hill — */
  const still = windowPainter(doc);
  let stillSince = 0, glimmer = 0;
  let pane: Pane = { width: 0, height: 0, groundY: 0 };
  let clear: WindowPicture["words"] = null;
  function paintStill(ctx: CanvasRenderingContext2D | null, goal: SkyThing | null): void {
    if (ctx === null) return;
    const t = now(), w = dialog.clientWidth, h = dialog.clientHeight;
    if (stillSince === 0) stillSince = t;
    const said = top.getBoundingClientRect();
    const groundY = Math.round(wide.matches ? h - FOOT - 26 : foot.getBoundingClientRect().top - 24);
    if (pane.width !== w || pane.height !== h || pane.groundY !== groundY) pane = { width: w, height: h, groundY };
    const right = wide.matches ? said.right : w, under = wide.matches ? h : said.bottom - 8;
    if (clear === null || clear.x1 !== right || clear.y1 !== under) clear = { x0: 0, y0: 0, x1: right, y1: under };
    const m = pictured(moment());
    const figure = goal === null ? null : m.figures.find((f) => goal.target.kind === "constellation" && f.name === goal.target.name) ?? null;
    const aim = goal?.direction ?? { azimuthDeg: 180, altitudeDeg: 30 };
    const age = (t - stillSince) / (screen === "joy" ? 2600 : 1500);
    const drawnTo = calm.matches ? 1 : Math.min(1, age);
    still.paint(ctx, {
      pane, gaze: gazeOver(aim, [aim, ...(figure?.lines.flat() ?? [])], pane, (wide.matches ? 0 : said.bottom) + (figure === null ? 34 : 12)),
      moment: m, sun: sky.light(at(), host.station()).sun, figure, drawn: drawnTo, chosen: goal?.direction ?? null,
      nightfall: 1, seconds: calm.matches || red ? 0 : t / 1000, words: clear, facing: compassWord(aim.azimuthDeg), shine: goal !== null,
      drawMoon: (c, x, y, r) => drawMoon(c, x, y, r, THEME.moonlight, moonLook()),
    }, dpr());
    if (red) {
      // Grey first, then red over it, as the camera has it. What is kept between
      // frames has no red on it, so the next one is painted whole.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "saturation";
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = PANEL.redEdge;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "source-over";
      still.forget();
    }
    win.clearTimeout(glimmer);
    if (calm.matches) return;
    if (drawnTo < 1) wake();
    // It twinkles for a while, and then rests, as the front door does.
    else if (!red && t - stillSince < 30_000) glimmer = win.setTimeout(wake, 90);
  }

  function showNotice(m: SkyMoment): void {
    const looking = screen === "look", inFind = screen === "find" || looking;
    const light = inFind ? chosen() : null;
    const n = noticeFor({
      sun: near ? "near" : maybe ? "maybe" : "",
      news: inFind && now() < newsUntil ? news : screen === "line" && news === cameraNews(camState) ? news : "",
      lost: inFind && lost && reading !== null,
      trust: inFind && reading !== null ? trust : "compass",
      // Black or not, a camera is what they asked for here.
      cameraInTheDark: !looking && camState === "on" && m.dark && !camKept && now() - camSince > DARK_CAMERA_MS,
      poor: reading !== null && reading.accuracyDeg !== null,
      declined,
      light: light === null ? "" : inline(light.light),
      offer: !looking && reading !== null && stage !== "found" && light?.anchor === true,
      guessed: inFind && host.guessed() && !placeOk ? host.placeName() : "",
    });
    notice.hidden = n === null;
    if (n === null) {
      saidNotice = "";
      return;
    }
    const held = notice.contains(doc.activeElement);
    notice.dataset["id"] = n.id;
    const saying = looking ? n.text.replace("the arrow will be", "the names will be") : n.text;
    put(noticeText, saying);
    put(noticeYes, n.yes);
    put(noticeNo, n.no);
    noticeYes.hidden = n.yes === "";
    noticeNo.hidden = n.no === "";
    noticeRow.hidden = noticeYes.hidden && noticeNo.hidden;
    if (held && noticeRow.hidden) focusTitle();
    if (saidNotice !== n.text) {
      saidNotice = n.text;
      tell(n.text);
      quietUntil = now() + 3000;
    }
  }

  function drawPaused(): void {
    arrow.style.opacity = "0";
    ring.style.opacity = "0";
    notice.hidden = true;
    dialog.dataset["stage"] = "paused";
    put(words, "Paused");
    put(hintText, "Your phone stopped pointing while the page was away.");
    put(main, "Start again");
    line.hidden = camera.hidden = true;
  }

  /** Everything named where it stands, and the middle of the glass in large words. */
  function drawLook(): void {
    const t = now();
    lastDraw = t;
    const m = moment();
    const w = dialog.clientWidth, h = dialog.clientHeight;
    const ctx = sized(w, h);
    if (paused) {
      blank(ctx);
      return drawPaused();
    }
    const trouble = finderTrouble(sensor === "running" && reading === null ? "starting" : sensor);
    line.hidden = trouble !== null || anchors().length === 0;
    put(line, "Line it up");
    camera.hidden = false;
    near = reading !== null && trust !== "unsure" && sunNear(near, reading.view, m.sun);
    maybe = reading !== null && sunNear(maybe, reading.view, m.sun, doubtDeg(trust, reading.accuracyDeg));
    showNotice(m);
    put(title, "Look around");
    put(main, "Find something");
    if (trouble !== null || reading === null) {
      dialog.dataset["stage"] = sensor === "running" ? "starting" : sensor;
      if (trouble === null) return blank(ctx);
      put(words, trouble.title);
      put(hintText, lookTrouble(sensor === "running" ? "starting" : sensor));
      if (guiding()) paintStill(ctx, offered(m)[0] ?? null);
      else blank(ctx);
      if (t >= quietUntil) tell(`${trouble.title}. ${hintText.textContent ?? ""}`);
      return;
    }
    dialog.dataset["stage"] = "looking";
    const { view } = reading;
    const all = surveyed();
    const hit = underMiddle(view, all);
    low = atTheGround(view, low);
    dialog.classList.toggle("low", low);
    const said = low ? "Hold it up" : hit?.title ?? "Move slowly";
    put(words, shown(t, said, calm.matches));
    const name = words.textContent;
    // The names stay when north is unsure, so this stays with them, whatever
    // card is showing and whatever was answered to it (DEC-081).
    const hintWith = (line: string): void => { put(hintText, trust === "unsure" ? `Names may be off. ${line}`.trim() : line); };
    if (low) put(hintText, "Hold the phone up, like taking a picture.");
    else if (hit === null || name !== hit.title) hintWith(`You are facing ${facingWords(view)}. Names appear as you turn.`);
    else if (hit.target === null) hintWith(m.dark ? "A star, and a sun of its own." : DAYLIGHT_WORDS);
    else {
      const it = hit.target;
      const plain = it.kind === "moon" || m.things.some((x) => sameTarget(x.target, it)) || (m.dark && it.kind === "constellation");
      hintWith(plain ? sky.thing(it, host.at(), host.station())?.lookFor ?? "" : m.dark ? "It is there, but faint or low tonight." : DAYLIGHT_WORDS);
    }
    if (ctx !== null) {
      const lens = defaultLens(w, h, camState === "on", { width: video.videoWidth, height: video.videoHeight });
      paintSky(ctx, {
        view, lens, moment: all, target: null, survey: true,
        // A poor compass is said in words, above; a blank glass would say less.
        trust,
        closeness: 1, found: false, red, overCamera: camState === "on",
      }, dpr(), t, calm.matches, memory, moonLook(), roomLeft(w, h));
    }
    if (t >= quietUntil) tell(heard(t, name ?? ""));
    if (!calm.matches) wake();
  }
  let survey: { readonly of: SkyMoment; readonly clear: SkyMoment } | null = null;
  function surveyed(): SkyMoment {
    const of = sky.behind(host.at(), host.station());
    if (survey?.of !== of) survey = { of, clear: clearSky(of) };
    return survey.clear;
  }

  /** The phone will not point, and no camera is on: there is a picture to give. */
  const guiding = (): boolean => (sensor === "denied" || sensor === "unsupported" || sensor === "silent") && camState !== "on";

  function draw(): void {
    if (dialog.open && screen === "look") return drawLook();
    if (dialog.open && (screen === "joy" || screen === "later")) {
      lastDraw = now();
      return paintStill(sized(dialog.clientWidth, dialog.clientHeight), thing);
    }
    if (!dialog.open || (screen !== "find" && screen !== "line")) return;
    // Lining up from a look around seeks nothing but the light itself.
    const goal = thing ?? (screen === "line" ? chosen() : null);
    if (goal === null) return screen === "line" ? endLine() : undefined;
    const t = now(), dt = Math.min(200, t - lastDraw);
    lastDraw = t;
    const m = moment();
    const w = dialog.clientWidth, h = dialog.clientHeight;
    const ctx = sized(w, h);
    if (paused) {
      blank(ctx);
      return drawPaused();
    }
    const lining = screen === "line";
    const trouble = finderTrouble(sensor === "running" && reading === null ? "starting" : sensor);
    line.hidden = !lining && trouble !== null;
    // A camera that is on can always be turned off.
    camera.hidden = trouble !== null && camState !== "on" && camState !== "starting";
    put(line, lining ? "Not now" : "Line it up");
    near = reading !== null && trust !== "unsure" && sunNear(near, reading.view, m.sun);
    maybe = reading !== null && sunNear(maybe, reading.view, m.sun, doubtDeg(trust, reading.accuracyDeg));
    showNotice(m);

    if (lining) {
      const it = chosen();
      if (it === null) return endLine();
      const all = anchors();
      put(title, "Line it up");
      put(shut, "Back");
      if (steps.childElementCount === 0) steps.append(el("li"), el("li"));
      put(steps.children[0] as HTMLElement, `Put ${inline(it.light)} in the middle of the screen,`);
      put(steps.children[1] as HTMLElement, `then tap “${MIDDLE}”.`);
      put(words, lineNote);
      // A question stands alone; the steps come back with the next thing tried.
      words.hidden = lineNote === "";
      steps.hidden = lineNote !== "";
      dialog.classList.remove("low");
      put(hintText, camState === "on" ? it.where
        : `Hold the phone up so that it covers ${inline(it.light)}. ${it.where}.`);
      hint.hidden = lineNote !== "";
      put(main, sureOf !== null ? `Yes, that is ${inline(it.light)}` : MIDDLE);
      other.hidden = all.length < 2;
      if (all.length > 1) put(other, `Use ${inline(all[(all.indexOf(it) + 1) % all.length]!.light)} instead`);
    } else {
      put(title, goal.title);
      put(shut, back ? "Back" : "Close");
      // Named, so that it cannot be taken for a yes to anything else.
      put(main, `I see ${inline(goal.title)}`);
      words.hidden = hint.hidden = false;
    }

    if (trouble !== null || reading === null) {
      if (lining || !guiding()) blank(ctx);
      arrow.style.opacity = ring.style.opacity = "0";
      dialog.dataset["stage"] = sensor === "running" ? "starting" : sensor;
      if (lining || trouble === null) return;
      // The way there comes first; why the phone is no help comes after it.
      put(words, sensor === "starting" ? trouble.title : `Look ${lowered(goal.where)}`);
      put(hintText, sensor === "starting" ? trouble.line : `${goal.lookFor} ${trouble.title}, so this picture is your guide.`);
      // Every word is in place now, so what is left over is the sky's.
      if (guiding()) paintStill(ctx, goal);
      if (t >= quietUntil) tell(`${words.textContent ?? ""}. ${hintText.textContent ?? ""}`);
      return;
    }

    const { view } = reading;
    const lens = defaultLens(w, h, camState === "on", { width: video.videoWidth, height: video.videoHeight });
    const off = offDeg(view, goal.direction);
    const was = stage;
    stage = stageAt(stage, off, trust);
    // While lining up, a drawn Moon beside the real one would only mislead.
    const wanted = lining || trust === "unsure" ? 0 : closenessFor(off);
    shownClose = calm.matches ? wanted : shownClose + (wanted - shownClose) * (1 - Math.exp(-dt / 180));
    if (Math.abs(wanted - shownClose) < 0.01) shownClose = wanted;
    // Stars shimmer and the ring settles between readings.
    if (shownClose > 0 && !calm.matches) wake();
    const paint = (room?: Room): void => {
      if (ctx === null) return;
      paintSky(ctx, {
        view, lens, moment: pictured(m), target: lining ? null : goal, trust, closeness: shownClose,
        found: !lining && stage === "found", red, overCamera: camState === "on",
      }, dpr(), t, calm.matches, memory, moonLook(), room);
    };
    if (lining) {
      paint();
      arrow.style.opacity = ring.style.opacity = "0";
      dialog.dataset["stage"] = "lining";
      return;
    }
    dialog.dataset["stage"] = stage;
    if (stage === "found" && was !== "found") {
      try {
        win.navigator.vibrate?.(30);
      } catch {
        // A phone that will not buzz still says "Look here".
      }
    }
    const live = moveWords(view, goal.direction, stage, trust, words.textContent ?? "");
    // With less motion there is one look a second, so a word is as steady as it
    // needs to be; waiting for a second look would leave it behind for good.
    put(words, shown(t, live, stage === "found" || was === "found" || calm.matches));
    low = stage === "far" && atTheGround(view, low);
    dialog.classList.toggle("low", low);
    put(hintText, stage === "found"
      ? trust === "lined-up" ? goal.lookFor
        : trust === "unsure" ? `${goal.title} should be somewhere near here. Look all around.`
        : `${goal.title} is near here. Look to each side too: a compass shows magnetic north.`
      : stage === "close" ? trust === "unsure" && declined ? `Your compass is unsure. ${goal.lookFor}` : goal.lookFor
        : low ? "Hold the phone up, like taking a picture."
          : trust === "unsure" ? "Follow the arrow. Your compass is unsure, so it may be off." : "Follow the arrow.");
    // Every word is in place now, so what is left over is the sky's.
    const room = roomLeft(w, h);
    paint({ ...room, keepOff: [...room.keepOff, ...placeArrow(m, view, lens, dt, room)] });
    const spoken = heard(t, words.textContent ?? "");
    if (t >= quietUntil) tell(spoken);
  }

  /** What the words and the buttons leave of the glass, for names and rings. */
  function roomLeft(w: number, h: number): Room {
    const rect = (e: Element): Rect => {
      const r = e.getBoundingClientRect();
      return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom };
    };
    const said = rect(top);
    if (wide.matches) {
      const blocks = [shut, notice, main].filter((e) => !e.hidden).map(rect);
      return { left: said.x1, right: w - rect(main).x0, top: 0, bottom: FOOT, keepOff: [said, { x0: 0, y0: h - FOOT, x1: w, y1: h }, ...blocks] };
    }
    // A name half in the veil would look half lit.
    const above = said.y1 - 6, below = rect(foot).y0 + 4;
    return { left: 0, right: 0, top: above, bottom: h - below, keepOff: [{ x0: 0, y0: 0, x1: w, y1: above }, { x0: 0, y0: below, x1: w, y1: h }] };
  }

  /** Big in the open middle while far; small and at the edge as the sky comes.
   * Gives back the box it fills, or nothing when it is not to be seen. */
  function placeArrow(m: SkyMoment, view: View, lens: Lens, dt: number, room: Room): readonly Rect[] {
    const w = lens.width, above = wide.matches ? 0 : top.getBoundingClientRect().bottom;
    const under = wide.matches ? row.getBoundingClientRect().top - 8 : foot.getBoundingClientRect().top;
    const side = room.left;
    const big = Math.max(SMALL, Math.min(w * 0.68, (under - above) * (wide.matches ? 0.7 : 0.86), side > 0 ? w - side * 2 : w, 340));
    const home = { x: w / 2, y: (above + under) / 2 };
    const pad = SMALL / 2 + 8;
    const edge = edgeArrow(thing!.direction, view, lens, { left: side + pad, right: side + pad, top: above + pad, bottom: lens.height - under + pad });
    let to: { readonly x: number; readonly y: number } = home;
    let close = 0;
    const at = project(thing!.direction, view, lens) ?? home;
    if (edge !== null && Math.hypot(at.x - edge.x, at.y - edge.y) >= SHORT) {
      to = edge;
      close = edge.angleDeg;
    } else {
      // The thing itself is in the picture, or nearly: stand just short of it,
      // never on it.
      close = Math.atan2(at.x - w / 2, lens.height / 2 - at.y) / RAD;
      to = { x: at.x - Math.sin(close * RAD) * SHORT, y: at.y + Math.cos(close * RAD) * SHORT };
    }
    // Nor on another light in the picture: after a line-up that one is right in
    // the middle. Along its own line, it still points the same way.
    const others = m.things.flatMap(({ target: o, direction }) => {
      const p = o.kind === "constellation" || sameTarget(o, thing!.target) ? null : project(direction, view, lens);
      return p === null ? [] : [{ ...p, r: SMALL / 2 + (o.kind === "moon" ? 26 : 16) }];
    });
    const along = (back: number): { readonly x: number; readonly y: number } =>
      ({ x: to.x - Math.sin(close * RAD) * back, y: to.y + Math.cos(close * RAD) * back });
    const clear = (back: number): boolean => {
      const p = along(back);
      return others.every((o) => Math.hypot(p.x - o.x, p.y - o.y) >= o.r) &&
        (back <= 0 || (p.x > side + pad && p.x < w - side - pad && p.y > above + pad && p.y < under - pad));
    };
    let best = Infinity;
    for (let back = 0; back <= 300; back += 6) {
      if (edge === null && back <= SHORT - SHORTEST && clear(-back)) { best = -back; break; }
      if (clear(back)) { best = back; break; }
    }
    // Where it went last time does, while that is nearly as good.
    if (best === Infinity || !clear(slideTo) || Math.abs(slideTo) - Math.abs(best) > 24) slideTo = best === Infinity ? 0 : best;
    slid = calm.matches ? slideTo : slid + (slideTo - slid) * (1 - Math.exp(-dt / 110));
    if (Math.abs(slid - slideTo) > 0.5 && shownClose > 0) wake();
    // No room anywhere, and the thing itself is on the glass: it needs no arrow.
    const crowded = best === Infinity && edge === null && shownClose > 0.4;
    to = along(slid);
    // Out of the way well before the picture is full.
    const k = Math.min(1, shownClose / 0.4), c = k * k * (3 - 2 * k);
    const far = wordDeg(words.textContent ?? "", view);
    const wanted = nearestTurn(angle, far + (nearestTurn(far, close) - far) * c);
    angle = calm.matches ? wanted : angle + (wanted - angle) * (1 - Math.exp(-dt / 90));
    if (Math.abs(wanted - angle) > 0.5) wake();
    const x = home.x + (to.x - home.x) * c, y = home.y + (to.y - home.y) * c;
    const size = big + (SMALL - big) * c;
    const there = stage === "found" || crowded;
    arrow.style.opacity = there ? "0" : "1";
    arrow.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${angle.toFixed(1)}deg) scale(${(size / 200).toFixed(3)})`;
    // Without a picture to hold it, the ring stands in the open middle.
    ring.style.opacity = stage === "found" && trust === "unsure" ? "1" : "0";
    ring.style.transform = `translate(${home.x}px,${home.y}px) scale(${(big / 200).toFixed(3)})`;
    if (there) return [];
    const s = Math.abs(Math.sin(angle * RAD)) * size / 200, q = Math.abs(Math.cos(angle * RAD)) * size / 200;
    const across = HALF[0] * q + HALF[1] * s + 4, down = HALF[0] * s + HALF[1] * q + 4;
    return [{ x0: x - across, y0: y - down, x1: x + across, y1: y + down }];
  }

  /* — once a second: the sky turns, and the place or the clock may change — */
  function tick(): void {
    if (!dialog.open || doc.visibilityState === "hidden") return;
    if (screen === "stop") return;
    if (screen === "joy" || screen === "later") return draw();
    const b = blocked(host.live(), known());
    if (b !== null) return toStop(b);
    if (screen === "list") return fillList();
    if (target === null) return draw();
    const fresh = sky.thing(target, host.at(), host.station());
    const gone = thingBlocked(fresh, moment());
    if (gone !== null) return toStop(gone);
    thing = fresh;
    draw();
  }

  /* — going out — */
  function halt(): void {
    win.clearInterval(clock);
    win.clearTimeout(glimmer);
    clock = 0;
    backdrop.stop();
    stopSensors();
    if (themeTag !== null && pageTheme !== null) themeTag.content = pageTheme;
    pageTheme = null;
  }
  function done(): void {
    const s = session;
    if (s === null) return;
    tell(""); // while there is still a voice to stop
    session = null;
    halt();
    s.onDone?.({ found: s.found, red });
  }
  function leave(): void {
    if (dialog.open) dialog.close();
    done();
  }
  // Escape and the back gesture close without leave(). The event comes late, so
  // it must not end a visit that has already begun again.
  dialog.addEventListener("close", () => {
    if (!dialog.open) done();
  });

  const hide = (): void => {
    if (!dialog.open) return;
    backdrop.stop();
    stopSensors();
    tell(""); // the list has words of its own to stop
    win.clearTimeout(glimmer); // a still picture twinkles for nobody
    if (!aiming()) return;
    show(over);
    paused = true;
    draw();
    tell("");
  };
  doc.addEventListener("visibilitychange", () => {
    if (doc.visibilityState === "hidden") hide();
    else if (dialog.open) {
      if (paused) tell("Paused. Tap Start again.");
      tick();
    }
  });
  win.addEventListener("pagehide", hide);
  win.addEventListener("resize", () => {
    if (dialog.open) draw();
  });

  return {
    open(options = {}) {
      if (dialog.open) return;
      done(); // an Escape whose event has not come yet
      session = { onDone: options.onDone, say: options.say, plain: options.plain === true, next: options.next ?? "", found: false };
      when = options.when ?? null;
      memory = newSkyMemory();
      dialog.showModal();
      if (themeTag !== null) {
        pageTheme = themeTag.content;
        themeTag.content = "#000000";
      }
      // "Not now" was said of the last visit, whose line-up is gone with it.
      paused = lost = wasLined = near = maybe = low = back = declined = camRefused = false;
      anchor = null;
      seenIt = news = "";
      screen = "list";
      setRed(options.red ?? false);
      fromLook = false;
      over = "find";
      if (options.target !== undefined && when !== null) startLater(options.target);
      else if (options.target !== undefined) find(options.target);
      else if (options.look === true) startLook();
      else toList();
      void sky.load().then(() => {
        if (dialog.open) tick();
      });
      clock = win.setInterval(tick, 1000);
    },
    close: leave,
  };
};
