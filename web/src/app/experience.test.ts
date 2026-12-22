/**
 * The pure half of Begin tonight (DEC-073): the order of the walk, when the
 * finder may be offered, words that stay true of their moment, and a
 * stylesheet that holds the size floors and a red with no blue in it. The
 * wiring is held by scripts/tonight.mjs.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { useZone } from "../engine/civil";
import { parseChart, type Chart } from "./charts";
import { contrastRatio } from "../ui/contrast";
import {
  arrowDeg, captionFor, CLOSING_VERSE, closingWords, compassLine, figureFor, finderBar, finderTrouble, nearestTurn, placeLine, RED_LIGHT, spoken,
  steady, targetLight, walk, whenLine,
} from "./experience";
import { PATTERNS } from "./stories";
import type { TonightPlan, TonightStop } from "./tonight-contract";
import { VERSES } from "./verse";

const verse = VERSES[1]!;
const stop = (name: string): TonightStop => ({
  target: { kind: "planet", name },
  direction: { azimuthDeg: 225, altitudeDeg: 40 },
  title: name,
  where: "Look southwest.",
  until: "Up until 11:32 pm",
  lookFor: "A steady light. It does not twinkle.",
  story: "One. Two. Three.",
  verse,
});
const plan = (state: TonightPlan["state"], stops: readonly TonightStop[] = [stop("Saturn"), stop("Mars")]): TonightPlan => ({
  state,
  viewAt: Date.UTC(2026, 11, 4, 0, 28),
  headline: "Saturn is up in the southwest until 11:32 pm.",
  line: "Go look.",
  stops,
  sign: { title: "An ordinary night", line: "Nothing special." },
});

beforeAll(() => useZone("America/Chicago"));
afterAll(() => useZone(undefined));

describe("the walk", () => {
  it("goes door, then find and story for each stop, then outside", () => {
    expect(walk(plan("dark")).map((s) => s.kind)).toEqual(["threshold", "find", "story", "find", "story", "closing"]);
  });
  it("can still be walked while waiting for dark", () => {
    expect(walk(plan("waiting")).length).toBe(6);
  });
  it("is only the door when there is nothing to find", () => {
    expect(walk(plan("none", [])).map((s) => s.kind)).toEqual(["threshold"]);
    expect(walk(plan("dark", [])).map((s) => s.kind)).toEqual(["threshold"]);
  });
});

describe("words that stay true of their moment", () => {
  it("offers the finder only for the present, in the dark", () => {
    expect(finderBar(plan("dark"), true)).toBe("");
    expect(finderBar(plan("waiting"), true)).toMatch(/Once it is dark/);
    expect(finderBar(plan("dark"), false)).toMatch(/time right now/);
  });
  it("names the instant when it is not now", () => {
    expect(whenLine(plan("dark"), true)).toBe("");
    expect(whenLine(plan("waiting"), true)).toBe("Where to look at 6:28 pm");
    expect(whenLine(plan("dark"), false)).toMatch(/6:28 pm.*not for right now/);
  });
  it("sends people out now only when now is the time", () => {
    expect(closingWords(plan("dark"), true).title).toMatch(/^Now put the phone down and look up/);
    expect(closingWords(plan("waiting"), true).title).toMatch(/^When it is dark/);
    expect(closingWords(plan("dark"), false).title).toMatch(/^When that night comes/);
  });
  it("calls a guess a guess", () => {
    expect(placeLine("Chicago", true)).toMatch(/guessing.*Chicago.*time zone/);
    expect(placeLine("Boston", false)).toBe("The sky over Boston");
    expect(placeLine("222 mi NW of Murmansk", false)).toBe("The sky 222 mi NW of Murmansk");
  });
  it("closes on a verse the canon already holds", () => {
    expect(VERSES).toContain(CLOSING_VERSE);
  });
});

describe("read aloud", () => {
  it("speaks what the screen shows, in order, in short pieces", () => {
    const steps = walk(plan("dark"));
    expect(spoken(steps[1]!, plan("dark"), true, "Boston", false))
      .toEqual(["Saturn", "Look southwest.", "Up until 11:32 pm", "A steady light.", "It does not twinkle."]);
    expect(spoken(steps[2]!, plan("dark"), true, "Boston", false))
      .toEqual(["Saturn", "One.", "Two.", "Three.", verse.text, "Psalm 19:1.", "English Standard Version."]);
  });
  it("says every word of every verse", () => {
    for (const v of VERSES) {
      const p = plan("dark", [{ ...stop("Mars"), verse: v }]);
      expect(spoken(walk(p)[2]!, p, true, "", false).join(" ")).toContain(v.text);
    }
  });
});

describe("the finder's arrow and words", () => {
  it("points the way to move the phone: up, right, down, left", () => {
    expect(arrowDeg({ turnDeg: 0, raiseDeg: 20 })).toBeCloseTo(0);
    expect(arrowDeg({ turnDeg: 20, raiseDeg: 0 })).toBeCloseTo(90);
    expect(Math.abs(arrowDeg({ turnDeg: 0, raiseDeg: -20 }))).toBeCloseTo(180);
    expect(arrowDeg({ turnDeg: -20, raiseDeg: 0 })).toBeCloseTo(-90);
  });
  it("never spins the long way round", () => {
    expect(nearestTurn(170, -170)).toBeCloseTo(190);
    expect(nearestTurn(-170, 170)).toBeCloseTo(-190);
    expect(nearestTurn(730, 0)).toBeCloseTo(720);
    for (let a = -720; a <= 720; a += 37) {
      for (let b = -180; b <= 180; b += 23) expect(Math.abs(nearestTurn(a, b) - a)).toBeLessThanOrEqual(180.0001);
    }
  });
  it("holds a word still while a hand shakes across its edge", () => {
    const s = steady<string>((v) => v, 700, 2200);
    expect(s(0, "Turn right")).toBe("Turn right");
    for (let t = 100; t < 6000; t += 100) expect(s(t, t % 200 === 0 ? "Turn right" : "Look here")).toBe("Turn right");
    expect(s(6000, "Look here")).toBe("Turn right");
    expect(s(6700, "Look here")).toBe("Look here");
    expect(s(6800, "Turn left")).toBe("Look here");
    expect(s(7600, "Turn left")).toBe("Look here"); // held long enough, but too soon to speak again
    expect(s(8900, "Turn left")).toBe("Turn left");
  });
  it("names each way the compass can fail, and always gives the words back", () => {
    expect(finderTrouble("running")).toBeNull();
    const titles = (["starting", "denied", "unsupported", "silent"] as const).map((s) => finderTrouble(s)!.title);
    expect(new Set(titles).size).toBe(4);
    for (const s of ["denied", "unsupported", "silent"] as const) expect(finderTrouble(s)!.line).toMatch(/words will get you there/);
  });
  it("says to hold the phone flat first, which is where a compass can be believed", () => {
    for (const s of ["starting", "silent"] as const) expect(finderTrouble(s)!.line).toMatch(/flat.*raise it/);
  });
  it("always says the compass can be off and to search the area", () => {
    for (const accuracyDeg of [null, 3, 24.6]) {
      for (const trueNorth of [true, false]) {
        const line = compassLine({ accuracyDeg, trueNorth });
        expect(line).toMatch(/off/);
        expect(line).toMatch(/Search the sky all around/);
        expect(line.includes("magnetic north")).toBe(!trueNorth);
      }
    }
    expect(compassLine({ accuracyDeg: 24.6, trueNorth: true })).toContain("25 degrees");
  });
});

describe("the drawings", () => {
  const files = import.meta.glob("../../public/charts/*.json", { eager: true, import: "default" });
  const chart = (abbr: string): Chart => parseChart(files[`../../public/charts/${abbr}.json`]) as Chart;
  it("draws the Pleiades as a small huddle, not as the bull whose chart they share", () => {
    const f = figureFor("The Pleiades", chart("Tau"));
    expect(f.lines).toEqual([]);
    expect(f.stars.length).toBeGreaterThanOrEqual(5);
    expect(f.stars.map((s) => s.name)).not.toContain("Aldebaran");
  });
  it("draws the Dipper, not the whole Bear", () => {
    const f = figureFor("The Big Dipper", chart("UMa"));
    expect(f.stars.length).toBe(7);
    expect(f.lines[0]).toHaveLength(8);
  });
  it("circles the star a stop is named for, wherever the plan can name one", () => {
    let found = 0;
    for (const [name, p] of Object.entries(PATTERNS)) {
      const abbr = (files["../../public/charts/index.json"] as Record<string, string>)[name]!;
      const f = figureFor(p.title, chart(abbr));
      expect(f.stars.length, name).toBeGreaterThan(1);
      const says = captionFor({ target: { kind: "constellation", name }, title: p.title }).includes("circled");
      expect(says, name).toBe(f.circled !== "");
      // A stop named for a star of its own chart must circle it.
      if (chart(abbr).stars.some((s) => s.name === p.title)) expect(f.circled, name).toBe(p.title);
      if (f.circled === "") continue;
      found++;
      expect(f.stars.map((s) => s.name), name).toContain(f.circled);
    }
    expect(found).toBe(9);
  });
  it("keeps a figure's own stars and drops the rest, across RA 0h too", () => {
    for (const [name, abbr] of [["Orion", "Ori"], ["Cassiopeia", "Cas"], ["Pegasus", "Peg"]] as const) {
      const f = figureFor(name, chart(abbr));
      expect(f.stars.length, name).toBeGreaterThanOrEqual(5);
      expect(f.stars.length, name).toBeLessThan(chart(abbr).stars.length);
    }
  });
});

// Vitest blanks every .css import, ?raw included, so the file is read as a file.
const { readFileSync } = await import("node:fs" as string) as { readFileSync(path: URL, encoding: "utf8"): string };
const sheet = "../styles/experience.css";

describe("the stylesheet", () => {
  const css = readFileSync(new URL(sheet, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const colours = (block: string): Record<string, string> =>
    Object.fromEntries([...block.matchAll(/--e-([a-z-]+):(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1] as string, m[2] as string]));
  const redVars = colours(css.match(/\.exp\.red\{([^}]*)\}/)?.[1] ?? "");
  const nightVars = colours(css.match(/\.exp\{([^}]*)\}/)?.[1] ?? "");

  it("sets no label under 14px, and no content under 18px", () => {
    const labels = /exp-caption|exp-count|cite/;
    let seen = 0;
    for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const size = body!.match(/font-size:(?:clamp\()?(\d+)px/);
      if (size === null) continue;
      seen++;
      expect(Number(size[1]), sel!.trim()).toBeGreaterThanOrEqual(labels.test(sel!) ? 14 : 18);
    }
    expect(seen).toBeGreaterThan(15);
  });
  it("keeps every target at least 48px and never ends in an ellipsis", () => {
    const heights = [...css.matchAll(/min-height:(\d+)px[;}]/g)].map((m) => Number(m[1]));
    expect(heights.length).toBeGreaterThanOrEqual(2);
    for (const h of heights) expect(h).toBeGreaterThanOrEqual(48);
    expect(css).not.toMatch(/ellipsis/);
  });
  it("reads at 4.5:1 by night and in red", () => {
    for (const name of ["text", "soft", "gold", "focus"]) {
      expect(contrastRatio(nightVars[name]!, "#122A49"), `night ${name}`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(redVars[name]!, "#150201"), `red ${name}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrastRatio(redVars["go-ink"]!, redVars["go"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(nightVars["go-ink"]!, nightVars["go"]!)).toBeGreaterThanOrEqual(4.5);
  });
  it("replaces every colour in red mode, with red", () => {
    const names = [...(css.match(/\.exp\{([^}]*)\}/)?.[1] ?? "").matchAll(/--e-([a-z-]+):/g)].map((m) => m[1]);
    expect(Object.keys(redVars).sort()).toEqual([...names].sort());
    for (const hex of [...Object.values(redVars), RED_LIGHT]) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
      expect(g, hex).toBeLessThan(r * 0.36);
      expect(b, hex).toBeLessThan(r * 0.31);
    }
    for (const kind of ["moon", "planet", "constellation"] as const) expect(targetLight({ kind, name: "Venus" }, true)).toBe(RED_LIGHT);
  });
  it("stands still for anyone who asks for less motion", () => {
    expect(css).toMatch(/prefers-reduced-motion:reduce[\s\S]*animation:none/);
  });
});
