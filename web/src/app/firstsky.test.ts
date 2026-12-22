/**
 * The first sky is a labelled guess (DEC-073): right zone, right clock, never
 * a town it cannot name.
 */
import { describe, expect, it } from "vitest";
import { cityIndex, type CityEntry } from "./cities";
import { deviceZone, guessStation, guessWords, locateFailure, planKey, refineGuess } from "./firstsky";
import { isKnownZone } from "../engine/civil";
import { nominalOffsetHours } from "./clockzone";
import { offsetMillisIn } from "../engine/civil";

const US = [
  "America/New_York", "America/Detroit", "America/Kentucky/Louisville", "America/Kentucky/Monticello",
  "America/Indiana/Indianapolis", "America/Indiana/Vincennes", "America/Indiana/Winamac",
  "America/Indiana/Marengo", "America/Indiana/Petersburg", "America/Indiana/Vevay", "America/Chicago",
  "America/Indiana/Tell_City", "America/Indiana/Knox", "America/Menominee", "America/North_Dakota/Center",
  "America/North_Dakota/New_Salem", "America/North_Dakota/Beulah", "America/Denver", "America/Boise",
  "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "America/Juneau", "America/Sitka",
  "America/Metlakatla", "America/Yakutat", "America/Nome", "America/Adak", "Pacific/Honolulu",
];

describe("the city a zone is shown as", () => {
  it("is Chicago for America/Chicago, on Chicago's clock", () => {
    expect(guessStation("America/Chicago", -6)).toEqual({
      lat: 41.85, lon: -87.65, tz: "America/Chicago", city: "Chicago, Illinois, US",
    });
  });
  it("is a named US city, at once, for every zone of the United States", () => {
    for (const zone of US) {
      const s = guessStation(zone, 0);
      expect(s.city, zone).toMatch(/, US$/);
      expect(s.tz).toBe(zone);
    }
  });
  it("keeps the browser's own older spelling of a zone", () => {
    expect(guessStation("Asia/Calcutta", 5.5)).toMatchObject({ city: "Mumbai, Maharashtra, IN", tz: "Asia/Calcutta" });
    expect(guessStation("US/Central", -6).city).toBe("Chicago, Illinois, US");
  });
  it("stands where its clock says: every table city within a few hours of its zone", () => {
    const t = Date.UTC(2026, 0, 15);
    for (const zone of [...US, "Europe/London", "Asia/Tokyo", "Asia/Bangkok", "Australia/Sydney", "Africa/Nairobi", "America/Sao_Paulo"]) {
      expect(isKnownZone(zone), zone).toBe(true);
      const s = guessStation(zone, 0);
      const off = Math.abs(offsetMillisIn(zone, t) / 3_600_000 - nominalOffsetHours(s.lon));
      expect(Math.min(off, 24 - off), zone).toBeLessThanOrEqual(3);
    }
  });
});

describe("a zone the table does not carry", () => {
  const entry = (name: string, tz: string): CityEntry =>
    ({ name, region: "", country: "XX", lat: 1, lon: 2, tz, ascii: "" });
  const cities = cityIndex([entry("Big", "Asia/Baku"), entry("Small", "Asia/Baku")]);

  it("starts as the clock's longitude, unnamed, and becomes the largest city of the zone", () => {
    const first = guessStation("Asia/Baku", 4);
    expect(first).toEqual({ lat: 40, lon: 60 });
    expect(refineGuess(first, "Asia/Baku", cities)).toEqual({ lat: 1, lon: 2, tz: "Asia/Baku", city: "Big, XX" });
  });
  it("stays by its coordinates when no city keeps that zone, or there is no zone", () => {
    const first = guessStation(undefined, -5);
    expect(first).toEqual({ lat: 40, lon: -75 });
    expect(refineGuess(first, undefined, cities)).toBeNull();
    expect(refineGuess(first, "Etc/GMT+5", cities)).toBeNull();
  });
  it("leaves a named first guess alone", () => {
    expect(refineGuess(guessStation("America/Chicago", -6), "America/Chicago", cities)).toBeNull();
  });
  it("keeps the longitude on the map past the date line", () => {
    expect(guessStation(undefined, 14).lon).toBe(-150);
    expect(guessStation(undefined, 0).lon).toBe(0);
  });
});

describe("the words", () => {
  it("name the place and ask", () => {
    expect(guessWords("Chicago")).toBe("Showing Chicago. Is that you?");
  });
  it("say why there is no location, and always what to do instead", () => {
    const all = [1, 2, 3, null].map(locateFailure);
    for (const w of all) expect(w).toMatch(/hoose a city/);
    expect(all[0]).toContain("not sharing");
    expect(all[2]).toContain("too long");
  });
  it("the device names some zone or none, and never throws", () => {
    expect(["string", "undefined"]).toContain(typeof deviceZone());
  });
});

describe("planKey", () => {
  const s = { lat: 1, lon: 2 };
  it("holds for a minute and changes with the minute, the spot or its clock", () => {
    expect(planKey(60_000, s)).toBe(planKey(119_999, s));
    expect(planKey(60_000, s)).not.toBe(planKey(120_000, s));
    expect(planKey(0, s)).not.toBe(planKey(0, { ...s, lat: 3 }));
    expect(planKey(0, s)).not.toBe(planKey(0, { ...s, tz: "Asia/Tokyo" }));
  });
});
