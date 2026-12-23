/**
 * BEGIN TONIGHT — at most three things that are really up, in plain words
 * (DEC-073, SEAM-004).
 *
 * Honest by construction:
 *  - Every direction and time belongs to one instant, `viewAt`: this minute if
 *    the sky is dark, otherwise the first dark minute to come.
 *  - "Up until" stops at daybreak. A star that sets at noon is not "up until
 *    noon" to anyone looking for it.
 *  - Star patterns are placed and timed by their brightest star, exactly as
 *    the Constellations view does, so the two never disagree. A pattern whose
 *    words send the eye to a second star waits until that star is up as well.
 *
 * Pure. Clock words follow the zone in use, as everywhere (engine/civil.ts).
 */
import {
  localSidereal, magnitude, moonLight, nightAround, separationDeg, setWithinDay, wandererPlace,
  type Night, type Place, type Wanderer,
} from "../engine/nightsky";
import { activeZone, civil, civilDayKey } from "../engine/civil";
import { frame } from "../engine/frame";
import { fmt12 } from "./clock12";
import { altAz, CONSTELLATIONS, DARK_ENOUGH_ALTITUDE_DEG, skyEntry, type Constellation } from "./constellations";
import type { Station } from "./location";
import { dailySign, heightWords, WEEKDAYS, windWord } from "./signs";
import { spot } from "./spots";
import { PATTERNS, verseFor, wordsFor, type TargetWords } from "./stories";
import type { Verse } from "./verse";
import type { SkyDirection, SkyTarget, TargetLocator, TonightPlan, TonightPlanner, TonightStop } from "./tonight-contract";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Nothing lower is offered: roofs, trees and haze own the bottom of the sky. */
const FLOOR_DEG = 10;
const COMFORT_LOW_DEG = 15;
const COMFORT_HIGH_DEG = 75;
const MIN_UP = 30 * MINUTE;
const THIN_MOON = 0.06;
const MAX_STOPS = 3;
/** Above this sun altitude only the brighter stars have come out. */
const FULLY_DARK_DEG = -12;

/** Told by one bright star, so out at first dark. A shape waits for its fainter
 * stars, and nobody should be sent to look for the Dipper before it is there. */
const FIRST_OUT: ReadonlySet<string> = new Set([
  "Canis Major", "Lyra", "Aquila", "Boötes", "Auriga", "Centaurus", "Carina", "Eridanus",
]);

export { heightWords };

export function whereWords(d: SkyDirection): string {
  return d.altitudeDeg > COMFORT_HIGH_DEG
    ? `Look nearly straight up, a little toward the ${windWord(d.azimuthDeg)}.`
    : `Look ${windWord(d.azimuthDeg)}, ${heightWords(d.altitudeDeg)}.`;
}

/** "11:32 pm"; the weekday joins only when the hour alone could mislead. */
const clock = (t: number, sayDay: boolean): string =>
  `${fmt12(t)}${sayDay ? ` ${WEEKDAYS[civil(t).weekday] as string}` : ""}`;

const NOWHERE: SkyDirection = { azimuthDeg: 0, altitudeDeg: -90 };

const pattern = (name: string): Constellation | undefined => CONSTELLATIONS.find((c) => c.name === name);

const wanderer = (target: SkyTarget): Wanderer | null => {
  if (target.kind === "moon") return "Moon";
  switch (target.name) {
    case "Mercury": case "Venus": case "Mars": case "Jupiter": case "Saturn": return target.name;
    default: return null;
  }
};

/** Where a target stands. An unknown name answers straight down, so nothing
 * can send a person out to look for it. */
export const locate: TargetLocator = (target, at, station) => {
  try {
    let place: Place;
    if (target.kind === "spot") {
      const s = spot(target.name);
      if (s === null) return NOWHERE;
      place = altAz(s.raHours, s.decDeg, localSidereal(at, station.lon), station.lat);
    } else if (target.kind === "constellation") {
      const c = pattern(target.name);
      if (c === undefined) return NOWHERE;
      place = altAz(c.raHours, c.decDeg, localSidereal(at, station.lon), station.lat);
    } else {
      const body = wanderer(target);
      if (body === null) return NOWHERE;
      place = wandererPlace(body, at, station.lat, station.lon);
    }
    return Number.isFinite(place.altitudeDeg) && Number.isFinite(place.azimuthDeg)
      ? { azimuthDeg: ((place.azimuthDeg % 360) + 360) % 360, altitudeDeg: place.altitudeDeg }
      : NOWHERE;
  } catch {
    return NOWHERE;
  }
};

interface Candidate {
  readonly target: SkyTarget;
  readonly words: TargetWords;
  readonly direction: SkyDirection;
  /** null: it does not set within a day. */
  readonly setsAt: number | null;
  readonly ease: number;
}

/** Neck and rooftop: what altitude costs. */
const awkward = (altitudeDeg: number): number =>
  altitudeDeg < COMFORT_LOW_DEG ? 4 : altitudeDeg < 22 ? 2.5 : altitudeDeg > COMFORT_HIGH_DEG ? 2 : 0;

/** Bright enough to be easy, on a scale shared with StarPattern.ease; null when not. */
function planetEase(name: Wanderer, mag: number): number | null {
  // Mercury is offered only when it is both bright and clear of the twilight;
  // the altitude floor sees to the second.
  if (name === "Mercury") return mag <= 0 ? 9 : null;
  if (mag > 1.3) return null;
  return 13 - mag;
}

/** This near a bright Moon, faint stars are lost in its light. */
const GLARE_DEG = 15;
const isMoonlit = (moonFraction: number, moonAt: SkyDirection): boolean => moonFraction > 0.5 && moonAt.altitudeDeg > 0;

/** Six faint stars do not survive dusk, nor any faint pattern a bright Moon close by. */
const drowned = (name: string, duskOnly: boolean, inGlare: boolean): boolean =>
  (name === "Pleiades" && duskOnly) || (inGlare && PATTERNS[name]?.faint === true);

/** Every star the words send the eye to must be up, not only the one tracked. */
const allUp = (words: (typeof PATTERNS)[string] | undefined, lstHours: number, latitudeDeg: number): boolean =>
  !(words?.also ?? []).some((s) => altAz(s.raHours, s.decDeg, lstHours, latitudeDeg).altitudeDeg < FLOOR_DEG);

function candidates(viewAt: number, station: Station, moonFraction: number, duskOnly: boolean): Candidate[] {
  const { lat, lon } = station;
  const out: Candidate[] = [];
  const offer = (target: SkyTarget, direction: SkyDirection, ease: number, setsAt: () => number | null): void => {
    if (direction.altitudeDeg < FLOOR_DEG) return;
    const words = wordsFor(target, moonFraction);
    if (words === null) return;
    const set = setsAt();
    if (set !== null && set - viewAt < MIN_UP) return;
    out.push({ target, words, direction, setsAt: set, ease: ease - awkward(direction.altitudeDeg) });
  };

  const moon: SkyTarget = { kind: "moon", name: "Moon" };
  const moonAt = locate(moon, viewAt, station);
  if (moonFraction >= THIN_MOON) offer(moon, moonAt, 30, () => setWithinDay("Moon", viewAt, lat, lon));

  for (const name of ["Venus", "Jupiter", "Mars", "Saturn", "Mercury"] as const) {
    const mag = magnitude(name, viewAt), easy = planetEase(name, mag);
    if (easy === null) continue;
    // A dim Mars comes out after the bright stars do.
    const ease = easy - (duskOnly && mag > 0.2 ? 8 : 0);
    const target: SkyTarget = { kind: "planet", name };
    offer(target, locate(target, viewAt, station), ease, () => setWithinDay(name, viewAt, lat, lon));
  }

  const lst = localSidereal(viewAt, lon);
  const moonlit = isMoonlit(moonFraction, moonAt);
  for (const [name, words] of Object.entries(PATTERNS)) {
    const c = pattern(name);
    if (c === undefined) continue;
    const target: SkyTarget = { kind: "constellation", name };
    const direction = locate(target, viewAt, station);
    if (!allUp(words, lst, lat)) continue;
    const inGlare = moonlit && separationDeg(direction, moonAt) < GLARE_DEG;
    if (drowned(name, duskOnly, inGlare)) continue;
    const washed = words.faint && (duskOnly || moonlit) ? 3 : 0;
    const early = duskOnly && !FIRST_OUT.has(name) ? 6 : 0;
    offer(target, direction, words.ease - washed - early - (inGlare ? 4 : 0), () => {
      const wait = skyEntry(c, lst, lat).untilMillis;
      return wait === null ? null : viewAt + wait;
    });
  }
  return out.sort((a, b) => b.ease - a.ease);
}

/** Variety before rank: the Moon, a planet (two on a moonless night), and a
 * star pattern; then whatever is easiest fills an empty place. */
function choose(all: readonly Candidate[]): Candidate[] {
  const of = (kind: SkyTarget["kind"]): Candidate[] => all.filter((c) => c.target.kind === kind);
  const moon = of("moon").slice(0, 1);
  const picked = [...moon, ...of("planet").slice(0, moon.length > 0 ? 1 : 2), ...of("constellation").slice(0, 1)];
  for (const c of all) {
    if (picked.length >= MAX_STOPS) break;
    if (!picked.includes(c)) picked.push(c);
  }
  return picked.slice(0, MAX_STOPS).sort((a, b) => b.ease - a.ease);
}

/** "all night", "until daybreak" or "until 11:32 pm". */
function lasting(c: Pick<Candidate, "setsAt">, viewAt: number, night: Night): string {
  if (c.setsAt === null) return "all night";
  if (night.until !== null && c.setsAt >= night.until) return "until daybreak";
  return `until ${clock(c.setsAt, c.setsAt - viewAt >= 18 * HOUR)}`;
}

function headline(c: Candidate, viewAt: number, night: Night, waiting: boolean): string {
  // An invitation, not a report; and "in the east until daybreak" was untrue of
  // a thing that crosses the whole sky by then.
  const d = c.direction, name = c.words.title.replace(/^The /, "the ");
  const place = d.altitudeDeg > COMFORT_HIGH_DEG ? "nearly straight up" : windWord(d.azimuthDeg);
  return waiting ? `After dark, look ${place} for ${name}.`
    : `Look ${place} for ${name}. ${c.words.plural === true ? "They are" : "It is"} up ${lasting(c, viewAt, night)}.`;
}

interface Moment {
  readonly viewAt: number;
  readonly night: Night;
  readonly darkening: boolean;
}

/** After dusk the sky is still darkening; before dawn it is not. */
const stillDarkening = (duskOnly: boolean, viewAt: number, night: Night): boolean =>
  duskOnly && (night.until === null || viewAt - night.from < night.until - viewAt);

/** Every word and shape of one stop, for one moment. */
function stopOf(c: Pick<Candidate, "target" | "words" | "direction" | "setsAt">, verse: Verse, now: Moment, station: Station): TonightStop {
  const shape = c.target.kind === "moon" ? frame(now.viewAt, station.lat, station.lon).moon : null;
  return {
    target: c.target,
    direction: c.direction,
    title: c.words.title,
    where: whereWords(c.direction),
    until: `Up ${lasting(c, now.viewAt, now.night)}`,
    lookFor: c.target.kind === "constellation" && now.darkening
      ? `${c.words.lookFor} The brightest stars show first, and more come out as the sky darkens.`
      : c.words.lookFor,
    story: c.words.story,
    verse,
    ...(shape === null ? {} : { moon: { illuminatedFraction: shape.illuminatedFraction, brightLimbRad: shape.brightLimbRad } }),
  };
}

/**
 * A stop the viewer is still reading, made again for `at` with the verse it
 * had, though the plan may have moved on to other things. Null when it is not
 * dark or the thing is down: there is nothing true left to say of finding it.
 */
export function stopAgain(old: Pick<TonightStop, "target" | "verse">, at: number, station: Station): TonightStop | null {
  try {
    const { lat, lon } = station;
    const night = nightAround(at, lat, lon, DARK_ENOUGH_ALTITUDE_DEG);
    const direction = locate(old.target, at, station);
    const { fraction } = moonLight(at);
    const words = wordsFor(old.target, fraction);
    const deep = nightAround(at, lat, lon, FULLY_DARK_DEG);
    const duskOnly = deep === null || deep.from > at;
    if (night === null || night.from > at || direction.altitudeDeg <= 0 || words === null) return null;
    let setsAt: number | null;
    if (old.target.kind === "constellation") {
      const c = pattern(old.target.name);
      if (c === undefined) return null;
      const lst = localSidereal(at, lon);
      const moonAt = locate({ kind: "moon", name: "Moon" }, at, station);
      const inGlare = isMoonlit(fraction, moonAt) && separationDeg(direction, moonAt) < GLARE_DEG;
      if (!allUp(PATTERNS[old.target.name], lst, lat) || drowned(old.target.name, duskOnly, inGlare)) return null;
      const wait = skyEntry(c, lst, lat).untilMillis;
      setsAt = wait === null ? null : at + wait;
    } else {
      const body = wanderer(old.target);
      if (body === null) return null;
      setsAt = setWithinDay(body, at, lat, lon);
    }
    const darkening = stillDarkening(duskOnly, at, night);
    return stopOf({ target: old.target, words, direction, setsAt }, old.verse, { viewAt: at, night, darkening }, station);
  } catch {
    return null;
  }
}

function plan(at: number, station: Station): TonightPlan {
  const { lat, lon } = station;
  const sign = dailySign(at, station);
  const night = nightAround(at, lat, lon, DARK_ENOUGH_ALTITUDE_DEG);
  if (night === null) {
    return {
      state: "none", viewAt: at, stops: [], sign,
      headline: "No dark sky tonight.",
      line: "The sun does not sink low enough here for the stars to show. Darker nights will return.",
    };
  }
  const waiting = night.from > at;
  const viewAt = waiting ? night.from : at;
  const { fraction } = moonLight(viewAt);
  // Dusk or dawn: the sun is between "dark enough" and properly down.
  const deep = nightAround(viewAt, lat, lon, FULLY_DARK_DEG);
  const duskOnly = deep === null || deep.from > viewAt;
  const chosen = choose(candidates(viewAt, station, fraction, duskOnly));
  const first = chosen[0];
  if (first === undefined) {
    return {
      state: "none", viewAt, stops: [], sign,
      headline: "Nothing easy to find just now.",
      line: "No bright planet or well-known star is high enough yet. Try again in an hour or two.",
    };
  }
  const now: Moment = { viewAt, night, darkening: stillDarkening(duskOnly, viewAt, night) };
  const used = new Set<string>();
  const stops = chosen.map((c): TonightStop => {
    const verse = verseFor(c.words, used);
    used.add(verse.reference);
    return stopOf(c, verse, now, station);
  });
  const nearlyDay = night.until !== null && night.until - viewAt < MIN_UP;
  return {
    state: waiting ? "waiting" : "dark",
    viewAt, stops, sign,
    headline: headline(first, viewAt, night, waiting),
    line: waiting
      ? `Dark enough from ${clock(viewAt, civilDayKey(viewAt) !== civilDayKey(at))}.`
      : nearlyDay ? "Go soon. Daylight is on its way." : "Go look.",
  };
}

const cache = new Map<string, TonightPlan>();
const CACHE_MAX = 24;

/**
 * The plan for the minute holding `at`. A ticking page asks every second, so
 * the minute is the unit of truth: `viewAt` is its start when it is dark now.
 */
export const tonightPlan: TonightPlanner = (at, station) => {
  const minute = Math.floor(at / MINUTE) * MINUTE;
  const key = `${minute}|${station.lat}|${station.lon}|${activeZone() ?? ""}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let made: TonightPlan;
  try {
    made = plan(minute, station);
  } catch {
    // An instant or place outside what the engine can answer.
    made = {
      state: "none", viewAt: at, stops: [],
      headline: "No sky to show for this time and place.",
      line: "Choose another time or place and try again.",
      sign: dailySign(at, station),
    };
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, made);
  return made;
};
