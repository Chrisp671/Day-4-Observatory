/**
 * The pure half of Begin tonight (DEC-073): the order of the walk, when the
 * finder may be offered, words that stay true of their moment, and a
 * stylesheet that holds the size floors and a red with no blue in it. The
 * wiring is held by scripts/tonight.mjs.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { keepNight, keptLines } from "./nights";
import { civilInstant, useZone } from "../engine/civil";
import { parseChart, type Chart } from "./charts";
import { contrastRatio } from "../ui/contrast";
import { walkedNames,
  basisOf, captionFor, carryOn, CLOSING_VERSE, closingWords, deviceVoice, drawMoon, figureFor, finderBar, outOfDate, placeKnown, placeLine, RED_LIGHT, spoken,
  targetLight, tomorrowWords, walk, whenLine,
} from "./experience";
import { THEME, WALK_NIGHT, WALK_RED } from "../ui/theme";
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

describe("a walk that keeps up with the sky", () => {
  const HERE = { lat: 41.9, lon: -87.6, tz: "America/Chicago" };
  const T = Date.UTC(2026, 11, 4, 1);
  const made = basisOf(T, HERE, "Chicago", true);
  const MIN = 60_000;
  it("asks for a new plan after five minutes, for a new place or name, and when dark falls", () => {
    expect(outOfDate(plan("dark"), made, basisOf(T + 4 * MIN, HERE, "Chicago", true))).toBe(false);
    expect(outOfDate(plan("dark"), made, basisOf(T + 5 * MIN, HERE, "Chicago", true))).toBe(true);
    expect(outOfDate(plan("dark"), made, basisOf(T, { lat: 25.9, lon: -97.5 }, "Chicago", true))).toBe(true);
    expect(outOfDate(plan("dark"), made, basisOf(T, HERE, "Chicago", false))).toBe(true);
    const waiting = plan("waiting"), before = basisOf(waiting.viewAt - MIN, HERE, "Chicago", true);
    expect(outOfDate(waiting, before, before)).toBe(false);
    expect(outOfDate(waiting, before, basisOf(waiting.viewAt, HERE, "Chicago", true))).toBe(true);
  });
  const old = walk(plan("dark"));
  it("stays with the same thing, in fresh words, wherever it stands in the new plan", () => {
    const fresh = { ...stop("Saturn"), where: "Look west." };
    const next = carryOn(old, 2, plan("dark", [stop("Venus"), fresh]), true, null);
    expect(next.steps[next.at]).toMatchObject({ kind: "story", n: 2, stop: { where: "Look west." } });
    expect(next.why).toBe("");
  });
  it("does not take away a thing still well up, but words its direction again", () => {
    const next = carryOn(old, 1, plan("dark", [stop("Venus"), stop("Mars")]), false,
      { ...stop("Saturn"), direction: { azimuthDeg: 270, altitudeDeg: 15 }, where: "Look west, low in the sky.", until: "Up until 2:10 am" });
    expect(next.steps[next.at]).toMatchObject({ kind: "find", n: 1, stop: { title: "Saturn", where: "Look west, low in the sky.", until: "Up until 2:10 am" } });
    expect(next.steps).toHaveLength(6);
  });
  it("goes back to the door, and says why, when it is low, when day has come, and when the place is another", () => {
    const up = { azimuthDeg: 270, altitudeDeg: 40 };
    const others = [stop("Venus"), stop("Mars")];
    for (const [state, moved, standing, why] of [
      ["dark", false, { azimuthDeg: 270, altitudeDeg: 4 }, /Saturn can no longer be seen well/],
      ["waiting", false, up, /Saturn can no longer be seen well/],
      ["dark", true, up, /place has changed/],
    ] as const) {
      const next = carryOn(old, 1, plan(state, others), moved, { ...stop("Saturn"), direction: standing });
      expect(next.at).toBe(0);
      expect(next.why).toMatch(why);
    }
  });
  it("keeps the first screen first and the last screen last, even with nothing left to find", () => {
    expect(carryOn(old, 0, plan("dark"), true, null)).toMatchObject({ at: 0, why: "" });
    for (const p of [plan("dark", [stop("Venus")]), plan("none", [])]) {
      const next = carryOn(old, old.length - 1, p, false, null);
      expect(next.steps[next.at]!.kind).toBe("closing");
      expect(next.at).toBe(next.steps.length - 1);
    }
  });
});

describe("a place nobody knows", () => {
  it("says so, and never writes 'near' with nothing after it", () => {
    expect(placeKnown("", true)).toBe(false);
    expect(placeKnown("Chicago", true)).toBe(true);
    expect(placeKnown("", false)).toBe(true);
    expect(placeLine("", true)).toBe("We do not know where you are yet. This is only an example sky.");
    expect(spoken(walk(plan("dark"))[0]!, plan("dark"), true, "", true).slice(0, 2))
      .toEqual(["We do not know where you are yet.", "This is only an example sky."]);
    expect(finderBar(plan("dark"), true, false)).toMatch(/Set your location first/);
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
  it("says the night is kept once it is, and no longer to go and look", () => {
    const p = plan("dark"), last = walk(p).at(-1)!, kept = ["This night is kept.", "Two nights so far.", "Tonight: Saturn."];
    const said = spoken(last, p, true, "Boston", false, kept);
    expect(said.slice(0, 3)).toEqual(kept);
    expect(said.join(" ")).not.toContain("Take someone with you.");
    expect(spoken(last, p, true, "Boston", false)).toContain("Take someone with you.");
  });
  it("says every word of every verse", () => {
    for (const v of VERSES) {
      const p = plan("dark", [{ ...stop("Mars"), verse: v }]);
      expect(spoken(walk(p)[2]!, p, true, "", false).join(" ")).toContain(v.text);
    }
  });
});

describe("the Moon's shape", () => {
  /** The lit path as drawn: which way it faces, and its terminator. */
  const drawn = (moon?: TonightStop["moon"]): { turn: number; width: number; hollow: boolean } | null => {
    let turn = 0;
    let lit: { turn: number; width: number; hollow: boolean } | null = null;
    const ctx = new Proxy({}, {
      get: (_, k) => {
        if (k === "createRadialGradient") return () => ({ addColorStop() {} });
        if (k === "rotate") return (a: number) => { turn += a; };
        if (k === "ellipse") return (...a: [number, number, number, number, number, number, number, boolean]) => { lit = { turn, width: a[2], hollow: a[7] }; };
        return () => {};
      },
      set: () => true,
    });
    drawMoon(ctx as CanvasRenderingContext2D, 0, 0, 100, THEME.moonlight, moon);
    expect(turn).toBeCloseTo(0, 12);
    return lit;
  };
  it("is the lit fraction, turned to the bright limb", () => {
    expect(drawn({ illuminatedFraction: 0.05, brightLimbRad: 0.7 })).toEqual({ turn: 0.7, width: 90, hollow: true });
    expect(drawn({ illuminatedFraction: 0.5, brightLimbRad: -2 })).toMatchObject({ turn: -2, width: 0 });
    expect(drawn({ illuminatedFraction: 0.9, brightLimbRad: 3 })).toMatchObject({ turn: 3, hollow: false });
  });
  it("is the whole face, and owns up to it, when the plan gives no shape", () => {
    expect(drawn()).toBeNull();
    const target = { kind: "moon", name: "Moon" } as const;
    expect(captionFor({ target, title: "The Moon" })).toMatch(/may show only part/);
    const known = captionFor({ target, title: "The Moon", moon: { illuminatedFraction: 0.1, brightLimbRad: 0 } });
    expect(known).toMatch(/^A drawing.*true shape/);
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
  it("gives the words no way to move sideways, and the drawing no way behind the bar", () => {
    const exp = css.match(/\.exp\{([^}]*)\}/)?.[1] ?? "";
    expect(exp).toMatch(/overflow:hidden;overflow:clip/);
    expect(css).toMatch(/\.exp-sky\{[^}]*overflow:hidden;overflow:clip/);
    expect(css).toMatch(/\.exp-art\{grid-row:2[^}]*overflow:hidden;overflow:clip[^}]*mask-image/);
  });
  it("stands still for anyone who asks for less motion", () => {
    expect(css).toMatch(/prefers-reduced-motion:reduce[\s\S]*animation:none/);
  });
});

describe("the two lights", () => {
  it("are the theme's in the stylesheet too, and red is red alone", () => {
    const css = readFileSync(new URL("../styles/experience.css", import.meta.url), "utf8");
    const second = css.indexOf("--e-text:", css.indexOf("--e-text:") + 1);
    const [night, red] = [css.slice(0, second), css.slice(second)];
    const names = { text: "text", soft: "soft", gold: "gold", go: "go", goInk: "go-ink", focus: "focus" } as const;
    for (const [key, name] of Object.entries(names) as [keyof typeof names, string][]) {
      expect(night, name).toContain(`--e-${name}:${WALK_NIGHT[key]};`);
      expect(red, name).toContain(`--e-${name}:${WALK_RED[key]};`);
    }
    expect(red).toContain(`--e-line:${WALK_RED.line};`);
    expect(red).toContain(`--e-quiet:${WALK_RED.quiet};`);
    expect(night).toContain(`background:${WALK_NIGHT.high}`);
    for (const c of Object.values(WALK_RED)) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
      expect(Math.max(g, b) * 2, c).toBeLessThanOrEqual(r);
    }
  });
});

describe("the voice (SEAM-004: a place is never sent)", () => {
  const v = (lang: string, localService: boolean, isDefault = false) => ({ lang, localService, default: isDefault });
  it("is only ever one that lives on the device", () => {
    expect(deviceVoice([v("en-US", false, true), v("en-GB", false)])).toBeNull();
    expect(deviceVoice([])).toBeNull();
    expect(deviceVoice([v("fr-FR", true, true)])).toBeNull();
    const own = v("en-GB", true);
    expect(deviceVoice([v("en-US", false, true), own])).toBe(own);
  });
  it("is American English where there is one, and the viewer's own choice first", () => {
    const [us, chosen] = [v("en-US", true), v("en_US", true, true)];
    expect(deviceVoice([v("en-AU", true, true), us])).toBe(us);
    expect(deviceVoice([us, chosen])).toBe(chosen);
  });
});

describe("what tomorrow offers, at the walk's end (DEC-083)", () => {
  const FORT_WORTH = { lat: 32.65, lon: -97.38, tz: "America/Chicago" };
  const TROMSO = { lat: 69.65, lon: 18.96, tz: "Europe/Oslo" };
  afterAll(() => { useZone(null); });
  it("speaks of the next evening, also after midnight", () => {
    useZone("America/Chicago");
    const evening = tomorrowWords(civilInstant(2026, 11, 22, 21), FORT_WORTH);
    expect(evening).toMatch(/^Tomorrow, after dark, look /);
    expect(tomorrowWords(civilInstant(2026, 11, 23, 1), FORT_WORTH)).toBe(evening);
  });
  it("offers nothing where it does not get dark", () => {
    useZone("Europe/Oslo");
    expect(tomorrowWords(Date.UTC(2027, 5, 20, 20), TROMSO)).toBe("");
  });
});

describe("the night that is kept", () => {
  it("is called kept only when the device kept it", () => {
    const held = new Map<string, string>();
    const storage = { getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => { held.set(k, v); } };
    vi.stubGlobal("localStorage", storage);
    expect(keepNight(Date.UTC(2026, 11, 23, 3), ["Mars"])).toBe(true);
    vi.stubGlobal("localStorage", { ...storage, setItem: () => { throw new Error("full"); } });
    expect(keepNight(Date.UTC(2026, 11, 24, 3), ["Mars"])).toBe(false);
    vi.stubGlobal("localStorage", undefined);
    expect(keepNight(Date.UTC(2026, 11, 24, 3), ["Mars"])).toBe(false);
    vi.unstubAllGlobals();
    expect(keptLines(true, 2)[0]).toBe("This night is kept.");
    expect(keptLines(false, 0).join(" ")).not.toMatch(/kept/);
  });
  it("holds what the walk showed, each once, whatever the plan says since", () => {
    let names: readonly string[] = [];
    for (const step of walk(plan("dark", [stop("Mars"), stop("The Moon")]))) names = walkedNames(names, step);
    expect(names).toEqual(["Mars", "the Moon"]);
    const later = walk(plan("dark", [stop("Venus")]));
    expect(walkedNames(names, later.at(-1)!)).toEqual(["Mars", "the Moon"]);
  });
});
