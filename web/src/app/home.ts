/**
 * The front door: tonight's sky over your own place, and one thing to do.
 *
 * The sky is the page. The words and the buttons stand on the ground beneath
 * it, so nothing but scripture is ever laid over the heavens. The names are
 * buttons for everyone; dragging the sky round is only a second way to look,
 * because a gesture nobody mentions is a gesture an older hand never finds.
 *
 * Always about the present: by day it shows the sky as it will stand at first
 * dark, and says so. A travelled clock belongs to the instrument.
 */
import { THEME } from "../ui/theme";
import { gazeAt, MAX_PITCH, place, REST_PITCH, scaleOf, windowPainter, type Gaze, type Pane, type WindowPicture } from "../ui/window";
import { fmt12, unbroken } from "./clock12";
import { drawMoon } from "./experience";
import type { FindIt, SkyFigure, SkyLight, SkyMoment, SkyThing } from "./findit-contract";
import { findSky } from "./findsky";
import type { Station } from "./location";
import { countWords, loadNights } from "./nights";
import { tonightPlan } from "./tonight";
import type { TonightPlan } from "./tonight-contract";
import { VERSE_VERSION, verseOfDay } from "./verse";

export interface HomeHost {
  station(): Station;
  /** "" while no place is known. */
  placeName(): string;
  guessed(): boolean;
  /** Said first in place of the company line, when something needs saying. */
  notice(): string;
  chooseLocation(): void;
  begin(): void;
  readonly findIt: FindIt;
}
export interface Home {
  show(): void;
  hide(): void;
  /** The place changed, or a minute passed. */
  refresh(): void;
}

/** The place on its button. A guess is asked, never stated. */
export const placeWords = (name: string, guessed: boolean): string =>
  name === "" ? "Choose your city" : guessed ? `Near ${name}?` : name;

/** What this picture is, and of when: a first visitor has nobody to ask. */
export const whenWords = (plan: Pick<TonightPlan, "state" | "viewAt">): string =>
  plan.state === "waiting" ? `Your real sky tonight, at ${fmt12(plan.viewAt)}`
    : plan.state === "dark" ? "Your real sky, right now" : "";

/** The names offered: the walk's own things first, then the next easiest. */
export function offers(plan: Pick<TonightPlan, "stops">, moment: Pick<SkyMoment, "things">, most = 6): readonly SkyThing[] {
  const rank = (t: SkyThing): number => {
    const i = plan.stops.findIndex((s) => s.target.kind === t.target.kind && s.target.name === t.target.name);
    return i < 0 ? plan.stops.length : i;
  };
  return [...moment.things].sort((a, b) => rank(a) - rank(b)).slice(0, most);
}

/** Never a scold and never a streak: company, and what has been. */
export const companyWords = (plan: Pick<TonightPlan, "state">, nights: number): string =>
  plan.state === "none" ? "" : nights > 0 ? countWords(nights) : "Step outside, and take someone with you.";

/** The first sentence: at the door one thing is enough; the walk tells the rest. */
export const firstSentence = (words: string): string => words.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? words;

/** The shorter way round. */
export const turnTo = (from: number, to: number): number => from + ((((to - from) % 360) + 540) % 360) - 180;

const OPENING_MS = 4200;
const TURN_MS = 1300;
const DRAW_MS = 1100;
/** Quiet sky: enough for a twinkle, little enough for a battery. */
const IDLE_MS = 80;
/** Left alone this long, it holds still and costs nothing until the next touch. */
const REST_MS = 30_000;
const easeOut = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 4;

export function mountHome(doc: Document, host: HomeHost): Home {
  const win = doc.defaultView as Window & typeof globalThis;
  const need = <T extends HTMLElement>(id: string): T => {
    const e = doc.getElementById(id);
    if (e === null) throw new Error(`home: #${id} is missing`);
    return e as T;
  };
  const root = need("home"), canvas = need<HTMLCanvasElement>("home-sky"), panel = need("home-ground");
  const title = need("home-title"), line = need("home-line"), when = need("home-when"), chips = need("home-names");
  const go = need<HTMLButtonElement>("home-go"), goWord = need("home-go-word"), where = need("home-place-name");
  const verse = need("home-verse");
  let words: WindowPicture["words"] = null;
  const ctx = canvas.getContext("2d");
  const still = win.matchMedia("(prefers-reduced-motion: reduce)");
  const sky = findSky();
  const picture = windowPainter(doc);

  let shown = false, timer = 0, raf = 0;
  let pane: Pane = { width: 0, height: 0, groundY: 0 };
  let dpr = 1;
  let plan: TonightPlan | null = null;
  let moment: SkyMoment | null = null;
  let light: SkyLight | null = null;
  let picked: SkyThing | null = null;
  let figure: SkyFigure | null = null;
  let figureAt = 0;
  let gaze: Gaze = { azimuthDeg: 180, pitchDeg: REST_PITCH };
  let turn: { from: Gaze; to: Gaze; at: number } | null = null;
  let openedAt: number | null = null, opened = false;
  let touchedAt = 0;
  let madeFor = "", plannedFor = "";

  const put = (e: HTMLElement, words: string): void => {
    const text = unbroken(words);
    if (e.textContent !== text) e.textContent = text;
    e.hidden = text === "";
  };

  /** While someone is looking round, the words step out of the sky's way. */
  let looking = false;
  const quiet = (on: boolean): void => { looking = on; root.classList.toggle("looking", on); };
  /** The foot of what stands across the top: the verse, or only the brand. */
  const clearOf = (underVerse: boolean): number =>
    (underVerse ? need("home-ref") : where).getBoundingClientRect().bottom - root.getBoundingClientRect().top + 46;

  function face(to: Gaze, now = false): void {
    const next = { ...to, azimuthDeg: turnTo(gaze.azimuthDeg, to.azimuthDeg) };
    if (now || still.matches) { gaze = next; turn = null; } else turn = { from: gaze, to: next, at: performance.now() };
    wake();
  }

  function say(): void {
    if (plan === null) return;
    const live = plan.state === "dark";
    put(when, whenWords(plan));
    put(title, picked === null ? plan.headline : picked.title);
    put(line, picked === null ? host.notice() || companyWords(plan, loadNights().length) : `${picked.where}. ${firstSentence(picked.lookFor)}`);
    // Pointing the phone only helps once the thing is really up there.
    const showing = picked !== null && live;
    goWord.textContent = showing ? "Show me where" : plan.state === "waiting" ? "See the plan" : "Begin tonight";
    // One main button: the camera, until something is picked and the way to it comes first.
    go.classList.toggle("main", showing);
    if (showing) go.setAttribute("aria-label", `Show me where ${picked!.title.replace(/^The /, "the ")} is`);
    else go.removeAttribute("aria-label");
    for (const b of chips.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset["name"] === picked?.target.name));
  }

  function faceFirst(now = false): void {
    const first = plan?.stops[0];
    face(first ? gazeAt(first.direction, pane, clearOf(true)) : { azimuthDeg: 180, pitchDeg: REST_PITCH }, now);
  }

  const figureOf = (t: SkyThing | null): SkyFigure | null =>
    t?.target.kind === "constellation" && plan !== null ? sky.figure(t.target.name, plan.viewAt, host.station()) : null;

  function pick(t: SkyThing | null): void {
    picked = t;
    figure = figureOf(t);
    figureAt = performance.now();
    quiet(t !== null);
    say();
    if (t !== null) face(gazeAt(t.direction, pane, clearOf(false)));
    else faceFirst();
    const b = [...chips.querySelectorAll("button")].find((c) => c.dataset["name"] === t?.target.name);
    if (b) chips.scrollTo({ left: b.offsetLeft - (chips.clientWidth - b.offsetWidth) / 2, behavior: still.matches ? "auto" : "smooth" });
    wake();
  }

  function refresh(): void {
    if (!shown) return;
    const s = host.station();
    const now = Date.now();
    put(where, placeWords(host.placeName(), host.guessed()));
    const v = verseOfDay(now);
    put(verse, `“${v.text}”`);
    put(need("home-ref"), `${v.reference} · ${VERSE_VERSION}`);
    const key = `${Math.floor(now / 60000)}|${s.lat}|${s.lon}`;
    if (key === madeFor) return;
    const moved = madeFor.slice(madeFor.indexOf("|")) !== key.slice(key.indexOf("|"));
    madeFor = key;
    // The stars' own arrival asks for them again, and the plan has not changed.
    if (plan === null || plannedFor !== key) {
      plannedFor = key;
      plan = tonightPlan(now, s);
      light = sky.light(plan.viewAt, s);
    }
    moment = sky.moment(plan.viewAt, s);
    const list = offers(plan, moment);
    const kept = picked;
    picked = kept === null || moved ? null : list.find((t) => t.target.name === kept.target.name) ?? null;
    // A minute passing takes nobody's eyes off what they turned to; only a new
    // place, or the chosen thing gone down, brings the first view back.
    if (moved || (kept !== null && picked === null)) quiet(false);
    // The lines turn with their stars; ones that have only now arrived are drawn in.
    const drawn = figure !== null;
    figure = figureOf(picked);
    if (!drawn) figureAt = performance.now();
    const names = list.map((t) => t.target.name).join("|");
    if (chips.dataset["names"] !== names) {
      chips.dataset["names"] = names;
      chips.replaceChildren(...list.map((t) => {
        const b = doc.createElement("button");
        b.type = "button";
        b.textContent = t.title.replace(/^The /, "");
        b.dataset["name"] = t.target.name;
        b.addEventListener("click", () => {
          const fresh = moment?.things.find((x) => x.target.name === t.target.name) ?? t;
          pick(picked?.target.name === t.target.name ? null : fresh);
        });
        return b;
      }));
    }
    chips.hidden = list.length === 0;
    say();
    fit();
    if (moved) faceFirst(true);
    wake();
  }

  function fit(): void {
    const box = root.getBoundingClientRect();
    if (box.width === 0) return;
    dpr = Math.min(win.devicePixelRatio || 1, 2.5);
    pane = { width: box.width, height: box.height, groundY: panel.getBoundingClientRect().top - box.top };
    const W = Math.round(box.width * dpr), H = Math.round(box.height * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const word = verse.parentElement?.getBoundingClientRect();
    words = word ? { x0: word.left - box.left, y0: word.top - box.top, x1: word.right - box.left, y1: word.bottom - box.top } : null;
    // Until someone looks round, the first thing keeps its place under the verse
    // through a late font, a turned phone or a longer line of words.
    if (plan !== null && picked === null && turn === null && !looking) {
      const first = plan.stops[0];
      if (first) gaze = { ...gazeAt(first.direction, pane, clearOf(true)), azimuthDeg: turnTo(gaze.azimuthDeg, first.direction.azimuthDeg) };
    }
  }

  function draw(): void {
    raf = 0;
    if (!shown || ctx === null || moment === null || light === null) return;
    const now = performance.now();
    let busy = false;
    if (turn !== null) {
      const t = easeOut((now - turn.at) / TURN_MS);
      gaze = {
        azimuthDeg: turn.from.azimuthDeg + (turn.to.azimuthDeg - turn.from.azimuthDeg) * t,
        pitchDeg: turn.from.pitchDeg + (turn.to.pitchDeg - turn.from.pitchDeg) * t,
      };
      if (now - turn.at >= TURN_MS) turn = null; else busy = true;
    }
    if (Math.abs(spin) > 0.01 && !holding) { look(spin, 0); spin *= 0.94; busy = true; }
    let nightfall = 1;
    // Night falls once a visit, and only on a sky dark enough to fall to.
    if (!opened && light.sun.altitudeDeg < -8 && !still.matches) {
      openedAt ??= now;
      nightfall = Math.min(1, (now - openedAt) / OPENING_MS);
      nightfall = nightfall * nightfall * (3 - 2 * nightfall);
      if (nightfall >= 1) opened = true; else busy = true;
    }
    const drawn = still.matches ? 1 : easeOut((now - figureAt - TURN_MS * 0.45) / DRAW_MS);
    if (figure !== null && drawn < 1) busy = true;
    const phase = light.moon;
    picture.paint(ctx, {
      pane, gaze, moment, figure, drawn: figure === null ? 1 : drawn, nightfall, words: looking ? null : words,
      sun: light.sun,
      chosen: picked?.direction ?? plan?.stops[0]?.direction ?? null,
      seconds: still.matches ? 0 : now / 1000,
      drawMoon: (c, x, y, r) => drawMoon(c, x, y, r, THEME.moonlight, phase),
    }, dpr);
    if (busy) raf = win.requestAnimationFrame(draw);
    else if (!still.matches && now - touchedAt < REST_MS) timer = win.setTimeout(() => { raf = win.requestAnimationFrame(draw); }, doc.querySelector("dialog[open]") ? 600 : IDLE_MS);
  }
  function wake(): void {
    if (!shown || raf !== 0) return;
    win.clearTimeout(timer);
    raf = win.requestAnimationFrame(draw);
  }

  /** Somebody is here: the stars twinkle again. */
  const stir = (): void => { touchedAt = performance.now(); wake(); };
  for (const by of ["pointerdown", "keydown"]) doc.addEventListener(by, stir, { passive: true });

  /* ————— looking round ————— */
  let holding = false, spin = 0;
  let last = { x: 0, y: 0 }, gone = 0;
  function look(dx: number, dy: number): void {
    const deg = 180 / Math.PI / scaleOf(pane);
    gaze = {
      azimuthDeg: gaze.azimuthDeg - (dx * deg) / Math.cos(Math.min(60, gaze.pitchDeg) * Math.PI / 180),
      pitchDeg: Math.min(MAX_PITCH, Math.max(REST_PITCH, gaze.pitchDeg + dy * deg)),
    };
  }
  canvas.addEventListener("pointerdown", (e) => {
    holding = true; gone = 0; spin = 0; turn = null;
    last = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!holding) return;
    const dx = e.clientX - last.x, dy = e.clientY - last.y;
    gone += Math.hypot(dx, dy);
    last = { x: e.clientX, y: e.clientY };
    spin = still.matches ? 0 : dx;
    look(dx, dy);
    if (gone >= 10) quiet(true);
    wake();
  });
  const release = (e: PointerEvent): void => {
    if (!holding) return;
    holding = false;
    if (e.type === "pointerup" && gone < 10) {
      spin = 0;
      const box = canvas.getBoundingClientRect();
      const x = e.clientX - box.left, y = e.clientY - box.top;
      let best: SkyThing | null = null, near = 52;
      for (const t of moment?.things ?? []) {
        const p = place(t.direction, gaze, pane);
        const off = p === null ? Infinity : Math.hypot(p.x - x, p.y - y);
        if (off < near) { near = off; best = t; }
      }
      // Bare sky puts the first words back; with nothing chosen it does nothing.
      if (best !== null || picked !== null || looking) pick(best);
    }
    wake();
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  go.addEventListener("click", () => {
    if (picked !== null && plan?.state === "dark") host.findIt.open({ target: picked.target });
    else host.begin();
  });
  // Straight from the tap: a phone gives its camera and its compass to nothing later.
  need("home-camera").addEventListener("click", () => host.findIt.open({ look: true }));
  need("home-place").addEventListener("click", () => host.chooseLocation());
  win.addEventListener("resize", () => { fit(); wake(); });
  const sizes = new win.ResizeObserver(() => { fit(); wake(); });
  sizes.observe(panel);
  sizes.observe(verse);
  doc.addEventListener("visibilitychange", () => {
    if (doc.hidden) { win.clearTimeout(timer); return; }
    // A phone may have thrown the picture away while it was out of sight.
    picture.forget();
    refresh();
    stir();
  });
  // The walk may just have kept this night; a dialog's close does not bubble.
  doc.addEventListener("close", () => { if (shown) say(); }, true);
  void sky.load().then(() => { madeFor = madeFor.replace(/^\d+/, "0"); refresh(); });

  return {
    show: () => {
      shown = true;
      root.hidden = false;
      doc.documentElement.dataset["home"] = "";
      quiet(picked !== null);
      fit();
      refresh();
      say();
      stir();
    },
    hide: () => {
      shown = false;
      root.hidden = true;
      delete doc.documentElement.dataset["home"];
      win.clearTimeout(timer);
      win.cancelAnimationFrame(raf);
      raf = 0;
    },
    refresh,
  };
}
