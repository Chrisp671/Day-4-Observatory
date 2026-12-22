import { afterEach, describe, expect, it } from "vitest";
import { useZone } from "../engine/civil";
import { dailySign, windWord } from "./signs";
import type { DailySign } from "./tonight-contract";

afterEach(() => useZone(null));
const see = (iso: string, lat: number, lon: number, tz: string): DailySign => {
  useZone(tz);
  return dailySign(Date.parse(`${iso}Z`), { lat, lon, tz });
};
const dallas = (iso: string): DailySign => see(iso, 32.78, -96.8, "America/Chicago");

describe("the turn of the year", () => {
  it("Dallas, 21 December 2026: the longest night, all day and through midnight", () => {
    const want = { title: "Winter solstice", line: "The longest night of the year. From here the days grow." };
    expect(dallas("2026-12-21T18:00")).toEqual(want);
    expect(dallas("2026-12-22T03:00")).toEqual(want);
    expect(dallas("2026-12-22T09:00").title).toBe("The longest night");
    expect(dallas("2026-12-22T18:00").title).toBe("A quiet night");
  });
  it("is the longest day south of the equator", () => {
    const s = see("2026-12-22T01:00", -33.87, 151.2, "Australia/Sydney");
    expect(s).toEqual({ title: "Summer solstice", line: "The longest day of the year. From here the nights grow." });
    expect(see("2027-06-21T14:00", -33.87, 151.2, "Australia/Sydney").title).toMatch(/longest night|Winter solstice/i);
  });
  it("London has it on the 21st", () => {
    expect(see("2026-12-21T12:00", 51.5, -0.13, "Europe/London").line).toMatch(/^The longest night/);
  });
  it("Tokyo: the night is the 21st's, the shortest day the 22nd's", () => {
    // The instant is 5:50 am on the 22nd there.
    expect(see("2026-12-21T09:00", 35.68, 139.69, "Asia/Tokyo").title).toBe("The longest night");
    expect(see("2026-12-22T04:00", 35.68, 139.69, "Asia/Tokyo").line).toMatch(/^The shortest day/);
  });
  it("near the equator claims neither", () => {
    const s = see("2026-12-21T18:00", -0.2, -78.5, "America/Guayaquil");
    expect(s.title).toBe("December solstice");
    expect(s.line).not.toMatch(/longest|shortest/);
  });
  it("polar night and polar day tell the truth about the sun", () => {
    expect(see("2026-12-21T12:00", 78.2, 15.6, "Arctic/Longyearbyen").line).toMatch(/does not rise/);
    expect(see("2026-12-22T01:00", -77.8, 166.7, "Antarctica/McMurdo").line).toMatch(/does not set/);
    expect(see("2026-12-22T09:00", 69.65, 18.96, "Europe/Oslo").line).not.toMatch(/longest night/);
  });
  it("names the equinox by the season of the place", () => {
    expect(dallas("2027-03-20T18:00").title).toBe("Spring equinox");
    expect(see("2027-03-21T01:00", -33.87, 151.2, "Australia/Sydney").title).toBe("Autumn equinox");
  });
});

describe("signs for the eye", () => {
  it("Geminids 2026, with no bright Moon in the late night", () => {
    const s = dallas("2026-12-13T20:00");
    expect(s.title).toBe("Geminid meteors");
    expect(s.line).not.toMatch(/Moonlight/);
  });
  it("Lyrids 2027 are honest about moonlight", () => {
    expect(dallas("2027-04-22T18:00").line).toMatch(/Moonlight will hide the fainter ones\.$/);
  });
  it("Perseids are not promised to Sydney", () => {
    expect(see("2027-08-13T02:00", -33.87, 151.2, "Australia/Sydney").title).not.toMatch(/Perseid/);
  });
  it("Venus beside Mars, November 2027, in finger widths and only in the dark", () => {
    const s = dallas("2027-11-24T18:00");
    expect(s.title).toBe("Venus beside Mars");
    expect(s.line).toBe("Look southwest around 5:50 pm: Venus and Mars are closer than the width of your little finger held at arm’s length.");
  });
  it("says which morning when a pairing comes after midnight", () => {
    expect(dallas("2026-12-26T18:00").line).toMatch(/am Sunday: the Moon and Jupiter/);
  });
  it("Jupiter at its best in February 2027", () => {
    expect(dallas("2027-02-10T18:00").title).toBe("Jupiter at its best");
  });
});

describe("the Moon and the quiet days", () => {
  it("full moon falls on the station's own calendar day", () => {
    expect(dallas("2026-12-23T18:00").line).toMatch(/^The Moon is full at 7:28 pm\./);
    expect(see("2026-12-24T12:00", 51.5, -0.13, "Europe/London").line).toMatch(/^The Moon is full at 1:28 am\./);
  });
  it("has a true quiet line, turned for the hemisphere", () => {
    expect(dallas("2026-12-22T18:00").line).toBe("The Moon is growing, a little fuller each night. The days are slowly growing longer.");
    expect(see("2026-12-26T02:00", -33.87, 151.2, "Australia/Sydney").line).toMatch(/slimmer.*shorter/);
  });
  it("never throws and never comes back empty", () => {
    for (const lat of [-90, -60, 0, 45, 90]) {
      for (let d = 0; d < 366; d += 7) {
        const s = see(new Date(Date.UTC(2026, 11, 21 + d, 3)).toISOString().slice(0, 16), lat, 30, "UTC");
        expect(s.title.length * s.line.length).toBeGreaterThan(0);
        expect(s.line).not.toMatch(/undefined|NaN|null/);
      }
    }
    expect(dailySign(NaN, { lat: 0, lon: 0 }).title).toBe("The lights above");
  });
});

it("uses eight plain winds, wrapping at north", () => {
  expect([0, 44, 90, 225, 337, 338, 359.9].map(windWord)).toEqual(
    ["north", "northeast", "east", "southwest", "northwest", "north", "north"]);
});
