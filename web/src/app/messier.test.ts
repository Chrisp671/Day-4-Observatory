import { describe, expect, it } from "vitest";
import { nightAround, separationDeg } from "../engine/nightsky";
import { CONSTELLATIONS, DARK_ENOUGH_ALTITUDE_DEG } from "./constellations";
import { seeded } from "./eyepiece";
import {
  aimAtMessier, bareEye, bestMonth, bestTime, darkReturns, easeTonight, foundInOrder, foundWords, laterAt, LOW, MESSIER, messierNamed, neighbor, ordinal, readFound, searchMessier, upAt, writeFound,
} from "./messier";
import { SHOWPIECES, spot } from "./spots";
import { locate } from "./tonight";

const HOME = { lat: 32.65, lon: -97.38, tz: "America/Chicago", city: "Fort Worth" };
const at = (iso: string): number => Date.parse(iso);
const m = (n: number) => MESSIER[n - 1]!;

describe("the 110", () => {
  it("are all there once, in order, whole", () => {
    expect(MESSIER.map((x) => x.n)).toEqual(Array.from({ length: 110 }, (_, i) => i + 1));
    expect(new Set(MESSIER.map((x) => x.name)).size).toBe(110);
    const known = new Set(CONSTELLATIONS.map((c) => c.name));
    for (const x of MESSIER) {
      expect(known.has(x.constellation), `${x.code} ${x.constellation}`).toBe(true);
      expect("ogxcnprmda".includes(x.kind), x.code).toBe(true);
      expect(x.raHours >= 0 && x.raHours < 24 && x.decDeg > -35 && x.decDeg < 71, x.code).toBe(true);
      expect(x.mag > 1 && x.mag < 10.5 && x.long >= x.wide && x.wide > 0 && [1, 2, 3].includes(x.ease), x.code).toBe(true);
      expect(x.see.endsWith(".") && x.see.length < 130, `${x.code} ${x.see.length}`).toBe(true);
    }
  });
  it("say what an eye sees: no colour a small telescope does not show", () => {
    for (const x of MESSIER) if (x.kind !== "o" && x.n !== 4) expect(x.see, x.code).not.toMatch(/\b(red|pink|purple|blue)\b/);
  });
  it("agree with the showpieces that share their names, and never move them", () => {
    let shared = 0;
    for (const s of SHOWPIECES) {
      const x = messierNamed(s.name);
      if (x === null) continue;
      shared++;
      expect(x.code).toBe(s.code);
      expect(separationDeg({ azimuthDeg: x.raHours * 15, altitudeDeg: x.decDeg }, { azimuthDeg: s.raHours * 15, altitudeDeg: s.decDeg }), s.name).toBeLessThan(0.15);
    }
    expect(shared).toBe(8);
  });
  it("can each be pointed at by Find it, where the list says it is", () => {
    const t = at("2026-12-24T03:00:00Z");
    for (const x of MESSIER) {
      expect(spot(x.name), x.code).not.toBeNull();
      const aim = aimAtMessier(x, t, HOME);
      if (aim.altitudeDeg > 10) expect(separationDeg(locate({ kind: "spot", name: x.name }, t, HOME), aim), x.code).toBeLessThan(0.6);
    }
  });
});

describe("tonight", () => {
  it("offers only what stands well, easiest first", () => {
    const up = upAt(at("2026-12-24T03:00:00Z"), HOME);
    expect(up.every((u) => u.aim.altitudeDeg >= LOW)).toBe(true);
    expect(up.map((u) => u.ease)).toEqual(up.map((u) => u.ease).sort());
    const codes = up.map((u) => u.m.code);
    for (const c of ["M42", "M45", "M31", "M35"]) expect(codes).toContain(c);
    for (const c of ["M13", "M8", "M7", "M57"]) expect(codes).not.toContain(c);
  });
  it("knows the month whose evenings are best", () => {
    expect([31, 42, 13, 8, 104, 45].map((n) => bestMonth(m(n)))).toEqual(["November", "January", "July", "August", "May", "December"]);
  });
  it("says when tonight, or when in the year, or never", () => {
    const dusk = at("2026-12-24T00:40:00Z");
    expect(bestTime(m(31), dusk, HOME).state).toBe("up");
    expect(bestTime(m(104), dusk, HOME)).toMatchObject({ state: "later" });
    expect(bestTime(m(8), dusk, HOME)).toEqual({ state: "no", line: "Not well up tonight. It is best on evenings in August." });
    expect(bestTime(m(7), dusk, { ...HOME, lat: 60 }).state).toBe("never");
    expect(bestTime(m(81), dusk, { ...HOME, lat: -40 }).state).toBe("never");
  });
  it("counts clouds and galaxies as faint under a bright Moon, and clusters not", () => {
    expect([easeTonight(m(27), true), easeTonight(m(27), false), easeTonight(m(13), true), easeTonight(m(42), true)]).toEqual([3, 2, 2, 1]);
  });
  it("tells an afternoon planner what climbs up later", () => {
    const dusk = at("2026-12-24T00:10:00Z"), later = laterAt(dusk, HOME);
    const orion = later.find((l) => l.m.n === 42)!;
    expect(orion.from - dusk).toBeGreaterThan(3_600_000);
    expect(aimAtMessier(m(42), orion.from, HOME).altitudeDeg).toBeGreaterThan(LOW - 0.6);
    const up = new Set(upAt(dusk, HOME).map((u) => u.m.n));
    expect(later.every((l) => l.m.ease === 1 && !up.has(l.m.n))).toBe(true);
  });
  it("gives an afternoon the same evening as the dusk that follows it", () => {
    for (const day of ["2026-12-24", "2026-07-10", "2026-10-05"]) {
      const night = nightAround(at(`${day}T18:00:00Z`), HOME.lat, HOME.lon, DARK_ENOUGH_ALTITUDE_DEG)!;
      for (const hour of ["15", "18", "21"]) {
        const asked = at(`${day}T${hour}:00:00Z`), later = laterAt(asked, HOME);
        expect(later, `${day} ${hour}`).toEqual(laterAt(night.from, HOME));
        for (const l of later) {
          expect(l.from).toBeGreaterThan(night.from);
          expect(l.from).toBeLessThan(night.until!);
        }
        for (const n of [31, 42, 13, 8]) expect(bestTime(m(n), asked, HOME), `M${n}`).toEqual(bestTime(m(n), night.from, HOME));
      }
    }
  });
  it("puts clusters before clouds and galaxies while the Moon is bright", () => {
    const easy = upAt(at("2026-12-24T03:00:00Z"), HOME).filter((u) => u.ease === 1).map((u) => u.m.kind);
    expect(easy.lastIndexOf("o")).toBeLessThan(easy.findIndex((k) => k === "x" || k === "c"));
  });
  it("says when dark nights come back to the far north", () => {
    const back = darkReturns(at("2026-06-20T20:00:00Z"), { lat: 69.65, lon: 18.96, tz: "Europe/Oslo" })!;
    expect(new Date(back).getUTCMonth()).toBe(7);
  });
  it("sends you next door only where it is close", () => {
    expect(neighbor(m(81))?.n).toBe(82);
    expect(neighbor(m(43))?.n).toBe(42);
    expect(neighbor(m(1))).toBeNull();
  });
});

describe("searching", () => {
  it("finds by number, by name, by constellation and by catalogue", () => {
    for (const q of ["31", "m31", "M 31", "messier 31", "ngc 224", "andromeda galaxy"]) expect(searchMessier(q).map((x) => x.n), q).toEqual([31]);
    expect(searchMessier("orion").map((x) => x.n)).toEqual([42, 43, 78]);
    expect(searchMessier("224").map((x) => x.n)).toEqual([31]);
    expect(searchMessier("the seven sisters").map((x) => x.n)).toEqual([45]);
    expect(searchMessier("seven sisters").map((x) => x.n)).toEqual([45]);
    expect(searchMessier("globular")).toHaveLength(29);
    expect(searchMessier("galaxies").length).toBe(searchMessier("galaxy").length);
    expect(searchMessier("nebulae").length).toBeGreaterThan(8);
    expect(searchMessier(" ")).toHaveLength(110);
    expect(searchMessier("xyz")).toEqual([]);
  });
});

describe("what is found", () => {
  it("is read back as it was kept", () => {
    const f = new Map([[31, "2026-12-24"], [42, "2026-12-25"]]);
    expect(readFound(writeFound(f))).toEqual(f);
  });
  it("trusts nothing else in storage", () => {
    expect(readFound(null).size).toBe(0);
    expect(readFound('0:2026-12-24,111:2026-12-24,5:<b>,6:2026-13-01,x7:2026-12-24,8:2026-12-24')).toEqual(new Map([[8, "2026-12-24"]]));
  });
  it("is listed newest first, with its place in the count", () => {
    expect(foundInOrder(new Map([[31, "2026-12-02"], [42, "2026-12-25"], [45, "2026-12-02"]])).map(([x]) => x.n)).toEqual([42, 45, 31]);
    expect([1, 2, 3, 4, 11, 12, 13, 21, 101, 110].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "101st", "110th"]);
  });
  it("is not promised to the bare eye unless it shows", () => {
    expect(bareEye(m(45))).toMatch(/six/);
    expect(bareEye(m(31))).toMatch(/misty/);
    expect(bareEye(m(13))).toMatch(/nothing/);
  });
  it("is counted in plain words", () => {
    expect([0, 1, 110].map(foundWords)).toEqual(["110 to find", "1 of 110 found", "You have found all 110"]);
  });
  it("draws the same object the same way every time", () => {
    const a = seeded(31), b = seeded(31), c = seeded(32);
    const first = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(first);
    expect([c(), c(), c()]).not.toEqual(first);
  });
});
