/**
 * Where the dial's words go (DEC-073): NOON, MIDNIGHT, the two sixes, and the
 * names SUN and MOON. Pure geometry in canvas px, with no canvas, so every
 * hour of the day can be checked by test rather than by eye.
 *
 * Coordinates are upright: the origin is the dial's centre, y grows downward,
 * and the page is never upside down. A painter inside the turned dial undoes
 * its rotation before writing.
 *
 * Two of the three collisions are impossible by construction. A numeral hangs
 * wholly inside the band, and the Moon's path is wholly inside the numerals.
 * Only the names move: MOON rides the orbit beside its disc, and SUN takes the
 * nearest free place inside the band.
 */
import { FACE, hourToAngle } from "./clockface";
import { THEME } from "./theme";

/** An upright rectangle by its centre and half-extents. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly halfW: number;
  readonly halfH: number;
}
export interface Word extends Box {
  readonly text: string;
}

/** The smallest any word on the dial may be, in CSS px (DEC-053). */
export const LABEL_FLOOR_PX = 12;

/** 7.2% of the face, floored in the reader's own pixels. */
export function labelFontPx(R: number, dpr: number): number {
  return Math.max(Math.round(LABEL_FLOOR_PX * dpr), Math.round(R * 0.072));
}

/** Cinzel 600 advance widths in em, measured in Chromium. Held as data so the
 * layout is the same before the web font arrives, and testable without a canvas. */
const EM: Readonly<Record<string, number>> = {
  NOON: 3.42, MIDNIGHT: 5.61, "6": 0.61, AM: 1.67, PM: 1.56, SUN: 2.19, MOON: 3.51,
};
const CAP = 0.74;

/** Clear space kept round every word, in CSS px. */
const AIR = 2.5;
/** A name keeps further from a numeral, or "NOON / SUN" reads as one phrase. */
const SUN_APART = 7;
const MOON_APART = 5;
/** Further than this from the Sun, in face radii, SUN would name nothing. */
const SUN_FAR = 0.45;

/** The smallest face, across its rings in CSS px, on which both names have a
 * clear place at every hour. A phone on its side has less (202px at 667×390),
 * and there the discs go unnamed: no name is better than one on the wrong thing. */
export const NAMES_FIT_PX = 230;
const namesFit = (R: number, dpr: number): boolean =>
  (2 * R * FACE.reteOuter) / FACE.dialOuter / dpr >= NAMES_FIT_PX - 1e-6;

/** 0, 1, -1, 2, -2 … degrees: nearest first, so a search settles early. */
const fan = (limit: number): readonly number[] =>
  Array.from({ length: 2 * limit + 1 }, (_, i) => (i % 2 === 1 ? (i + 1) / 2 : -i / 2));
const MOON_FAN = fan(80);
const SUN_FAN = fan(50);

const word = (text: string, x: number, y: number, font: number): Word =>
  ({ text, x, y, halfW: ((EM[text] ?? text.length) * font) / 2, halfH: (CAP * font) / 2 });

export function overlaps(a: Box, b: Box, air = 0): boolean {
  return Math.abs(a.x - b.x) < a.halfW + b.halfW + air && Math.abs(a.y - b.y) < a.halfH + b.halfH + air;
}

export function touchesDisc(b: Box, x: number, y: number, r: number): boolean {
  return Math.hypot(Math.max(0, Math.abs(x - b.x) - b.halfW), Math.max(0, Math.abs(y - b.y) - b.halfH)) < r;
}

/** The furthest corner of a box from the dial's centre. */
export const reach = (b: Box): number => Math.hypot(Math.abs(b.x) + b.halfW, Math.abs(b.y) + b.halfH);

/** Inside the band's line, and inside the long ticks that overshoot it. */
const innerLimit = (R: number, dpr: number): number => R * (FACE.dialInner - 0.012) - AIR * dpr;

export const screenAngle = (hours: number, midnight: boolean): number =>
  hourToAngle(hours) + (midnight ? Math.PI : 0);

/** The words at one six-hour mark. The sixes stand on two lines, "6" over
 * "AM", so that they fit between the band and the Moon's path. */
export function numeralWords(h: 0 | 6 | 12 | 18, R: number, dpr: number, midnight: boolean): readonly Word[] {
  const font = labelFontPx(R, dpr);
  const limit = innerLimit(R, dpr);
  if (h === 0 || h === 12) {
    const w = word(h === 12 ? "NOON" : "MIDNIGHT", 0, 0, font);
    const y = Math.min(limit, Math.sqrt(limit * limit - w.halfW * w.halfW)) - w.halfH;
    return [{ ...w, y: (h === 12) === midnight ? y : -y }];
  }
  const half = h === 6 ? "AM" : "PM";
  const right = (h === 18) !== midnight;
  const row = font * 0.52;
  const halfW = word(half, 0, 0, font).halfW;
  const edge = Math.sqrt(limit * limit - (row + (CAP * font) / 2) ** 2);
  const x = (right ? 1 : -1) * (edge - halfW);
  return [word("6", x, -row, font), word(half, x, row, font)];
}

export function allNumerals(R: number, dpr: number, midnight: boolean): readonly Word[] {
  return ([0, 6, 12, 18] as const).flatMap((h) => numeralWords(h, R, dpr, midnight));
}

/** The axis, upright, as the painter draws it. Each end stops short of whichever
 * numeral stands there, which matters only on the smallest phones. */
export function crossStrokes(R: number, dpr: number, midnight: boolean): { head: number; foot: number; arm: number; armY: number; upright: Box; beam: Box } {
  const clear = (h: 0 | 12): number => {
    const w = numeralWords(h, R, dpr, midnight)[0] as Word;
    return Math.abs(w.y) - w.halfH - 2 * AIR * dpr;
  };
  const head = -Math.min(R * 0.6, clear(midnight ? 0 : 12));
  const foot = Math.min(R * 0.74, clear(midnight ? 12 : 0));
  const arm = R * 0.47;
  const armY = -R * 0.2;
  const half = R * 0.008;
  return {
    head, foot, arm, armY,
    upright: { x: 0, y: (head + foot) / 2, halfW: half, halfH: (foot - head) / 2 },
    beam: { x: 0, y: armY, halfW: arm, halfH: half },
  };
}

export const MOON_DISC = 0.075;

/** The Moon's path as a fraction of the face. On a small face the numerals keep
 * their size and so stand further in; the path then draws in ahead of them, and
 * the Moon still never covers one. It never reaches the Earth. */
export function moonPath(R: number, dpr: number, orbit: number = FACE.moonOrbit): number {
  const inner = Math.min(...allNumerals(R, dpr, false).map((w) =>
    Math.hypot(Math.max(0, Math.abs(w.x) - w.halfW), Math.max(0, Math.abs(w.y) - w.halfH))));
  return Math.min(orbit, Math.max(FACE.earth + MOON_DISC, (inner - 0.5 * dpr) / R - MOON_DISC));
}

export function moonSpot(R: number, dpr: number, moonHours: number, midnight: boolean, orbit: number = FACE.moonOrbit): { x: number; y: number; r: number } {
  const a = screenAngle(moonHours, midnight);
  const path = moonPath(R, dpr, orbit);
  return { x: Math.cos(a) * R * path, y: Math.sin(a) * R * path, r: R * MOON_DISC };
}

/** MOON, centred on the Moon's own path beside the disc, like a height on a
 * contour line: the nearest clear place, on the path itself where it can be
 * and a little off it where the cross's beam or a six is in the way. Null when
 * there is no clear place. */
export function moonName(R: number, dpr: number, moonHours: number, midnight: boolean, orbit: number = FACE.moonOrbit): Word | null {
  if (!namesFit(R, dpr)) return null;
  const font = labelFontPx(R, dpr);
  const moon = moonSpot(R, dpr, moonHours, midnight, orbit);
  const a = screenAngle(moonHours, midnight);
  const cross = crossStrokes(R, dpr, midnight);
  const numerals = allNumerals(R, dpr, midnight);
  const air = AIR * dpr;
  const path = moonPath(R, dpr, orbit);
  let best: Word | null = null;
  let bestCost = Infinity;
  for (const deg of MOON_FAN) {
    const at = a + (deg * Math.PI) / 180;
    for (const off of [0, 0.04, -0.04, 0.08, -0.08]) {
      const r = R * (path + off);
      const w = word("MOON", Math.cos(at) * r, Math.sin(at) * r, font);
      const cost = Math.hypot(w.x - moon.x, w.y - moon.y) + 2 * R * Math.abs(off);
      if (cost >= bestCost) continue;
      if (touchesDisc(w, moon.x, moon.y, moon.r + air) || touchesDisc(w, 0, 0, R * FACE.earth + air)) continue;
      if (numerals.some((s) => overlaps(w, s, MOON_APART * dpr)) || overlaps(w, cross.upright, air) || overlaps(w, cross.beam, air)) continue;
      best = w;
      bestCost = cost;
    }
  }
  return best;
}

/** Clear space between a word and a disc; negative when they meet. */
export const discGap = (b: Box, x: number, y: number, r: number): number =>
  Math.hypot(Math.max(0, Math.abs(x - b.x) - b.halfW), Math.max(0, Math.abs(y - b.y) - b.halfH)) - r;

export function sunSpot(R: number, sunHours: number, midnight: boolean): { x: number; y: number; r: number } {
  const a = screenAngle(sunHours, midnight);
  const r = (R * (FACE.dialOuter + FACE.dialInner)) / 2;
  return { x: Math.cos(a) * r, y: Math.sin(a) * r, r: R * FACE.sunDisc };
}

/**
 * SUN: just inside the band beneath the disc, at the nearest place that touches
 * no numeral, no part of the Moon or its name, and no stroke of the cross.
 *
 * Near new moon the Moon stands in that very space, and a name must never be
 * nearer the other body's disc than its own. Then SUN goes onto the band
 * beside the Sun. It stays inside the rim there, so it can meet neither the
 * pointer nor the small cross that stand outside it. Null when there is no
 * clear place: never a word standing over something else.
 */
export function sunName(R: number, dpr: number, sunHours: number, moonHours: number, midnight: boolean, orbit: number = FACE.moonOrbit): Word | null {
  if (!namesFit(R, dpr)) return null;
  const font = labelFontPx(R, dpr);
  const a = screenAngle(sunHours, midnight);
  const sun = sunSpot(R, sunHours, midnight);
  const moon = moonSpot(R, dpr, moonHours, midnight, orbit);
  const cross = crossStrokes(R, dpr, midnight);
  const numerals = allNumerals(R, dpr, midnight);
  const moonWord = moonName(R, dpr, moonHours, midnight, orbit);
  const solid = [...(moonWord ? [moonWord] : []), cross.upright, cross.beam];
  const air = AIR * dpr;
  const base = word("SUN", 0, 0, font);
  let best: Word | null = null;
  let bestGap = Infinity;
  const search = (limit: number, step: number, apart: number, clear = air): void => {
    for (const deg of SUN_FAN) {
      const at = a + (deg * Math.PI) / 180;
      const cx = Math.abs(Math.cos(at));
      const cy = Math.abs(Math.sin(at));
      // Push outward along this ray until the outer corner meets the limit.
      const b = cx * base.halfW + cy * base.halfH;
      const out = -b + Math.sqrt(b * b + limit * limit - base.halfW ** 2 - base.halfH ** 2);
      for (let inward = 0; inward * step <= 0.18; inward++) {
        const r = out - inward * step * R;
        const w = { ...base, x: Math.cos(at) * r, y: Math.sin(at) * r };
        const gap = Math.hypot(w.x - sun.x, w.y - sun.y);
        if (gap >= bestGap) continue;
        if (touchesDisc(w, sun.x, sun.y, sun.r + clear) || touchesDisc(w, moon.x, moon.y, moon.r + air) || touchesDisc(w, 0, 0, R * FACE.earth + air)) continue;
        // Its own disc is the nearer one, by enough for an eye to agree.
        if (discGap(w, sun.x, sun.y, sun.r) + air > discGap(w, moon.x, moon.y, moon.r)) continue;
        if (numerals.some((s) => overlaps(w, s, apart * dpr)) || solid.some((s) => overlaps(w, s, air))) continue;
        best = w;
        bestGap = gap;
      }
    }
  };
  search(innerLimit(R, dpr), 0.03, SUN_APART);
  for (const apart of [SUN_APART, AIR]) {
    if (bestGap > R * SUN_FAR) search(R * FACE.dialOuter, 0.015, apart);
  }
  // Only by a six on the smallest phone: a little past the rim, short of the rings
  // and far enough round to leave the pointer its place.
  if (best === null) search(R * (FACE.ringBase - 0.02), 0.015, AIR, 2 * air);
  return best;
}

/** Write one word in its box, on a dark keel so that no star eats a letter.
 * The caller has already turned the context upright. */
export function writeWord(ctx: CanvasRenderingContext2D, w: Word, font: string, dpr: number, fill: string | CanvasGradient): void {
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  ctx.lineWidth = 3 * dpr;
  ctx.strokeStyle = `${THEME.keel}B3`;
  ctx.strokeText(w.text, w.x, w.y + w.halfH);
  ctx.fillStyle = fill;
  ctx.fillText(w.text, w.x, w.y + w.halfH);
}

/** Keep the next strokes off these words: a line breaks for its label. The
 * caller saves and restores. */
export function sparing(ctx: CanvasRenderingContext2D, R: number, dpr: number, words: readonly Box[]): void {
  for (const w of words) {
    ctx.beginPath();
    ctx.rect(-2 * R, -2 * R, 4 * R, 4 * R);
    const x = w.halfW + AIR * dpr;
    const y = w.halfH + AIR * dpr;
    ctx.rect(w.x - x, w.y - y, 2 * x, 2 * y);
    ctx.clip("evenodd");
  }
}
