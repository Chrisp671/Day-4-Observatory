/**
 * The Messier list, the thinking side: what each of the 110 is, when tonight it
 * stands well, and which of them this device's owner has found. Pure but for
 * the two lines that read and write storage. The screen is app/messierlist.ts.
 */
import { localSidereal, moonLight, nightAround, separationDeg } from "../engine/nightsky";
import { aimAtFixed, aimAtWanderer, type Aim } from "../engine/telescope";
import { fmt12 } from "./clock12";
import { altAz, DARK_ENOUGH_ALTITUDE_DEG } from "./constellations";
import type { Station } from "./location";
import { MESSIER_ROWS } from "./messierdata";

/** See messierdata.ts. "n" is a cluster in a faint cloud. */
export type MessierKind = "o" | "g" | "x" | "c" | "n" | "p" | "r" | "m" | "d" | "a";
export interface Messier {
  readonly n: number;
  /** "M31": what a hand controller calls it. */
  readonly code: string;
  readonly other: string;
  /** "The Andromeda Galaxy", or the code where it has no common name. */
  readonly name: string;
  readonly raHours: number;
  readonly decDeg: number;
  readonly constellation: string;
  readonly kind: MessierKind;
  /** Arcminutes. */
  readonly long: number;
  readonly wide: number;
  readonly mag: number;
  readonly ease: 1 | 2 | 3;
  readonly see: string;
}

export const MESSIER: readonly Messier[] = MESSIER_ROWS.trim().split("\n").map((line) => {
  const [n, other, name, ra, dec, constellation, kind, long, wide, mag, ease, see] = line.split("|");
  return {
    n: Number(n), code: `M${n}`, other: other!, name: name || `M${n}`, raHours: Number(ra), decDeg: Number(dec),
    constellation: constellation!, kind: kind as MessierKind, long: Number(long), wide: Number(wide), mag: Number(mag),
    ease: Number(ease) as 1 | 2 | 3, see: see!,
  };
});
const NAMED = new Map(MESSIER.map((m) => [m.name, m]));
export const messierNamed = (name: string): Messier | null => NAMED.get(name) ?? null;

export const KIND_WORDS: Readonly<Record<MessierKind, string>> = {
  o: "A loose cluster of stars", g: "A ball of many thousands of stars", x: "A galaxy", c: "A glowing cloud",
  n: "A cluster in a glowing cloud", p: "A shell of gas from a dying star", r: "What is left of an exploded star",
  m: "A cloud of stars in the Milky Way", d: "A pair of stars", a: "Four stars",
};
/** The same in a word or two, for a list. */
export const KIND_SHORT: Readonly<Record<MessierKind, string>> = {
  o: "Loose cluster", g: "Ball of stars", x: "Galaxy", c: "Glowing cloud", n: "Cluster and cloud", p: "Dying star",
  r: "Exploded star", m: "Star cloud", d: "Pair of stars", a: "Four stars",
};
/** What the Moon's light and a town's drown first. */
const soft = (m: Messier): boolean => m.kind === "x" || m.kind === "c" || m.kind === "p" || m.kind === "r";

/* ————— tonight ————— */

/** Below this a small telescope sees it through too much air. */
export const LOW = 20;
const STEP = 10 * 60_000;

export const aimAtMessier = (m: Messier, at: number, s: Station): Aim => aimAtFixed(m.raHours, m.decDeg, at, s.lat, s.lon);
const height = (m: Messier, at: number, s: Station): number => altAz(m.raHours, m.decDeg, localSidereal(at, s.lon), s.lat).altitudeDeg;

/** 1 easy, 2 a small telescope, 3 faint: harder under a bright Moon. */
export const easeTonight = (m: Messier, moonlit: boolean): 1 | 2 | 3 => (moonlit && m.ease === 2 && soft(m) ? 3 : m.ease);

export function moonlit(at: number, s: Station): boolean {
  return moonLight(at).fraction > 0.5 && aimAtWanderer("Moon", at, s.lat, s.lon).altitudeDeg > 0;
}

export interface Up {
  readonly m: Messier;
  readonly aim: Aim;
  readonly ease: 1 | 2 | 3;
}
/** All that stand well at one instant, easiest first, then by how well they show.
 * Under a bright Moon the clusters come before the clouds and galaxies. */
export function upAt(at: number, s: Station): readonly Up[] {
  const moon = moonlit(at, s);
  return MESSIER.flatMap((m): Up[] => {
    const aim = aimAtMessier(m, at, s);
    return aim.altitudeDeg < LOW ? [] : [{ m, aim, ease: easeTonight(m, moon) }];
  }).sort((a, b) => a.ease - b.ease || (moon ? Number(soft(a.m)) - Number(soft(b.m)) : 0) || worth(b) - worth(a));
}
/** Bright, named and high comes first. */
const worth = ({ m, aim }: Up): number => -m.mag + (m.name === m.code ? 0 : 1.5) + Math.min(aim.altitudeDeg, 60) / 30;

export interface Later {
  readonly m: Messier;
  readonly from: number;
}
/** The easy ones that climb into view later the same evening: most people plan
 * before dark, and the best sight of winter is not up at dusk. */
export function laterAt(at: number, s: Station, hours = 5): readonly Later[] {
  const night = nightAround(at, s.lat, s.lon, DARK_ENOUGH_ALTITUDE_DEG);
  if (night === null) return [];
  // Asked in the afternoon, the evening still begins with the dark.
  const dark = Math.max(at, night.from), end = Math.min(night.until ?? Infinity, dark + hours * 3_600_000);
  return MESSIER.flatMap((m): Later[] => {
    if (m.ease !== 1 || height(m, dark, s) >= LOW) return [];
    for (let t = dark + STEP; t <= end; t += STEP) if (height(m, t, s) >= LOW) return [{ m, from: t }];
    return [];
  }).sort((a, b) => a.from - b.from || a.m.mag - b.m.mag);
}
/** The first dark to come where tonight has none; null within half a year. */
export function darkReturns(at: number, s: Station): number | null {
  for (let day = 1; day < 183; day++) {
    const night = nightAround(at + day * 86_400_000, s.lat, s.lon, DARK_ENOUGH_ALTITUDE_DEG);
    if (night !== null) return night.from;
  }
  return null;
}

export interface Best {
  /** up: now, or at the first dark. later: on this same night. */
  readonly state: "up" | "later" | "no" | "never";
  readonly line: string;
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** The month whose evenings, about nine by the Sun, have it at its highest. */
export function bestMonth(m: Messier): string {
  const day = 79 + (((m.raHours - 9) % 24 + 24) % 24) * (365.2422 / 24);
  return MONTHS[new Date(Date.UTC(2026, 0, Math.round(day))).getUTCMonth()]!;
}
/** When to look, from `asked` or from the first dark after it. */
export function bestTime(m: Messier, asked: number, s: Station): Best {
  if (90 - Math.abs(s.lat - m.decDeg) < LOW) {
    return { state: "never", line: "It never climbs high enough to see well from here." };
  }
  const night = nightAround(asked, s.lat, s.lon, DARK_ENOUGH_ALTITUDE_DEG);
  const season = `It is best on evenings in ${bestMonth(m)}.`;
  if (night === null) return { state: "no", line: season };
  const at = Math.max(asked, night.from), end = Math.min(night.until ?? at + 12 * 3_600_000, at + 16 * 3_600_000);
  let top = -90, when = at, first: number | null = null;
  for (let t = at; t <= end; t += STEP) {
    const h = height(m, t, s);
    if (h > top) { top = h; when = t; }
    if (first === null && h >= LOW) first = t;
  }
  if (first === null) return { state: "no", line: `Not well up tonight. ${season}` };
  if (first === at) {
    return { state: "up", line: when - at < 2 * STEP ? "It is as high as it will be tonight. It sinks from here on." : `It is highest at ${fmt12(when)}.` };
  }
  return { state: "later", line: `Later tonight: well up from ${fmt12(first)}, highest at ${fmt12(when)}.` };
}

/** Another of the list close enough to visit next, by angle on the sky. */
export function neighbor(m: Messier): Messier | null {
  const here = { azimuthDeg: m.raHours * 15, altitudeDeg: m.decDeg };
  const near = MESSIER.filter((o) => o !== m).map((o) => ({ o, d: separationDeg(here, { azimuthDeg: o.raHours * 15, altitudeDeg: o.decDeg }) }))
    .filter(({ d }) => d < 5).sort((a, b) => a.o.ease - b.o.ease || a.d - b.d)[0];
  return near?.o ?? null;
}

/** What else people call them. */
const ALSO: Readonly<Record<number, string>> = {
  1: "taurus a", 8: "hourglass", 17: "omega horseshoe lobster checkmark", 27: "apple core", 31: "great andromeda nebula",
  33: "pinwheel", 42: "great nebula sword", 44: "praesepe manger", 45: "seven sisters subaru", 57: "smoke ring", 64: "sleeping beauty evil eye", 87: "virgo a black hole", 102: "spindle",
};
const KIND_ALSO: Readonly<Record<MessierKind, string>> = {
  o: "open cluster", g: "globular cluster", x: "galaxy", c: "nebula", n: "open cluster nebula", p: "planetary nebula",
  r: "supernova remnant nebula", m: "star cloud milky way", d: "double star", a: "asterism",
};
/** By number, by name, by kind, by constellation or by catalogue. */
export function searchMessier(text: string): readonly Messier[] {
  const q = text.trim().toLowerCase().replace(/^the\s+/, "").replace(/^messier\s*/, "m").replace(/\s+/g, " ");
  if (q === "") return MESSIER;
  const n = /^m?\s?(\d{1,3})$/.exec(q)?.[1];
  if (n !== undefined && Number(n) <= 110) return MESSIER.filter((m) => m.n === Number(n));
  if (/^\d+$/.test(q)) return MESSIER.filter((m) => m.other.endsWith(` ${q}`));
  const forms = [q, q.replace(/ies$/, "y"), q.replace(/ae$/, "a"), q.replace(/s$/, "")];
  return MESSIER.filter((m) => {
    const words = [m.name, m.constellation, m.other, KIND_WORDS[m.kind], KIND_ALSO[m.kind], ALSO[m.n] ?? ""].map((w) => w.toLowerCase());
    return forms.some((f) => words.some((w) => w.includes(f)));
  });
}

/* ————— found ————— */

const KEY = "day4.messier";
/** Number to the evening it was found, "2026-12-24". */
export type Found = ReadonlyMap<number, string>;
/** What storage holds is not trusted: only sound entries are read back. */
export function readFound(raw: string | null): Found {
  const out = new Map<number, string>();
  for (const [, n, day] of (raw ?? "").slice(0, 4000).matchAll(/(?:^|,)(\d{1,3}):(\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]))(?=,|$)/g)) {
    if (Number(n) >= 1 && Number(n) <= 110) out.set(Number(n), day!);
  }
  return out;
}
export const writeFound = (f: Found): string => [...f].map(([n, day]) => `${n}:${day}`).join(",");
export function loadFound(): Found {
  try { return readFound(localStorage.getItem(KEY)); } catch { return new Map(); }
}
/** Whether the device really kept it. */
export function keepFound(f: Found): boolean {
  try {
    const text = writeFound(f);
    localStorage.setItem(KEY, text);
    return localStorage.getItem(KEY) === text;
  } catch {
    return false;
  }
}
/** Newest first. */
export const foundInOrder = (f: Found): readonly (readonly [Messier, string])[] =>
  [...f].map(([n, day], i) => ({ m: MESSIER[n - 1]!, day, i })).sort((a, b) => b.day.localeCompare(a.day) || b.i - a.i).map(({ m, day }) => [m, day]);
/** "1st", "2nd", "3rd", "11th", "101st". */
export const ordinal = (n: number): string =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
/** What the eye alone makes of the place, for Find it. */
export const bareEye = (m: Messier): string =>
  m.n === 45 ? "Your eye alone sees a tiny group of stars. Most people count six."
    : m.mag <= 4.6 && m.ease === 1 ? "On a dark night your eye alone sees a small misty patch here."
      : "Your eye alone may see nothing here. Aim the telescope at this place.";
export const foundWords = (many: number): string =>
  many === 0 ? "110 to find" : many === 110 ? "You have found all 110" : `${many} of 110 found`;
