import { afterEach, describe, expect, it } from "vitest";
import { useZone } from "../engine/civil";
import { frame } from "../engine/frame";
import { nextEventOf } from "../engine/events";
import { fmt12 } from "./clock12";
import { localSidereal } from "../engine/nightsky";
import { altAz, isDarkEnough } from "./constellations";
import { PATTERNS } from "./stories";
import { heightWords, locate, tonightPlan, whereWords } from "./tonight";
import type { TonightPlan } from "./tonight-contract";

afterEach(() => useZone(null));
const utc = (s: string): number => Date.parse(`${s}Z`);
const see = (iso: string, lat: number, lon: number, tz: string): TonightPlan => {
  useZone(tz);
  return tonightPlan(utc(iso), { lat, lon, tz });
};
const dallas = (iso: string): TonightPlan => see(iso, 32.78, -96.8, "America/Chicago");
const titles = (p: TonightPlan): string[] => p.stops.map((s) => s.title);

describe("Dallas, 21 December 2026", () => {
  it("at noon waits for first dark, brightest out first, and words everything for it", () => {
    const p = dallas("2026-12-21T18:00");
    expect(p.state).toBe("waiting");
    expect(p.viewAt).toBe(utc("2026-12-21T23:56"));
    expect(p.line).toBe("Dark enough from 5:56 pm.");
    expect(p.headline).toBe("After dark, look east for the Moon.");
    expect(titles(p)).toEqual(["The Moon", "Vega", "Saturn"]);
    expect(p.sign.title).toBe("Winter solstice");
  });
  it("at 8 pm says go look", () => {
    const at = utc("2026-12-22T02:00");
    const p = dallas("2026-12-22T02:00");
    expect(p).toMatchObject({ state: "dark", viewAt: at, line: "Go look." });
    expect(titles(p)).toEqual(["The Moon", "Saturn", "Orion"]);
    const saturn = p.stops[1]!;
    expect(saturn.where).toBe("Look southwest, high in the sky.");
    expect(saturn.until).toBe(`Up until ${fmt12(nextEventOf("Saturn", "set", 32.78, -96.8, at)!)}`);
    expect(new Set(p.stops.map((s) => s.verse.reference)).size).toBe(3);
  });
  it("gives the Moon stop, and no other, the Moon's true shape at viewAt", () => {
    for (const iso of ["2026-12-21T18:00", "2026-12-22T02:00", "2027-01-10T23:45"]) {
      const p = dallas(iso);
      const { illuminatedFraction, brightLimbRad } = frame(p.viewAt, 32.78, -96.8).moon;
      expect(p.stops.find((s) => s.target.kind === "moon")?.moon, iso).toEqual({ illuminatedFraction, brightLimbRad });
      expect(p.stops.filter((s) => s.target.kind !== "moon").every((s) => !("moon" in s))).toBe(true);
    }
    // A thin crescent that evening, as the words say.
    expect(dallas("2027-01-10T23:45").stops.find((s) => s.moon)?.moon?.illuminatedFraction).toBeLessThan(0.2);
  });
});

describe("other skies", () => {
  it("Sydney before dawn: hurry, and up until daybreak", () => {
    const p = see("2026-12-21T18:00", -33.87, 151.2, "Australia/Sydney");
    expect(p.headline).toBe("Look east for Venus. It is up until daybreak.");
    expect(p.line).toBe("Go soon. Daylight is on its way.");
  });
  it("Sydney's evening waits for Orion, then finds it in the east", () => {
    // At first dusk Canopus is out and Orion's belt is not; two hours on it is.
    expect(titles(see("2026-12-22T09:00", -33.87, 151.2, "Australia/Sydney"))[0]).not.toBe("Orion");
    const p = see("2026-12-22T10:30", -33.87, 151.2, "Australia/Sydney");
    expect(p.stops.find((s) => s.title === "Orion")?.where).toMatch(/^Look (north)?east/);
  });
  it("Sydney in late October: no Orion while Betelgeuse, which the words name, is still down", () => {
    const p = see("2026-10-28T11:17", -33.87, 151.2, "Australia/Sydney");
    expect(p.state).toBe("dark");
    expect(titles(p)).not.toContain("Orion");
  });
  it("Tokyo at noon and London at 6 pm", () => {
    expect(see("2026-12-22T03:00", 35.68, 139.69, "Asia/Tokyo").line).toBe("Dark enough from 5:04 pm.");
    expect(see("2026-12-21T18:00", 51.5, -0.13, "Europe/London").state).toBe("dark");
  });
  it("polar day has no dark, and says why", () => {
    const p = see("2026-12-21T18:00", -77.8, 166.7, "Antarctica/McMurdo");
    expect(p).toMatchObject({ state: "none", stops: [], headline: "No dark sky tonight." });
  });
  it("polar night: what never sets is up all night", () => {
    const p = see("2026-12-21T18:00", 78.2, 15.6, "Arctic/Longyearbyen");
    expect(p.state).toBe("dark");
    expect(p.stops[0]?.until).toBe("Up all night");
  });
  it("names the day when first dark falls after midnight", () => {
    // Midsummer far north: Monday evening, dark only on Tuesday.
    const p = see("2027-08-02T19:00", 65.0, 25.5, "Europe/Helsinki");
    expect(p.state).toBe("waiting");
    expect(p.line).toMatch(/^Dark enough from 12:\d\d am Tuesday\.$/);
  });
});

it("never sends the eye to a named star that is not up", () => {
  const orion = { lat: -33.87, lon: 151.2 };
  let seen = 0;
  for (let i = 0; i < 400; i++) {
    const p = tonightPlan(Date.UTC(2026, 8, 1, 10) + i * (86_400_000 + 17 * 60_000), orion);
    for (const s of p.stops) for (const star of PATTERNS[s.target.name]?.also ?? []) {
      seen++;
      const { altitudeDeg } = altAz(star.raHours, star.decDeg, localSidereal(p.viewAt, orion.lon), orion.lat);
      expect(altitudeDeg, `${star.star} ${new Date(p.viewAt).toISOString()}`).toBeGreaterThanOrEqual(10);
    }
  }
  expect(seen).toBeGreaterThan(10);
});

it("keeps its promises across a year and the globe", () => {
  useZone("UTC");
  const places = [[32.78, -96.8], [51.5, 0], [-33.87, 151.2], [-54.8, -68.3], [0, 30], [69.65, 18.96], [90, 0], [-90, 0]] as const;
  for (const [lat, lon] of places) {
    for (let i = 0; i < 90; i++) {
      const at = Date.UTC(2026, 11, 21, 0, 0) + i * (4 * 86_400_000 + 5 * 3_600_000);
      const p = tonightPlan(at, { lat, lon });
      const where = `${lat},${lon} ${new Date(at).toISOString()}`;
      expect(p.stops.length === 0, where).toBe(p.state === "none");
      expect(p.stops.length).toBeLessThanOrEqual(3);
      expect(`${p.headline}${p.line}${p.stops.map((s) => s.where + s.until).join("")}`).not.toMatch(/undefined|NaN|null/);
      if (p.state === "none") continue;
      expect(isDarkEnough(frame(p.viewAt, lat, lon).sun.altitudeDeg), where).toBe(true);
      expect(p.viewAt === at, where).toBe(p.state === "dark");
      expect(p.headline).toContain(p.stops[0]!.title.replace(/^The /, "the "));
      expect(new Set(titles(p)).size).toBe(p.stops.length);
      for (const s of p.stops) {
        expect(s.direction.altitudeDeg, where).toBeGreaterThanOrEqual(10);
        expect(s.direction).toEqual(locate(s.target, p.viewAt, { lat, lon }));
        const later = locate(s.target, p.viewAt + 25 * 60_000, { lat, lon });
        expect(later.altitudeDeg, `${where} ${s.title}`).toBeGreaterThan(0);
      }
    }
  }
}, 30_000);

describe("the plain parts", () => {
  it("height words climb", () => {
    expect([12, 30, 45, 60, 80].map(heightWords)).toEqual([
      "low in the sky", "about a third of the way up", "about halfway up", "high in the sky", "nearly overhead"]);
    expect(whereWords({ azimuthDeg: 180, altitudeDeg: 85 })).toBe("Look nearly straight up, a little toward the south.");
  });
  it("an unknown target is never sent for", () => {
    const st = { lat: 0, lon: 0 };
    for (const t of [{ kind: "planet", name: "Pluto" }, { kind: "constellation", name: "?" }] as const) {
      expect(locate(t, 0, st).altitudeDeg).toBe(-90);
    }
    expect(locate({ kind: "moon", name: "Moon" }, NaN, st).altitudeDeg).toBe(-90);
  });
  it("never throws, and remembers the minute", () => {
    expect(tonightPlan(NaN, { lat: 0, lon: 0 }).state).toBe("none");
    const at = utc("2026-12-22T02:00");
    const st = { lat: 32.78, lon: -96.8 };
    expect(tonightPlan(at + 59_000, st)).toBe(tonightPlan(at, st));
  });
});
