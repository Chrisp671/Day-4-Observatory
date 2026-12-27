import { describe, expect, it } from "vitest";
import { sunAltitude } from "../engine/nightsky";
import { findSky } from "./findsky";
import type { Station } from "./location";
import { afterNight, besideMoon, dayWord, faceTurn, meet, message, plain, unkind } from "./together";

const place = (lat: number, lon: number, tz: string, city: string): Station => ({ lat, lon, tz, city });
const TEXAS = place(32.65, -97.38, "America/Chicago", "Fort Worth, Texas, US");
const OREGON = place(45.52, -122.68, "America/Los_Angeles", "Portland, Oregon, US");
const LONDON = place(51.51, -0.13, "Europe/London", "London, GB");
const TOKYO = place(35.69, 139.69, "Asia/Tokyo", "Tokyo, JP");
const MANILA = place(14.6, 120.98, "Asia/Manila", "Manila, PH");
const TROMSO = place(69.65, 18.96, "Europe/Oslo", "Tromso, NO");
// All but opposite Fort Worth, in the Indian Ocean; and opposite it exactly.
const FAR = place(-32.65, 82.62, "Asia/Kolkata", "Nowhere");
const NOW = Date.parse("2026-12-26T20:00:00Z"), HOUR = 3_600_000;
const sky = findSky();

const PAIRS: readonly (readonly [string, Station, Station, number])[] = [
  ["two time zones", TEXAS, OREGON, NOW], ["an ocean", TEXAS, LONDON, NOW], ["the Pacific", TEXAS, TOKYO, NOW],
  ["the other side", TEXAS, MANILA, NOW], ["one town", TEXAS, TEXAS, NOW], ["a night with no end", OREGON, TROMSO, NOW],
  ["no night in June", TEXAS, TROMSO, Date.parse("2026-06-20T20:00:00Z")], ["the south", LONDON, place(-33.87, 151.21, "Australia/Sydney", "Sydney"), NOW],
];

describe("one moment for two places", () => {
  it.each(PAIRS)("is dark for both, and the same thing is up for both: %s", (_, a, b, from) => {
    const m = meet(from, a, b, sky);
    expect(m).not.toBeNull();
    for (const [s, thing] of [[a, m!.here], [b, m!.there]] as const) {
      expect(sunAltitude(m!.at, s.lat, s.lon)).toBeLessThan(-6);
      expect(thing.direction.altitudeDeg).toBeGreaterThanOrEqual(8);
      const own = sky.moment(m!.at, s).things.find((t) => t.target.name === thing.target.name)!;
      expect(own.direction.altitudeDeg).toBeCloseTo(thing.direction.altitudeDeg, 5);
    }
    expect(m!.here.target).toEqual(m!.there.target);
    expect(m!.at).toBeGreaterThanOrEqual(from);
    expect(m!.at % (15 * 60_000)).toBe(0);
  });

  it("is an evening for both when the evening can be shared, and the Moon when it is up", () => {
    const from = Date.parse("2026-12-22T20:00:00Z"), m = meet(from, TEXAS, OREGON, sky)!;
    expect(m.at - from).toBeLessThan(24 * HOUR);
    for (const tz of [TEXAS.tz!, OREGON.tz!]) {
      const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(m.at));
      expect(h).toBeGreaterThanOrEqual(17);
      expect(h).toBeLessThan(23);
    }
    expect(m.here.target.kind).toBe("moon");
  });

  it("waits for the first night that works, and does not pass one over", () => {
    const from = Date.parse("2026-06-20T20:00:00Z"), m = meet(from, TEXAS, TROMSO, sky)!;
    expect(m.at - from).toBeGreaterThan(30 * 24 * HOUR);
    // Every night before it, tried one at a time.
    for (let t = from; t < m.at - 24 * HOUR; t += HOUR / 2) {
      expect(sunAltitude(t, TEXAS.lat, TEXAS.lon) < -6 && sunAltitude(t, TROMSO.lat, TROMSO.lon) < -6).toBe(false);
    }
  });

  it("takes a shared dark of a few minutes, whatever minute it is asked at", () => {
    // So far north in June the dark lasts minutes: a quarter hour falls in it, and it may miss every half hour.
    let short = 0;
    for (let lat = 59.9; lat < 60; lat += 0.005) {
      const b = place(lat, -97, "America/Winnipeg", "North"), from = Date.parse("2026-06-20T20:13:00Z");
      const dark: number[] = [];
      for (let t = Math.ceil(from / (HOUR / 4)) * (HOUR / 4); t < from + 24 * HOUR; t += HOUR / 4) {
        if (sunAltitude(t, TEXAS.lat, TEXAS.lon) < -6 && sunAltitude(t, b.lat, b.lon) < -6) dark.push(t);
      }
      if (dark.length !== 1 || sky.moment(dark[0]!, TEXAS).things.length === 0) continue;
      const theirs = sky.moment(dark[0]!, b).things.map((t) => t.target.name);
      if (!sky.moment(dark[0]!, TEXAS).things.some((t) => theirs.includes(t.target.name))) continue;
      short++;
      expect(meet(from, TEXAS, b, sky)?.at, `latitude ${lat}`).toBe(dark[0]);
    }
    expect(short).toBeGreaterThan(3);
  });

  it("says never, and soon, where the nights take turns", () => {
    const began = performance.now();
    expect(meet(NOW, TEXAS, FAR, sky)).toBeNull();
    expect(performance.now() - began).toBeLessThan(3000);
  });

  it("keeps tonight while it is not too late, and lets the small hours go", () => {
    // Fort Worth, December 22: the Moon is up all evening and all night, and tomorrow evening too.
    const at = (h: string): number => meet(Date.parse(h), TEXAS, TEXAS, sky)!.at - Date.parse(h);
    expect(at("2026-12-23T04:40:00Z")).toBeLessThan(HOUR); // asked at 10:40 pm
    expect(at("2026-12-23T05:20:00Z")).toBeLessThan(8 * HOUR); // at 11:20 pm: this night still, before it is light
    for (const h of ["2026-12-23T05:20:00Z", "2026-12-23T07:00:00Z", "2026-12-23T08:30:00Z"]) { // and at 1 and 2:30 am
      const hour = new Date(Date.parse(h) + at(h) - 6 * HOUR).getUTCHours();
      expect(hour >= 5 && hour < 23, `asked at ${h}, sent out at ${hour}`).toBe(true);
    }
  });

  it.each([["one town", TEXAS, TEXAS], ["two time zones", TEXAS, OREGON], ["an ocean", TEXAS, LONDON], ["a long winter night", LONDON, LONDON],
    ["almost no day", TROMSO, TROMSO], ["no day at all", place(78.2, 15.6, "Arctic/Longyearbyen", "Longyearbyen"), OREGON]] as const)(
    "goes on to another night, each time, and passes none over: %s", (_, a, b) => {
      let at = meet(Date.parse("2026-12-22T22:00:00Z"), a, b, sky)!.at;
      for (let n = 0; n < 6; n++) {
        const next = meet(afterNight(at, a, b), a, b, sky)!.at;
        expect(next - at, new Date(at).toISOString()).toBeGreaterThan(16 * HOUR);
        expect(next - at, new Date(at).toISOString()).toBeLessThan(40 * HOUR);
        at = next;
      }
    });

  it("puts the Moon before any planet, and any planet before the stars, each as low or as high", () => {
    const thing = (kind: "moon" | "planet" | "constellation", name: string, altitudeDeg: number) =>
      ({ target: { kind, name }, direction: { azimuthDeg: 180, altitudeDeg } }) as never;
    const cost = (...a: Parameters<typeof thing>) => plain(thing(...a), thing(...a));
    for (const p of ["Mercury", "Venus", "Mars", "Jupiter", "Saturn"]) {
      expect(cost("planet", p, 9), p).toBeLessThan(cost("constellation", "Orion", 60));
      expect(cost("moon", "Moon", 9), p).toBeLessThan(cost("planet", p, 60));
    }
  });

  it("costs most in the small hours", () => {
    expect(unkind(20)).toBe(0);
    for (const h of [0, 6, 23]) expect(unkind(h)).toBeLessThan(unkind(3));
  });
});

describe("the face of the Moon", () => {
  it("has no star drawn on it", () => {
    const s = (az: number) => ({ direction: { azimuthDeg: az, altitudeDeg: 0 } });
    expect(besideMoon([s(100), s(104), s(108)], { azimuthDeg: 100, altitudeDeg: 0 })).toEqual([s(108)]);
  });
  const deg = (az: number, alt: number, lat: number): number => faceTurn({ azimuthDeg: az, altitudeDeg: alt }, lat) * 180 / Math.PI;
  it("is upright due south of a northern town, and upside down due north of a southern one", () => {
    expect(deg(180, 40, 45)).toBeCloseTo(0, 5);
    expect(Math.abs(deg(0, 40, -45))).toBeCloseTo(180, 5);
  });
  it("leans left as it rises in the north, and right as it sets", () => {
    expect(deg(100, 20, 45)).toBeLessThan(-20);
    expect(deg(260, 20, 45)).toBeGreaterThan(20);
  });
});

describe("the message", () => {
  const at = Date.parse("2026-12-27T01:30:00Z");
  const say = (a: Station, b: Station, t = at, now = NOW): string =>
    message({ at: t, here: sky.thing({ kind: "moon", name: "Moon" }, t, a)!, there: sky.thing({ kind: "moon", name: "Moon" }, t, b)! }, now, a, b);
  it("gives their clock first, then mine", () => {
    expect(say(OREGON, TEXAS)).toMatch(/^Tonight at 7:30 pm your time, 5:30 pm mine, let's look at the Moon together\. Look .+\. I'll be looking at the same moment\.$/);
  });
  it("gives one time where the clocks agree", () => {
    expect(say(TEXAS, TEXAS)).toMatch(/^Tonight at 7:30 pm, let's/);
  });
  it("names both days where they differ, for tonight is not tonight to both", () => {
    expect(say(TEXAS, LONDON)).toMatch(/^On Sunday at 1:30 am your time \(Saturday, 7:30 pm for me\), let's/);
  });
  it("names no place", () => {
    for (const w of [say(TEXAS, LONDON), say(OREGON, TEXAS)]) expect(w).not.toMatch(/Texas|Fort Worth|London|Portland|Oregon|32\.|97\./);
  });
  it("looks where they will look, not where I will", () => {
    const m = meet(NOW, TEXAS, LONDON, sky)!, w = message(m, NOW, TEXAS, LONDON);
    expect(w).toContain("Look ");
    expect(w).not.toBe(message(m, NOW, LONDON, TEXAS));
  });
});

describe("the day as it is said", () => {
  const tz = "America/Chicago", now = Date.parse("2026-12-26T20:00:00Z"); // Saturday, 2 pm
  it.each([
    ["2026-12-27T01:00:00Z", "Tonight"], ["2026-12-27T07:00:00Z", "Sunday"], ["2026-12-27T12:00:00Z", "Tomorrow morning"],
    ["2026-12-28T01:00:00Z", "Tomorrow night"], ["2026-12-30T01:00:00Z", "Tuesday"], ["2027-01-09T01:00:00Z", "Friday, January 8"],
  ])("%s is %s", (at, word) => expect(dayWord(Date.parse(at), now, tz)).toBe(word));
});
