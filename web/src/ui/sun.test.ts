/** The sun's thin radial breaks for the dial's words whether or not SUN is written. */
import { describe, expect, it } from "vitest";
import { FACE } from "./clockface";
import { drawMoon } from "./moon";
import { drawSun } from "./sun";

/** Boxes cut out of the Moon's up-arc: one for each name. */
describe("the Moon's up-arc", () => {
  it("breaks for SUN as well as MOON", () => {
    let clips = 0;
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (own, key) => key in own ? own[key as string] : () => { if (key === "clip") clips++; return { addColorStop: () => undefined }; },
      set: (own, key, value) => { own[key as string] = value; return true; },
    }) as unknown as CanvasRenderingContext2D;
    const moon = { hours: 14, phaseAngleDeg: 60, illuminatedFraction: 0.3, brightLimbRad: 0, night: 1, waxing: true, orbit: FACE.moonOrbit, upArc: { riseHours: 8, setHours: 20 } };
    drawMoon(ctx, (288 * 0.5 * FACE.dialOuter) / FACE.reteOuter, 1, moon, 0, 9);
    expect(clips).toBe(2);
  });
});

describe("the sun's radial", () => {
  it("keeps off the numerals even on a dial too small for the names", () => {
    const clips: string[] = [];
    const words: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (own, key) => key in own ? own[key as string] : (...a: unknown[]) => {
        if (key === "clip") clips.push(String(a[0]));
        if (key === "fillText") words.push(String(a[0]));
        return { addColorStop: () => undefined };
      },
      set: (own, key, value) => { own[key as string] = value; return true; },
    }) as unknown as CanvasRenderingContext2D;
    const moon = { hours: 14, phaseAngleDeg: 0, illuminatedFraction: 0, brightLimbRad: 0, night: 1, waxing: true, orbit: FACE.moonOrbit, upArc: null };
    const at = (px: number) => drawSun(ctx, (px * 0.5 * FACE.dialOuter) / FACE.reteOuter, 1, { hours: 9, day: 0, color: "#F0B310" }, moon);
    at(202);
    expect(words).toEqual([]);
    expect(clips.length).toBe(6); // NOON, MIDNIGHT, and the two sixes on two lines each
    clips.length = 0;
    at(358);
    expect(words).toEqual(["SUN"]);
    expect(clips.length).toBe(8); // and the two names
  });
});
