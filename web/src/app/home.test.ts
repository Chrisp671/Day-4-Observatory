import { frame } from "../engine/frame";
import { findSky } from "./findsky";
import { describe, expect, it } from "vitest";
import type { SkyThing } from "./findit-contract";
import { firstSentence, offers, placeWords, turnTo, whenWords } from "./home";
import type { TonightStop } from "./tonight-contract";

const thing = (kind: "moon" | "planet" | "constellation", name: string) => ({ target: { kind, name } }) as SkyThing;

describe("the front door's words", () => {
  it("asks about a guess and states a choice", () => {
    expect(placeWords("Fort Worth", false)).toBe("Fort Worth");
    expect(placeWords("Chicago", true)).toBe("Near Chicago?");
    expect(placeWords("", true)).toBe("Choose your city");
  });
  it("says so whenever the sky on show is not the one overhead", () => {
    expect(whenWords({ state: "waiting", viewAt: Date.UTC(2026, 11, 22, 23, 59) })).toMatch(/^Your real sky tonight, at \d+:\d\d [ap]m$/);
    expect(whenWords({ state: "dark", viewAt: 0 })).toBe("Your real sky, right now");
    expect(whenWords({ state: "none", viewAt: 0 })).toBe("");
  });
  it("keeps one sentence", () => {
    expect(firstSentence("A steady gold light. It does not twinkle.")).toBe("A steady gold light.");
    expect(firstSentence("No stop here")).toBe("No stop here");
  });
});

it("offers the walk's own things first, and no more than it is asked for", () => {
  const things = [thing("constellation", "Orion"), thing("planet", "Saturn"), thing("moon", "Moon")];
  const stops = [thing("moon", "Moon"), thing("planet", "Saturn")] as unknown as TonightStop[];
  expect(offers({ stops }, { things }).map((t) => t.target.name)).toEqual(["Moon", "Saturn", "Orion"]);
  expect(offers({ stops }, { things }, 2)).toHaveLength(2);
});

it("turns the shorter way round", () => {
  expect(turnTo(350, 10)).toBe(370);
  expect(turnTo(10, 350)).toBe(-10);
  expect(turnTo(730, 0)).toBe(720);
});

const DALLAS = { lat: 32.78, lon: -96.8 };
const LONDON = { lat: 51.51, lon: -0.13 };
it("lights a picture with the page's own Sun and Moon, and never throws", () => {
  const s = findSky(), at = Date.UTC(2026, 11, 23, 3, 30, 20);
  const f = frame(Math.floor(at / 60_000) * 60_000, DALLAS.lat, DALLAS.lon);
  const light = s.light(at, DALLAS);
  expect(light.sun).toEqual(f.sun);
  expect(light.moon).toEqual(f.moon);
  expect(s.light(at + 10_000, DALLAS)).toBe(light);
  expect(s.light(at, LONDON).sun).not.toEqual(light.sun);
  expect(s.light(NaN, DALLAS).sun.altitudeDeg).toBe(-90);
});

it("keeps the new screens away from the engine (AGENTS.md: views never call an astronomy API)", () => {
  const views = import.meta.glob(["./home.ts", "./pages.ts", "./findit.ts", "./scope.ts"], { eager: true, query: "?raw", import: "default" }) as Record<string, string>;
  expect(Object.keys(views)).toHaveLength(4);
  for (const [name, text] of Object.entries(views)) expect(text, name).not.toMatch(/from "\.\.\/engine\//);
});
