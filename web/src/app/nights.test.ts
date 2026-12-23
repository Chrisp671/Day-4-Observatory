import { describe, expect, it } from "vitest";
import { civilInstant, useZone } from "../engine/civil";
import { unbroken } from "./clock12";
import { bareLink, INVITE_WORDS, invite } from "./invite";
import { countWords, dayWords, listWords, nightOf, readNights, withNight } from "./nights";
import { planetLines } from "./planetlines";
import { skyTime } from "./telescope";

const FORT_WORTH = { lat: 32.65, lon: -97.38, tz: "America/Chicago" };
const TROMSO = { lat: 69.65, lon: 18.96, tz: "Europe/Oslo" };

describe("the nights somebody looked up", () => {
  it("files the small hours under the evening they belong to", () => {
    useZone("America/Chicago");
    expect(nightOf(civilInstant(2026, 11, 22, 21))).toBe("2026-12-22");
    expect(nightOf(civilInstant(2026, 11, 23, 2))).toBe("2026-12-22");
    expect(nightOf(civilInstant(2027, 0, 1, 1))).toBe("2026-12-31");
  });
  it("keeps one night once, however often it is pressed", () => {
    useZone("America/Chicago");
    const at = civilInstant(2026, 11, 22, 21);
    const once = withNight([], at, ["the Moon"]);
    const twice = withNight(once, at + 3_600_000, ["the Moon", "Orion"]);
    expect(twice).toEqual([{ day: "2026-12-22", seen: ["the Moon", "Orion"] }]);
  });
  it("trusts nothing it finds in storage", () => {
    for (const bad of [null, "", "{", "{}", "7", '[null,1,{"day":"x","seen":[]},{"day":"2026-13-01","seen":[]},{"day":"2026-12-01"}]']) {
      expect(readNights(bad)).toEqual([]);
    }
    expect(readNights('[{"day":"2026-12-01","seen":["Orion",4,null]}]')).toEqual([{ day: "2026-12-01", seen: ["Orion"] }]);
  });
  it("counts in words and never scolds", () => {
    expect([0, 1, 12].map(countWords)).toEqual(["", "You have looked up on 1 night.", "You have looked up on 12 nights."]);
    expect(dayWords("2026-12-05")).toBe("December 5, 2026");
    expect([[], ["Orion"], ["the Moon", "Orion"], ["the Moon", "Saturn", "Orion"]].map(listWords))
      .toEqual(["", "Orion", "the Moon and Orion", "the Moon, Saturn and Orion"]);
  });
});

describe("passing it on", () => {
  const win = (navigator: object, href = "https://example.org/app/?at=5&lat=32.6#sky"): Window => ({ navigator, location: { href } }) as unknown as Window;
  it("sends the bare address, never the sender's place or date", async () => {
    expect(bareLink("https://example.org/app/?at=5&lat=32.6#sky")).toBe("https://example.org/app/");
    const sent: unknown[] = [];
    expect(await invite(win({ share: async (d: unknown) => { sent.push(d); } }))).toBe("");
    expect(sent).toEqual([{ title: "Day4 Observatory", text: INVITE_WORDS, url: "https://example.org/app/" }]);
  });
  it("takes a closed share sheet as an answer and copies when there is none", async () => {
    const shut = Object.assign(new Error("x"), { name: "AbortError" });
    expect(await invite(win({ share: () => Promise.reject(shut) }))).toBe("");
    let copied = "";
    const clipboard = { writeText: async (t: string) => { copied = t; } };
    expect(await invite(win({ clipboard }))).toMatch(/^Copied/);
    expect(copied).toBe(`${INVITE_WORDS} https://example.org/app/`);
    expect(await invite(win({}))).toBe("Send them this: https://example.org/app/");
  });
});

describe("the planets, said plainly", () => {
  it("says what is up, what comes later and what is not to be had", () => {
    useZone("America/Chicago");
    const now = civilInstant(2026, 11, 22, 21, 30);
    const lines = planetLines(skyTime(now, FORT_WORTH), FORT_WORTH);
    const of = (n: string) => lines.find((l) => l.name === n)!;
    expect(lines).toHaveLength(6);
    expect(of("Moon")).toMatchObject({ state: "up", words: expect.stringContaining("Up all night.") });
    expect(of("Saturn")).toMatchObject({ state: "up", words: expect.stringMatching(/Goes down at \d+:\d\d am\./) });
    expect(of("Jupiter")).toMatchObject({ state: "later", words: expect.stringMatching(/^Comes up in the east at 9:4\d pm\.$/) });
    expect(of("Mercury").state).toBe("away");
    const order = lines.map((l) => ["up", "later", "away"].indexOf(l.state));
    expect(order).toEqual([...order].sort());
  });
  it("counts a planet that is up but still behind the roofs as coming, not as missed", () => {
    useZone("America/Chicago");
    // Jupiter rises at about 9:45 pm and needs most of an hour to clear them.
    const at = civilInstant(2026, 11, 22, 22, 5);
    const jupiter = planetLines(skyTime(at, FORT_WORTH), FORT_WORTH).find((l) => l.name === "Jupiter")!;
    expect(jupiter).toMatchObject({ state: "later", words: expect.stringMatching(/^Still low\. Look east from about 10:\d\d pm\.$/) });
  });
  it("promises nothing where it does not get dark", () => {
    useZone("Europe/Oslo");
    const now = civilInstant(2026, 5, 21, 22);
    expect(planetLines(skyTime(now, TROMSO), TROMSO).every((l) => l.state === "away" && l.words === "It does not get dark tonight.")).toBe(true);
  });
});

it("a time is never broken across lines", () => {
  expect(unbroken("Up until 1:00 am, or 12:05 pm.")).toBe("Up until 1:00\u00a0am, or 12:05\u00a0pm.");
  expect(unbroken("I am 60")).toBe("I am 60");
});
