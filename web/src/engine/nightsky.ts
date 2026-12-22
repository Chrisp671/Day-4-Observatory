/**
 * The night, as a person standing in it needs it (DEC-073): when it is dark,
 * where a light stands, how bright it is, when it goes, and the instants a
 * date is noted for. Numbers only; the words live in app/tonight.ts and
 * app/signs.ts.
 *
 * Searches here are not free. Callers cache by the minute or by the night.
 */
import {
  AstroTime, Body, Equator, Horizon, Illumination, MoonPhase, Observer, Refraction, SearchAltitude,
  SearchMaxElongation, SearchRelativeLongitude, SearchRiseSet, SearchSunLongitude, Seasons, SiderealTime,
} from "astronomy-engine";

export type Wanderer = "Moon" | "Mercury" | "Venus" | "Mars" | "Jupiter" | "Saturn";

const BODIES: Readonly<Record<Wanderer, Body>> = {
  Moon: Body.Moon, Mercury: Body.Mercury, Venus: Body.Venus,
  Mars: Body.Mars, Jupiter: Body.Jupiter, Saturn: Body.Saturn,
};

const MINUTE = 60_000;
const DAY = 86_400_000;

export interface Place {
  readonly altitudeDeg: number;
  readonly azimuthDeg: number;
}

function placeBody(body: Body, at: number, lat: number, lon: number): Place {
  const date = new Date(at);
  const observer = new Observer(lat, lon, 0);
  const eq = Equator(body, date, observer, true, true);
  // The same refraction as frame() and planetBoard(), so no two parts of the
  // page can disagree about where a thing stands.
  const hor = Horizon(date, observer, eq.ra, eq.dec, "normal");
  return { altitudeDeg: hor.altitude, azimuthDeg: hor.azimuth };
}

export const wandererPlace = (name: Wanderer, at: number, lat: number, lon: number): Place =>
  placeBody(BODIES[name], at, lat, lon);

export const sunAltitude = (at: number, lat: number, lon: number): number =>
  placeBody(Body.Sun, at, lat, lon).altitudeDeg;

/** Apparent visual magnitude; smaller is brighter. */
export const magnitude = (name: Wanderer, at: number): number =>
  Illumination(BODIES[name], new Date(at)).mag;

/** Local apparent sidereal time in hours, not wrapped (altAz wraps it). */
export const localSidereal = (at: number, lon: number): number =>
  SiderealTime(new Date(at)) + lon / 15;

/** Lit fraction 0..1, and the phase angle: 0 new, 90 first quarter, 180 full. */
export function moonLight(at: number): { readonly fraction: number; readonly phaseDeg: number } {
  const date = new Date(at);
  return { fraction: Illumination(Body.Moon, date).phase_fraction, phaseDeg: MoonPhase(date) };
}

const horizonWithinDay = (dir: 1 | -1) =>
  (name: Wanderer, at: number, lat: number, lon: number): number | null =>
    SearchRiseSet(BODIES[name], new Observer(lat, lon, 0), dir, new Date(at), 1)?.date.getTime() ?? null;

/** The next set within a day, or null: it stays up. */
export const setWithinDay = horizonWithinDay(-1);
/** The next rise within a day, or null: it is up already, or stays down. */
export const riseWithinDay = horizonWithinDay(1);

/**
 * SearchAltitude works on the airless altitude; the page's darkness test reads
 * the refracted one. Below -1° the engine fades refraction linearly to zero at
 * the nadir, which inverts exactly.
 */
function airless(refractedDeg: number): number {
  const slope = Refraction("normal", -1) / 89;
  return (refractedDeg - 90 * slope) / (1 + slope);
}

export interface Night {
  /** First whole minute of dark; when already dark, the one that began it. */
  readonly from: number;
  /** When the light returns; null when that is more than a day away. */
  readonly until: number | null;
}

/**
 * The dark spell holding `at`, or else the next to begin within a day; null
 * when there is none. Every instant of one night gets the same answer. Where
 * the dark began more than a day before (polar night), `from` is `at`.
 */
export function nightAround(at: number, lat: number, lon: number, sunBelowDeg: number): Night | null {
  const observer = new Observer(lat, lon, 0);
  const target = airless(sunBelowDeg);
  const cross = (dir: 1 | -1, start: number, days: number): number | null =>
    SearchAltitude(Body.Sun, observer, dir, new Date(start), days, target)?.date.getTime() ?? null;
  const dark = (t: number): boolean => sunAltitude(t, lat, lon) < sunBelowDeg;

  // A crossing is good to a fraction of a second; two seconds is past it.
  // Then the whole minute a clock will show, if it is still dark by then.
  const settle = (crossing: number): number => {
    const minute = Math.ceil((crossing + 2000) / MINUTE) * MINUTE;
    return dark(minute) ? minute : crossing + 2000;
  };

  if (dark(at)) {
    const began = cross(-1, at, -1);
    return { from: began === null ? at : Math.min(at, settle(began)), until: cross(1, at, 1) };
  }
  const begins = cross(-1, at, 1);
  if (begins === null) return null;
  const from = settle(begins);
  return { from, until: cross(1, from, 1) };
}

/** Degrees between two places on the sky. */
export function separationDeg(a: Place, b: Place): number {
  const r = Math.PI / 180;
  const c = Math.sin(a.altitudeDeg * r) * Math.sin(b.altitudeDeg * r) +
    Math.cos(a.altitudeDeg * r) * Math.cos(b.altitudeDeg * r) * Math.cos((a.azimuthDeg - b.azimuthDeg) * r);
  return Math.acos(Math.max(-1, Math.min(1, c))) / r;
}

export type SeasonMark = "march" | "june" | "september" | "december";

/** The four turning points of a UTC year. */
export function seasonMarks(year: number): readonly (readonly [SeasonMark, number])[] {
  const s = Seasons(year);
  return [
    ["march", s.mar_equinox.date.getTime()],
    ["june", s.jun_solstice.date.getTime()],
    ["september", s.sep_equinox.date.getTime()],
    ["december", s.dec_solstice.date.getTime()],
  ];
}

/** True while the sun is moving north: days lengthen north of the equator. */
export function sunMovingNorth(at: number): boolean {
  const o = new Observer(0, 0, 0);
  const dec = (t: number): number => Equator(Body.Sun, new Date(t), o, true, true).dec;
  return dec(at + DAY / 2) > dec(at - DAY / 2);
}

/** The instant nearest `at`, within three days, when the sun stands at a
 * J2000 ecliptic longitude: how meteor shower peaks are published. */
export function sunAtLongitude(j2000Deg: number, at: number): number | null {
  // Precession carries the equinox of date about 0.01397° a year.
  const years = new AstroTime(new Date(at)).ut / 365.25;
  const ofDate = (((j2000Deg + 0.01397 * years) % 360) + 360) % 360;
  return SearchSunLongitude(ofDate, new Date(at - 3 * DAY), 6)?.date.getTime() ?? null;
}

/** Whether an outer planet's opposition, or Venus' widest distance from the
 * sun, falls within `days` of `at`. */
export function nearItsBest(name: "Venus" | "Mars" | "Jupiter" | "Saturn", at: number, days: number): boolean {
  const start = new Date(at - days * DAY);
  const when = name === "Venus"
    ? SearchMaxElongation(Body.Venus, start).time
    : SearchRelativeLongitude(BODIES[name], 0, start);
  return Math.abs(when.date.getTime() - at) <= days * DAY;
}
