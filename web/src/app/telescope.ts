/**
 * SET UP MY TELESCOPE, the thinking side. Pure: a place and an instant in, the
 * numbers and plain words out. The screen is app/scope.ts.
 *
 * Honest by construction:
 *  - Numbers to be typed are for the real clock, now. Everything in the sky is
 *    for one instant: now if it is dark, else the first dark to come, and said.
 *  - Nothing is offered while the Sun is up. A telescope turned to the Sun
 *    blinds in an instant.
 */
import { civil, civilOffsetHours } from "../engine/civil";
import { moonLight, nightAround, separationDeg, sunAltitude, type Wanderer } from "../engine/nightsky";
import { aimAtFixed, aimAtWanderer, litFraction, poleStar, ringTilt, type Aim } from "../engine/telescope";
import { fmt12s } from "./clock12";
import { DARK_ENOUGH_ALTITUDE_DEG } from "./constellations";
import type { Station } from "./location";
import { ALIGN_STARS, SHOWPIECES, type AlignStar } from "./spots";
import { whereWords } from "./tonight";
import type { SkyTarget } from "./tonight-contract";
import { windWord } from "./signs";

export type ScopeKind = "computer" | "hand";
export type ScopeStep = "type" | "finder" | "pole" | "stars" | "first";

export const stepsFor = (kind: ScopeKind, equatorial: boolean): readonly ScopeStep[] => [
  kind === "computer" ? "type" : "finder",
  ...(equatorial ? ["pole" as const] : []),
  ...(kind === "computer" ? ["stars" as const] : []),
  "first",
];

/* ————— numbers to type ————— */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n: number): string => String(n).padStart(2, "0");

/** 32.7555 north: "32° 45′ North". Rounded to the minute, which is a mile. */
export function degMin(value: number, kind: "lat" | "lon"): string {
  const all = Math.round(Math.abs(value) * 60);
  const side = kind === "lat" ? (value < 0 ? "South" : "North") : value < 0 ? "West" : "East";
  return `${Math.floor(all / 60)}° ${two(all % 60)}′ ${side}`;
}

/** "−6", "+5:30", "0". */
export function hoursWords(h: number): string {
  const all = Math.round(Math.abs(h) * 60);
  if (all === 0) return "0";
  return `${h < 0 ? "−" : "+"}${Math.floor(all / 60)}${all % 60 === 0 ? "" : `:${two(all % 60)}`}`;
}

export interface ZoneFacts {
  /** What a controller calls the time zone: the winter one, whatever the season. */
  readonly standard: number;
  readonly summer: boolean;
}
export function zoneFacts(at: number): ZoneFacts {
  const { year } = civil(at);
  const now = civilOffsetHours(at);
  const standard = Math.min(now, civilOffsetHours(Date.UTC(year, 0, 15)), civilOffsetHours(Date.UTC(year, 6, 15)));
  return { standard, summer: now - standard > 0.01 };
}

export interface TypedRow {
  readonly id: "time" | "date" | "zone" | "summer" | "lat" | "lon";
  readonly label: string;
  readonly value: string;
  readonly also: string;
}
export function typedRows(at: number, station: Station): readonly TypedRow[] {
  const c = civil(at), z = zoneFacts(at);
  return [
    { id: "time", label: "Time", value: fmt12s(at), also: `24-hour clock: ${two(c.hour)}:${two(c.minute)}` },
    { id: "date", label: "Date", value: `${MONTHS[c.month]} ${c.day}, ${c.year}`, also: `Month first: ${two(c.month + 1)}/${two(c.day)}/${c.year}` },
    { id: "summer", label: "Daylight saving", value: z.summer ? "Yes" : "No", also: `Some controllers say ${z.summer ? "Daylight" : "Standard"}.` },
    { id: "zone", label: "Time zone", value: `UTC ${hoursWords(z.standard)}`, also: "Hours from Greenwich, before any daylight saving." },
    { id: "lon", label: "Longitude", value: degMin(station.lon, "lon"), also: `In decimals: ${station.lon.toFixed(2)}` },
    { id: "lat", label: "Latitude", value: degMin(station.lat, "lat"), also: `In decimals: ${station.lat.toFixed(2)}` },
  ];
}

/* ————— the instant the sky is described for ————— */

export interface SkyTime {
  /** none: no dark within a day. */
  readonly state: "dark" | "waiting" | "none";
  readonly viewAt: number;
  /** The Sun is up, or so nearly that a tube could find it. */
  readonly sunUp: boolean;
}
export function skyTime(at: number, { lat, lon }: Station): SkyTime {
  const sunUp = sunAltitude(at, lat, lon) > -1;
  const night = nightAround(at, lat, lon, DARK_ENOUGH_ALTITUDE_DEG);
  if (night === null) return { state: "none", viewAt: at, sunUp };
  return night.from <= at ? { state: "dark", viewAt: at, sunUp } : { state: "waiting", viewAt: night.from, sunUp };
}

/* ————— the pole ————— */

export interface PoleFacts {
  readonly star: "Polaris" | "Sigma Octantis";
  readonly north: boolean;
  /** Degrees to set on the mount's tilt scale. */
  readonly tilt: number;
  /** Clockwise from the top, degrees, as the bare eye would see it. */
  readonly eyeDeg: number;
  /** The same through a polar scope, which turns the view upside down. */
  readonly scopeDeg: number;
  readonly hourAngle: string;
  readonly offMinutes: number;
}

const hm = (hours: number): string => {
  const all = Math.round(hours * 60) % 1440;
  return `${Math.floor(all / 60)}h ${two(all % 60)}m`;
};

export function poleFacts(at: number, { lat, lon }: Station): PoleFacts {
  const p = poleStar(at, lat, lon);
  const north = lat >= 0;
  // Facing north the sky turns to the left over the pole; facing south, right.
  const eyeDeg = (((north ? -1 : 1) * p.hourAngle * 15) % 360 + 360) % 360;
  return {
    star: north ? "Polaris" : "Sigma Octantis", north, tilt: Math.abs(lat),
    eyeDeg, scopeDeg: (eyeDeg + 180) % 360,
    hourAngle: hm(p.hourAngle), offMinutes: Math.round(p.offDeg * 60),
  };
}

/** "4 o'clock", "half past 4": as near as a hand can set it. */
export function clockWords(cwDeg: number): string {
  const halves = Math.round((((cwDeg % 360) + 360) % 360) / 15) % 24;
  const h = Math.floor(halves / 2) || 12;
  return halves % 2 === 0 ? `${h} o'clock` : `half past ${h}`;
}

/* ————— where ————— */

export function whereLine(d: { readonly azimuthDeg: number; readonly altitudeDeg: number }): string {
  const w = whereWords(d).replace(/^Look /, "").replace(/\.$/, "");
  return w.charAt(0).toUpperCase() + w.slice(1);
}
/** For a level, a setting circle or a compass app. */
export const numbersLine = (d: { readonly azimuthDeg: number; readonly altitudeDeg: number }): string =>
  `Height ${Math.round(d.altitudeDeg)}°. Direction ${Math.round(d.azimuthDeg) % 360}° (${windWord(d.azimuthDeg)}).`;
export function circlesLine(a: Aim): string {
  const all = Math.round(Math.abs(a.decDeg) * 60);
  return `RA ${hm(a.raHours)}. Dec ${a.decDeg < 0 ? "−" : "+"}${Math.floor(all / 60)}° ${two(all % 60)}′.`;
}

/* ————— stars to line up on ————— */

const MINUTE = 60_000;
const LOW = 20, HIGH = 70;

export interface AlignPick {
  readonly star: AlignStar;
  readonly aim: Aim;
}

/**
 * Two stars and a spare. Well up, clear of haze and of straight overhead where
 * a mount is clumsy; far apart, since two close together fix nothing between
 * them; bright; and still well placed when a slow evening gets to them.
 */
export function alignStars(at: number, station: Station, not: ReadonlySet<string> = new Set()): readonly AlignPick[] {
  const { lat, lon } = station;
  const good: (AlignPick & { readonly own: number })[] = [];
  for (const star of ALIGN_STARS) {
    if (not.has(star.name)) continue;
    const aim = aimAtFixed(star.raHours, star.decDeg, at, lat, lon);
    if (aim.altitudeDeg < LOW || aim.altitudeDeg > HIGH) continue;
    const later = aimAtFixed(star.raHours, star.decDeg, at + 40 * MINUTE, lat, lon).altitudeDeg;
    if (later < LOW - 3 || later > HIGH + 8) continue;
    good.push({ star, aim, own: -star.mag * 0.8 - Math.abs(aim.altitudeDeg - 45) / 25 });
  }
  let best: readonly [typeof good[number], typeof good[number]] | null = null, top = -Infinity;
  for (let i = 0; i < good.length; i++) {
    for (let j = i + 1; j < good.length; j++) {
      const a = good[i]!, b = good[j]!, apart = separationDeg(a.aim, b.aim);
      if (apart < 40) continue;
      const round = Math.abs((((a.aim.azimuthDeg - b.aim.azimuthDeg) % 360) + 540) % 360 - 180);
      const score = a.own + b.own - Math.abs(apart - 90) / 30 - (round > 160 ? 1.5 : 0);
      if (score > top) { top = score; best = [a, b]; }
    }
  }
  if (best === null) return [...good].sort((a, b) => b.own - a.own).slice(0, 1);
  const pair = [...best].sort((a, b) => a.star.mag - b.star.mag);
  const spare = good.filter((g) => !pair.includes(g))
    .map((g) => ({ g, room: Math.min(...pair.map((p) => separationDeg(p.aim, g.aim))) }))
    .filter(({ room }) => room >= 25)
    .sort((a, b) => b.g.own + b.room / 40 - (a.g.own + a.room / 40))[0]?.g;
  return spare === undefined ? pair : [...pair, spare];
}

/* ————— first looks ————— */

export interface FirstLook {
  readonly title: string;
  /** What to choose on a hand controller. */
  readonly code: string;
  readonly target: SkyTarget;
  readonly aim: Aim;
  readonly see: string;
}

function moonSee(fraction: number): string {
  if (fraction > 0.93) return "Very bright, and flat-looking when it is full. The dark seas show best.";
  return "Mountains and craters. Look along the line between light and dark, where the shadows are longest.";
}
function saturnSee(tilt: number): string {
  if (tilt < 2) return "A small gold ball. Its rings are edge on to us just now, so they almost vanish.";
  return tilt < 8
    ? "A small gold ball with its rings. They are nearly edge on this year, like a thin line through it."
    : "A small gold ball with a ring round it. Use a medium power.";
}
function venusSee(lit: number): string {
  const shape = lit < 0.4 ? "crescent" : lit < 0.6 ? "half moon" : "moon that is not quite full";
  return `Blinding white and shaped like a tiny ${shape}. It has phases, as the Moon has.`;
}

export function firstLooks(at: number, station: Station, most = 5): readonly FirstLook[] {
  const { lat, lon } = station;
  const out: (FirstLook & { readonly worth: number })[] = [];
  // A thing seen through less air is a sharper thing.
  const height = (alt: number): number => (alt < 25 ? -2 : alt > 80 ? -1 : 0);
  const { fraction } = moonLight(at);
  const moon = aimAtWanderer("Moon", at, lat, lon);
  if (fraction >= 0.06 && moon.altitudeDeg >= 12) {
    out.push({ title: "The Moon", code: "Moon", target: { kind: "moon", name: "Moon" }, aim: moon, see: moonSee(fraction), worth: 11 });
  }
  const planet = (name: Wanderer, worth: number, see: () => string): void => {
    const aim = aimAtWanderer(name, at, lat, lon);
    if (aim.altitudeDeg < 12) return;
    out.push({ title: name, code: name, target: { kind: "planet", name }, aim, see: see(), worth: worth + height(aim.altitudeDeg) });
  };
  planet("Saturn", 10.5, () => saturnSee(ringTilt(at)));
  planet("Jupiter", 10.4, () => "A cream ball with darker stripes, and up to four tiny moons in a line beside it.");
  planet("Venus", 7, () => venusSee(litFraction("Venus", at)));
  planet("Mars", 5.5, () => "A very small orange ball. Use your highest power and look for a while.");
  const washed = moon.altitudeDeg > 0 && fraction > 0.5;
  for (const s of SHOWPIECES) {
    const aim = aimAtFixed(s.raHours, s.decDeg, at, lat, lon);
    if (aim.altitudeDeg < 22 || (washed && s.faint)) continue;
    out.push({ title: s.name, code: s.code, target: { kind: "spot", name: s.name }, aim, see: s.see, worth: s.worth + height(aim.altitudeDeg) });
  }
  return out.sort((a, b) => b.worth - a.worth).slice(0, most);
}
