import { afterEach, describe, expect, it } from "vitest";
import { useZone } from "../engine/civil";
import { separationDeg } from "../engine/nightsky";
import { poleStar } from "../engine/telescope";
import { poleStep, poleUsable, readAnswers } from "./scope";
import { findSky } from "./findsky";
import { ALIGN_STARS, POLARIS, SHOWPIECES } from "./spots";
import { alignStars, clockWords, degMin, firstLooks, hoursWords, poleFacts, skyTime, stepsFor, typedRows, zoneFacts } from "./telescope";

const FORT_WORTH = { lat: 32.7555, lon: -97.3308, tz: "America/Chicago" };
const SYDNEY = { lat: -33.8688, lon: 151.2093, tz: "Australia/Sydney" };
const DUBLIN = { lat: 53.35, lon: -6.26, tz: "Europe/Dublin" };
const EVENING = Date.parse("2026-12-23T02:00:00Z"); // 8 pm in Fort Worth
const NOON = Date.parse("2026-12-22T18:00:00Z");
afterEach(() => useZone(undefined));

describe("the numbers to type", () => {
  const rows = (at: number, s: typeof FORT_WORTH) => {
    useZone(s.tz);
    return Object.fromEntries(typedRows(at, s).map((r) => [r.id, r.value]));
  };
  it("are the place's own clock, date, winter zone and halves of the world", () => {
    expect(rows(EVENING, FORT_WORTH)).toEqual({
      time: "8:00:00 pm", date: "Dec 22, 2026", summer: "No", zone: "UTC −6", lat: "32° 45′ North", lon: "97° 20′ West",
    });
    expect(rows(EVENING, SYDNEY)).toMatchObject({ date: "Dec 23, 2026", summer: "Yes", zone: "UTC +10", lat: "33° 52′ South", lon: "151° 13′ East" });
  });
  it("name the zone the same in summer, and only then say yes to daylight saving", () => {
    const july = Date.parse("2026-07-10T03:00:00Z");
    expect(rows(july, FORT_WORTH)).toMatchObject({ summer: "Yes", zone: "UTC −6" });
    expect(rows(july, DUBLIN)).toMatchObject({ summer: "Yes", zone: "UTC 0" });
    useZone("Asia/Kolkata");
    expect(zoneFacts(july)).toEqual({ standard: 5.5, summer: false });
    expect(hoursWords(5.5)).toBe("+5:30");
    expect(hoursWords(-3.5)).toBe("−3:30");
  });
  it("carry a rounded-up minute into the degrees", () => {
    expect(degMin(-0.9999, "lat")).toBe("1° 00′ South");
    expect(degMin(12.5, "lon")).toBe("12° 30′ East");
  });
});

describe("the pole", () => {
  it("has Polaris where the 2020s have it, not where the year 2000 did", () => {
    const p = poleStar(EVENING, FORT_WORTH.lat, FORT_WORTH.lon);
    // Astronomical Almanac: 2h 32m and 44' in 2000; about 3h 05m and 37' by 2027.
    expect(p.raHours).toBeGreaterThan(3);
    expect(p.raHours).toBeLessThan(3.2);
    expect(p.offDeg * 60).toBeGreaterThan(36);
    expect(p.offDeg * 60).toBeLessThan(39);
  });
  it.each([["north", FORT_WORTH], ["south", SYDNEY]] as const)("puts its star on the clock where it stands in the sky, %s", (_, s) => {
    for (let h = 0; h < 24; h += 1.7) {
      const at = EVENING + h * 3_600_000;
      const p = poleStar(at, s.lat, s.lon), f = poleFacts(at, s);
      const from = s.lat >= 0 ? 0 : 180;
      // To the right is east of north, and west of south.
      const right = (((p.azimuthDeg - from) % 360 + 540) % 360 - 180) * Math.cos(p.altitudeDeg * Math.PI / 180);
      const up = p.altitudeDeg - 0.025 - Math.abs(s.lat);
      const seen = (Math.atan2(right, up) * 180 / Math.PI + 360) % 360;
      expect(Math.abs((f.eyeDeg - seen + 540) % 360 - 180)).toBeLessThan(2.5);
      expect((f.scopeDeg - f.eyeDeg + 360) % 360).toBeCloseTo(180);
    }
  });
  it("says the clock to the half hour", () => {
    expect([0, 90, 135, 352, 353, 14].map(clockWords)).toEqual(["12 o'clock", "3 o'clock", "half past 4", "half past 11", "12 o'clock", "half past 12"]);
  });
});

describe("the stars to line up on", () => {
  const places = [FORT_WORTH, SYDNEY, DUBLIN, { lat: 0, lon: 0 }, { lat: 64, lon: -21 }];
  it("are well up and well apart, all year, wherever it is dark", () => {
    let short = 0, all = 0;
    for (const s of places) {
      for (let day = 0; day < 365; day += 9) {
        const t = skyTime(NOON + day * 86_400_000, s);
        if (t.state === "none") continue;
        for (const wait of [0, 4]) {
          const picks = alignStars(t.viewAt + wait * 3_600_000, s);
          all++;
          if (picks.length < 2) { short++; continue; }
          for (const p of picks) {
            expect(p.aim.altitudeDeg).toBeGreaterThanOrEqual(20);
            expect(p.aim.altitudeDeg).toBeLessThanOrEqual(70);
          }
          expect(separationDeg(picks[0]!.aim, picks[1]!.aim)).toBeGreaterThanOrEqual(40);
        }
      }
    }
    expect(short / all).toBeLessThan(0.02);
  });
  it("give another when one is behind a tree", () => {
    const first = alignStars(EVENING, FORT_WORTH);
    const next = alignStars(EVENING, FORT_WORTH, new Set([first[0]!.star.name]));
    expect(next.length).toBeGreaterThanOrEqual(2);
    expect(next.map((p) => p.star.name)).not.toContain(first[0]!.star.name);
  });
  it("can every one be pointed at, as can every showpiece", async () => {
    const sky = findSky();
    for (const s of [...ALIGN_STARS, POLARIS, ...SHOWPIECES]) {
      expect(sky.thing({ kind: "spot", name: s.name }, EVENING, FORT_WORTH)?.title).toBe(s.name);
    }
    expect(sky.thing({ kind: "spot", name: "Nibiru" }, EVENING, FORT_WORTH)).toBeNull();
    // Asked for, never offered: the walk and the list are for eyes alone.
    expect(sky.moment(EVENING, FORT_WORTH).things.some((t) => t.target.kind === "spot")).toBe(false);
  });
});

describe("the first looks and the hour they are for", () => {
  it("are up, and leave the faint ones out beside a bright Moon", () => {
    const looks = firstLooks(EVENING + 2 * 3_600_000, FORT_WORTH, 20);
    expect(looks.length).toBeGreaterThan(3);
    for (const f of looks) expect(f.aim.altitudeDeg).toBeGreaterThanOrEqual(12);
    expect(looks.map((f) => f.code)).toContain("M42");
    expect(looks[0]!.title).toBe("The Moon");
    expect(looks.map((f) => f.code)).not.toContain("M31"); // the Moon is nearly full
  });
  it("wait for dark by day, and say the Sun is up", () => {
    const day = skyTime(NOON, FORT_WORTH);
    expect(day).toMatchObject({ state: "waiting", sunUp: true });
    expect(day.viewAt).toBeGreaterThan(NOON);
    expect(skyTime(EVENING, FORT_WORTH)).toEqual({ state: "dark", viewAt: EVENING, sunUp: false });
    expect(skyTime(Date.parse("2026-06-21T12:00:00Z"), { lat: 69.6, lon: 18.9 }).state).toBe("none");
  });
});

it("asks for the pole only of a mount that tilts, and forgives a spoiled memory", () => {
  expect(stepsFor("computer", true)).toEqual(["type", "pole", "stars", "first"]);
  expect(stepsFor("hand", false)).toEqual(["finder", "first"]);
  expect(readAnswers("hand|tilts")).toEqual({ kind: "hand", equatorial: true });
  for (const bad of [null, "", "robot|flat", "hand"]) expect(readAnswers(bad)).toBeNull();
});

it("sends nobody to a pole star that no dark will show", () => {
  const at = Date.parse("2026-06-21T12:00:00Z");
  for (const place of [{ lat: 69.6, lon: 18.9 }, { lat: 78.2, lon: 15.6 }]) {
    const p = poleFacts(at, place), { state } = skyTime(at, place);
    expect(poleUsable(p, state)).toBe(false);
    expect(poleStep(p, state)).toMatch(/^It does not get dark here tonight, so Polaris will not show\. The tilt scale and a compass/);
  }
  const home = poleFacts(EVENING, FORT_WORTH);
  expect(poleUsable(home, "dark") && poleUsable(home, "waiting")).toBe(true);
  expect(poleStep(home, "dark")).toMatch(/until you see Polaris/);
  expect(poleStep(poleFacts(EVENING, { lat: 1.3, lon: 103.8 }), "dark")).toMatch(/too low to use/);
});
