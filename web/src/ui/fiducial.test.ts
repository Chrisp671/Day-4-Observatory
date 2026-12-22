/**
 * The present-moment pointer and the small cross share the space outside the
 * rim (DEC-022, DEC-073). The cross stays, so no part of the pointer may cover
 * any part of it, at any minute, on any date's hours, either way up.
 */
import { describe, expect, it } from "vitest";
import type { SceneBand } from "../app/scene";
import { FACE, hourToAngle, pointOnCircle } from "./clockface";
import { drawFiducial, pointerFor } from "./fiducial";
import { hoursCross } from "./passion";

const band = (fromHours: number, toHours: number): SceneBand =>
  ({ riseHours: 7, setHours: 17, passion: { fromHours, toHours }, noonHours: fromHours });
/** Midwinter to midsummer, and clocks well ahead of their Sun. */
const SEASONS = [[11.8, 14.1], [12, 15], [13.1, 16.8], [14.3, 17.2]] as const;
const FACES = [288, 358, 788].map((w) => (w * 0.5 * FACE.dialOuter) / FACE.reteOuter);

describe("the pointer beside the small cross", () => {
  it("never covers it, at any minute", () => {
    let moved = 0;
    for (const R of FACES) for (const [from, to] of SEASONS) for (const turn of [0, Math.PI]) {
      const c = hoursCross(R, 1, band(from, to))!;
      const mid = (from + to) / 2;
      for (let minute = -180; minute <= 180; minute++) {
        const now = mid + minute / 60;
        const p = pointerFor(R, 1, now, band(from, to), turn);
        if (p.centreR !== pointerFor(R, 1, now).centreR) moved++;
        // Walk over the wedge itself and ask whether any of it is in the cross's box.
        const out = pointOnCircle(p.angle, 1), side = { x: -out.y, y: out.x };
        for (let i = 0; i <= 10; i++) for (let j = -5; j <= 5; j++) {
          const along = p.centreR - p.tip + ((p.tip + p.base) * i) / 10;
          const across = (p.half * i * j) / 50;
          const x = out.x * along + side.x * across - c.centre.x, y = out.y * along + side.y * across - c.centre.y;
          const up = { x: x * Math.cos(turn) - y * Math.sin(turn), y: x * Math.sin(turn) + y * Math.cos(turn) };
          if (Math.abs(up.x) < c.halfW && Math.abs(up.y) < c.halfH) expect.fail(`R ${R.toFixed(0)}, ${minute} min from the cross at ${mid}`);
        }
      }
    }
    expect(moved).toBeGreaterThan(100);
  });

  it("keeps its hour and its size, and stays on the canvas", () => {
    for (const R of FACES) for (let now = 12; now < 14; now += 1 / 60) {
      const home = pointerFor(R, 1, now), p = pointerFor(R, 1, now, band(11.8, 14.1));
      expect(p.angle).toBe(hourToAngle(now));
      expect([p.tip, p.base, p.half]).toEqual([home.tip, home.base, home.half]);
      expect(p.centreR + p.base).toBeLessThan(R * FACE.reteOuter);
    }
  });

  it("rides just outside the rim at every other hour, and with no such hours at all", () => {
    for (const now of [0, 6, 10, 16, 20]) expect(pointerFor(133, 1, now, band(11.8, 14.1))).toEqual(pointerFor(133, 1, now));
    expect(pointerFor(133, 1, 13, { ...band(12, 15), passion: null })).toEqual(pointerFor(133, 1, 13));
  });

  it("is painted where it was worked out", () => {
    const at: number[][] = [];
    const ctx = new Proxy({}, { get: (_, k) => (k === "translate" ? (x: number, y: number) => at.push([x, y]) : () => {}), set: () => true });
    const b = band(11.8, 14.1);
    drawFiducial(ctx as CanvasRenderingContext2D, 133, 1, { nowHours: 12.95, travelled: false, night: 0 }, b);
    const p = pointerFor(133, 1, 12.95, b);
    expect(Math.hypot(...(at[0] as [number, number]))).toBeCloseTo(p.centreR, 6);
    expect(p.centreR).toBeGreaterThan(pointerFor(133, 1, 12.95).centreR);
  });
});
