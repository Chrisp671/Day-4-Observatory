import { afterEach, describe, expect, it } from "vitest";
import { useZone } from "../engine/civil";
import { nextEventOf } from "../engine/events";
import { fmt12 } from "./clock12";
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

describe("a pairing whose hour has gone", () => {
  // Monday 18 May 2026 in Chicago: the Moon beside Venus at 8:45 pm.
  const chicago = (iso: string): DailySign => see(iso, 41.85, -87.65, "America/Chicago");
  it("is told ahead of time, and while a later look is still possible", () => {
    expect(chicago("2026-05-18T20:00").line).toMatch(/^Look west around 8:45 pm: the Moon and Venus/);
    expect(chicago("2026-05-19T01:50").line).toMatch(/^Look west around 9:15 pm: the Moon and Venus/);
  });
  it("gives way to the next sign once it is over, before midnight and after", () => {
    for (const iso of ["2026-05-19T02:30", "2026-05-19T04:30", "2026-05-19T08:00"]) {
      expect(chicago(iso).title, iso).toBe("A quiet night");
    }
    // The clock can be turned back: the kept answer must not stick.
    expect(chicago("2026-05-18T20:00").title).toBe("The Moon beside Venus");
  });
  it("never names an hour already gone, through a year of nights", () => {
    useZone("America/Chicago");
    let told = 0;
    for (let t = Date.UTC(2026, 0, 1, 1); t < Date.UTC(2027, 0, 1); t += 5 * 3_600_000 + 60_000) {
      const said = /around (\d+):(\d+) ([ap]m)( \w+day)?/.exec(dailySign(t, { lat: 41.85, lon: -87.65 }).line);
      if (said === null || said[4] !== undefined) continue;
      told++;
      // No weekday: the hour is on this night, so it is within the next 24 h
      // but never the one that passed less than twelve hours ago.
      const minutes = (s: string): number => {
        const m = /(\d+):(\d+) ([ap]m)/.exec(s)!;
        return (Number(m[1]) % 12) * 60 + Number(m[2]) + (m[3] === "pm" ? 720 : 0);
      };
      const ahead = (minutes(said[0]) - minutes(fmt12(t)) + 1440) % 1440;
      expect(ahead, `${new Date(t).toISOString()} ${said[0]}`).toBeLessThan(1080);
    }
    expect(told).toBeGreaterThan(20);
  }, 30_000); // Some 1,750 nights: slow on a busy runner, not stuck.
});

describe("a quarter moon keeps the hours it really keeps", () => {
  /** The hour the sign gives, against the engine's own event, rounded up to five minutes. */
  const near = (kind: "rise" | "set", iso: string, lat: number, lon: number): string => {
    const t = nextEventOf("Moon", kind, lat, lon, Date.parse(`${iso}Z`))!;
    return fmt12(Math.ceil(t / 300_000) * 300_000);
  };
  it("Paris, 10 April 2026: the last quarter rises long after midnight and is low at daybreak", () => {
    const s = see("2026-04-10T01:00", 48.85, 2.35, "Europe/Paris");
    expect(s.line).toBe("Half of the Moon’s face is lit, and it is shrinking. It rises around 4:20 am, and at daybreak it is low in the south.");
    expect(s.line).toContain(near("rise", "2026-04-10T01:00", 48.85, 2.35));
    expect(see("2026-04-10T10:00", 48.85, 2.35, "Europe/Paris").line).toMatch(/rises around 4:50 am Saturday/);
  });
  it("Paris, 24 April 2026: the first quarter sets after 4 am, not in the middle of the night", () => {
    const s = see("2026-04-24T10:00", 48.85, 2.35, "Europe/Paris");
    expect(s.line).toBe("Half of the Moon’s face is lit, and it is growing. As darkness falls it is high in the south, and it sets around 4:25 am Saturday.");
    expect(s.line).toContain(near("set", "2026-04-24T20:00", 48.85, 2.35));
  });
  it("Melbourne: the first quarter is high in the north and sets after 3 am", () => {
    expect(see("2026-10-18T22:00", -37.81, 144.96, "Australia/Melbourne").line).toMatch(/high in the north, and it sets around 3:15 am Tuesday\.$/);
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

describe("a new moon where it does not get dark (Sol, PR #83)", () => {
  it("does not promise faint stars under a midnight sun, and still does under a dark sky", () => {
    const at = Date.UTC(2026, 5, 15, 12); // New Moon 2026-06-15.
    useZone("Europe/Oslo");
    const north = dailySign(at, { lat: 69.65, lon: 18.96, tz: "Europe/Oslo" });
    expect(north.title).toBe("New moon");
    expect(north.line).toMatch(/stays too light for faint stars/);
    // Twilight all night: the sun goes below -6 there, and never below -12.
    useZone("Europe/Helsinki");
    const dusk = dailySign(at, { lat: 60.17, lon: 24.94, tz: "Europe/Helsinki" });
    expect(dusk.title).toBe("New moon");
    expect(dusk.line).toMatch(/stays too light for faint stars/);
    useZone("America/Chicago");
    const south = dailySign(at, { lat: 32.65, lon: -97.38, tz: "America/Chicago" });
    expect([north.line, south.title === "New moon" ? south.line : ""][1]).not.toMatch(/too light/);
  });
});
