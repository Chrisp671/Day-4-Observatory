/**
 * The PHASE step lands on true quarter moons (DEC-057). Reference instants
 * are the published 2026 lunar phases (USNO, UT, to the minute); the engine
 * finds them to 0.1 s, so two minutes covers the rounding and nothing more.
 */
import { MoonPhase } from "astronomy-engine";
import { describe, expect, it } from "vitest";
import { quarterMoon } from "./quarters";

const utc = (mo: number, d: number, h: number, m: number): number => Date.UTC(2026, mo - 1, d, h, m);
const MINUTE = 60000;
const DAY = 86400000;

/** Published 2026 quarters: [label, instant]. */
const PUBLISHED: readonly (readonly [string, number])[] = [
  ["full", utc(1, 3, 10, 3)],
  ["new", utc(1, 18, 19, 52)],
  ["full (eclipse)", utc(3, 3, 11, 38)],
  ["new", utc(8, 12, 17, 37)],
  ["new", utc(11, 9, 7, 2)],
  ["full", utc(11, 24, 14, 53)],
  ["last quarter", utc(12, 1, 6, 8)],
  ["new", utc(12, 9, 0, 52)],
  ["first quarter", utc(12, 17, 5, 42)],
  ["full", utc(12, 24, 1, 28)],
];

describe("quarterMoon finds the published 2026 quarters", () => {
  for (const [label, at] of PUBLISHED) {
    it(`${label} ${new Date(at).toISOString().slice(0, 16)}`, () => {
      // Forward from a day before, and backward from a day after, both land on it.
      expect(Math.abs(quarterMoon(at - DAY, 1) - at)).toBeLessThan(2 * MINUTE);
      expect(Math.abs(quarterMoon(at + DAY, -1) - at)).toBeLessThan(2 * MINUTE);
    });
  }
});

describe("repeated presses walk the quarters", () => {
  it("from Dec 3 2026, four forward steps are new, first quarter, full, last quarter", () => {
    let t = utc(12, 3, 19, 37);
    const landed: number[] = [];
    for (let i = 0; i < 4; i++) landed.push((t = quarterMoon(t, 1)));
    expect(Math.abs(landed[0]! - utc(12, 9, 0, 52))).toBeLessThan(2 * MINUTE);
    expect(Math.abs(landed[1]! - utc(12, 17, 5, 42))).toBeLessThan(2 * MINUTE);
    expect(Math.abs(landed[2]! - utc(12, 24, 1, 28))).toBeLessThan(2 * MINUTE);
    // Dec 30's last quarter, and the elongation there is 270°.
    expect(new Date(landed[3]!).getUTCDate()).toBe(30);
    expect(MoonPhase(new Date(landed[3]!))).toBeCloseTo(270, 2);
  });

  it("never sticks on the event it just landed on, either way", () => {
    const q = quarterMoon(utc(12, 3, 0, 0), 1);
    const next = quarterMoon(q, 1);
    const prev = quarterMoon(q, -1);
    expect(next - q).toBeGreaterThan(6 * DAY);
    expect(q - prev).toBeGreaterThan(6 * DAY);
    // Back from the next one returns to this one: the walk is reversible.
    expect(quarterMoon(next, -1)).toBe(q);
  });

  it("walks all of 2026 without skipping a quarter, each at a multiple of 90°", () => {
    let t = Date.UTC(2026, 0, 1);
    const end = Date.UTC(2027, 0, 1);
    let count = 0;
    let lastElong = Math.round(MoonPhase(new Date(quarterMoon(t, -1))) / 90) % 4;
    for (;;) {
      const next = quarterMoon(t, 1);
      if (next >= end) break;
      const gapDays = (next - t) / DAY;
      if (count > 0) {
        // True quarters are 6.5-8.6 days apart; a mean 7.38-day step is never all of them.
        expect(gapDays).toBeGreaterThan(6.4);
        expect(gapDays).toBeLessThan(8.6);
      }
      const elong = MoonPhase(new Date(next));
      const k = Math.round(elong / 90) % 4;
      expect(Math.abs(elong - Math.round(elong / 90) * 90)).toBeLessThan(0.001);
      expect(k).toBe((lastElong + 1) % 4);
      lastElong = k;
      t = next;
      count++;
    }
    // 2026 has 50: 12 new, 12 first quarters, 13 full (Jan 3 .. Dec 24) and
    // 13 last quarters (Jan 10 .. Dec 1 and Dec 30).
    expect(count).toBe(50);
  });
});
