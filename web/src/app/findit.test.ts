/**
 * The pure half of Find it (DEC-074): when a thing counts as far, close and
 * found, words that lead there, a compass believed no further than it should
 * be, nobody led to the Sun, and a stylesheet that holds the size floors and a
 * red with no blue in it. The wiring is held by scripts/findit.mjs.
 */
import { describe, expect, it } from "vitest";
import { contrastRatio } from "../ui/contrast";
import { lookTrouble, teller,
  clearSky, facingWords, underMiddle,
  aimOf, anchorsFor, atTheGround, blocked, cameraNews, CAMERA_WORDS, finderTrouble, inline, LINED_UP, lineUpWords, listLine, LOST_WORDS, moveWords,
  doubtDeg, nearestTurn, noticeFor, offDeg, offered, stageAt, steady, sunNear, SUN_MAYBE_WORDS, SUN_WORDS, thingBlocked, TOO_LOW_WORDS, trustKeeper, UNSURE_WORDS, vecOf, wordDeg,
  type NoticeInput, type Stage,
} from "./findit";
import type { SkyMoment, SkyThing, Trust, Vec3, View } from "./findit-contract";
import type { SkyDirection } from "./tonight-contract";

const d = (azimuthDeg: number, altitudeDeg: number): SkyDirection => ({ azimuthDeg, altitudeDeg });
const RAD = Math.PI / 180;
/** A phone aimed at (az, alt), its top leaning `lean` degrees clockwise. */
function held(az: number, alt: number, lean = 0): View {
  const forward = vecOf(d(az, alt)), top = vecOf(d(az, alt + 90)), side = vecOf(d(az + 90, 0));
  const c = Math.cos(lean * RAD), s = Math.sin(lean * RAD);
  const mix = (a: Vec3, p: number, b: Vec3, q: number): Vec3 => [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q];
  return { forward, right: mix(side, c, top, -s), up: mix(top, c, side, s) };
}
const thing = (name: string, direction: SkyDirection, more: Partial<SkyThing> = {}): SkyThing => ({
  target: { kind: name === "The Moon" ? "moon" : "planet", name: name.replace("The ", "") },
  title: name, light: name, direction, where: "South, about halfway up", lookFor: "A steady light.", anchor: true, ...more,
});
const sky = (more: Partial<SkyMoment> = {}): SkyMoment => ({ dark: true, things: [], stars: [], figures: [], sun: null, ...more });

describe("where the phone points", () => {
  it("reads bearing and height off the view, at any lean", () => {
    for (const lean of [0, 40, -90, 180]) {
      const a = aimOf(held(200, 35, lean));
      expect(a.azimuthDeg).toBeCloseTo(200);
      expect(a.altitudeDeg).toBeCloseTo(35);
    }
    expect(offDeg(held(10, 20), d(10, 45))).toBeCloseTo(25);
  });
  it("takes the bearing of the top edge when aimed at the feet", () => {
    // A degree past straight down or up the camera itself faces the other way.
    for (const alt of [-89, -91, 89, 91]) expect(aimOf(held(120, alt)).azimuthDeg, String(alt)).toBeCloseTo(120, 0);
  });
});

describe("far, close, found", () => {
  it("comes in by degrees and does not flap at an edge", () => {
    const run = (offs: readonly number[], trust: Trust): readonly Stage[] => {
      let s: Stage = "far";
      return offs.map((o) => (s = stageAt(s, o, trust)));
    };
    expect(run([60, 26, 24, 29, 31], "compass")).toEqual(["far", "far", "close", "close", "far"]);
    expect(run([7, 12, 7.9, 12.9, 13.1, 9], "compass")).toEqual(["found", "found", "found", "found", "close", "close"]);
    // A hand that shakes two degrees about any edge changes nothing after the first time.
    for (const edge of [25, 30, 8, 13]) {
      const seen = run(Array.from({ length: 40 }, (_, i) => edge + (i % 2 ? 1 : -1)), "compass");
      expect(new Set(seen.slice(1)).size, String(edge)).toBe(1);
    }
  });
  it("asks a line-up for a closer hit than a compass, and claims least when unsure", () => {
    expect(stageAt("close", 6, "lined-up")).toBe("close");
    expect(stageAt("close", 6, "compass")).toBe("found");
    expect(stageAt("close", 12, "compass")).toBe("close");
    expect(moveWords(held(0, 40), d(3, 40), "found", "unsure")).toBe("Look around here");
    expect(moveWords(held(0, 40), d(3, 40), "found", "compass")).toBe("Look here");
  });
  it("never says Look here before it is found, and following the words arrives", () => {
    expect(moveWords(held(0, 40), d(13, 40), "close", "lined-up")).toBe("A little to the right");
    expect(moveWords(held(0, 40), d(0, 30), "close", "lined-up")).toBe("A little lower");
    for (const target of [d(190, 20), d(5, 70), d(280, 45)]) {
      let az = 20, alt = -40, stage: Stage = "far", n = 0;
      for (; n < 80 && stage !== "found"; n++) {
        stage = stageAt(stage, offDeg(held(az, alt), target), "lined-up");
        const words = moveWords(held(az, alt), target, stage, "lined-up"), by = /little/.test(words) ? 4 : 20;
        if (/right/.test(words)) az += by;
        else if (/left/.test(words)) az -= by;
        else if (/higher|Raise/.test(words)) alt += by;
        else if (/lower|Lower/.test(words)) alt -= by;
      }
      expect(stage, JSON.stringify(target)).toBe("found");
    }
  });
  it("does not swap its words while a hand sways beside a thing that lies aslant", () => {
    const target = d(100, 40);
    let was = "", changes = 0;
    for (let i = 0; i < 60; i++) {
      // About as far up as across, and two degrees of sway.
      const now = moveWords(held(84, 28 + 2 * Math.sin(i)), target, "close", "lined-up", was);
      if (was !== "" && now !== was) changes++;
      was = now;
    }
    expect(changes).toBe(0);
    // The other way takes over once it is clearly the greater.
    expect(moveWords(held(95, 25), target, "close", "lined-up", "A little to the right")).toBe("A little higher");
    expect(moveWords(held(80, 36), target, "close", "lined-up", "A little higher")).toBe("A little to the right");
  });
  it("points the far arrow the way the words say, and leans it with the phone", () => {
    const up = held(90, 10);
    expect(["Turn right", "A little to the left", "Raise the phone", "A little lower"].map((w) => wordDeg(w, up))).toEqual([90, -90, 0, 180]);
    // Leaning clockwise, the world's right is a quarter turn back on the glass.
    expect(wordDeg("Turn right", held(90, 10, 90))).toBeCloseTo(0);
    expect(wordDeg("Raise the phone", held(90, 10, 90))).toBeCloseTo(-90);
    expect(wordDeg("Raise the phone", held(90, -89, 33))).toBe(0);
  });
});

describe("steady hands", () => {
  it("turns an arrow the short way", () => {
    expect(nearestTurn(170, -170)).toBe(190);
    expect(nearestTurn(-350, 20)).toBe(-340);
    expect(nearestTurn(0, 340)).toBe(-20);
  });
  it("changes a word only when it has held", () => {
    const s = steady(250);
    expect([s(0, "a"), s(100, "b"), s(200, "a"), s(300, "b"), s(500, "b"), s(560, "b")]).toEqual(["a", "a", "a", "a", "a", "b"]);
    // A word that would not wait is the one it goes on from, not the one before it.
    const h = steady(250);
    expect([h(0, "right"), h(100, "here", true), h(110, "left", true), h(120, "left"), h(200, "up"), h(460, "up")]).toEqual(["right", "here", "left", "left", "left", "up"]);
    const slow = steady(100, 2000);
    expect([slow(0, "a"), slow(500, "b"), slow(1500, "b"), slow(2100, "b")]).toEqual(["a", "a", "a", "b"]);
  });
  it("believes bad news about the compass at once, and good news slowly", () => {
    const k = trustKeeper();
    expect([k(0, "compass"), k(10, "unsure"), k(20, "compass"), k(1000, "unsure"), k(1100, "compass"), k(2500, "compass"), k(2700, "compass")])
      .toEqual(["compass", "unsure", "unsure", "unsure", "unsure", "unsure", "compass"]);
    const j = trustKeeper();
    expect([j(0, "unsure"), j(1, "lined-up"), j(2, "compass")]).toEqual(["unsure", "lined-up", "compass"]);
  });
});

describe("the Sun", () => {
  const sun = d(180, 30);
  it("warns within 25 degrees, and holds the warning a little past it", () => {
    expect(sunNear(false, held(180, 6), sun)).toBe(true);
    expect(sunNear(false, held(180, 4), sun)).toBe(false);
    expect(sunNear(true, held(180, 4), sun)).toBe(true);
    expect(sunNear(true, held(180, 0), sun)).toBe(false);
    expect(sunNear(true, held(180, 30), null)).toBe(false);
  });
  it("warns with the phone straight at the Sun, however wrong the compass", () => {
    for (const error of [20, 30, 45, 60, 120, 180]) for (const side of [-1, 1]) {
      const shown = held(180 + side * error, 30);
      expect(sunNear(false, shown, sun, doubtDeg("unsure", 45)), `${error}`).toBe(true);
      expect(sunNear(false, shown, sun, doubtDeg("unsure", null))).toBe(true);
      // One that says it is good to 10 may be that far out, and magnetic north too.
      if (error <= 45) expect(sunNear(false, shown, sun, doubtDeg("compass", 10)), `${error}`).toBe(true);
      expect(sunNear(false, shown, sun, doubtDeg("lined-up", null))).toBe(error * Math.cos(30 * RAD) < 25);
    }
    // The height is never in doubt, so far above or below it there is no warning.
    expect(sunNear(false, held(180, 60), sun, 180)).toBe(false);
    expect(sunNear(false, held(180, 0), sun, 180)).toBe(false);
  });
  it("beats every other thing there is to say", () => {
    const all: NoticeInput = {
      sun: "near", news: LINED_UP, lost: true, trust: "unsure", poor: true, declined: false, cameraInTheDark: true, light: "the Moon", offer: true, guessed: "Paris",
    };
    expect(noticeFor(all)?.text).toBe(SUN_WORDS);
    expect(noticeFor({ ...all, sun: "maybe" })?.text).toBe(SUN_MAYBE_WORDS);
    // "Lined up" must not hide that it no longer is.
    expect(noticeFor({ ...all, sun: "" })?.text).toBe(LOST_WORDS);
  });
  it("offers nothing near it, leads nobody to it, and lines up on nothing beside it", () => {
    const near = thing("Venus", d(200, 30)), clear = thing("The Moon", d(90, 30));
    const m = sky({ dark: false, sun, things: [near, clear] });
    expect(offered(m).map((t) => t.title)).toEqual(["The Moon"]);
    expect(thingBlocked(near, m)?.title).toMatch(/too close to the Sun/);
    expect(thingBlocked(clear, m)).toBeNull();
    expect(anchorsFor(m, near).map((t) => t.title)).toEqual(["The Moon"]);
  });
});

describe("why not, kindly", () => {
  it("needs the present, then a place", () => {
    expect(blocked(false, false)?.line).toMatch(/press Now/);
    expect(blocked(true, false)?.action).toBe("location");
    expect(blocked(true, true)).toBeNull();
  });
  it("says when a thing is down, unknown, or lost in the light", () => {
    const m = sky({ dark: false });
    expect(thingBlocked(null, m)?.action).toBe("list");
    expect(thingBlocked(thing("Mars", d(90, -5)), m)?.title).toBe("Mars is not up right now");
    expect(thingBlocked(thing("Mars", d(90, 40)), m)?.title).toMatch(/too bright/);
    expect(thingBlocked(thing("Mars", d(90, 40)), sky())).toBeNull();
  });
  it("explains an empty list by night and by day, and a short one by day", () => {
    expect(listLine(sky(), 3)).toBe("");
    expect(listLine(sky(), 0)).toMatch(/look again/);
    expect(listLine(sky({ dark: false }), 0)).toMatch(/Come back when it is dark/);
    expect(listLine(sky({ dark: false }), 1)).toMatch(/not dark yet/);
  });
  it("words every state of the sensors but a running one", () => {
    expect(finderTrouble("running")).toBeNull();
    for (const s of ["starting", "denied", "unsupported", "silent"] as const) expect(finderTrouble(s)?.line.length).toBeGreaterThan(20);
  });
});

describe("line it up", () => {
  it("offers the sure lights first and the thing itself last, once", () => {
    const moon = thing("The Moon", d(90, 30)), saturn = thing("Saturn", d(200, 40), { anchor: false });
    const m = sky({ things: [saturn, moon] });
    expect(anchorsFor(m, saturn).map((t) => t.title)).toEqual(["The Moon", "Saturn"]);
    expect(anchorsFor(m, moon).map((t) => t.title)).toEqual(["The Moon"]);
    expect(anchorsFor(sky(), thing("Saturn", d(200, 82)))).toEqual([]);
  });
  it("never puts the middle of a shape forward as a light to centre, and falls back on bright stars by name", () => {
    const at = (name: string, light: string, alt = 40) =>
      thing(name, d(200, alt), { target: { kind: "constellation", name }, light, anchor: false });
    const cass = at("Cassiopeia", ""), vega = at("Lyra", "The star Vega"), taurus = at("Taurus", "The star Aldebaran");
    expect(anchorsFor(sky({ things: [cass] }), cass)).toEqual([]);
    expect(anchorsFor(sky({ things: [cass, vega] }), cass).map((t) => t.light)).toEqual(["The star Vega"]);
    expect(anchorsFor(sky({ things: [vega] }), taurus).map((t) => t.light)).toEqual(["The star Vega", "The star Aldebaran"]);
    expect(anchorsFor(sky({ things: [at("Lyra", "The star Vega", 80)] }), cass)).toEqual([]);
    // With the Moon up nobody needs to know Vega.
    expect(anchorsFor(sky({ things: [vega, thing("The Moon", d(90, 30))] }), cass).map((t) => t.light)).toEqual(["The Moon"]);
  });
  it("has words for every answer, and only one of them is good news", () => {
    const all = (["ok", "too-far", "too-high", "wrong-height", "no-reading"] as const).map((r) => lineUpWords(r, "The Moon"));
    expect(new Set(all).size).toBe(5);
    expect(all[0]).toBe("Lined up. The arrow and the picture will follow.");
    expect(all[1]).toMatch(/surely the Moon.*tap again/);
    expect(lineUpWords("wrong-height", "The Moon", true)).toMatch(/^The Moon is much higher .* different light/);
    expect(lineUpWords("wrong-height", "The Moon", false)).toMatch(/much lower/);
    expect(all.slice(1).join(" ")).not.toMatch(/Lined up/);
    expect(inline("The Moon")).toBe("the Moon");
  });
});

describe("aimed at the ground", () => {
  it("is told by the height the phone feels, whichever way it faces", () => {
    const facing = (altitudeDeg: number, azimuthDeg: number): View => {
      const across: Vec3 = [Math.cos(azimuthDeg * Math.PI / 180), -Math.sin(azimuthDeg * Math.PI / 180), 0];
      const [e, n, u] = vecOf({ azimuthDeg, altitudeDeg });
      return { forward: [e, n, u], right: across, up: [across[1] * u, -across[0] * u, across[0] * n - across[1] * e] };
    };
    for (const az of [0, 100, 250]) {
      expect(atTheGround(facing(-40, az))).toBe(true);
      expect(atTheGround(facing(-90, az))).toBe(true);
      expect(atTheGround(facing(-5, az))).toBe(false);
      expect(atTheGround(facing(60, az))).toBe(false);
    }
    expect(TOO_LOW_WORDS).toMatch(/Hold it up/);
    // A hand swaying about the limit does not make the hint flash.
    let was = false;
    const seen = Array.from({ length: 40 }, (_, i) => (was = atTheGround(facing(-15 + 1.5 * Math.sin(i), 0), was)));
    expect(new Set(seen).size).toBe(1);
    expect(atTheGround(facing(-19, 0), false)).toBe(true);
    expect(atTheGround(facing(-11, 0), true)).toBe(false);
  });
});

describe("one thing to say at a time", () => {
  const calm: NoticeInput = {
    sun: "", news: "", lost: false, trust: "compass", poor: false, declined: false, cameraInTheDark: false, light: "", offer: false, guessed: "",
  };
  const moon = { light: "the Moon", offer: true };
  it("is silent when all is well", () => expect(noticeFor(calm)).toBeNull());
  it("says a lost line-up is lost, before anything softer", () => {
    expect(noticeFor({ ...calm, lost: true, trust: "unsure", ...moon })).toMatchObject({ text: LOST_WORDS, yes: "Yes, line it up", no: "Not now" });
    expect(noticeFor({ ...calm, trust: "unsure", poor: true, ...moon })).toMatchObject({ text: UNSURE_WORDS, yes: "Yes, line it up", no: "Not now" });
  });
  it("lets an unsure compass be answered, and then leaves the glass alone", () => {
    const unsure: NoticeInput = { ...calm, trust: "unsure", light: "the star Vega" };
    // A phone that never says how good its compass is, is not called poor.
    expect(noticeFor(unsure)).toMatchObject({ id: "unsure", text: "Line up on the star Vega first? Then the arrow will be truer.", no: "Not now" });
    expect(noticeFor({ ...unsure, light: "" })).toMatchObject({ yes: "", no: "All right" });
    for (const poor of [true, false]) expect(noticeFor({ ...unsure, poor, declined: true })).toBeNull();
    expect(noticeFor({ ...unsure, declined: true, guessed: "Paris" })?.id).toBe("guessed");
  });
  it("offers a line-up only while there is none", () => {
    expect(noticeFor({ ...calm, ...moon })?.text).toBe("Line up on the Moon first? Then the arrow will be truer.");
    expect(noticeFor({ ...calm, ...moon, trust: "lined-up" })).toBeNull();
    expect(noticeFor({ ...calm, ...moon, declined: true })).toBeNull();
    // A star that must be known by name is not brought up over a good compass.
    expect(noticeFor({ ...calm, light: "the star Vega" })).toBeNull();
    expect(noticeFor({ ...calm, guessed: "Paris" })?.yes).toBe("Set my location");
  });
  it("has a plain line for a camera that will not come", () => {
    expect(cameraNews("denied")).toMatch(/not allowed.*drawn sky still works/);
    expect(cameraNews("unavailable")).toMatch(/drawn sky still works/);
    expect(cameraNews("on") + cameraNews("off") + cameraNews("starting")).toBe("");
    expect(CAMERA_WORDS).toBe("The camera picture stays on this phone. It is not recorded.");
  });
});

const { readFileSync } = await import("node:fs" as string) as { readFileSync(path: URL, encoding: "utf8"): string };

describe("the stylesheet", () => {
  const css = readFileSync(new URL("../styles/findit.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const vars = (rule: RegExp): Record<string, string> =>
    Object.fromEntries([...(css.match(rule)?.[1] ?? "").matchAll(/--f-([a-z-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!]));
  const night = vars(/\.fi\{([^}]*)\}/), red = vars(/\.fi\.red\{([^}]*)\}/);
  it("keeps text at 18px or more, and targets at 48px or more", () => {
    const sizes = [...css.matchAll(/font-size:(?:clamp\()?([\d.]+)px/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(20);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(18);
    const heights = [...css.matchAll(/min-height:(\d+)px[;}]/g)].map((m) => Number(m[1]));
    expect(heights.length).toBeGreaterThan(2);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(48);
    expect(css).not.toMatch(/ellipsis/);
  });
  it("reads at 4.5:1 on its card, by night and in red", () => {
    for (const v of [night, red]) {
      for (const name of ["text", "soft", "gold", "warn", "focus"]) expect(contrastRatio(v[name]!, v["card"]!), name).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(v["go-ink"]!, v["go"]!)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("keeps the veil at full strength to the end of the words", () => {
    expect(css).toMatch(/\.fi-top\{[^}]*padding:[^;}]*var\(--fade\);[^}]*var\(--dim\)\) calc\(100% - var\(--fade\)\)/);
    expect(css).toMatch(/\.fi\.cam\{--dim:\.9\d?\}/);
  });
  it("replaces every colour in red light, with red, and has no other colours", () => {
    expect(Object.keys(red).sort()).toEqual(Object.keys(night).sort());
    for (const [name, hex] of Object.entries(red)) {
      if (name === "veil") { expect(hex.replace(/\s/g, "")).toBe("0,0,0"); continue; }
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
      expect(Math.max(g, b), hex).toBeLessThan(r * 0.36);
    }
    const loose = css.replace(/\.fi(\.red)?\{[^}]*\}/g, "").match(/#[0-9a-f]{3,6}\b/gi) ?? [];
    expect([...new Set(loose)].sort()).toEqual(["#000", "#D93A28"]);
  });
  it("greys the video and lays red over it whenever the light is red, playing or not", () => {
    expect(css).toMatch(/\.fi\.red \.fi-video\{filter:grayscale\(1\)/);
    expect(css).toMatch(/\.fi\.red \.fi-redden\{display:block\}/);
    expect(css).toMatch(/\.fi-redden\{[^}]*mix-blend-mode:multiply/);
    expect(css).toMatch(/\.fi-cam\{isolation:isolate/);
  });
});

describe("looking around", () => {
  const star = (name: string, direction: SkyDirection) => ({ name, mag: 1, direction });
  const orion = { name: "Orion", title: "Orion", lines: [[d(100, 40), d(104, 44)]] };
  it("names a world before a star, and a star before its shape", () => {
    const planet = { ...thing("Saturn", d(101, 41)), target: { kind: "planet" as const, name: "Saturn" } };
    const all = sky({ things: [planet], stars: [star("Rigel", d(100, 40))], figures: [orion] });
    expect(underMiddle(held(100, 40), all)?.title).toBe("Saturn");
    expect(underMiddle(held(100, 40), { ...all, things: [] })?.title).toBe("Rigel");
    expect(underMiddle(held(100, 40), { ...all, things: [], stars: [] })?.title).toBe("Orion");
    expect(underMiddle(held(250, 40), all)).toBeNull();
  });
  it("puts no name near the Sun", () => {
    const all = sky({ sun: d(110, 40), stars: [star("Rigel", d(100, 40)), star("Vega", d(300, 40))], figures: [orion] });
    expect(clearSky(all).stars.map((s) => s.name)).toEqual(["Vega"]);
    expect(clearSky(all).figures).toEqual([]);
    expect(clearSky({ ...all, sun: null }).stars).toHaveLength(2);
  });
  it("says which way", () => {
    expect(facingWords(held(359, 20))).toBe("north");
    expect(facingWords(held(224, 20))).toBe("southwest");
  });
});

describe("what is told while Find it is open", () => {
  it("passes each line on once, and the stop as well", () => {
    const said: string[] = [], tell = teller((t) => said.push(t));
    for (const line of ["", "Turn right.", "Turn right.", "Raise it.", "", "", "Raise it."]) tell(line);
    expect(said).toEqual(["Turn right.", "Raise it.", "", "Raise it."]);
  });
  it("says how to bring the names back when the compass goes quiet", () => {
    expect(lookTrouble("silent")).toMatch(/^Hold the phone flat for a moment, then raise it/);
    expect(lookTrouble("starting")).toBe(finderTrouble("starting")!.line);
    for (const s of ["denied", "unsupported"] as const) expect(lookTrouble(s)).toMatch(/Tap “Find something”/);
  });
});
