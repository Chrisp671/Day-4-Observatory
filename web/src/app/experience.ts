/**
 * Begin tonight (DEC-073, SEAM-004): one full-screen walk through at most
 * three things that are really up, and then an invitation to stop looking at
 * the phone.
 *
 * This file knows elements and the order of the walk. It knows no astronomy
 * (every sky string arrives final from app/tonight.ts) and no sensors (they
 * live behind app/pointing.ts). The top half is pure and tested beside this
 * file; the bottom half is thin DOM, driven by scripts/tonight.mjs.
 *
 * Nothing here is stored or sent. The pictures are drawings and say so.
 */
import "../styles/experience.css";
import { chartProjection, starRadius } from "../ui/chart";
import { litPath } from "../ui/moon";
import { PLANET_COLORS, THEME, WALK_NIGHT, WALK_RED } from "../ui/theme";
import { chartLoader, type Chart, type ChartStar } from "./charts";
import { fmt12 } from "./clock12";
import { guide, startFinder } from "./pointing";
import type { Station } from "./location";
import { locate, stopAgain, tonightPlan } from "./tonight";
import type {
  FinderState, Guidance, Heading, MountExperience, SkyDirection, SkyTarget, TonightPlan, TonightStop,
} from "./tonight-contract";
import { VERSES, VERSE_VERSION, type Verse } from "./verse";

/* ————— the walk, as data ————— */

/** Each stop is two quiet screens: find it, then hear about it. */
export type Step =
  | { readonly kind: "threshold" }
  | { readonly kind: "find" | "story"; readonly stop: TonightStop; readonly n: number; readonly of: number }
  | { readonly kind: "closing" };

export function walk(plan: TonightPlan): readonly Step[] {
  if (plan.state === "none" || plan.stops.length === 0) return [{ kind: "threshold" }];
  const of = plan.stops.length;
  return [
    { kind: "threshold" },
    ...plan.stops.flatMap((stop, i): Step[] => [
      { kind: "find", stop, n: i + 1, of },
      { kind: "story", stop, n: i + 1, of },
    ]),
    { kind: "closing" },
  ];
}

/* ————— a walk that keeps up with the sky ————— */

/** What a plan was made from. Its words hold for this place and this while. */
export interface Basis {
  readonly at: number;
  /** The place itself; its directions and times are wrong for any other. */
  readonly where: string;
  /** What the place is called, and whether it is only a guess. */
  readonly called: string;
}

export const basisOf = (at: number, s: Station, place: string, guessed: boolean): Basis =>
  ({ at, where: `${s.lat}|${s.lon}|${s.tz ?? ""}`, called: `${guessed}|${place}` });

/** A direction drifts by about a degree in this long, and no more is asked of it. */
export const PLAN_KEEPS_MS = 5 * 60_000;

/** Whether the words on the screen may no longer be true. */
export function outOfDate(plan: Pick<TonightPlan, "state" | "viewAt">, made: Basis, now: Basis): boolean {
  return now.where !== made.where || now.called !== made.called ||
    Math.abs(now.at - made.at) >= PLAN_KEEPS_MS || (plan.state === "waiting" && now.at >= plan.viewAt);
}

/** Lower than this a thing is on its way out: the plan's own floor. */
export const STILL_UP_DEG = 10;

/** The same walk over a new plan. The viewer stays with the thing on the
 * screen while it is on offer, or while it is still well up in the same dark
 * sky; then `fresh`, the same thing made again for this moment, takes its place,
 * so nothing told of another hour or another night stays on the screen.
 * Otherwise the walk goes back to its door and says why. */
export function carryOn(old: readonly Step[], at: number, plan: TonightPlan, moved: boolean, fresh: TonightStop | null, floorDeg = STILL_UP_DEG):
  { readonly steps: readonly Step[]; readonly at: number; readonly why: string } {
  const steps = walk(plan);
  const was = old[at] as Step;
  if (was.kind === "threshold") return { steps, at: 0, why: "" };
  if (was.kind === "closing") {
    return steps.length > 1 ? { steps, at: steps.length - 1, why: "" } : { steps: [...steps, was], at: 1, why: "" };
  }
  const { target, title } = was.stop;
  const seek = (all: readonly Step[]): number =>
    all.findIndex((s) => s.kind === was.kind && s.stop.target.kind === target.kind && s.stop.target.name === target.name);
  const found = seek(steps);
  if (found >= 0) return { steps, at: found, why: "" };
  if (!moved && plan.state === "dark" && fresh !== null && fresh.direction.altitudeDeg >= floorDeg) {
    const stops = [...plan.stops];
    stops.splice(Math.min(was.n - 1, stops.length), 1, fresh);
    const with_ = walk({ ...plan, stops });
    return { steps: with_, at: seek(with_), why: "" };
  }
  return {
    steps,
    at: 0,
    why: moved ? "Your place has changed, so here is the sky there."
      : `Time has passed, and ${title.replace(/^The /, "the ")} can no longer be seen well. Here is the sky as it is now.`,
  };
}

/** Why the finder is not on offer, or "" when it is. It points at the sky as
 * it is now, so it needs the present and the dark, and a place to stand. */
export function finderBar(plan: TonightPlan, live: boolean, known = true): string {
  if (!known) return "Set your location first, and your phone can help you find it.";
  if (!live) return "The phone finder works when the page is showing the time right now.";
  if (plan.state !== "dark") return "Once it is dark, your phone can help you find it.";
  return "";
}

/** Which moment the words describe, when it is not simply "now". */
export function whenLine(plan: TonightPlan, live: boolean): string {
  if (!live) return `For ${fmt12(plan.viewAt)} on the date set on the page, not for right now.`;
  return plan.state === "waiting" ? `Where to look at ${fmt12(plan.viewAt)}` : "";
}

/** Some devices do not even give a time zone to guess from. */
export const placeKnown = (place: string, guessed: boolean): boolean => !guessed || place !== "";

export function placeLine(place: string, guessed: boolean): string {
  if (!placeKnown(place, guessed)) return "We do not know where you are yet. This is only an example sky.";
  return guessed
    ? `We are guessing you are near ${place}, from the time zone on this device.`
    // Far from any city the page's name for a place is a distance from one.
    : /^\d/.test(place) ? `The sky ${place}` : `The sky over ${place}`;
}

/** The last words. They must be true of the moment the plan describes. */
export function closingWords(plan: TonightPlan, live: boolean): { readonly title: string; readonly line: string } {
  const line = "Your eyes need about twenty minutes to get used to the dark. Wait a while, and you will see more stars.";
  if (!live) return { title: "When that night comes, put the phone down and look up.", line };
  if (plan.state === "waiting") return { title: "When it is dark, put the phone down and look up.", line };
  return { title: "Now put the phone down and look up.", line };
}

/** "Lift up your eyes on high and see": the verse the walk always ends on. */
export const CLOSING_VERSE = VERSES.find((v) => v.reference === "Isaiah 40:26") as Verse;

const verseAloud = (v: Verse): string[] => [v.text, `${v.reference}. English Standard Version.`];

/** Said when every voice on offer would send the words away to be spoken. */
export const NO_VOICE = "This device has no voice of its own, so nothing can be read aloud. Your words are not sent away to be spoken.";

/**
 * An English voice that lives on the device, or null. Some browsers offer
 * voices that send the text to a server; the walk's words can name the viewer's
 * place, and SEAM-004 promises that a place is never sent.
 */
export function deviceVoice<V extends Pick<SpeechSynthesisVoice, "lang" | "localService" | "default">>(voices: readonly V[]): V | null {
  const own = voices.filter((v) => v.localService === true && /^en\b/i.test(v.lang.replace("_", "-")));
  const us = own.filter((v) => /^en-US/i.test(v.lang.replace("_", "-")));
  return us.find((v) => v.default) ?? us[0] ?? own.find((v) => v.default) ?? own[0] ?? null;
}

/** What "Read aloud" says for a step: the words on the screen, in order, in
 * short pieces (some browsers drop an utterance that runs past 15 seconds). */
export function spoken(step: Step, plan: TonightPlan, live: boolean, place: string, guessed: boolean): readonly string[] {
  const all = ((): string[] => {
    switch (step.kind) {
      case "threshold":
        return [
          placeKnown(place, guessed) ? "" : placeLine(place, guessed),
          plan.headline, plan.line, live ? "" : whenLine(plan, live),
          placeKnown(place, guessed) ? placeLine(place, guessed) : "", plan.sign.title, plan.sign.line,
        ];
      case "find":
        return [step.stop.title, whenLine(plan, live), step.stop.where, step.stop.until, step.stop.lookFor];
      case "story":
        return [step.stop.title, step.stop.story, ...verseAloud(step.stop.verse)];
      case "closing": {
        const c = closingWords(plan, live);
        return [c.title, c.line, ...verseAloud(CLOSING_VERSE)];
      }
    }
  })();
  return all.flatMap((s) => s.split(/(?<=[.!?])\s+/)).filter((s) => s !== "");
}

/* ————— the finder's words ————— */

/** Clockwise degrees from straight up for an arrow that says which way to move
 * the phone: right is 90, down is 180. */
export function arrowDeg(g: Pick<Guidance, "turnDeg" | "raiseDeg">): number {
  return (Math.atan2(g.turnDeg, g.raiseDeg) * 180) / Math.PI;
}

/** The angle equal to `next` that is nearest `prev`, so an arrow crossing
 * straight down turns a little instead of spinning all the way round. */
export function nearestTurn(prev: number, next: number): number {
  return prev + ((((next - prev) % 360) + 540) % 360) - 180;
}

/** Lets a value change only once the new one has held for `holdMs`, and never
 * sooner than `gapMs` after the last change. Hands shake; words should not. */
export function steady<T>(key: (v: T) => string, holdMs: number, gapMs = 0): (now: number, v: T) => T {
  let shown: { v: T; at: number } | null = null;
  let rival = "";
  let rivalAt = 0;
  return (now, v) => {
    const k = key(v);
    if (shown === null) {
      shown = { v, at: now };
    } else if (k === key(shown.v)) {
      shown.v = v;
      rival = "";
    } else {
      if (k !== rival) {
        rival = k;
        rivalAt = now;
      }
      if (now - rivalAt >= holdMs && now - shown.at >= gapMs) {
        shown = { v, at: now };
        rival = "";
      }
    }
    return shown.v;
  };
}

/** What to say while the compass is not guiding; null once it is. */
export function finderTrouble(state: FinderState): { readonly title: string; readonly line: string } | null {
  switch (state) {
    case "running":
      return null;
    case "starting":
      return { title: "Starting the finder", line: "If your phone asks to use motion, choose Allow. Hold it flat for a moment, then raise it to the sky." };
    case "denied":
      return { title: "Motion was not allowed", line: "That is all right. These words will get you there." };
    case "unsupported":
      return { title: "No compass here", line: "This device or browser has no compass we can use. These words will get you there." };
    case "silent":
      return { title: "The compass is quiet", line: "Hold the phone flat for a moment, then raise it. If nothing changes, these words will get you there." };
  }
}

/** The honest line under the arrow. */
export function compassLine(h: Pick<Heading, "accuracyDeg" | "trueNorth">): string {
  const off = h.accuracyDeg !== null && h.accuracyDeg >= 10
    ? `Your phone says its compass may be off by about ${Math.round(h.accuracyDeg)} degrees right now.`
    : "Phone compasses can be off.";
  const north = h.trueNorth ? "" : " This one may be using magnetic north, which is not quite true north.";
  return `${off}${north} Search the sky all around where it points.`;
}

/* ————— the drawings ————— */

/** The one light of red mode. Everything drawn or written is this or darker. */
export const RED_LIGHT = WALK_RED.text;

const alpha = (hex: string, a: number): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};

/** The target's own light: where the sky gives it a colour, that one. */
export function targetLight(target: SkyTarget, red: boolean): string {
  if (red) return RED_LIGHT;
  if (target.kind === "moon") return THEME.moonlight;
  if (target.kind === "planet") return PLANET_COLORS[target.name] ?? THEME.inkHi;
  return THEME.inkHi;
}

function halo(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, light: string, strength: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, alpha(light, strength));
  g.addColorStop(0.25, alpha(light, strength * 0.42));
  g.addColorStop(0.6, alpha(light, strength * 0.1));
  g.addColorStop(1, alpha(light, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** How bright the unlit part of the Moon is drawn, beside the lit part's 1. */
const DARK_SIDE = 0.22;

/** Broad, soft maria: [x, y, r] in moon radii. A likeness, not a map. */
const MARIA = [
  [-0.34, -0.36, 0.34], [0.2, -0.3, 0.24], [0.42, -0.04, 0.26], [-0.56, 0.06, 0.34], [-0.2, 0.34, 0.24], [0.66, -0.28, 0.13],
] as const;

/** The Moon with its true lit part (ui/moon.ts has the angles), and the rest
 * faintly there, as earthshine shows it. Without a phase, the whole face. */
export function drawMoon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, light: string, phase?: TonightStop["moon"]): void {
  const lit = phase?.illuminatedFraction ?? 1;
  halo(ctx, x, y, r * 3.1, light, 0.12 + 0.22 * lit);
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "#000";
  ctx.fillRect(-r, -r, r * 2, r * 2);
  const face = (): void => {
    const g = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.1, 0, 0, r);
    g.addColorStop(0, alpha(light, 1));
    g.addColorStop(0.75, alpha(light, 0.88));
    g.addColorStop(1, alpha(light, 0.62));
    ctx.fillStyle = g;
    ctx.fillRect(-r, -r, r * 2, r * 2);
  };
  if (phase !== undefined) {
    // Even to its edge, so that the eye completes the circle.
    ctx.fillStyle = alpha(light, DARK_SIDE);
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.rotate(phase.brightLimbRad);
    litPath(ctx, r, lit);
    ctx.rotate(-phase.brightLimbRad);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "#000";
    ctx.fillRect(-r, -r, r * 2, r * 2);
    face();
    ctx.restore();
  } else {
    face();
  }
  for (const [mx, my, mr] of MARIA) {
    const cx = mx * r, cy = my * r, cr = mr * r * 1.45;
    const m = ctx.createRadialGradient(cx, cy, 0, cx, cy, cr);
    m.addColorStop(0, "rgba(0,0,0,.27)");
    m.addColorStop(0.5, "rgba(0,0,0,.15)");
    m.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = m;
    ctx.fillRect(cx - cr, cy - cr, cr * 2, cr * 2);
  }
  ctx.restore();
}

/** To the bare eye a planet is a point, so that is what is drawn: no rings. */
function drawPlanet(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, light: string): void {
  halo(ctx, x, y, r, light, 0.42);
  halo(ctx, x, y, r * 0.34, light, 1);
  // A hot middle that melts into its colour: a light, not a coin.
  const c = Math.max(3.5, r * 0.085);
  const g = ctx.createRadialGradient(x, y, 0, x, y, c);
  g.addColorStop(0, light === RED_LIGHT ? WALK_RED.moon : THEME.moonlight);
  g.addColorStop(0.45, light === RED_LIGHT ? WALK_RED.moon : THEME.moonlight);
  g.addColorStop(1, alpha(light, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - c, y - c, c * 2, c * 2);
}

export interface Figure {
  readonly stars: readonly ChartStar[];
  readonly lines: Chart["lines"];
  /** The one star the stop is about, circled in the drawing; else "". */
  readonly circled: string;
}

/** The Dipper's seven stars in the Great Bear's chart, by place because the
 * chart names only three: the handle from its tip, then round the bowl. */
const DIPPER = [[206.9, 49.3], [201, 54.9], [193.5, 56], [183.9, 57], [178.5, 53.7], [165.5, 56.4], [165.9, 61.8], [183.9, 57]] as const;
/** Where people's name for a star is not the chart's. */
const CHART_NAME: Readonly<Record<string, string>> = { "Alpha Centauri": "Rigil Kentaurus" };
/** Stops named for one star of the constellation they stand in. */
const ONE_STAR = new Set([
  "Sirius", "Vega", "Altair", "Arcturus", "Capella", "Alpha Centauri", "Canopus", "Fomalhaut", "Achernar",
]);

/** The stars a stop is about, and the lines people draw through them: what is
 * drawn must be the thing named above it. The Pleiades share the chart of
 * Taurus but are only the huddle around Alcyone, with no lines at all. */
export function figureFor(title: string, chart: Chart): Figure {
  if (title === "The Big Dipper") {
    const seven = DIPPER.map(([ra, dec]) => chart.stars.find((s) => Math.hypot(s.raDeg - ra, s.decDeg - dec) < 0.3));
    if (seven.every((s) => s !== undefined)) {
      return { stars: seven.slice(0, 7), lines: [seven.map((s) => [s.raDeg, s.decDeg] as const)], circled: "" };
    }
  }
  if (title === "The Pleiades") {
    const hub = chart.stars.find((s) => s.name === "Alcyone");
    return {
      stars: hub === undefined ? []
        : chart.stars.filter((s) => Math.hypot(s.raDeg - hub.raDeg, s.decDeg - hub.decDeg) < 1),
      lines: [],
      circled: "",
    };
  }
  const joints = chart.lines.flat();
  const stars = chart.stars.filter((s) =>
    joints.some(([ra, dec]) => Math.hypot(((ra - s.raDeg + 540) % 360) - 180, dec - s.decDeg) < 0.3));
  return { stars, lines: chart.lines, circled: ONE_STAR.has(title) ? CHART_NAME[title] ?? title : "" };
}

/** The line under each picture. It never lets a drawing pass for the sky. */
export function captionFor(stop: Pick<TonightStop, "target" | "title" | "moon">): string {
  if (stop.target.kind === "moon") {
    return stop.moon === undefined ? "A drawing. The real Moon may show only part of its face."
      : "A drawing, with the Moon’s true shape for this hour.";
  }
  if (stop.target.kind === "planet") return "A drawing, not a live view.";
  return ONE_STAR.has(stop.title) ? `A drawing. ${stop.title} is circled.` : "A drawing. In the sky it may be tilted.";
}

/** The real figure from the chart files, fitted to the space; north is up. */
function drawFigure(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, title: string, chart: Chart, light: string, alone: boolean): void {
  const proj = chartProjection(chart, 200, 0);
  const figure = figureFor(title, chart);
  const lines = figure.lines.map((l) => l.map(([ra, dec]) => proj.project(ra, dec)));
  const stars = figure.stars.map((s) => ({ ...proj.project(s.raDeg, s.decDeg), mag: s.mag, circled: s.name !== "" && s.name === figure.circled }));
  const pts = [...lines.flat(), ...stars];
  if (pts.length === 0) return;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min((r * 2.5) / Math.max(0.1, x1 - x0), (r * 1.7) / Math.max(0.1, y1 - y0));
  const at = (p: { readonly x: number; readonly y: number }): [number, number] =>
    [x + (p.x - (x0 + x1) / 2) * k, y + (p.y - (y0 + y1) / 2) * k];
  halo(ctx, x, y, r * 1.5, light, 0.1);
  ctx.strokeStyle = alpha(light, 0.34);
  ctx.lineWidth = 1;
  for (const l of lines) {
    ctx.beginPath();
    for (const p of l) ctx.lineTo(...at(p));
    ctx.stroke();
  }
  // Only the stars the figure is made of, so it reads as a few points of light.
  for (const s of stars) {
    const [sx, sy] = at(s);
    const sr = starRadius(s.mag) * Math.min(1, r / 70);
    halo(ctx, sx, sy, sr * 5, light, 0.4);
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
    // The caption explains the circle, and only a picture on its own has that caption.
    if (!s.circled || !alone) continue;
    ctx.strokeStyle = light === RED_LIGHT ? light : THEME.sunlight;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, sr + 9, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** The page's own night: a seeded scatter of stars over a dark ridge, wider
 * than the screen so that each step can turn it a little. Scenery only. The
 * last screen has `many`: the stars that come out for whoever waits. */
function drawNight(ctx: CanvasRenderingContext2D, w: number, h: number, red: boolean, many: boolean): void {
  let seed = 73;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  if (red) {
    sky.addColorStop(0, WALK_RED.high);
    sky.addColorStop(0.8, WALK_RED.mid);
    sky.addColorStop(1, WALK_RED.low);
  } else {
    sky.addColorStop(0, WALK_NIGHT.high);
    sky.addColorStop(0.55, WALK_NIGHT.mid);
    sky.addColorStop(0.86, THEME.shadow);
    sky.addColorStop(1, THEME.night);
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const count = Math.round((w * h) / (many ? 700 : 1900));
  for (let i = 0; i < count; i++) {
    const x = rnd() * w, y = Math.pow(rnd(), 1.25) * h * 0.9, p = Math.pow(rnd(), 5);
    // Bright only where nothing is written: behind words a star reads as a full stop.
    const m = y > 58 && y < h * (many ? 0.2 : 0.36) ? p : p * 0.12;
    ctx.fillStyle = alpha(red ? RED_LIGHT : THEME.inkHi, Math.min(1, (0.2 + m * 0.9) * Math.pow(1 - y / h, 0.8) + 0.03));
    ctx.beginPath();
    ctx.arc(x, y, 0.5 + m * (many ? 1.3 : 1.05), 0, Math.PI * 2);
    ctx.fill();
  }
  // The ridge you are standing behind, and a few firs along it.
  const ridge = (x: number): number =>
    h - 74 - 15 * Math.sin(x / 190 + 0.6) - 8 * Math.sin(x / 71 + 2) - 3 * Math.sin(x / 23);
  ctx.fillStyle = red ? WALK_RED.hill : WALK_NIGHT.hill;
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 4) ctx.lineTo(x, ridge(x));
  ctx.lineTo(w, h);
  ctx.fill();
  for (let x = 10; x < w; x += 8 + rnd() * 74) {
    const t = 9 + rnd() * 19, y = ridge(x) + 3;
    ctx.beginPath();
    ctx.moveTo(x, y - t);
    ctx.lineTo(x + t * 0.24, y);
    ctx.lineTo(x - t * 0.24, y);
    ctx.fill();
  }
}

/* ————— the screen ————— */

export const mountExperience: MountExperience = (doc, host) => {
  const win = doc.defaultView as Window & typeof globalThis;
  const charts = chartLoader();

  function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ""): HTMLElementTagNameMap[K] {
    const e = doc.createElement(tag);
    if (cls !== "") e.className = cls;
    if (text !== "") e.textContent = text;
    return e;
  }
  function button(id: string, cls: string, label: string, act: () => void): HTMLButtonElement {
    const b = el("button", cls, label);
    b.type = "button";
    b.id = id;
    b.addEventListener("click", act);
    return b;
  }

  const dialog = el("dialog", "exp");
  dialog.id = "experience";
  dialog.setAttribute("aria-label", "Begin tonight");
  const night = el("canvas", "exp-night");
  const glow = el("canvas", "exp-glow");
  night.setAttribute("aria-hidden", "true");
  glow.setAttribute("aria-hidden", "true");
  const bar = el("div", "exp-bar");
  const stage = el("div", "exp-stage");
  const nav = el("div", "exp-nav");
  // One polite voice, always in the tree: a live region made on demand is not heard.
  const status = el("p", "exp-status");
  status.setAttribute("role", "status");
  const aloud = button("exp-aloud", "exp-toggle", "Read aloud", () => setAloud(!reading && dropVoiceWait === null));
  const redder = button("exp-red", "exp-toggle", "Red light", () => setRed(!red));
  const shut = button("exp-close", "exp-shut", "Close", () => leave());
  bar.append(aloud, redder, shut);
  // On a small screen the verse can lie below the fold, and nobody should have
  // to guess that a page scrolls.
  const more = button("exp-more", "exp-quiet exp-more", "More below", () => {
    stage.scrollBy({ top: stage.clientHeight * 0.75, behavior: calm() ? "auto" : "smooth" });
  });
  const calm = (): boolean => win.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Each picture has a frame that clips it: the wide night so that nothing can
  // scroll the words sideways, the drawing so that it never slides behind the bar.
  const sky = el("div", "exp-sky");
  sky.append(night);
  const art = el("div", "exp-art");
  art.append(glow);
  dialog.append(sky, art, bar, stage, more, nav, status);
  doc.body.append(dialog);

  const synth = "speechSynthesis" in win && "SpeechSynthesisUtterance" in win ? win.speechSynthesis : null;
  aloud.hidden = synth === null;
  const themeTag = doc.querySelector<HTMLMetaElement>('meta[name="theme-color"]');

  let plan!: TonightPlan;
  let made!: Basis;
  let steps: readonly Step[] = [];
  let at = 0;
  /** Why the walk is back at its door, when the viewer did not bring it there. */
  let why = "";
  let watch = 0;
  let red = false;
  let reading = false;
  let stopFinder: (() => void) | null = null;
  /** Hands the open finder its stop in fresh words. */
  let refind: ((stop: TonightStop) => void) | null = null;
  let slot: HTMLElement | null = null;
  let painting = 0;
  let starry = false;
  let pageTheme: string | null = null;
  const step = (): Step => steps[at] as Step;

  /* — voice — */
  let voicesAwaited = false;
  /** Gives up waiting for the device to list its voices: closing, hiding or a
   * second tap must not be answered by speech that arrives late. */
  let dropVoiceWait: (() => void) | null = null;
  function say(words: readonly string[]): void {
    if (synth === null) return;
    synth.cancel();
    if (!reading) return;
    const voice = deviceVoice(synth.getVoices());
    if (voice === null) return;
    for (const w of words) {
      const u = new win.SpeechSynthesisUtterance(w);
      u.voice = voice;
      u.lang = "en-US";
      u.rate = 0.92;
      synth.speak(u);
    }
  }
  const known = (): boolean => placeKnown(host.placeName(), host.guessed());
  const sayStep = (): void => say([...(why === "" ? [] : [why]), ...spoken(step(), plan, host.live(), host.placeName(), host.guessed())]);
  function nameAloud(hasVoice: boolean): void {
    aloud.textContent = hasVoice ? "Read aloud" : "No voice here";
    if (hasVoice) aloud.removeAttribute("aria-label");
    else aloud.setAttribute("aria-label", NO_VOICE);
    aloud.title = hasVoice ? "" : NO_VOICE;
  }

  function setAloud(on: boolean): void {
    // Whatever was asked before, this asking replaces it.
    dropVoiceWait?.();
    if (on && synth !== null && deviceVoice(synth.getVoices()) === null) {
      // Chrome fills its list after the first asking, and says when it has.
      if (synth.getVoices().length === 0 && !voicesAwaited) {
        const again = (): void => {
          dropVoiceWait?.();
          voicesAwaited = true;
          setAloud(true);
        };
        const late = win.setTimeout(again, 1500);
        synth.addEventListener("voiceschanged", again);
        dropVoiceWait = () => {
          synth.removeEventListener("voiceschanged", again);
          win.clearTimeout(late);
          dropVoiceWait = null;
        };
        // Asked for, so the switch says on; a second tap turns it off again.
        aloud.setAttribute("aria-pressed", "true");
        return;
      }
      nameAloud(false);
      status.textContent = NO_VOICE;
      on = false;
    } else if (on) {
      // It may have been told there was none, before the device had listed it.
      nameAloud(true);
      if (status.textContent === NO_VOICE) status.textContent = "";
    }
    reading = on;
    aloud.setAttribute("aria-pressed", String(on));
    if (!on) synth?.cancel();
    else if (stopFinder === null) sayStep();
    else say([status.textContent ?? ""]);
  }

  /* — light — */
  function setRed(on: boolean): void {
    red = on;
    redder.setAttribute("aria-pressed", String(on));
    dialog.classList.toggle("red", on);
    paint();
  }

  function sized(c: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null {
    const dpr = Math.min(2, win.devicePixelRatio || 1);
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    c.style.width = `${w}px`;
    c.style.height = `${h}px`;
    const ctx = c.getContext("2d");
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function paint(): void {
    if (!dialog.open) return;
    const w = Math.round(dialog.clientWidth * 1.3), h = dialog.clientHeight;
    const ctx = sized(night, w, h);
    starry = step().kind === "closing";
    if (ctx !== null) drawNight(ctx, w, h, red, starry);
    void paintGlow();
  }

  /** Drawn at once with what is in hand, then again when the charts arrive. */
  async function paintGlow(): Promise<void> {
    const mine = ++painting;
    const s = step();
    const stops = s.kind === "threshold" ? plan.stops : s.kind === "closing" ? [] : [s.stop];
    const targets = stops.map((t) => t.target);
    drawStops(stops, []);
    if (!targets.some((t) => t.kind === "constellation")) return;
    const figures = await Promise.all(targets.map((t) => (t.kind === "constellation" ? charts.load(t.name) : null)));
    // A slow chart must not paint over the step that came after it.
    if (mine === painting && dialog.open) drawStops(stops, figures);
  }

  function drawStops(stops: readonly TonightStop[], figures: readonly (Chart | null)[]): void {
    const targets = stops.map((t) => t.target);
    const ctx = sized(glow, art.clientWidth, art.clientHeight);
    slide();
    if (ctx === null || slot === null || targets.length === 0) return;
    const box = slot.getBoundingClientRect(), base = art.getBoundingClientRect();
    const y = box.top - base.top + stage.scrollTop + box.height / 2;
    const left = box.left - base.left;
    const n = targets.length;
    // Tonight's lights stand together at the door; after that, one at a time.
    const r = n === 1 ? Math.min(box.height * 0.5, box.width * 0.36) : Math.min(box.height * 0.4, box.width / (n * 2.7));
    targets.forEach((t, i) => {
      const x = left + (box.width * (i + 0.5)) / n;
      const ty = n === 1 ? y : y + box.height * (i % 2 === 1 ? -0.12 : 0.08);
      const light = targetLight(t, red);
      const chart = figures[i] ?? null;
      if (t.kind === "moon") drawMoon(ctx, x, ty, r * 0.6, light, stops[i]!.moon);
      else if (t.kind === "planet") drawPlanet(ctx, x, ty, r * 1.5, light);
      else if (chart !== null) drawFigure(ctx, x, ty, t.name === "Pleiades" ? r * 0.6 : r, stops[i]!.title, chart, light, n === 1);
    });
  }
  /** The drawing lies behind the stage and scrolls with its words. */
  function slide(): void {
    glow.style.transform = `translateY(${-stage.scrollTop}px)`;
    const under = stage.scrollHeight - stage.clientHeight - stage.scrollTop > 16;
    if (!under && doc.activeElement === more) doc.getElementById("exp-next")?.focus();
    more.hidden = !under;
    stage.classList.toggle("fades", under);
  }

  /* — screens — */
  function heading(cls: string, text: string): HTMLHeadingElement {
    const h = el("h2", cls, text);
    h.id = "exp-title";
    h.tabIndex = -1;
    return h;
  }
  function picture(caption: string): HTMLElement {
    const f = el("div", "exp-picture");
    slot = el("div", "exp-slot");
    f.append(slot, el("p", "exp-caption", caption));
    return f;
  }
  function verseBlock(v: Verse): HTMLElement {
    const b = el("blockquote", "exp-verse");
    b.append(el("p", "", v.text), el("cite", "", `${v.reference} · ${VERSE_VERSION}`));
    return b;
  }
  const maybe = (cls: string, text: string): HTMLElement[] => (text === "" ? [] : [el("p", cls, text)]);

  /** Make `old` say what `fresh` says and touch nothing else, so that focus,
   * scroll and a screen reader's place survive. Returns whether it changed. */
  function morph(old: Element, fresh: Element): boolean {
    if (old.isEqualNode(fresh)) return false;
    const alike = old.tagName === fresh.tagName && old.className === fresh.className && old.id === fresh.id;
    if (alike && old.tagName !== "BUTTON" && old.childElementCount === fresh.childElementCount) {
      if (old.childElementCount === 0) old.textContent = fresh.textContent;
      else [...old.children].forEach((c, i) => morph(c, fresh.children[i] as Element));
      return true;
    }
    const held = old.contains(doc.activeElement) ? doc.activeElement?.id ?? "" : null;
    old.replaceWith(fresh);
    if (held !== null) (doc.getElementById(held) ?? doc.getElementById("exp-title"))?.focus({ preventScroll: true });
    return true;
  }

  /** `inPlace`: the same screen in fresh words. Returns whether any changed. */
  function show(cls: string, content: readonly HTMLElement[], buttons: readonly HTMLElement[], inPlace = false): boolean {
    const words = el("div", "exp-words");
    const pic = content.find((c) => c.classList.contains("exp-picture"));
    words.append(...content.filter((c) => c !== pic));
    const next = el("div", stage.className);
    next.append(...(pic === undefined ? [words] : [pic, words]));
    let changed = true;
    if (inPlace && next.childElementCount === stage.childElementCount) {
      const onward = el("div", nav.className);
      onward.append(...buttons);
      const parts = [...next.children].map((c, i) => morph(stage.children[i] as Element, c));
      changed = [...parts, morph(nav, onward)].some((c) => c);
    } else {
      const held = stage.contains(doc.activeElement) || nav.contains(doc.activeElement) ? doc.activeElement?.id ?? "" : null;
      stage.className = `exp-stage ${cls}`;
      stage.replaceChildren(...next.children);
      nav.replaceChildren(...buttons);
      stage.scrollTop = 0;
      if (inPlace && held !== null) (doc.getElementById(held) ?? doc.getElementById("exp-title"))?.focus({ preventScroll: true });
    }
    slot = stage.querySelector(".exp-slot");
    slide();
    return changed;
  }

  /** The screen for the step in hand; true when any of it is new to the eye. */
  function draw(inPlace: boolean): boolean {
    const s = step();
    const live = host.live();
    const next = (label = "Next"): HTMLElement => button("exp-next", "exp-go", label, () => go(1));
    const back = (): HTMLElement => button("exp-back", "exp-quiet", "Back", () => go(-1));
    const close = (): HTMLElement => button("exp-next", "exp-go", "Close", () => leave());
    if (s.kind === "threshold") {
      const going = steps.length > 1;
      const sure = known();
      const place = el("div", sure ? "exp-place" : "exp-place unknown");
      const where = placeLine(host.placeName(), host.guessed());
      place.append(sure ? el("p", "", where) : heading("", where));
      if (host.guessed()) {
        place.append(button("exp-location", sure ? "exp-quiet" : "exp-go", "Set my location", () => {
          leave();
          host.chooseLocation();
        }));
      }
      const sign = el("div", "exp-sign");
      sign.append(el("h3", "", plan.sign.title), el("p", "", plan.sign.line));
      const begin = going ? next("Begin") : close();
      // One gold button at a time: with no place at all, that is the place's.
      if (!sure) begin.className = "exp-quiet";
      return show("exp-threshold", [
        ...(going ? [picture("A drawing, not a live view.")] : []),
        ...maybe("exp-note exp-why", why),
        ...(sure ? [heading("exp-headline", plan.headline)] : [place, el("p", "exp-headline", plan.headline)]),
        el("p", "exp-line", plan.line),
        ...(live ? [] : [el("p", "exp-note", whenLine(plan, live))]),
        ...(going ? [] : [el("p", "exp-note", "Come back another time. The sky will be here.")]),
        ...(going && live && plan.state === "waiting"
          ? [el("p", "exp-note", "You can look through it now, and go out when it is dark.")] : []),
        ...(sure ? [place] : []),
        sign,
      ], [begin], inPlace);
    }
    if (s.kind === "find") {
      const bar = finderBar(plan, live, known());
      return show("exp-find", [
        picture(captionFor(s.stop)),
        el("p", "exp-count", `${s.n} of ${s.of}`),
        heading("exp-name", s.stop.title),
        ...maybe("exp-when", whenLine(plan, live)),
        el("p", "exp-where", s.stop.where),
        ...maybe("exp-until", s.stop.until),
        el("p", "exp-look", s.stop.lookFor),
        bar === ""
          ? button("exp-help", "exp-quiet exp-help", "Help me find it", () => openFinder())
          : el("p", "exp-note", bar),
      ], [back(), next()], inPlace);
    }
    if (s.kind === "story") {
      return show("exp-story", [
        picture(captionFor(s.stop)),
        el("p", "exp-count", `${s.n} of ${s.of}`),
        heading("exp-name", s.stop.title),
        el("p", "exp-tale", s.stop.story),
        verseBlock(s.stop.verse),
      ], [back(), next()], inPlace);
    }
    const c = closingWords(plan, live);
    return show("exp-closing", [heading("exp-headline", c.title), el("p", "exp-line", c.line), verseBlock(CLOSING_VERSE)], [back(), close()], inPlace);
  }

  /** Every arrival is the same: sensors off, draw, focus, then speak. */
  function render(): void {
    haltFinder();
    status.textContent = "";
    draw(false);
    if ((step().kind === "closing") !== starry) paint();
    turnNight();
    void paintGlow();
    doc.getElementById("exp-title")?.focus({ preventScroll: true });
    sayStep();
  }

  /** Each step turns the night a little, the way a head turns. */
  function turnNight(): void {
    night.style.transform = `translateX(${-(at / Math.max(1, steps.length - 1)) * 22}%)`;
  }

  function go(by: number): void {
    why = "";
    haltFinder();
    // The walk is brought up to date first, and the step is taken in that one.
    if (!stale() || !replan().back) at = Math.max(0, Math.min(steps.length - 1, at + by));
    render();
  }

  /* — keeping up with the sky — */
  const basis = (): Basis => basisOf(host.at(), host.station(), host.placeName(), host.guessed());
  const stale = (): boolean => outOfDate(plan, made, basis());

  /** The walk over the sky as it is now, with the viewer where they were if
   * that still makes sense. `moved` when the place is another one. */
  function replan(floorDeg = STILL_UP_DEG): { moved: boolean; back: boolean } {
    const now = basis();
    const moved = now.where !== made.where;
    const s = step();
    plan = tonightPlan(host.at(), host.station());
    made = now;
    const fresh = s.kind === "find" || s.kind === "story" ? stopAgain(s.stop, host.at(), host.station()) : null;
    const next = carryOn(steps, at, plan, moved, fresh, floorDeg);
    steps = next.steps;
    at = next.at;
    if (next.why !== "") why = next.why;
    return { moved, back: next.why !== "" };
  }

  /** Nobody asked for this one, so it is quiet: words that are still true are
   * not touched, and focus, scroll and voice stay where they are. */
  function keepUp(): void {
    if (!dialog.open || doc.visibilityState === "hidden" || !stale()) return;
    const finding = refind;
    // A hand may follow the arrow until the thing itself is down. By then the
    // finder has said so, and what comes next is the viewer's to choose.
    if (stage.dataset["finder"] === "down" && basis().where === made.where) return;
    const { moved, back } = replan(finding === null ? STILL_UP_DEG : 0);
    const s = step();
    if (back || (finding !== null && finderBar(plan, host.live(), known()) !== "")) {
      render();
      return;
    }
    if (finding !== null && s.kind === "find") {
      finding(s.stop);
      return;
    }
    const changed = draw(true);
    turnNight();
    void paintGlow();
    if (!changed) return;
    if (moved) status.textContent = placeLine(host.placeName(), host.guessed());
    // A voice in the middle of the old words starts on the new ones.
    if (reading && synth?.speaking === true) sayStep();
  }

  /* — the finder — */
  function haltFinder(): void {
    stopFinder?.();
    stopFinder = null;
    refind = null;
  }

  function openFinder(): void {
    // The sky may have moved on while this screen stood open.
    const back = stale() && replan().back;
    const s = step();
    if (back || s.kind !== "find" || finderBar(plan, host.live(), known()) !== "") {
      render();
      return;
    }
    let stop = s.stop;
    haltFinder();
    synth?.cancel();
    slot = null;
    void paintGlow();
    const NS = "http://www.w3.org/2000/svg";
    const svg = doc.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "-100 -100 200 200");
    svg.setAttribute("aria-hidden", "true");
    const shape = (tag: "circle" | "path", cls: string, name: string, value: string): SVGElement => {
      const e = doc.createElementNS(NS, tag);
      e.setAttribute("class", cls);
      e.setAttribute(name, value);
      return svg.appendChild(e);
    };
    shape("circle", "track", "r", "92");
    const arrow = shape("path", "arrow", "d", "M0 -76 L52 -8 L20 -8 L20 70 L-20 70 L-20 -8 L-52 -8 Z");
    shape("circle", "here", "r", "62");
    shape("circle", "here dot", "r", "34");
    const dial = el("div", "exp-arrow");
    dial.append(svg);
    // The status line speaks for these, on change only; the eye sees them live.
    const words = el("p", "exp-turn");
    words.setAttribute("aria-hidden", "true");
    const hint = el("p", "exp-hint");
    const where = el("p", "exp-where", stop.where);
    const trust = el("p", "exp-note");
    const title = heading("exp-finding", `Finding ${stop.title.replace(/^The /, "the ")}`);
    const onward = button("exp-next", "exp-go", "Next", () => go(1));
    show("exp-finder", [title, dial, words, hint, where, trust], [
      button("exp-back", "exp-quiet", "Back", () => {
        if (stale()) replan();
        render();
        doc.getElementById("exp-help")?.focus({ preventScroll: true });
      }),
      onward,
    ]);
    title.focus({ preventScroll: true });

    let running = true;
    let state: FinderState = "starting";
    let held: Heading | null = null;
    let target: SkyDirection = locate(stop.target, host.at(), host.station());
    let angle = 0;
    let frame = 0;
    const seen = steady<Guidance>((g) => g.words, 250);
    const heard = steady<string>((w) => w, 700, 2200);
    const put = (e: HTMLElement, t: string): boolean => {
      if (e.textContent === t) return false;
      e.textContent = t;
      return true;
    };
    const tell = (w: string): void => {
      if (put(status, w)) say([w]);
    };
    const update = (): void => {
      if (!running) return;
      const down = target.altitudeDeg <= 0;
      const trouble = down
        ? { title: `${stop.title} has gone down`, line: "It is below the horizon now. Go on to the next one." }
        : finderTrouble(state === "running" && held === null ? "starting" : state);
      dial.hidden = trouble !== null;
      put(onward, trouble === null ? "I see it" : "Next");
      if (trouble !== null || held === null) {
        dialog.classList.remove("near");
        stage.dataset["finder"] = down ? "down" : state;
        put(words, trouble?.title ?? "");
        put(hint, trouble?.line ?? "");
        put(trust, "");
        tell(`${trouble?.title ?? ""}. ${trouble?.line ?? ""}`);
        return;
      }
      const now = win.performance.now();
      const raw = guide(held, target);
      const g = seen(now, raw);
      stage.dataset["finder"] = g.near ? "near" : "guiding";
      dialog.classList.toggle("near", g.near);
      if (!g.near) {
        angle = nearestTurn(angle, arrowDeg(raw));
        arrow.style.transform = `rotate(${angle.toFixed(1)}deg)`;
      }
      put(words, g.words);
      put(hint, g.near
        ? `Now look past the phone. ${stop.title} is in this part of the sky.`
        : "Hold the phone up like a camera and follow the arrow.");
      put(trust, compassLine(held));
      tell(heard(now, g.words));
      slide();
    };
    // The sky turns under a waiting hand: ask again where it stands.
    const tick = win.setInterval(() => {
      target = locate(stop.target, host.at(), host.station());
      update();
    }, 1000);
    const release = startFinder(win, (h) => {
      held = h;
      if (running && frame === 0) {
        frame = win.requestAnimationFrame(() => {
          frame = 0;
          update();
        });
      }
    }, (s) => {
      state = s;
      update();
    });
    refind = (fresh) => {
      stop = fresh;
      put(where, stop.where);
      target = locate(stop.target, host.at(), host.station());
      update();
    };
    stopFinder = () => {
      running = false;
      win.clearInterval(tick);
      win.cancelAnimationFrame(frame);
      dialog.classList.remove("near");
      delete stage.dataset["finder"];
      release();
    };
    update();
  }

  /* — coming and going — */
  function quiet(): void {
    win.clearInterval(watch);
    haltFinder();
    setAloud(false);
    painting++;
    status.textContent = "";
    if (themeTag !== null && pageTheme !== null) themeTag.content = pageTheme;
    pageTheme = null;
  }
  function leave(): void {
    quiet();
    dialog.close();
  }
  // Escape closes without passing through leave(). The event is late, so it
  // must not silence a walk that has already been opened again.
  dialog.addEventListener("close", () => {
    if (!dialog.open) quiet();
  });
  stage.addEventListener("scroll", slide, { passive: true });
  win.addEventListener("resize", paint);
  const hide = (): void => {
    if (!dialog.open) return;
    // Sensors and voice stop with the page; the walk keeps its place.
    if (stopFinder !== null) render();
    setAloud(false);
  };
  doc.addEventListener("visibilitychange", () => {
    if (doc.visibilityState === "hidden") hide();
    // The sky may have turned while the phone was in a pocket.
    else keepUp();
  });
  win.addEventListener("pagehide", hide);

  function begin(): void {
    made = basis();
    plan = tonightPlan(host.at(), host.station());
    steps = walk(plan);
    at = 0;
    why = "";
    render();
    // Light: it compares a few values, and asks for a new plan only when one is due.
    win.clearInterval(watch);
    watch = win.setInterval(keepUp, 1000);
  }

  setRed(false);
  setAloud(false);
  return {
    open: () => {
      if (dialog.open) return;
      dialog.showModal();
      if (themeTag !== null) {
        pageTheme = themeTag.content;
        themeTag.content = WALK_RED.high;
      }
      begin();
      paint();
    },
  };
};
