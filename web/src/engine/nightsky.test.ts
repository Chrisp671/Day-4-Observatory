import { describe, expect, it } from "vitest";
import { frame } from "./frame";
import {
  localSidereal, moonLight, nearItsBest, nightAround, seasonMarks, separationDeg, setWithinDay,
  sunAltitude, sunAtLongitude, sunMovingNorth, wandererPlace,
} from "./nightsky";
import { planetBoard } from "./planets";

const DALLAS = [32.78, -96.8] as const;
const utc = (s: string): number => Date.parse(`${s}Z`);
const MIN = 60_000;

describe("nightAround", () => {
  it("begins and ends where the page's own darkness test turns", () => {
    const n = nightAround(utc("2026-12-21T18:00"), ...DALLAS, -6);
    expect(n).not.toBeNull();
    const { from, until } = n!;
    const sun = (t: number): number => frame(t, ...DALLAS).sun.altitudeDeg;
    expect(from % MIN).toBe(0);
    expect(sun(from)).toBeLessThan(-6);
    expect(sun(from - MIN)).toBeGreaterThan(-6);
    expect(sun(until! - 5000)).toBeLessThan(-6);
    expect(sun(until! + 5000)).toBeGreaterThan(-6);
  });

  it("gives every instant of one night the same bounds", () => {
    const first = nightAround(utc("2026-12-21T18:00"), ...DALLAS, -6)!;
    for (const h of [0, 1, 5, 11]) {
      const n = nightAround(first.from + h * 60 * MIN, ...DALLAS, -6)!;
      expect(n.from).toBe(first.from);
      expect(Math.abs(n.until! - first.until!)).toBeLessThan(2000);
    }
  });

  it("knows the night with no dark and the dark with no end", () => {
    expect(nightAround(utc("2026-06-21T12:00"), 69.65, 18.96, -6)).toBeNull();
    const at = utc("2026-12-21T12:00");
    expect(nightAround(at, 89, 0, -6)).toEqual({ from: at, until: null });
  });
});

describe("places", () => {
  it("agree with frame() and the planet board", () => {
    const at = utc("2026-12-22T02:00");
    const f = frame(at, ...DALLAS);
    expect(wandererPlace("Moon", at, ...DALLAS).altitudeDeg).toBeCloseTo(f.moon.altitudeDeg, 9);
    expect(sunAltitude(at, ...DALLAS)).toBeCloseTo(f.sun.altitudeDeg, 9);
    expect(moonLight(at).fraction).toBeCloseTo(f.moon.illuminatedFraction, 9);
    expect(localSidereal(at, -96.8)).toBeCloseTo(f.siderealHours - 96.8 / 15, 9);
    const saturn = planetBoard(at, ...DALLAS).find((p) => p.name === "Saturn")!;
    expect(wandererPlace("Saturn", at, ...DALLAS).azimuthDeg).toBeCloseTo(saturn.azimuthDeg, 9);
    expect(setWithinDay("Saturn", at, ...DALLAS)).toBe(saturn.setUnixMillis);
  });

  it("measures separation across north and through the zenith", () => {
    expect(separationDeg({ altitudeDeg: 0, azimuthDeg: 359 }, { altitudeDeg: 0, azimuthDeg: 1 })).toBeCloseTo(2, 6);
    expect(separationDeg({ altitudeDeg: 89, azimuthDeg: 0 }, { altitudeDeg: 89, azimuthDeg: 180 })).toBeCloseTo(2, 6);
  });
});

describe("noted instants", () => {
  it("finds the December 2026 solstice at 20:50 UTC", () => {
    const december = seasonMarks(2026).find(([m]) => m === "december")![1];
    expect(Math.abs(december - utc("2026-12-21T20:50"))).toBeLessThan(2 * MIN);
  });

  it("turns the sun around at the solstice", () => {
    expect(sunMovingNorth(utc("2026-12-10T12:00"))).toBe(false);
    expect(sunMovingNorth(utc("2027-01-10T12:00"))).toBe(true);
  });

  it("puts the Geminid peak on December 14, 2026", () => {
    const peak = sunAtLongitude(262.2, utc("2026-12-14T06:00"))!;
    expect(new Date(peak).toISOString().slice(0, 10)).toBe("2026-12-14");
    expect(sunAtLongitude(262.2, utc("2026-12-21T06:00"))).toBeNull();
  });

  it("knows Jupiter's opposition of 10 February 2027", () => {
    expect(nearItsBest("Jupiter", utc("2027-02-10T12:00"), 3)).toBe(true);
    expect(nearItsBest("Jupiter", utc("2027-02-20T12:00"), 3)).toBe(false);
  });
});
