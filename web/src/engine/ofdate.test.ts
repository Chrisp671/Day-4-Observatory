/** CHK for the keepsake's stars: J2000 addresses carried to another date. */
import { describe, expect, it } from "vitest";
import { ofDate } from "./ofdate";

const apart = (a: { raDeg: number; decDeg: number }, ra: number, dec: number): number => {
  const r = Math.PI / 180;
  return Math.acos(Math.min(1, Math.sin(a.decDeg * r) * Math.sin(dec * r) + Math.cos(a.decDeg * r) * Math.cos(dec * r) * Math.cos((a.raDeg - ra) * r))) / r;
};

describe("ofDate", () => {
  it("agrees with Meeus, Astronomical Algorithms, example 21.b (theta Persei, 2028 November 13.19)", () => {
    // Mean equinox there, true equinox here: nutation is under 0.006 degrees.
    expect(apart(ofDate(Date.UTC(2028, 10, 13, 4, 34))(41.054063, 49.22775), 41.547214, 49.348483)).toBeLessThan(0.007);
  });
  it("puts Polaris where the 1900 catalogues had it, 1.23 degrees from the pole", () => {
    expect(ofDate(Date.UTC(1900, 0, 1))(37.9546, 89.2641).decDeg).toBeCloseTo(88.774, 1);
  });
  it("changes nothing to speak of at 2000, and over a degree by 1900 and 2100", () => {
    expect(apart(ofDate(Date.UTC(2000, 0, 1, 12))(88.79, 7.41), 88.79, 7.41)).toBeLessThan(0.01);
    for (const y of [1900, 2100]) expect(apart(ofDate(Date.UTC(y, 0, 1))(88.79, 7.41), 88.79, 7.41)).toBeGreaterThan(1.2);
  });
});
