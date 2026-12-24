import { describe, expect, it } from "vitest";
import { airAt, apart, crest, gazeAt, MAX_PITCH, place, REST_PITCH, type Pane } from "./window";

const PHONE: Pane = { width: 390, height: 760, groundY: 410 };
const at = (azimuthDeg: number, altitudeDeg: number) => ({ azimuthDeg, altitudeDeg });
const south = { azimuthDeg: 180, pitchDeg: REST_PITCH };

describe("the window's projection", () => {
  it("rests the true horizon on the hill", () => {
    expect(place(at(180, 0), south, PHONE)!.y).toBeCloseTo(PHONE.groundY, 6);
  });
  it("is a window, not a map: facing south, west is on the right", () => {
    expect(place(at(200, 20), south, PHONE)!.x).toBeGreaterThan(PHONE.width / 2);
    expect(place(at(160, 20), south, PHONE)!.x).toBeLessThan(PHONE.width / 2);
  });
  it("puts higher things higher, across north too", () => {
    const north = { azimuthDeg: 359, pitchDeg: REST_PITCH };
    expect(place(at(1, 50), north, PHONE)!.y).toBeLessThan(place(at(1, 20), north, PHONE)!.y);
    expect(Math.abs(place(at(1, 20), north, PHONE)!.x - 195)).toBeLessThan(20);
  });
  it("shows nothing from behind the viewer", () => {
    expect(place(at(0, 5), south, PHONE)).toBeNull();
  });
});

describe("the ground put back for one moment", () => {
  it("covers what was asked, and nothing twice", () => {
    let s = 7;
    const n = (m: number): number => (s = (s * 1103515245 + 12345) % 2147483648) % m;
    for (let round = 0; round < 60; round++) {
      const boxes = Array.from({ length: 1 + n(9) }, () => { const x0 = n(30), y0 = n(30); return { x0, y0, x1: x0 + n(12), y1: y0 + n(12) }; });
      const count = (list: typeof boxes): number[] => {
        const grid = new Array<number>(45 * 45).fill(0);
        for (const b of list) for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) grid[y * 45 + x]! += 1;
        return grid;
      };
      expect(count([...apart(boxes)])).toEqual(count(boxes).map((c) => Math.min(c, 1)));
    }
  });
});

describe("facing a thing", () => {
  it("stays level for a low thing", () => {
    expect(gazeAt(at(90, 15), PHONE, 180).pitchDeg).toBe(REST_PITCH);
  });
  it("looks up until a high thing is clear of the words, and never over backwards", () => {
    for (let alt = 5; alt <= 90; alt += 5) {
      const gaze = gazeAt(at(90, alt), PHONE, 200);
      expect(gaze.pitchDeg).toBeLessThanOrEqual(MAX_PITCH);
      if (gaze.pitchDeg < MAX_PITCH) {
        const y = place(at(90, alt), gaze, PHONE)!.y;
        expect(y).toBeGreaterThanOrEqual(200);
        expect(y).toBeLessThan(PHONE.groundY);
      }
    }
  });
});

it("the air grows lighter as the Sun climbs, without a jump", () => {
  const light = (s: number) => airAt(s).top.reduce((a, b) => a + b);
  for (let s = -25; s < 20; s += 0.5) {
    expect(light(s + 0.5)).toBeGreaterThanOrEqual(light(s) - 1);
    expect(light(s + 0.5) - light(s)).toBeLessThan(25);
  }
});
it("the hill stays a hill at every width", () => {
  for (const w of [320, 390, 820, 1440]) for (let x = 0; x <= w; x += 10) {
    expect(crest(x, w)).toBeGreaterThan(0);
    expect(crest(x, w)).toBeLessThan(65);
  }
});
