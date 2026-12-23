import {
  Body, Equator, Horizon, Illumination, Observer, RotateVector, Rotation_EQJ_HOR, SphereFromVector,
  Spherical, VectorFromSphere, AstroTime,
} from "astronomy-engine";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { frame } from "../engine/frame";
import { separationDeg } from "../engine/nightsky";
import { sunPlace } from "../engine/sunplace";
import { parseChart } from "./charts";
import { CONSTELLATIONS } from "./constellations";
import { dimming, faintestSeen, findSky, parseBrightSky, type FindSkyWithFigures } from "./findsky";
import { PATTERNS } from "./stories";
import { locate } from "./tonight";
import type { SkyDirection, SkyTarget } from "./tonight-contract";

const raw = (import.meta.glob("../../public/sky/brightsky.json", {
  eager: true, query: "?raw", import: "default",
}) as Record<string, string>)["../../public/sky/brightsky.json"] as string;
const credit = (import.meta.glob("../../public/ATTRIBUTION.md", {
  eager: true, query: "?raw", import: "default",
}) as Record<string, string>)["../../public/ATTRIBUTION.md"] as string;
const charts = Object.values(import.meta.glob("../../public/charts/???.json", {
  eager: true, query: "?raw", import: "default",
}) as Record<string, string>).map((t) => parseChart(JSON.parse(t))!);

const file = (): Record<string, unknown> => JSON.parse(raw) as Record<string, unknown>;
const serve = (body: unknown, ok = true) => {
  const fake = vi.fn(async () => ({ ok, json: async () => body }));
  vi.stubGlobal("fetch", fake);
  return fake;
};

const DALLAS = { lat: 32.78, lon: -96.8 };
const LONDON = { lat: 51.51, lon: -0.13 };
const SYDNEY = { lat: -33.87, lon: 151.21 };
const TROMSO = { lat: 69.65, lon: 18.96 };
const HOUR = 3_600_000;
const utc = (iso: string): number => Date.parse(iso);

/** A J2000 star by the engine's own full transformation, precession included. */
function trueStar(raDeg: number, decDeg: number, at: number, s: { lat: number; lon: number }): SkyDirection {
  const time = new AstroTime(new Date(at));
  const v = VectorFromSphere(new Spherical(decDeg, raDeg, 1), time);
  const h = SphereFromVector(RotateVector(Rotation_EQJ_HOR(time, new Observer(s.lat, s.lon, 0)), v));
  return { altitudeDeg: h.lat, azimuthDeg: (360 - h.lon) % 360 };
}
function trueBody(body: Body, at: number, s: { lat: number; lon: number }): SkyDirection {
  const o = new Observer(s.lat, s.lon, 0);
  const eq = Equator(body, new Date(at), o, true, true);
  const h = Horizon(new Date(at), o, eq.ra, eq.dec, "normal");
  return { altitudeDeg: h.altitude, azimuthDeg: h.azimuth };
}
const pattern = (name: string): SkyTarget => ({ kind: "constellation", name });

let sky: FindSkyWithFigures;
beforeAll(async () => {
  serve(file());
  sky = findSky();
  expect(await sky.load()).toBe(true);
  vi.unstubAllGlobals();
});
afterEach(() => vi.unstubAllGlobals());

/** Dark, or nearly, at each place. */
const NIGHTS = [
  ["Dallas", DALLAS, utc("2026-12-23T03:30:00Z")],
  ["Dallas in July", DALLAS, utc("2026-07-14T04:00:00Z")],
  ["London", LONDON, utc("2026-12-22T21:00:00Z")],
  ["Sydney", SYDNEY, utc("2026-12-22T12:00:00Z")],
  ["Sydney in June", SYDNEY, utc("2026-06-16T10:00:00Z")],
] as const;

describe("where things stand", () => {
  it.each(NIGHTS)("%s: every star drawn is where the engine puts it, precession and all", (_, place, at) => {
    const { stars } = sky.moment(at, place);
    const data = parseBrightSky(file())!;
    expect(stars.length).toBeGreaterThan(40);
    for (const s of stars) {
      const nearest = Math.min(...data.stars.filter((d) => d.mag === s.mag)
        .map((d) => separationDeg(trueStar(d.raDeg, d.decDeg, at, place), s.direction)));
      expect(nearest).toBeLessThan(0.45);
    }
    const byName = (n: string) => stars.find((s) => s.name === n);
    for (const [name, ra, dec] of [["Sirius", 101.287, -16.716], ["Vega", 279.235, 38.784], ["Arcturus", 213.915, 19.182]] as const) {
      const truth = trueStar(ra, dec, at, place);
      const drawn = byName(name);
      if (truth.altitudeDeg > 15) expect(separationDeg(truth, drawn!.direction), name).toBeLessThan(0.45);
      if (truth.altitudeDeg < -0.5) expect(drawn, name).toBeUndefined();
    }
  });

  it.each(NIGHTS)("%s: the Moon and planets match the engine and locate()", (_, place, at) => {
    for (const name of ["Moon", "Venus", "Jupiter", "Mars", "Saturn", "Mercury"] as const) {
      const target: SkyTarget = { kind: name === "Moon" ? "moon" : "planet", name };
      const thing = sky.thing(target, at, place)!;
      expect(separationDeg(thing.direction, trueBody(Body[name], at, place))).toBeLessThan(0.001);
      expect(thing.direction).toEqual(locate(target, at, place));
    }
  });

  it("stands a named star exactly where locate() does, and the drawn star is inside its ring", () => {
    for (const [, place, at] of NIGHTS) {
      const m = sky.moment(at, place);
      for (const [name, star] of [["Canis Major", "Sirius"], ["Lyra", "Vega"], ["Boötes", "Arcturus"], ["Auriga", "Capella"],
        ["Carina", "Canopus"], ["Eridanus", "Achernar"], ["Centaurus", "Alpha Centauri"], ["Taurus", "Aldebaran"]] as const) {
        const thing = sky.thing(pattern(name), at, place)!;
        expect(thing.direction).toEqual(locate(pattern(name), at, place));
        const drawn = m.stars.find((s) => s.name === star);
        if (drawn) expect(separationDeg(drawn.direction, thing.direction), star).toBeLessThan(0.35);
      }
    }
  });

  it("names the one light a thing stands at, and none for a shape or a faint star", () => {
    const [, place, at] = NIGHTS[0];
    const light = (name: string): string => sky.thing(pattern(name), at, place)!.light;
    expect(sky.thing({ kind: "moon", name: "Moon" }, at, place)!.light).toBe("The Moon");
    expect(sky.thing({ kind: "planet", name: "Saturn" }, at, place)!.light).toBe("Saturn");
    expect(["Lyra", "Taurus", "Centaurus", "Pleiades"].map(light)).toEqual(["The star Vega", "The star Aldebaran", "The star Alpha Centauri", "The Pleiades"]);
    for (const name of ["Cassiopeia", "Orion", "Cygnus", "Gemini", "Pegasus", "Draco", "Ophiuchus", "Cetus"]) expect(light(name), name).toBe("");
  });

  it("stands a shape at its middle, near locate(), not at one corner of it", () => {
    const [, place, at] = NIGHTS[0];
    for (const name of ["Orion", "Ursa Major", "Cassiopeia", "Cygnus", "Gemini", "Crux"]) {
      const d = sky.thing(pattern(name), at, place)!.direction;
      const off = separationDeg(d, locate(pattern(name), at, place));
      expect(off, name).toBeGreaterThan(1);
      expect(off, name).toBeLessThan(10);
    }
    // Orion's middle is his belt.
    expect(separationDeg(sky.thing(pattern("Orion"), at, place)!.direction, trueStar(84.0534, -1.2019, at, place))).toBeLessThan(1.5);
  });

  it("says where in the words of the direction itself", () => {
    const [, place, at] = NIGHTS[0];
    for (const t of sky.moment(at, place).things) expect(t.where).toMatch(/^[A-Z][a-z ]+/);
    const orion = sky.thing(pattern("Orion"), at, place)!;
    expect(orion.direction.azimuthDeg).toBeGreaterThan(112);
    expect(orion.direction.azimuthDeg).toBeLessThan(158);
    expect(orion.where).toMatch(/^Southeast, /);
    expect(sky.thing(pattern("Crux"), at, place)!.where).toBe("Below the horizon just now");
  });
});

describe("only what an eye can see", () => {
  it("brings no star out before -6 degrees, then more and fainter ones to 3.8", () => {
    expect(faintestSeen(5, 0, -10)).toBe(-Infinity);
    let before = -Infinity;
    for (let sun = -0.1; sun >= -20; sun -= 0.1) {
      const now = faintestSeen(sun, 0, -10);
      expect(now).toBeGreaterThanOrEqual(before);
      if (before > -Infinity) expect(now - before).toBeLessThan(0.1);
      before = now;
    }
    expect(before).toBeCloseTo(3.8);
    expect(faintestSeen(-9, 0, -10)).toBeLessThan(2.5);
  });

  it("follows a real dusk in Dallas", () => {
    // Sunset is about 23:25 UTC.
    const counts: number[] = [];
    for (let at = utc("2026-12-22T22:30:00Z"); at < utc("2026-12-23T01:30:00Z"); at += 10 * 60_000) {
      const m = sky.moment(at, DALLAS);
      const sun = trueBody(Body.Sun, at, DALLAS).altitudeDeg;
      expect(m.dark).toBe(sun < -6);
      if (sun >= -6) expect(m.stars).toEqual([]);
      counts.push(m.stars.length);
    }
    const first = counts.findIndex((n) => n > 0);
    expect(counts[first]).toBeLessThan(15);
    expect(counts.at(-1)!).toBeGreaterThan(5 * counts[first]!);
    for (let i = first + 1; i < first + 5; i++) expect(counts[i]!).toBeGreaterThan(counts[i - 1]!);
  });

  it("shows fewer under a bright Moon, and fewer near the horizon", () => {
    expect(faintestSeen(-30, 1, 60)).toBeCloseTo(2.9);
    expect(faintestSeen(-30, 1, -5)).toBeCloseTo(3.8);
    expect(faintestSeen(-30, 0.5, 60)).toBeGreaterThan(3.5);
    expect(dimming(90)).toBeCloseTo(0, 2);
    expect(dimming(30)).toBeCloseTo(0.2, 1);
    expect(dimming(5)).toBeGreaterThan(1.5);
  });

  it("never floods the picture, nor draws below the horizon, anywhere in a year", () => {
    let most = 0;
    for (const place of [DALLAS, LONDON, SYDNEY, TROMSO, { lat: 0, lon: 0 }, { lat: 90, lon: 0 }, { lat: -90, lon: 0 }]) {
      for (let at = utc("2027-01-01T00:00:00Z"); at < utc("2028-01-01T00:00:00Z"); at += 101 * HOUR) {
        const m = sky.moment(at, place);
        most = Math.max(most, m.stars.length);
        expect(m.things.length).toBeLessThanOrEqual(8);
        expect(m.stars.filter((s) => s.name !== "").length).toBeLessThanOrEqual(20);
        for (const s of m.stars) expect(s.direction.altitudeDeg).toBeGreaterThan(0);
        for (const t of m.things) expect(t.direction.altitudeDeg).toBeGreaterThanOrEqual(8);
        for (const f of m.figures) for (const d of f.lines.flat()) expect(d.altitudeDeg).toBeGreaterThan(0);
        if (!m.dark) expect(m.things.every((t) => t.target.kind !== "constellation") && m.figures.length === 0).toBe(true);
      }
    }
    expect(most).toBeGreaterThan(100);
    expect(most).toBeLessThan(300);
  });

  it("counts six Pleiades when they are offered", () => {
    const at = utc("2027-01-06T03:00:00Z"); // new Moon on the 7th
    const m = sky.moment(at, DALLAS);
    expect(m.things.some((t) => t.target.name === "Pleiades")).toBe(true);
    const heart = trueStar(56.8712, 24.1051, at, DALLAS);
    expect(m.stars.filter((s) => separationDeg(s.direction, heart) < 1.4).length).toBe(6);
  });
});

describe("what is offered", () => {
  it("offers a planet only when it can be seen through the twilight", () => {
    for (let at = utc("2026-01-01T00:00:00Z"); at < utc("2027-06-01T00:00:00Z"); at += 7.3 * HOUR) {
      const t = Math.floor(at / 2000) * 2000;
      const sun = trueBody(Body.Sun, t, DALLAS).altitudeDeg;
      for (const thing of sky.moment(t, DALLAS).things) {
        if (thing.target.kind !== "planet") continue;
        const mag = Illumination(thing.target.name as Body, new Date(t)).mag;
        expect(sun).toBeLessThan(0);
        if (sun > -2) expect(mag, thing.title).toBeLessThan(-2);
        if (sun > -5) expect(mag, thing.title).toBeLessThan(0.5);
      }
    }
  });

  it("offers a shape only when all of it is up", () => {
    // The Scorpion's tail never rises in London, though Antares does.
    const at = utc("2026-06-15T00:00:00Z");
    expect(sky.thing(pattern("Scorpius"), at, LONDON)!.direction.altitudeDeg).toBeGreaterThan(8);
    for (let h = -24; h < 24; h++) {
      expect(sky.moment(at + h * HOUR, LONDON).things.some((t) => t.target.name === "Scorpius")).toBe(false);
    }
    expect(sky.moment(utc("2026-06-16T10:00:00Z"), SYDNEY).things.some((t) => t.target.name === "Scorpius")).toBe(true);
  });

  it("puts the Moon first, and lines up only on the unmistakable", () => {
    let anchors = 0;
    for (const place of [DALLAS, LONDON, SYDNEY]) {
      for (let at = utc("2026-12-01T00:00:00Z"); at < utc("2027-04-01T00:00:00Z"); at += 5 * HOUR) {
        const { things, dark } = sky.moment(at, place);
        const moon = things.findIndex((t) => t.target.kind === "moon");
        if (moon >= 0 && things[moon]!.direction.altitudeDeg > 25) expect(moon).toBe(0);
        for (const t of things.filter((x) => x.anchor)) {
          anchors++;
          expect(["The Moon", "Venus", "Jupiter", "Sirius"]).toContain(t.title);
          expect(t.direction.altitudeDeg).toBeGreaterThanOrEqual(10);
          expect(t.direction.altitudeDeg).toBeLessThanOrEqual(75);
          if (t.title === "Sirius") expect(dark).toBe(true);
        }
      }
    }
    expect(anchors).toBeGreaterThan(50);
  });

  it("answers for a thing that is not up, and never as something to line up on", () => {
    // Noon: Sirius is down and Orion with it; Venus is up but lost in daylight.
    const noon = utc("2026-12-22T18:20:00Z");
    expect(sky.thing(pattern("Canis Major"), noon, DALLAS)!.anchor).toBe(false);
    const venus = sky.thing({ kind: "planet", name: "Venus" }, noon, DALLAS)!;
    expect(venus.direction.altitudeDeg).toBeGreaterThan(10);
    expect(venus.anchor).toBe(false);
  });

  it("knows all 88 constellations, and nothing it should not", () => {
    const [, place, at] = NIGHTS[0];
    for (const c of CONSTELLATIONS) {
      const t = sky.thing(pattern(c.name), at, place)!;
      expect(t.lookFor.length, c.name).toBeGreaterThan(20);
      expect(t.where, c.name).not.toBe("");
    }
    expect(sky.thing(pattern("Antlia"), at, place)!.lookFor).toContain("dark place");
    expect(sky.thing(pattern("Hercules"), at, place)!.lookFor).not.toContain("dark place");
    expect(sky.thing({ kind: "planet", name: "Sun" }, at, place)).toBeNull();
    expect(sky.thing({ kind: "planet", name: "Moon" }, at, place)).toBeNull();
    expect(sky.thing(pattern("constructor"), at, place)).toBeNull();
  });
});

describe("the Sun", () => {
  it("is given whenever it is above -1 degree, and is never a thing", () => {
    for (let at = utc("2026-12-22T00:00:00Z"); at < utc("2026-12-23T00:00:00Z"); at += 10 * 60_000) {
      const { sun, things } = sky.moment(at, SYDNEY);
      const truth = trueBody(Body.Sun, at, SYDNEY);
      if (truth.altitudeDeg > -1) expect(separationDeg(sun!, truth)).toBeLessThan(0.001);
      else expect(sun).toBeNull();
      expect(things.every((t) => t.title !== "The Sun")).toBe(true);
      expect(sunPlace(at, SYDNEY.lat, SYDNEY.lon)).toEqual(truth);
    }
  });

  it("never offers a Moon close to the Sun by day", () => {
    for (let at = utc("2027-01-01T00:00:00Z"); at < utc("2027-04-01T00:00:00Z"); at += HOUR) {
      const { sun, things } = sky.moment(at, DALLAS);
      const moon = things.find((t) => t.target.kind === "moon");
      if (sun && moon) expect(separationDeg(sun, moon.direction)).toBeGreaterThan(50);
    }
  });

  it("keeps the midnight sun and the polar night honest", () => {
    const summer = sky.moment(utc("2026-06-21T22:45:00Z"), TROMSO);
    expect(summer.dark).toBe(false);
    expect(summer.stars).toEqual([]);
    expect(summer.sun!.altitudeDeg).toBeGreaterThan(2);
    const winter = sky.moment(utc("2026-12-21T20:00:00Z"), TROMSO);
    expect(winter.dark).toBe(true);
    expect(winter.sun).toBeNull();
    expect(winter.stars.some((s) => s.name === "Polaris")).toBe(true);
  });
});

describe("figures", () => {
  it("shows Orion's body and the Dipper's seven stars, and no faint tangle", () => {
    const m = sky.moment(utc("2027-01-06T04:00:00Z"), DALLAS);
    const orion = m.figures.find((f) => f.name === "Orion")!;
    expect(orion.lines.length).toBe(2);
    for (const name of ["Antlia", "Lynx", "Monoceros", "Camelopardalis"]) {
      expect(m.figures.some((f) => f.name === name), name).toBe(false);
    }
    const dipper = sky.figure("Ursa Major", utc("2027-04-15T03:00:00Z"), DALLAS)!;
    expect(dipper.title).toBe("The Big Dipper");
    expect(new Set(dipper.lines.flat()).size).toBe(7);
    // A figure keeps its own name when the thing is only its chief star.
    expect(m.figures.find((f) => f.name === "Canis Major")?.title ?? "Canis Major").toBe("Canis Major");
  });

  it("can still give a faint figure that is being looked for", () => {
    const at = utc("2027-01-06T04:00:00Z");
    expect(sky.figure("Lynx", at, DALLAS)!.lines.length).toBeGreaterThan(0);
    expect(sky.figure("Octans", at, DALLAS)).toBeNull();
    expect(sky.figure("Nowhere", at, DALLAS)).toBeNull();
  });
});

describe("loading and asking often", () => {
  it("works before the file is in, and gains stars when it is", async () => {
    const [, place, at] = NIGHTS[0];
    const fake = serve(file());
    const s = findSky("x/");
    const before = s.moment(at, place);
    expect(before.dark).toBe(true);
    expect(before.stars).toEqual([]);
    expect(before.figures).toEqual([]);
    expect(before.things.length).toBeGreaterThan(3);
    const [a, b] = await Promise.all([s.load(), s.load()]);
    expect(a && b && await s.load()).toBe(true);
    expect(fake).toHaveBeenCalledTimes(1);
    expect(fake).toHaveBeenCalledWith("x/brightsky.json");
    const after = s.moment(at, place);
    expect(after.stars.length).toBeGreaterThan(40);
    expect(after.things).toEqual(before.things);
  });

  it("survives a file that is missing or wrong, and can try again", async () => {
    const [, place, at] = NIGHTS[0];
    const s = findSky();
    serve(null, false);
    expect(await s.load()).toBe(false);
    vi.stubGlobal("fetch", () => { throw new Error("offline"); });
    expect(await s.load()).toBe(false);
    serve({ format: 1 });
    expect(await s.load()).toBe(false);
    expect(s.moment(at, place).things.length).toBeGreaterThan(3);
    serve(file());
    expect(await s.load()).toBe(true);
  });

  it("does the sums once every two seconds, not sixty times a second", () => {
    const [, place, at] = NIGHTS[0];
    const m = sky.moment(at, place);
    expect(sky.moment(at + 1999, { ...place })).toBe(m);
    expect(sky.moment(at + 2000, place)).not.toBe(m);
    expect(sky.moment(at, LONDON)).not.toBe(m);
    // A listed thing and the same thing asked for are one thing.
    const again = sky.moment(at, place);
    const first = again.things[0]!;
    expect(sky.thing(first.target, at + 500, place)).toBe(first);
  });

  it("never throws", () => {
    const [, place] = NIGHTS[0];
    for (const at of [NaN, Infinity, 1e300]) {
      expect(() => sky.moment(at, place)).not.toThrow();
      expect(sky.moment(at, place).stars).toEqual([]);
      expect(sky.thing(pattern("Orion"), at, place)).toBeNull();
    }
    expect(sky.moment(NIGHTS[0][2], { lat: NaN, lon: NaN }).things).toEqual([]);
  });
});

describe("the bright-star file", () => {
  it("is refused whole when any part of it is wrong", () => {
    const bad = (change: (f: Record<string, any>) => void): unknown => {
      const f = file();
      change(f);
      return parseBrightSky(f);
    };
    expect(parseBrightSky(file())).not.toBeNull();
    expect(parseBrightSky(null)).toBeNull();
    expect(bad((f) => { f["format"] = 2; })).toBeNull();
    expect(bad((f) => { f["stars"] = []; })).toBeNull();
    expect(bad((f) => { f["stars"][3][1] = 91; })).toBeNull();
    expect(bad((f) => { f["stars"][3][2] = "1"; })).toBeNull();
    expect(bad((f) => { f["points"][0] = [1]; })).toBeNull();
    expect(bad((f) => { f["figures"][0][0] = "Dragonfly"; })).toBeNull();
    expect(bad((f) => { f["figures"][0][1][0][0] = 5000; })).toBeNull();
    expect(bad((f) => { f["figures"][0][1][0][0] = 1.5; })).toBeNull();
    // Lines are walked for every frame, so there may not be a million of them.
    expect(bad((f) => { f["figures"][0][1] = [Array(61).fill(0)]; })).toBeNull();
    expect(bad((f) => { f["figures"][0][1] = Array(41).fill([0, 1]); })).toBeNull();
    expect(bad((f) => { f["stars"][3][2] = -30; })).toBeNull();
    expect(bad((f) => { f["stars"][3][2] = 9; })).toBeNull();
    expect(bad((f) => { f["stars"][3][3] = "x".repeat(61); })).toBeNull();
  });

  it("holds only what the charts hold, and every star they have to magnitude 3.8", () => {
    const data = parseBrightSky(file())!;
    // A border star is in two charts, and may be named in only one of them.
    const known = new Map(charts.flatMap((c) => c.stars).sort((a, b) => a.name.length - b.name.length)
      .map((s) => [`${s.raDeg},${s.decDeg}`, s]));
    for (const s of data.stars) expect(known.get(`${s.raDeg},${s.decDeg}`)?.name).toBe(s.name);
    const have = new Set(data.stars.map((s) => `${s.raDeg},${s.decDeg}`));
    const absent = [...known].filter(([k, s]) => s.mag <= 3.8 && !have.has(k)).map(([, s]) => s.name);
    expect(absent).toEqual(["Toliman"]); // one light with Rigil Kentaurus to the eye
    expect(new Set(data.figures.map(([n]) => n)).size).toBe(88);
    for (let i = 1; i < data.stars.length; i++) expect(data.stars[i]!.mag).toBeGreaterThanOrEqual(data.stars[i - 1]!.mag);
  });

  it("is credited, with the SHA-256 of the bytes shipped", async () => {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
    const sha = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    expect(credit).toContain("sky/brightsky.json");
    expect(credit).toContain(sha);
  });

  it("covers every pattern this app tells about", () => {
    const names = new Set(parseBrightSky(file())!.figures.map(([n]) => n));
    for (const name of Object.keys(PATTERNS)) if (name !== "Pleiades") expect(names.has(name), name).toBe(true);
  });
});

it("behind the daylight stands the same sky, and the Sun is still told of", async () => {
  vi.stubGlobal("fetch", async () => new Response(raw));
  const s = findSky();
  await s.load();
  const noon = Date.UTC(2026, 11, 22, 18);
  expect(s.moment(noon, DALLAS).stars).toHaveLength(0);
  const behind = s.behind(noon, DALLAS);
  expect(behind.stars.length).toBeGreaterThan(20);
  expect(behind.figures.length).toBeGreaterThan(2);
  expect(behind.sun).not.toBeNull();
  // Asking for one never changes the other.
  expect(s.moment(noon, DALLAS).stars).toHaveLength(0);
  vi.unstubAllGlobals();
});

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
