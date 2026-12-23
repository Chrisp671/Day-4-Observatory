import { Body, Observer, SearchRiseSet } from "astronomy-engine";
import { afterEach, describe, expect, it } from "vitest";
import { civil, civilInstant, useZone } from "./civil";
import { PLANETS } from "./planets";
import { planetSeason, SEASON_HORIZON_DAYS } from "./season";

const NYC = { lat: 40.0, lon: -74.0 };
const T = new Date(2026, 7, 28, 22, 0, 0).getTime(); // evening, 28 Aug 2026
const ASKED_MIDNIGHT = new Date(2026, 7, 28).getTime();
const HORIZON_END = new Date(2026, 7, 28 + SEASON_HORIZON_DAYS).getTime();

const isLocalMidnight = (ms: number): boolean => {
  const d = new Date(ms);
  return d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0 && d.getMilliseconds() === 0;
};

describe("planetSeason", () => {
  it("gives an unknown planet no season instead of an error", () => {
    expect(planetSeason("Pluto", T, NYC.lat, NYC.lon)).toEqual({ fromUnixMillis: null, nowInSeason: false });
    expect(planetSeason("", T, NYC.lat, NYC.lon).nowInSeason).toBe(false);
  });

  const seasons = PLANETS.map(([name]) => [name, planetSeason(name, T, NYC.lat, NYC.lon)] as const);

  it("returns a boolean and either null or a local midnight inside the horizon", () => {
    for (const [, s] of seasons) {
      expect(typeof s.nowInSeason).toBe("boolean");
      if (s.fromUnixMillis === null) continue;
      expect(isLocalMidnight(s.fromUnixMillis)).toBe(true);
      expect(s.fromUnixMillis).toBeGreaterThanOrEqual(ASKED_MIDNIGHT);
      expect(s.fromUnixMillis).toBeLessThanOrEqual(HORIZON_END);
    }
  });

  it("agrees with itself: nowInSeason means from is the asked day's midnight", () => {
    for (const [, s] of seasons) {
      if (s.nowInSeason) expect(s.fromUnixMillis).toBe(ASKED_MIDNIGHT);
    }
  });

  it("is monotone: asking on the found day reports nowInSeason", () => {
    for (const [name, s] of seasons) {
      if (s.fromUnixMillis === null) continue;
      const again = planetSeason(name, s.fromUnixMillis, NYC.lat, NYC.lon, 0);
      expect(again.nowInSeason).toBe(true);
      expect(again.fromUnixMillis).toBe(s.fromUnixMillis);
    }
  });

  it("answers for all five planets without throwing", () => {
    expect(seasons.map(([name]) => name)).toEqual(PLANETS.map(([n]) => n));
    for (const [, s] of seasons) {
      expect(s.fromUnixMillis === null || Number.isFinite(s.fromUnixMillis)).toBe(true);
    }
  });

  it("holds steady across the asked calendar day", () => {
    const morning = planetSeason("Saturn", new Date(2026, 7, 28, 6, 0).getTime(), NYC.lat, NYC.lon);
    const night = planetSeason("Saturn", new Date(2026, 7, 28, 23, 30).getTime(), NYC.lat, NYC.lon);
    expect(morning).toEqual(night);
  });
});

/* The quick way must never give another answer than searching every day would. */
describe("planetSeason against a search of every day", () => {
  afterEach(() => useZone(undefined));
  const slowly = (body: Body, at: number, lat: number, lon: number): { fromUnixMillis: number | null; nowInSeason: boolean } => {
    const o = new Observer(lat, lon, 0), c = civil(at);
    for (let i = 0; i <= SEASON_HORIZON_DAYS; i++) {
      const t = (h: number, more = 0): number => civilInstant(c.year, c.month, c.day + i + more, h);
      const rise = SearchRiseSet(body, o, +1, new Date(t(0)), 2)?.date;
      if (rise === undefined || rise.getTime() >= t(0, 1) || rise.getTime() <= t(12) || rise.getTime() >= t(21)) continue;
      const set = SearchRiseSet(body, o, -1, rise, 2)?.date;
      if (set !== undefined && set.getTime() - rise.getTime() >= 4 * 3600_000) return { fromUnixMillis: t(0), nowInSeason: i === 0 };
    }
    return { fromUnixMillis: null, nowInSeason: false };
  };
  const DAY = 86_400_000;
  it.each([
    ["Fort Worth", 32.65, -97.38, "America/Chicago"], ["Tromsø", 69.65, 18.96, "Europe/Oslo"],
    ["Lord Howe", -31.55, 159.08, "Australia/Lord_Howe"], ["Casablanca", 33.57, -7.59, "Africa/Casablanca"],
  ] as const)("%s: ahead by days, months and years, and back again", (_, lat, lon, zone) => {
    useZone(zone);
    let at = Date.UTC(2026, 9, 20, 3);
    for (const step of [0, 1, 1, -5, 30, 90, -45, 1, 365, -1, -365]) {
      at += step * DAY;
      for (const [name, body] of PLANETS) expect([step, name, planetSeason(name, at, lat, lon)]).toEqual([step, name, slowly(body, at, lat, lon)]);
    }
  });
});
