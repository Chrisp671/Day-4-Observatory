/**
 * The daily sign: one honest line about this date, seen from this place
 * (DEC-073). "Let them be for signs and for seasons, and for days and years."
 *
 * Order of claim: a turn of the year, a meteor shower, two lights close
 * together, a quarter of the Moon, a planet at its best, and otherwise a quiet
 * line that is always true. A sign for the eye (a shower, a pairing, a planet)
 * is given only if it can be seen from here in a dark sky. Nothing here tells
 * a fortune.
 *
 * Two clocks: a solstice or a full moon belongs to the calendar day holding
 * its instant; a shower or the longest night belongs to the NIGHT nearest it,
 * which keeps its sign past midnight until daybreak.
 */
import {
  magnitude, moonLight, nearItsBest, nightAround, seasonMarks, separationDeg, sunAtLongitude,
  sunMovingNorth, wandererPlace, type Night, type Place, type SeasonMark, type Wanderer,
} from "../engine/nightsky";
import { activeZone, civil, civilDayKey, civilInstant } from "../engine/civil";
import { quarterMoon } from "../engine/quarters";
import { fmt12 } from "./clock12";
import { DARK_ENOUGH_ALTITUDE_DEG } from "./constellations";
import type { Station } from "./location";
import type { DailySign } from "./tonight-contract";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const WINDS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"] as const;

/** The nearest of the eight plain winds. */
export const windWord = (azimuthDeg: number): string =>
  WINDS[((Math.round(azimuthDeg / 45) % 8) + 8) % 8] as string;

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** Closer to the equator than this, day and night barely change. */
const EQUATOR_BAND = 5;
/** Past these the solstice sun does not rise, or does not set: 90 less the
 * sun's 23.4° tilt, moved by the 0.83° of refraction and the sun's own width. */
const NO_SUNRISE_LAT = 67.4;
const NO_SUNSET_LAT = 65.7;

const middle = (n: Night): number | null => (n.until === null ? null : (n.from + n.until) / 2);

/** Is this the night nearest the instant? Nights are a day apart, so one is. */
const holds = (n: Night | null, instant: number): boolean => {
  const mid = n === null ? null : middle(n);
  return mid !== null && Math.abs(mid - instant) <= DAY / 2;
};

function turnOfYear(from: number, to: number, night: Night | null, lat: number): DailySign | null {
  const marks = [...new Set([from, to].map((t) => new Date(t).getUTCFullYear()))].flatMap(seasonMarks);
  const today = marks.find(([, t]) => t >= from && t < to);
  const north = lat >= 0;
  const near = Math.abs(lat) < EQUATOR_BAND;
  const winter: SeasonMark = north ? "december" : "june";

  if (today === undefined) {
    const eve = marks.find(([m, t]) => m === winter && holds(night, t));
    return eve === undefined || near || Math.abs(lat) > NO_SUNRISE_LAT ? null
      : { title: "The longest night", line: "This is the longest night of the year. From here the days grow." };
  }
  const [mark, instant] = today;
  if (mark === "march" || mark === "september") {
    const spring = (mark === "march") === north;
    if (near) {
      return {
        title: mark === "march" ? "March equinox" : "September equinox",
        line: "The sun crosses the equator today, and passes almost straight overhead here at midday.",
      };
    }
    return {
      title: spring ? "Spring equinox" : "Autumn equinox",
      line: `Day and night are nearly equal almost everywhere on earth. From here the ${spring ? "days" : "nights"} grow longer.`,
    };
  }
  if (near) {
    return {
      title: mark === "june" ? "June solstice" : "December solstice",
      line: `The sun is at its farthest ${mark === "june" ? "north" : "south"} today. This close to the equator, day and night stay nearly equal all year.`,
    };
  }
  if (mark === winter) {
    return {
      title: "Winter solstice",
      line: Math.abs(lat) > NO_SUNRISE_LAT
        ? "The sun does not rise here today. From here its return begins."
        : holds(night, instant)
          ? "The longest night of the year. From here the days grow."
          : "The shortest day of the year. From here the days grow.",
    };
  }
  return {
    title: "Summer solstice",
    line: Math.abs(lat) > NO_SUNSET_LAT
      ? "The sun does not set here today. From here it slowly sinks lower."
      : "The longest day of the year. From here the nights grow.",
  };
}

interface Shower {
  readonly name: string;
  /** Sun's J2000 ecliptic longitude at the usual peak (International Meteor Organization). */
  readonly sunDeg: number;
  readonly radiantDecDeg: number;
  readonly when: string;
  readonly rich?: boolean;
}

const SHOWERS: readonly Shower[] = [
  { name: "Quadrantid", sunDeg: 283.15, radiantDecDeg: 49, when: "in the hours before daybreak", rich: true },
  { name: "Lyrid", sunDeg: 32.32, radiantDecDeg: 34, when: "after midnight" },
  { name: "Eta Aquariid", sunDeg: 45.5, radiantDecDeg: -1, when: "in the last hours before daybreak" },
  { name: "Perseid", sunDeg: 140, radiantDecDeg: 58, when: "after midnight", rich: true },
  { name: "Orionid", sunDeg: 208, radiantDecDeg: 16, when: "after midnight" },
  { name: "Leonid", sunDeg: 235.27, radiantDecDeg: 22, when: "after midnight" },
  { name: "Geminid", sunDeg: 262.2, radiantDecDeg: 33, when: "from late evening on", rich: true },
];
/** The showers are streams that drift; the published peaks hold for our own age. */
const SHOWER_YEARS = [1950, 2100] as const;

function shower(night: Night, station: Station): DailySign | null {
  const mid = middle(night);
  if (mid === null || night.until === null) return null;
  const year = new Date(mid).getUTCFullYear();
  if (year < SHOWER_YEARS[0] || year > SHOWER_YEARS[1]) return null;
  const s = SHOWERS.find((x) => {
    // The point the meteors come from must climb well up in this sky.
    if (90 - Math.abs(station.lat - x.radiantDecDeg) < 30) return false;
    const peak = sunAtLongitude(x.sunDeg, mid);
    return peak !== null && holds(night, peak);
  });
  if (s === undefined) return null;
  // Is the Moon up and bright through the better half of the night?
  const late = [0.2, 0.5, 0.8].map((f) => mid + (night.until! - mid) * f);
  const moonlit = moonLight(mid).fraction > 0.35 &&
    late.filter((t) => wandererPlace("Moon", t, station.lat, station.lon).altitudeDeg > 0).length >= 2;
  return {
    title: `${s.name} meteors`,
    line: `The ${s.name} meteor shower is near its peak tonight. Under a clear, dark sky, ${s.when}, patient eyes may catch ${s.rich === true ? "a good many" : "a few"} shooting stars.` +
      (moonlit ? " Moonlight will hide the fainter ones." : ""),
  };
}

const HAND: readonly (readonly [number, string])[] = [
  [1.2, "closer than the width of your little finger held at arm’s length"],
  [2.6, "about a thumb’s width apart at arm’s length"],
  [5.1, "about three fingers’ width apart at arm’s length"],
];
/** Lower than this, a pair is lost in rooftops and haze. */
const PAIR_FLOOR = 10;

interface Meeting {
  readonly a: Wanderer;
  readonly b: Wanderer;
  readonly t: number;
  readonly sep: number;
  /** Altitude of the lower of the two. */
  readonly low: number;
  readonly az: number;
}

function pairing(night: Night, { lat, lon }: Station): DailySign | null {
  const end = Math.min(night.until ?? night.from + DAY, night.from + DAY);
  const mid = (night.from + end) / 2;
  const names = (["Moon", "Venus", "Jupiter", "Mars", "Saturn", "Mercury"] as const).filter((n) =>
    n === "Moon" ? moonLight(mid).fraction >= 0.03 : magnitude(n, mid) <= (n === "Mercury" ? 0 : 1.5));
  let best: Meeting | null = null;
  const seen: Meeting[] = [];
  for (let t = night.from; t <= end; t += 30 * MINUTE) {
    const at = new Map<Wanderer, Place>(names.map((n) => [n, wandererPlace(n, t, lat, lon)]));
    names.forEach((a, i) => names.slice(i + 1).forEach((b) => {
      const p = at.get(a) as Place;
      const q = at.get(b) as Place;
      const low = Math.min(p.altitudeDeg, q.altitudeDeg);
      const sep = separationDeg(p, q);
      if (low >= PAIR_FLOOR && sep <= (a === "Moon" ? 5 : 3)) seen.push({ a, b, t, sep, low, az: q.azimuthDeg });
    }));
  }
  for (const m of seen) {
    if (best === null) { best = m; continue; }
    if (m.a === best.a && m.b === best.b) {
      // The first comfortable hour wins: early evening is when people look.
      if (best.low < 15 && m.low > best.low) best = m;
    } else if (m.sep < best.sep - 1) best = m;
  }
  if (best === null) return null;
  const { a, b, sep } = best;
  const width = (HAND.find(([max]) => sep <= max) ?? HAND[2]!)[1];
  // "About" five minutes; past midnight the weekday says which morning.
  const t = Math.round(best.t / (5 * MINUTE)) * 5 * MINUTE;
  const day = civilDayKey(t) === civilDayKey(night.from) ? "" : ` ${WEEKDAYS[civil(t).weekday] as string}`;
  const subject = a === "Moon" ? "The Moon" : a;
  return {
    title: `${subject} beside ${b}`,
    line: `Look ${windWord(best.az)} around ${fmt12(t)}${day}: ${subject === "The Moon" ? "the Moon" : subject} and ${b} are ${width}.`,
  };
}

function moonQuarter(from: number, to: number, lat: number): DailySign | null {
  const hit = quarterMoon(from - 2000, 1);
  if (hit < from || hit >= to) return null;
  const which = Math.round(moonLight(hit).phaseDeg / 90) % 4;
  // Nearer the poles the Moon keeps stranger hours, so less is promised.
  const usual = Math.abs(lat) <= 50;
  switch (which) {
    case 0: return {
      title: "New moon",
      line: "The Moon is too near the sun in our sky to see. With no moonlight, faint stars show at their best.",
    };
    case 1: return {
      title: "First quarter moon",
      line: `Half of the Moon’s face is lit, and it is growing.${usual ? " Look for it in the evening; it sets around the middle of the night." : ""}`,
    };
    case 2: return {
      title: "Full moon",
      line: `The Moon is full at ${fmt12(hit)}.${usual ? " It rises near sunset and shines through most of the night." : " It stands opposite the sun in our sky."}`,
    };
    default: return {
      title: "Last quarter moon",
      line: `Half of the Moon’s face is lit, and it is shrinking.${usual ? " It rises around the middle of the night and is high near daybreak." : ""}`,
    };
  }
}

function planetAtBest(night: Night, station: Station): DailySign | null {
  const end = night.until ?? night.from + DAY;
  const mid = (night.from + end) / 2;
  const up = (n: Wanderer, t: number): boolean =>
    wandererPlace(n, t, station.lat, station.lon).altitudeDeg >= 15;
  for (const n of ["Mars", "Jupiter", "Saturn"] as const) {
    if (nearItsBest(n, mid, 3) && up(n, mid)) {
      return { title: `${n} at its best`, line: `${n} stands opposite the sun this week. It is about as bright as it gets this year, and up for most of the night.` };
    }
  }
  if (nearItsBest("Venus", mid, 3)) {
    if (up("Venus", night.from)) return { title: "Venus, the evening star", line: "Venus is about as far from the sun as it ever gets in our sky. Look for it as darkness falls." };
    if (night.until !== null && up("Venus", night.until)) return { title: "Venus, the morning star", line: "Venus is about as far from the sun as it ever gets in our sky. Look for it before daybreak." };
  }
  return null;
}

/** True on any ordinary day, from the Moon's own course and the sun's. */
function quiet(noon: number, night: Night | null, lat: number): DailySign {
  const moon = moonLight(noon).phaseDeg < 180
    ? "The Moon is growing, a little fuller each night."
    : "The Moon is shrinking, a little slimmer each night.";
  if (night === null) return { title: "A bright night", line: `The sky will not grow fully dark here tonight. ${moon}` };
  const size = Math.abs(lat);
  const longer = sunMovingNorth(noon) === lat > 0;
  const days = size < EQUATOR_BAND || size > 65 ? "" : ` The days are slowly growing ${longer ? "longer" : "shorter"}.`;
  return { title: "A quiet night", line: `${moon}${days}` };
}

function find(from: number, to: number, noon: number, night: Night | null, station: Station): DailySign {
  return turnOfYear(from, to, night, station.lat) ??
    (night === null ? null : shower(night, station) ?? pairing(night, station)) ??
    moonQuarter(from, to, station.lat) ??
    (night === null ? null : planetAtBest(night, station)) ??
    quiet(noon, night, station.lat);
}

const cache = new Map<string, DailySign>();
const CACHE_MAX = 24;

/** Never throws; the same answer all day until dark falls or midnight turns.
 * Reads the zone in use: callers have already called useZone(station.tz). */
export function dailySign(at: number, station: Station): DailySign {
  try {
    const night = nightAround(at, station.lat, station.lon, DARK_ENOUGH_ALTITUDE_DEG);
    const key = `${civilDayKey(at)}|${night === null ? "" : Math.round(night.from / MINUTE)}|${station.lat}|${station.lon}|${activeZone() ?? ""}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const d = civil(at);
    const made = find(
      civilInstant(d.year, d.month, d.day), civilInstant(d.year, d.month, d.day + 1),
      civilInstant(d.year, d.month, d.day, 12), night, station,
    );
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
    cache.set(key, made);
    return made;
  } catch {
    return { title: "The lights above", line: "The same Moon and stars have marked the nights since long before us." };
  }
}
