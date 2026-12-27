/**
 * LOOK UP TOGETHER, the reckoning (DEC-094): one thing two people can see at one
 * moment, though they are in different places, at an hour kind to both. Pure.
 * The message it writes names no place: only the two clocks, and where to look.
 */
import { civilIn, civil } from "../engine/civil";
import { separationDeg, sunAltitude } from "../engine/nightsky";
import { fmt12 } from "./clock12";
import type { FindSky, SkyThing } from "./findit-contract";
import type { Station } from "./location";
import { whereWords } from "./tonight";

const HOUR = 3_600_000, DAY = 24 * HOUR, STEP = HOUR / 4;
/** The Sun this low, and the sky that findsky.ts answers with has its stars. */
const DARK_ENOUGH_ALTITUDE_DEG = -6;
/** After this long with no shared dark there will be none: the year has gone round. */
const YEAR_DAYS = 367;

export interface Meeting {
  readonly at: number;
  /** The same thing, as each will find it. */
  readonly here: SkyThing;
  readonly there: SkyThing;
}

const readAt = (at: number, tz?: string) => (tz === undefined ? civil(at) : civilIn(tz, at));

/** What an hour costs whoever must be up at it: nothing in the evening, most at three in the morning. */
export function unkind(hour: number): number {
  if (hour >= 22) return hour - 22;
  if (hour < 3) return hour + 2;
  if (hour < 5.5) return 5 - (hour - 3) * 1.6;
  if (hour < 9) return 1;
  return Math.max(0, 19 - hour) / 2; // supper, and the drive home
}
const hourAt = (at: number, s: Station): number => { const c = readAt(at, s.tz); return c.hour + c.minute / 60; };

/** The Moon is what two people look at; then a planet, best one nobody can mistake;
 * then the stars. Being low costs less than the step from any planet to the stars. */
export function plain(a: SkyThing, b: SkyThing): number {
  const { kind, name } = a.target;
  const rank = kind === "moon" ? 0 : kind === "planet" ? (name === "Venus" || name === "Jupiter" ? 2 : 2.5) : 4.5;
  return rank + (Math.min(a.direction.altitudeDeg, b.direction.altitudeDeg) < 15 ? 1.5 : 0);
}

const bothBelow = (altitudeDeg: number, at: number, a: Station, b: Station): boolean =>
  sunAltitude(at, a.lat, a.lon) < altitudeDeg && sunAltitude(at, b.lat, b.lon) < altitudeDeg;
/** The Sun moves 15 degrees an hour at most, so in the 22 and a half minutes from the
 * middle of four quarter hours to either end, under 6: a Sun higher than this at the
 * middle is not down at any of the four. */
const NEAR_DARK_ALTITUDE_DEG = DARK_ENOUGH_ALTITUDE_DEG + 6.5;

/** The quarter hours of the day that begins at `from` at which it is dark for both. */
function sharedDark(from: number, a: Station, b: Station): number[] {
  const dark: number[] = [];
  for (let four = Math.ceil(from / STEP) * STEP; four < from + DAY; four += 4 * STEP) {
    if (!bothBelow(NEAR_DARK_ALTITUDE_DEG, four + 1.5 * STEP, a, b)) continue;
    for (let at = four; at < four + 4 * STEP && at < from + DAY; at += STEP) if (bothBelow(DARK_ENOUGH_ALTITUDE_DEG, at, a, b)) dark.push(at);
  }
  return dark;
}

/** What it costs to wait for the next night: with this, what is left of tonight is
 * kept while either end of it is a decent hour, late evening or early morning, and
 * nobody is asked out at three when tomorrow evening would do. */
const WAIT = 6;

/** The best of those moments. */
function best(dark: readonly number[], here: Station, there: Station, sky: FindSky): Meeting | null {
  let later = false;
  const times = dark.map((at, i) => {
    if (i > 0 && at - dark[i - 1]! > STEP) later = true; // it was light between: another night
    const a = unkind(hourAt(at, here)), b = unkind(hourAt(at, there));
    return { at, cost: 1.5 * Math.max(a, b) + Math.min(a, b) + (later ? WAIT : 0) };
  });
  times.sort((a, b) => a.cost - b.cost || a.at - b.at);
  let found: Meeting | null = null, least = Infinity;
  for (const { at, cost } of times) {
    if (cost >= least) break;
    const theirs = sky.moment(at, there).things;
    for (const mine of sky.moment(at, here).things) {
      const same = theirs.find((t) => t.target.kind === mine.target.kind && t.target.name === mine.target.name);
      if (same === undefined || cost + plain(mine, same) >= least) continue;
      least = cost + plain(mine, same);
      found = { at, here: mine, there: same };
    }
  }
  return found;
}

/** The first night, from `from` on, on which both can see one thing; null when no night of the year will do. */
export function meet(from: number, here: Station, there: Station, sky: FindSky): Meeting | null {
  for (let d = 0; d < YEAR_DAYS; d++) {
    const found = best(sharedDark(from + d * DAY, here, there), here, there, sky);
    if (found !== null) return found;
  }
  return null;
}

/** Where to look from for another night: the end of the dark they share at `at`. Where
 * that dark has no end, the middle of the next day by it. */
export function afterNight(at: number, here: Station, there: Station): number {
  const dark = sharedDark(at, here, there), light = dark.findIndex((t, i) => t !== dark[0]! + i * STEP);
  const end = (light < 0 ? dark.at(-1)! : dark[light - 1]!) + STEP;
  return end < at + DAY ? end : at + DAY / 2;
}

/** The stars far enough from the Moon to be drawn beside it, for it is drawn larger than it is. */
export const besideMoon = <T extends { readonly direction: SkyThing["direction"] }>(stars: readonly T[], moon: SkyThing["direction"]): T[] =>
  stars.filter((s) => separationDeg(s.direction, moon) > 6);

/** How far the Moon's face is turned, clockwise, for whoever sees it there: its
 * north keeps to the pole of the sky, so over Sydney it hangs upside down. */
export function faceTurn({ azimuthDeg, altitudeDeg }: SkyThing["direction"], lat: number): number {
  const r = Math.PI / 180, az = -azimuthDeg * r, alt = altitudeDeg * r;
  return Math.atan2(Math.sin(az) * Math.cos(lat * r), Math.sin(lat * r) * Math.cos(alt) - Math.cos(lat * r) * Math.sin(alt) * Math.cos(az));
}

/* ————— the words ————— */

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
const dayNumber = (at: number, tz?: string): number => { const c = readAt(at, tz); return Math.round(Date.UTC(c.year, c.month, c.day) / DAY); };

/** "Tonight", "Tomorrow morning", "Saturday", "Friday, January 8": the day as someone there will say it. */
export function dayWord(at: number, now: number, tz?: string): string {
  const c = readAt(at, tz), away = dayNumber(at, tz) - dayNumber(now, tz);
  if (away === 0) return c.hour >= 17 || c.hour < 5 ? "Tonight" : c.hour < 12 ? "This morning" : "Today";
  if (away === 1 && c.hour >= 17) return "Tomorrow night";
  if (away === 1 && c.hour >= 5 && c.hour < 12) return "Tomorrow morning";
  return plainDay(at, now, tz);
}
/** The same with no "tonight" in it, for when the two are not on one day. */
export function plainDay(at: number, now: number, tz?: string): string {
  const c = readAt(at, tz), name = WEEKDAYS[c.weekday]!;
  return dayNumber(at, tz) - dayNumber(now, tz) < 7 ? name : `${name}, ${MONTHS[c.month]} ${c.day}`;
}

export const inline = (title: string): string => title.replace(/^The /, "the ");

/** What is sent. It says when, what and where to look, and no more about either of them. */
export function message(m: Meeting, now: number, here: Station, there: Station): string {
  const theirs = fmt12(m.at, there.tz), mine = fmt12(m.at, here.tz);
  const day = dayWord(m.at, now, there.tz);
  const when = dayNumber(m.at, there.tz) !== dayNumber(m.at, here.tz)
    ? `On ${plainDay(m.at, now, there.tz)} at ${theirs} your time (${plainDay(m.at, now, here.tz)}, ${mine} for me)`
    : `${/^(To|This)/.test(day) ? day : `On ${day}`} at ${theirs}${theirs === mine ? "" : ` your time, ${mine} mine`}`;
  return `${when}, let's look at ${inline(m.there.title)} together. ${whereWords(m.there.direction)} I'll be looking at the same moment.`;
}
/** For two who never have one thing well up in the dark at one moment. */
export const APART_WORDS = "I looked up at the night sky and thought of you. When it gets dark where you are, look up too.";
