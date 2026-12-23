/**
 * The shell's own decisions that need no document: where a tap on the dial
 * asks about the darkened hours (DEC-073), and what a jump says it does.
 */
import { describe, expect, it } from "vitest";
import { IDS, jumpDescription, onDarkenedArc } from "./shell";
import { FACE, hourToAngle, pointOnCircle, RING_ORDER, ringFraction } from "../ui/clockface";

const R = 133; // CSS px on a 390px phone
const HOURS = { fromHours: 11.8, toHours: 14.1 };
const at = (hours: number, rho: number): [number, number] => {
  const p = pointOnCircle(hourToAngle(hours), R * rho);
  return [p.x, p.y];
};

describe("a tap on the darkened hours (DEC-073)", () => {
  const band = (FACE.dialInner + FACE.dialOuter) / 2;
  it("counts anywhere along the arc, on the band and on the small cross over it", () => {
    for (const h of [11.85, 12.95, 14.05]) expect(onDarkenedArc(...at(h, band), R, HOURS)).toBe(true);
    expect(onDarkenedArc(...at(12.95, 1.06), R, HOURS)).toBe(true);
  });
  it("does not count beside it, inside the dial, or out among the rings", () => {
    for (const h of [11.6, 14.3, 0.95, 18]) expect(onDarkenedArc(...at(h, band), R, HOURS)).toBe(false);
    expect(onDarkenedArc(...at(12.95, FACE.moonOrbit), R, HOURS)).toBe(false);
    for (const name of RING_ORDER) expect(onDarkenedArc(...at(12.95, ringFraction(name)), R, HOURS)).toBe(false);
  });
  it("crosses midnight on a borrowed clock, and is nowhere when there are no such hours", () => {
    const late = { fromHours: 23.5, toHours: 2.5 };
    expect(onDarkenedArc(...at(1, band), R, late)).toBe(true);
    expect(onDarkenedArc(...at(12, band), R, late)).toBe(false);
    expect(onDarkenedArc(...at(1, band), R, null)).toBe(false);
    expect(onDarkenedArc(...at(1, band), 0, late)).toBe(false);
  });
});

describe("the ids the shell addresses", () => {
  const html = import.meta.glob("../../index.html", { eager: true, query: "?raw", import: "default" })["../../index.html"] as string;
  it("are all in the page, once each", () => {
    for (const id of Object.values(IDS)) {
      expect(html.split(`id="${id}"`).length - 1, `#${id}`).toBe(1);
    }
  });
});

describe("jumpDescription", () => {
  it("names the event in plain words", () => {
    expect(jumpDescription("Sun", "peak")).toBe("Moves the dial to the next noon");
    expect(jumpDescription("Mars", "set")).toBe("Moves the dial to the next Mars's set");
  });
});
