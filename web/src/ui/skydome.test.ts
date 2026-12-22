/** DEC-073 — the keepsake's map: which way round it is, and that nothing on it collides. */
import { describe, expect, it } from "vitest";
import { parseChart, type Chart } from "../app/charts";
import { buildDome, skyOver } from "../app/keepsake-sky";
import { VERSES } from "../app/verse";
import { frame } from "../engine/frame";
import {
  balance, CAPTION, DISC, domeLabels, domePoint, layoutCaption, limbOnDome, overlaps, starSize, wrapText,
  type Caption, type Measure,
} from "./skydome";

const charts = Object.values(
  import.meta.glob("../../public/charts/*.json", { eager: true, import: "default" }) as Record<string, unknown>)
  .map(parseChart).filter((c): c is Chart => c !== null);

/** Half an em a letter: near enough to both faces to exercise the layout. */
const measure: Measure = (text, font, tracking) =>
  Array.from(text).length * (Number(/([\d.]+)px/.exec(font)?.[1]) * 0.5 + tracking);

const star = (name: string, lst: number, lat: number) =>
  buildDome(charts, [], Date.UTC(2000, 0, 1, 12), lst, lat, 1).stars.find((s) => s.name === name);

describe("the map is the right way round", () => {
  it("puts the zenith in the middle and the horizon on the rim, north up, EAST LEFT", () => {
    expect(Math.hypot(...Object.values(domePoint(90, 123)))).toBeCloseTo(0, 12);
    const [n, e, s, w] = [0, 90, 180, 270].map((az) => domePoint(0, az));
    expect(n?.x).toBeCloseTo(0); expect(n?.y).toBeCloseTo(-1);
    expect(e?.x).toBeCloseTo(-1); expect(e?.y).toBeCloseTo(0);
    expect(s?.x).toBeCloseTo(0); expect(s?.y).toBeCloseTo(1);
    expect(w?.x).toBeCloseTo(1); expect(w?.y).toBeCloseTo(0);
    expect(Math.hypot(...Object.values(domePoint(-5, 200)))).toBeGreaterThan(1);
  });

  it("stands Polaris due north, as high as the latitude, at every hour", () => {
    for (const lat of [20, 41.9, 65]) for (const lst of [0, 5, 11, 17, 23]) {
      const p = star("Polaris", lst, lat);
      const altitude = 90 - (2 * Math.atan(Math.hypot(p?.x ?? 9, p?.y ?? 9)) * 180) / Math.PI;
      expect(Math.abs(altitude - lat)).toBeLessThan(0.8);
      expect(p?.y).toBeLessThan(0);
      expect(Math.abs(p?.x ?? 9)).toBeLessThan(0.012);
    }
  });

  it("raises Aldebaran on the left and sets it on the right", () => {
    const [rising, higher, setting] = [22.5, 23.5, 10.5].map((lst) => star("Aldebaran", lst, 41.9));
    expect(rising?.x).toBeLessThan(-0.7);
    expect(Math.hypot(higher?.x ?? 9, higher?.y ?? 9)).toBeLessThan(Math.hypot(rising?.x ?? 0, rising?.y ?? 0));
    expect(setting?.x).toBeGreaterThan(0.7);
  });

  it("leaves out what is below the horizon", () => {
    expect(star("Acrux", 12.4, 41.9)).toBeUndefined();
    expect(star("Acrux", 12.4, -33.9)?.y).toBeGreaterThan(0); // culminates south of the zenith in Sydney
    expect(star("Polaris", 3, -33.9)).toBeUndefined();
  });

  it("sets the real Sun on the right and raises it on the left", () => {
    const sun = (iso: string) =>
      skyOver(charts, Date.parse(iso), { lat: 40, lon: 0 }).dome.bodies.find((b) => b.kind === "sun");
    expect(sun("2026-03-20T07:00:00Z")?.x).toBeLessThan(-0.7 * DISC.r);
    expect(sun("2026-03-20T17:00:00Z")?.x).toBeGreaterThan(0.7 * DISC.r);
  });
});

it("turns the Moon's bright side toward the Sun on the map", () => {
  // Close to new, the two are near enough that the page direction is the sky's.
  let checked = 0;
  for (let day = 0; day < 60; day++) for (const hour of [9, 12, 15]) {
    const f = frame(Date.UTC(2026, 2, 1 + day, hour), 40, 0);
    if (f.moon.illuminatedFraction > 0.03 || f.moon.altitudeDeg < 10 || f.sun.altitudeDeg < 10) continue;
    const m = domePoint(f.moon.altitudeDeg, f.moon.azimuthDeg);
    const s = domePoint(f.sun.altitudeDeg, f.sun.azimuthDeg);
    const wanted = Math.atan2(s.y - m.y, s.x - m.x);
    const got = limbOnDome(f.moon.brightLimbRad, f.moon.azimuthDeg);
    expect(Math.cos(got - wanted)).toBeGreaterThan(0.97);
    checked++;
  }
  expect(checked).toBeGreaterThan(3);
});

it("draws brighter stars larger, and brightest last", () => {
  expect(starSize(-1.4)).toBeGreaterThan(starSize(0));
  expect(starSize(0)).toBeGreaterThan(starSize(3));
  const mags = buildDome(charts, [], Date.UTC(2000, 0, 1, 12), 6, 40).stars.map((s) => s.mag);
  expect(mags).toEqual([...mags].sort((a, b) => b - a));
  expect(mags.length).toBeGreaterThan(900);
});

it("never sets one name on another, on a bright body, or over the rim", () => {
  for (const lat of [-90, -34, 0, 32, 42, 64, 90]) for (let day = 0; day < 365; day += 23) {
    const at = Date.UTC(1998, 0, 9 + day, 1 + (day * 7) % 24);
    const { dome } = skyOver(charts, at, { lat, lon: -88 });
    const labels = domeLabels(dome, measure);
    expect(labels.length).toBeGreaterThan(5);
    // The name beside a light is that light's own.
    const gap = (l: typeof labels[number], p: { x: number; y: number }): number =>
      Math.hypot(Math.max(l.x - p.x, 0, p.x - l.x - l.w), Math.max(l.y - p.y, 0, p.y - l.y - l.h));
    for (const l of labels.filter((x) => x.kind === "body")) {
      const nearest = [...dome.bodies].sort((p, q) => gap(l, p) - gap(l, q))[0];
      expect(nearest?.name).toBe(l.text);
    }
    labels.forEach((a, i) => {
      for (const b of labels.slice(i + 1)) expect(overlaps(a, b, 6)).toBe(false);
      for (const b of dome.bodies) expect(overlaps(a, { x: b.x - 6, y: b.y - 6, w: 12, h: 12 })).toBe(false);
      for (const x of [a.x, a.x + a.w]) for (const y of [a.y, a.y + a.h]) expect(Math.hypot(x, y)).toBeLessThan(DISC.r);
    });
  }
}, 30000);

it("names every planet at a crowded noon", () => {
  // 20 June 1998, Fort Worth: seven bodies in one half of the sky, where an
  // earlier layout set "Venus" against Mars.
  const { dome } = skyOver(charts, Date.UTC(1998, 5, 20, 17), { lat: 32.73, lon: -97.32 });
  const named = domeLabels(dome, measure).filter((l) => l.kind === "body").map((l) => l.text).sort();
  expect(named).toEqual(expect.arrayContaining(["Jupiter", "Mars", "Mercury", "Saturn", "Venus"]));
});

describe("the caption", () => {
  const ten = (s: string): number => s.length * 10;
  it("wraps at spaces, and breaks a word only when it is longer than the line", () => {
    expect(wrapText("one two three", 70, ten)).toEqual(["one two", "three"]);
    expect(wrapText("abcdefghij", 40, ten)).toEqual(["abcd", "efgh", "ij"]);
    expect(wrapText("", 40, ten)).toEqual([]);
  });
  it("balances lines and loses no words", () => {
    const text = "The heavens declare the glory of God and more";
    const lines = balance(text, 400, ten);
    expect(lines).toHaveLength(2);
    expect(lines.join(" ")).toBe(text);
    expect(Math.abs((lines[0] ?? "").length - (lines[1] ?? "").length)).toBeLessThan(10);
  });
  it("keeps every line on the sheet, whatever is written", () => {
    const base: Caption = {
      title: "", date: "Wednesday, September 30, 1998", time: "10:30 pm", place: "Chicago", notes: [],
      verse: "", reference: "Psalm 147:4 · ESV",
    };
    for (const v of VERSES) for (const title of ["", "Our wedding", "W".repeat(60), "The night our first grandchild came home to all of us at last"]) {
      for (const place of ["Rome", "Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch, Isle of Anglesey, GB"]) {
        for (const notes of [[], ["The time is not known, so this is the sky at 9:00 pm.", "The sun was up. These stars were there, behind the daylight."]]) {
          const out = layoutCaption({ ...base, title, place, notes, verse: v.text, reference: `${v.reference} · ESV` }, measure);
          expect(out.bottom).toBeLessThanOrEqual(CAPTION.bottom + 0.01);
          let last = CAPTION.top - 1;
          for (const l of out.lines) {
            expect(l.y - l.size / 2).toBeGreaterThanOrEqual(last - 0.5);
            last = l.y + l.size / 2;
            expect(measure(l.text, l.font, l.tracking)).toBeLessThanOrEqual(CAPTION.width);
            expect(l.size).toBeGreaterThanOrEqual(18);
          }
        }
      }
    }
  });
});
