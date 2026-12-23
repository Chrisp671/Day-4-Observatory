/**
 * Planet seasons — "Saturn season: rises before 9 pm from Sep 14".
 *
 * Parker plans star parties by stepping the date forward month by month
 * until a planet "rises at a good time". This module does that stepping for
 * him, one calendar day at a time, and hands back the first day that
 * qualifies so the readout can say it without any tapping.
 *
 * A calendar day D qualifies when the planet's day-anchored rise (the first
 * rise at or after local midnight of D, same semantics as planetDays) lands
 * after local noon and strictly before SEASON_HOUR_LOCAL, and the set that
 * follows keeps it up for at least MIN_UP_HOURS. Evening object, up long
 * enough to be worth setting up a telescope for.
 *
 * Cost: a rise search is dear, and a hundred and twenty of them for each of
 * five planets held the page still at every step of the clock. So a day is
 * searched only when plain trigonometry, good to a few minutes, puts the rise
 * in the window or within NEAR_HOURS of it. The answer is the search's alone.
 * Callers cache — it changes by the day, not by the second.
 */
import { Body, Equator, Observer, SearchRiseSet, SiderealTime } from "astronomy-engine";
import { PLANETS } from "./planets";
import { activeZone, civil, civilInstant } from "./civil";

export interface Season {
  /** Local midnight of the first day within the horizon that qualifies, or null if none. */
  readonly fromUnixMillis: number | null;
  /** True when the asked day itself already qualifies. */
  readonly nowInSeason: boolean;
}

/** Rises by 9 pm local. */
export const SEASON_HOUR_LOCAL = 21;
/** How far ahead to look before giving up with null. */
export const SEASON_HORIZON_DAYS = 120;
/** The set must come at least this long after the rise. */
const MIN_UP_HOURS = 4;
const HOUR_MS = 3600_000;

/** The body for a planet name, or null: an unknown name has no season. */
function bodyFor(name: string): Body | null {
  const hit = PLANETS.find(([n]) => n === name);
  return hit === undefined ? null : hit[1];
}

const NO_SEASON: Season = { fromUnixMillis: null, nowInSeason: false };

/** Closer to the window than this, and only a search will do. */
const NEAR_HOURS = 0.75;
/** Days between the places looked up; between them a planet moves evenly enough. */
const STRIDE = 4;
const RAD = Math.PI / 180;

/** Whether a body could rise in the window on the day whose noon is given. */
function mayRise(body: Body, observer: Observer, start: number): (noon: number) => boolean {
  const seen = new Map<number, { readonly ra: number; readonly dec: number }>();
  const look = (n: number): { readonly ra: number; readonly dec: number } => {
    let hit = seen.get(n);
    if (hit === undefined) {
      const { ra, dec } = Equator(body, new Date(start + n * STRIDE * 24 * HOUR_MS), observer, true, true);
      seen.set(n, (hit = { ra, dec }));
    }
    return hit;
  };
  return (noon) => {
    const days = (noon - start) / (STRIDE * 24 * HOUR_MS), n = Math.floor(days), t = days - n;
    const a = look(n), b = look(n + 1);
    const ra = a.ra + ((((b.ra - a.ra + 12) % 24) + 24) % 24 - 12) * t, dec = (a.dec + (b.dec - a.dec) * t) * RAD;
    const lat = observer.latitude * RAD;
    const half = (Math.sin(-0.57 * RAD) - Math.sin(lat) * Math.sin(dec)) / (Math.cos(lat) * Math.cos(dec));
    // It skims the horizon, or never meets it: a little either way decides.
    if (!(Math.abs(half) < 0.9)) return true;
    const rises = ra - Math.acos(half) / RAD / 15;
    const wait = ((((rises - SiderealTime(new Date(noon)) - observer.longitude / 15) % 24) + 24) % 24);
    return wait < SEASON_HOUR_LOCAL - 12 + NEAR_HOURS || wait > 24 - NEAR_HOURS;
  };
}

const noons = new Map<string, number>();
/** Noon of a day in the zone in use; asked for all five planets, worked out once. */
function noonOf(y: number, m: number, d: number): number {
  const zone = activeZone();
  // The device's own zone can change under an open page, and is cheap to ask.
  if (zone === undefined) return civilInstant(y, m, d, 12);
  const key = `${zone}|${y}|${m}|${d}`;
  let hit = noons.get(key);
  if (hit === undefined) {
    if (noons.size > 800) noons.clear();
    noons.set(key, (hit = civilInstant(y, m, d, 12)));
  }
  return hit;
}

/** What the days already asked about have shown, by planet: none from `from` to
 * `through` qualifies, and `hit`, the day after, does. Days are counted whole.
 * A step of the clock then asks only about the days it brings into view. */
interface Known { readonly key: string; readonly from: number; readonly through: number; readonly hit: number | null }
const known = new Map<string, Known>();

/** Does calendar day (y, m, d) — local — qualify for this body? */
function qualifies(body: Body, observer: Observer, y: number, m: number, d: number): boolean {
  const midnight = civilInstant(y, m, d), next = civilInstant(y, m, d + 1);
  const noon = noonOf(y, m, d), cutoff = civilInstant(y, m, d, SEASON_HOUR_LOCAL);

  const rise = SearchRiseSet(body, observer, +1, new Date(midnight), 2);
  if (rise === null) return false;
  const riseMs = rise.date.getTime();
  if (riseMs >= next) return false; // no rise on D at all
  if (riseMs <= noon || riseMs >= cutoff) return false; // pre-dawn, or too late

  const set = SearchRiseSet(body, observer, -1, rise.date, 2);
  if (set === null) return false;
  return set.date.getTime() - riseMs >= MIN_UP_HOURS * HOUR_MS;
}

/**
 * The first calendar day, from the asked day forward up to horizonDays, on
 * which the named planet rises in the evening window. An unknown planet
 * name has no season: null, never an error.
 */
export function planetSeason(
  name: string,
  unixMillis: number,
  latitudeDeg: number,
  longitudeDeg: number,
  horizonDays: number = SEASON_HORIZON_DAYS,
): Season {
  const body = bodyFor(name);
  if (body === null) return NO_SEASON;
  const observer = new Observer(latitudeDeg, longitudeDeg, 0);
  const asked = civil(unixMillis);
  const y = asked.year;
  const m = asked.month;
  const d = asked.day;
  const may = mayRise(body, observer, noonOf(y, m, d));
  // Whole days, so that no zone is asked about a day already settled.
  const first = new Date(0).setUTCFullYear(y, m, d) / (24 * HOUR_MS);
  const key = `${latitudeDeg}|${longitudeDeg}|${activeZone() ?? new Date(unixMillis).getTimezoneOffset()}`;
  const was = known.get(name);
  const old = was !== undefined && was.key === key ? was : null;

  let hit: number | null = null, met = false;
  for (let i = 0; i <= horizonDays && hit === null; i++) {
    const day = first + i;
    if (old !== null && day >= old.from && day <= old.through) met = true;
    else if (old !== null && day === old.hit) { met = true; hit = day; }
    // Building each day through the Date constructor lets DST shifts fall
    // where the local calendar puts them rather than at a fixed 24 h stride.
    else if (may(noonOf(y, m, d + i)) && qualifies(body, observer, y, m, d + i)) hit = day;
  }
  const through = hit === null ? first + horizonDays : hit - 1;
  known.set(name, met && old !== null
    ? { key, from: Math.min(first, old.from), through: Math.max(through, old.through), hit: hit ?? (through > old.through ? null : old.hit) }
    : { key, from: first, through, hit });
  return hit === null ? NO_SEASON : { fromUnixMillis: civilInstant(y, m, d + hit - first), nowInSeason: hit === first };
}
