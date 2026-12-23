/**
 * Does the drawn sky line up with the real one (DEC-074)? The projection is
 * checked against a camera built another way, from W3C orientation matrices and
 * an intrinsic matrix, at every screen rotation. Then what the painter may put
 * on it: nothing when north is unsure, nothing under the ground, no word
 * touching another, and in red no pixel that is not red.
 */
import { describe, expect, it } from "vitest";
import type { Lens, SkyMoment, SkyPicture, SkyThing, Vec3, View } from "../app/findit-contract";
import type { SkyDirection } from "../app/tonight-contract";
import { guide } from "../app/pointing";
import {
  closenessFor, defaultLens, edgeArrow, LABEL_MIN_PX, newSkyMemory, paintSky as paintWith, project, type SkyMemory, SKY_LONG_FOV_DEG, VIDEO_LONG_FOV_DEG,
} from "./skyview";
import { VIEW_NIGHT } from "./theme";

const RAD = Math.PI / 180;
const LENS: Lens = { width: 390, height: 844, longFovDeg: 68 };
const dir = (azimuthDeg: number, altitudeDeg: number): SkyDirection => ({ azimuthDeg, altitudeDeg });

/** A phone aimed at a bearing and a height, turned clockwise by `roll`. */
function viewAt(az: number, alt: number, roll = 0): View {
  const [sa, ca, se, ce] = [Math.sin(az * RAD), Math.cos(az * RAD), Math.sin(alt * RAD), Math.cos(alt * RAD)];
  const right: Vec3 = [ca, -sa, 0], up: Vec3 = [-se * sa, -se * ca, ce];
  const c = Math.cos(roll * RAD), s = Math.sin(roll * RAD);
  const mix = (a: Vec3, b: Vec3, p: number, q: number): Vec3 =>
    [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q];
  return { forward: [ce * sa, ce * ca, se], right: mix(right, up, c, -s), up: mix(up, right, c, s) };
}

/* ————— an independent camera ————— */

type M = number[][];
const mul = (a: M, b: M): M => a.map((row) => b[0]!.map((_, j) => row.reduce((n, v, k) => n + v * b[k]![j]!, 0)));
const flip = (a: M): M => a[0]!.map((_, j) => a.map((row) => row[j]!));
const rz = (t: number): M => [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]];
const rx = (t: number): M => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]];
const ry = (t: number): M => [[Math.cos(t), 0, Math.sin(t)], [0, 1, 0], [-Math.sin(t), 0, Math.cos(t)]];

/** Pixels = K · screen turn · (device ← earth) · star, looking down −z. */
function byMatrix(d: SkyDirection, device: M, angle: number, lens: Lens): { x: number; y: number; ahead: boolean } {
  const e = rz(-d.azimuthDeg * RAD), up = rx(d.altitudeDeg * RAD);
  const star = mul(e, mul(up, [[0], [1], [0]])); // north, raised, then swung round to the east
  const seen = mul(rz(angle * RAD), mul(flip(device), star));
  const [x, y, z] = [seen[0]![0]!, seen[1]![0]!, seen[2]![0]!];
  const f = Math.max(lens.width, lens.height) / (2 * Math.tan(lens.longFovDeg * RAD / 2));
  return { x: lens.width / 2 + (f * x) / -z, y: lens.height / 2 + (f * y) / z, ahead: z < 0 };
}
function viewOf(device: M, angle: number): View {
  const screen = mul(device, rz(-angle * RAD));
  const col = (j: number, sign = 1): Vec3 => [screen[0]![j]! * sign, screen[1]![j]! * sign, screen[2]![j]! * sign];
  return { right: col(0), up: col(1), forward: col(2, -1) };
}

describe("the projection", () => {
  it("puts the middle of the view in the middle, east to the right of north, and up at the top", () => {
    const north = viewAt(0, 0);
    expect(project(dir(0, 0), north, LENS)).toEqual({ x: 195, y: 422 });
    expect(project(dir(10, 0), north, LENS)!.x).toBeGreaterThan(195);
    expect(project(dir(350, 0), north, LENS)!.x).toBeLessThan(195);
    expect(project(dir(0, 10), north, LENS)!.y).toBeLessThan(422);
    // Facing south it is west that lies to the right.
    expect(project(dir(190, 0), viewAt(180, 0), LENS)!.x).toBeGreaterThan(195);
  });

  it("reaches the edge of the long side at half its angle, either way up", () => {
    expect(project(dir(0, 34), viewAt(0, 0), LENS)!.y).toBeCloseTo(0, 6);
    expect(project(dir(34, 0), viewAt(0, 0), { ...LENS, width: 844, height: 390 })!.x).toBeCloseTo(844, 6);
  });

  it("agrees with an orientation matrix at all four screen rotations", () => {
    let ahead = 0;
    for (const angle of [0, 90, 180, 270]) {
      const lens = angle % 180 ? { ...LENS, width: 844, height: 390 } : LENS;
      for (const [a, b, g] of [[0, 90, 0], [40, 70, 10], [200, 120, -25], [310, 20, 60], [77, 95, 80], [5, -40, -70]] as const) {
        const device = mul(rz(a * RAD), mul(rx(b * RAD), ry(g * RAD)));
        const view = viewOf(device, angle);
        for (let az = 0; az < 360; az += 15) for (let alt = -75; alt <= 90; alt += 15) {
          const want = byMatrix(dir(az, alt), device, angle, lens);
          const got = project(dir(az, alt), view, lens);
          if (!want.ahead) { expect(got).toBeNull(); continue; }
          if (got === null) continue; // exactly side-on
          ahead++;
          expect(got.x).toBeCloseTo(want.x, 3);
          expect(got.y).toBeCloseTo(want.y, 3);
        }
      }
    }
    expect(ahead).toBeGreaterThan(2000);
  });

  it("keeps the sky upright on a phone turned on its side", () => {
    // Held up facing north and turned a quarter to the left: its right edge is on top.
    const device: M = flip([[0, 0, 1], [-1, 0, 0], [0, -1, 0]]);
    const view = viewOf(device, 90);
    const at = project(dir(8, 12), view, { ...LENS, width: 844, height: 390 })!;
    expect(at.x).toBeGreaterThan(422);
    expect(at.y).toBeLessThan(195);
  });

  it("rolls with the phone: turn it clockwise and the sky turns the other way", () => {
    const up = project(dir(0, 10), viewAt(0, 0, 90), LENS)!;
    expect(up.x).toBeLessThan(150);
    expect(up.y).toBeCloseTo(422, 6);
  });

  it("is null behind, side-on, and for numbers that are not numbers", () => {
    expect(project(dir(180, 0), viewAt(0, 0), LENS)).toBeNull();
    expect(project(dir(90, 0), viewAt(0, 0), LENS)).toBeNull();
    expect(project(dir(NaN, 0), viewAt(0, 0), LENS)).toBeNull();
  });
});

describe("closeness", () => {
  it("is 0 from 30 degrees out, 1 by 12, and never jumps", () => {
    expect([180, 30, 12, 0].map(closenessFor)).toEqual([0, 0, 1, 1]);
    expect(closenessFor(NaN)).toBe(0);
    let before = 1;
    for (let d = 0; d <= 40; d += 0.1) {
      const now = closenessFor(d);
      expect(now).toBeLessThanOrEqual(before);
      expect(before - now).toBeLessThan(0.01);
      before = now;
    }
    // A hand trembling on the threshold shows nothing at all.
    expect(closenessFor(29.7)).toBeLessThan(0.001);
  });
});

describe("the lens over a camera", () => {
  const angle = (px: number, whole: number, fov: number): number => 2 * Math.atan(Math.tan(fov * RAD / 2) * px / whole) / RAD;

  it("is the video's own when the screen is the video's shape, whichever way up", () => {
    expect(defaultLens(720, 1280, true, { width: 720, height: 1280 }).longFovDeg).toBeCloseTo(VIDEO_LONG_FOV_DEG, 9);
    expect(defaultLens(1280, 720, true, { width: 1280, height: 720 }).longFovDeg).toBeCloseTo(VIDEO_LONG_FOV_DEG, 9);
  });
  it("loses what object-fit: cover cuts off", () => {
    // A tall screen shows the video's whole height, so only the sides are cut.
    expect(defaultLens(390, 844, true, { width: 720, height: 1280 }).longFovDeg).toBeCloseTo(65, 9);
    // A 3:4 tablet is filled by the width, and loses the top and bottom.
    expect(defaultLens(768, 1024, true, { width: 720, height: 1280 }).longFovDeg).toBeCloseTo(angle(1024, 768 * 16 / 9, 65), 9);
    // A landscape webcam on a tall screen keeps its height alone.
    expect(defaultLens(390, 844, true, { width: 1280, height: 720 }).longFovDeg).toBeCloseTo(angle(844, 844 * 16 / 9, 65), 9);
  });
  it("stands on its own before the video has a size, and without a camera", () => {
    expect(defaultLens(390, 844, true, { width: 0, height: 0 })).toEqual(defaultLens(390, 844, true, { width: 720, height: 1280 }));
    expect(defaultLens(390, 844, false)).toEqual({ width: 390, height: 844, longFovDeg: SKY_LONG_FOV_DEG });
  });
});

describe("the arrow at the edge", () => {
  it("is absent while the thing is on the screen", () => {
    expect(edgeArrow(dir(3, 5), viewAt(0, 0), LENS)).toBeNull();
  });
  it("sits on the edge, along the line to where the thing will come in", () => {
    const view = viewAt(20, 30, 25), target = dir(62, 12);
    const a = edgeArrow(target, view, LENS)!, at = project(target, view, LENS)!;
    expect(a.x === 350 || a.y === 804 || a.y === 40).toBe(true);
    expect(Math.atan2(a.y - 422, a.x - 195)).toBeCloseTo(Math.atan2(at.y - 422, at.x - 195), 6);
    expect(Math.atan2(at.x - 195, 422 - at.y) / RAD).toBeCloseTo(a.angleDeg, 6);
  });
  it("points up, right, down and left as CSS turns them", () => {
    const of = (d: SkyDirection): number => edgeArrow(d, viewAt(90, 20), LENS)!.angleDeg;
    expect(of(dir(90, 65))).toBeCloseTo(0, 5);
    expect(Math.abs(of(dir(90, -35)))).toBeCloseTo(180, 5);
    expect(edgeArrow(dir(130, 0), viewAt(90, 0), LENS)!.angleDeg).toBeCloseTo(90, 5);
    expect(edgeArrow(dir(50, 0), viewAt(90, 0), LENS)!.angleDeg).toBeCloseTo(-90, 5);
  });
  it("behind, it says turn round, and never lift the phone over your head", () => {
    for (const az of [150, 170, 200, 215]) {
      const a = edgeArrow(dir(az, 45), viewAt(0, 10), LENS)!;
      const side = guide(dir(0, 10), dir(az, 45)).turnDeg > 0 ? 1 : -1;
      expect(Math.sign(a.angleDeg)).toBe(side);
      expect(Math.abs(a.angleDeg)).toBeGreaterThan(55);
    }
    // The same with the phone on its side: "right" is still the viewer's right.
    const rolled = edgeArrow(dir(150, 10), viewAt(0, 10, 90), LENS)!;
    expect(Math.abs(rolled.angleDeg)).toBeLessThan(10);
  });
  it("from a phone lying flat, says raise it", () => {
    expect(Math.abs(edgeArrow(dir(0, 40), viewAt(0, -88), LENS)!.angleDeg)).toBeLessThan(5);
  });
  it("is always finite and inside its insets, and does not swing as the thing passes behind", () => {
    const inset = { top: 90, right: 30, bottom: 260, left: 30 };
    for (const roll of [0, 37, 90, 180]) for (const alt of [-90, -60, 0, 45, 90]) {
      let last: number | null = null;
      for (let az = 1; az < 180; az++) {
        const a = edgeArrow(dir(az, 30), viewAt(0, alt, roll), LENS, inset);
        if (!a) { last = null; continue; }
        expect(a.x).toBeGreaterThanOrEqual(30 - 1e-6);
        expect(a.x).toBeLessThanOrEqual(360 + 1e-6);
        expect(a.y).toBeGreaterThanOrEqual(90 - 1e-6);
        expect(a.y).toBeLessThanOrEqual(584 + 1e-6);
        if (last !== null && Math.abs(alt) < 60) {
          const step = Math.abs(((a.angleDeg - last + 540) % 360) - 180);
          expect(step, `roll ${roll} alt ${alt} az ${az}`).toBeLessThan(8);
        }
        last = a.angleDeg;
      }
    }
    expect(edgeArrow(dir(180, 0), viewAt(0, 0), LENS)!.angleDeg).toBeCloseTo(90, 5);
  });
});

/* ————— the painter ————— */

interface Word { text: string; x: number; y: number; px: number; w: number }

/** One canvas is one sitting here, so frames follow one another as they do on the screen. */
const sittings = new WeakMap<CanvasRenderingContext2D, SkyMemory>();
type Paint = Parameters<typeof paintWith>;
const paintSky = (ctx: Paint[0], p: Paint[1], dpr: number, ms: number, still: boolean, moon?: Paint[6], room?: Paint[7]): void => {
  const mem = sittings.get(ctx) ?? newSkyMemory();
  sittings.set(ctx, mem);
  paintWith(ctx, p, dpr, ms, still, mem, moon, room);
};

function recorder() {
  const colors = new Set<string>(), words: Word[] = [], arcs: { x: number; y: number; r: number; alpha: number }[] = [];
  const points: { x: number; y: number }[] = [];
  const calls = { clear: 0, rects: 0, shadow: 0, gradients: 0 };
  let t = [1, 0, 0, 1, 0, 0];
  let stack: number[][] = [];
  const px = (x: number, y: number) => ({ x: t[0]! * x + t[2]! * y + t[4]!, y: t[1]! * x + t[3]! * y + t[5]! });
  const state: Record<string, unknown> = { font: "", globalAlpha: 1, lineWidth: 1 };
  const gradient = () => { calls.gradients++; return { addColorStop: (_: number, c: string) => { colors.add(c); } }; };
  const size = () => Number(/(\d+)px/.exec(String(state["font"]))![1]);
  const methods: Record<string, unknown> = {
    setTransform: (...m: number[]) => { t = m; },
    transform: (a: number, b: number, c: number, d: number, e: number, f: number) => {
      const o = px(e, f);
      t = [t[0]! * a + t[2]! * b, t[1]! * a + t[3]! * b, t[0]! * c + t[2]! * d, t[1]! * c + t[3]! * d, o.x, o.y];
    },
    translate: (x: number, y: number) => { const o = px(x, y); t = [t[0]!, t[1]!, t[2]!, t[3]!, o.x, o.y]; },
    rotate: () => {}, save: () => { stack.push(t); }, restore: () => { t = stack.pop()!; },
    setLineDash: () => {}, beginPath: () => {}, closePath: () => {}, fill: () => {}, stroke: () => {}, ellipse: () => {},
    moveTo: (x: number, y: number) => { points.push(px(x, y)); }, lineTo: (x: number, y: number) => { points.push(px(x, y)); },
    arc: (x: number, y: number, r: number) => { arcs.push({ ...px(x, y), r, alpha: Number(state["globalAlpha"]) }); },
    clearRect: () => { calls.clear++; }, fillRect: () => { calls.rects++; },
    createLinearGradient: gradient, createRadialGradient: gradient,
    measureText: (s: string) => ({ width: s.length * size() * 0.56 }), strokeText: () => {},
    fillText: (text: string, x: number, y: number) => {
      words.push({ text, ...px(x, y), px: size(), w: text.length * size() * 0.56 });
    },
  };
  const ctx = new Proxy(state, {
    get: (s, k: string) => methods[k] ?? s[k],
    set: (s, k: string, v) => {
      if (typeof v === "string" && v.startsWith("#")) colors.add(v);
      if (k === "shadowBlur") calls.shadow++;
      s[k] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  const wipe = (): void => { words.length = arcs.length = points.length = 0; stack = []; };
  return { ctx, colors, words, arcs, points, calls, wipe };
}

const thing = (kind: SkyThing["target"]["kind"], name: string, direction: SkyDirection, title = name): SkyThing =>
  ({ target: { kind, name }, title, light: "", direction, where: "", lookFor: "", anchor: false });

const ORION = thing("constellation", "Orion", dir(180, 45));
const MOMENT: SkyMoment = {
  dark: true, sun: null,
  things: [thing("moon", "Moon", dir(190, 55), "The Moon"), thing("planet", "Jupiter", dir(172, 58)), ORION],
  stars: [
    { direction: dir(173, 49), mag: 0.45, name: "Betelgeuse" },
    { direction: dir(187, 39), mag: 0.18, name: "Rigel" },
    { direction: dir(186, 39.4), mag: 1.6, name: "Close By" },
    { direction: dir(180, 45), mag: 3.4, name: "" },
    { direction: dir(180, -4), mag: 1, name: "Buried" },
  ],
  figures: [
    { name: "Orion", title: "Orion", lines: [[dir(173, 49), dir(180, 45), dir(187, 39)]] },
    { name: "Lepus", title: "Lepus", lines: [[dir(176, 28), dir(183, 26)]] },
  ],
};
const picture = (over: Partial<SkyPicture> = {}): SkyPicture => ({
  view: viewAt(180, 45), lens: LENS, moment: MOMENT, target: ORION, trust: "compass",
  closeness: 1, found: true, red: false, overCamera: false, ...over,
});
/** Two frames, so that names have faded in. */
function painted(p: SkyPicture, still = true) {
  const r = recorder();
  paintSky(r.ctx, p, 2, 0, still, { illuminatedFraction: 0.6, brightLimbRad: 0.3 });
  r.wipe();
  paintSky(r.ctx, p, 2, 5000, still, { illuminatedFraction: 0.6, brightLimbRad: 0.3 });
  return { ...r, names: r.words.map((w) => w.text) };
}

describe("the picture", () => {
  it("names the star it is leading to once", () => {
    const at = dir(180, 45);
    const vega = thing("constellation", "Lyra", at, "Vega");
    const { names } = painted(picture({ target: vega, moment: { ...MOMENT, things: [vega], figures: [], stars: [{ direction: at, mag: 0.03, name: "Vega" }] } }));
    expect(names.filter((n) => n === "Vega")).toHaveLength(1);
  });
  it("names the target, the Moon, planets and best known stars, and no other figure", () => {
    const { names, words } = painted(picture());
    for (const n of ["Orion", "The Moon", "Jupiter", "Betelgeuse", "Rigel"]) expect(names).toContain(n);
    expect(names).not.toContain("Lepus");
    expect(names).not.toContain("Buried");
    expect(words.every((w) => w.px >= LABEL_MIN_PX)).toBe(true);
    expect(LABEL_MIN_PX).toBeGreaterThanOrEqual(14);
  });

  it("no word touches another or leaves the screen, however the phone is held", () => {
    let seen = 0;
    for (const lens of [LENS, { ...LENS, width: 844, height: 390 }, { ...LENS, width: 320, height: 568 }])
      for (let roll = 0; roll < 360; roll += 20) for (const [az, alt] of [[180, 45], [172, 52], [190, 30], [185, 12], [170, 80]] as const)
        for (const found of [true, false]) {
          const { words } = painted(picture({ lens, view: viewAt(az, alt, roll), found }));
          words.forEach((a, i) => {
            seen++;
            const [hw, hh] = [a.w, a.px]; // half extents at dpr 2
            expect(a.x - hw).toBeGreaterThanOrEqual(0);
            expect(a.x + hw).toBeLessThanOrEqual(lens.width * 2);
            expect(a.y - hh).toBeGreaterThanOrEqual(0);
            expect(a.y + hh).toBeLessThanOrEqual(lens.height * 2);
            for (const b of words.slice(i + 1)) {
              expect(Math.abs(a.x - b.x) >= a.w + b.w || Math.abs(a.y - b.y) >= a.px + b.px, `${a.text} on ${b.text}`).toBe(true);
            }
          });
        }
    expect(seen).toBeGreaterThan(1000);
  });

  it("keeps every name off the words, the buttons and the arrow, and names the ring where it can be read", () => {
    const lens = { ...LENS, width: 320, height: 568 };
    // The words take 190 px, the buttons 150, and an arrow stands by the middle.
    const room = { top: 190, right: 0, bottom: 150, left: 0, keepOff: [
      { x0: 0, y0: 0, x1: 320, y1: 190 }, { x0: 0, y0: 418, x1: 320, y1: 568 }, { x0: 190, y0: 300, x1: 260, y1: 370 },
    ] };
    let named = 0, crossed = 0;
    for (let az = 160; az <= 200; az += 4) for (let alt = 25; alt <= 65; alt += 4) for (const found of [true, false]) {
      const p = picture({ lens, view: viewAt(az, alt), found });
      const draw = (r: ReturnType<typeof recorder>, open: boolean) => {
        for (const ms of [0, 5000]) { r.wipe(); paintSky(r.ctx, p, 1, ms, true, undefined, open ? undefined : room); }
        return r.words.map((word) => ({ ...word, x0: word.x - word.w / 2, x1: word.x + word.w / 2, y0: word.y - word.px / 2, y1: word.y + word.px / 2 }));
      };
      const over = (list: ReturnType<typeof draw>) => list.filter((a) => room.keepOff.some((k) => a.x0 < k.x1 && k.x0 < a.x1 && a.y0 < k.y1 && k.y0 < a.y1));
      crossed += over(draw(recorder(), true)).length;
      const r = recorder(), kept = draw(r, false);
      expect(over(kept).map((k) => k.text), `${az} ${alt}`).toEqual([]);
      if (kept.some((k) => k.text === "Orion")) named++;
    }
    expect(crossed).toBeGreaterThan(50); // without the room, they do lie on the words
    expect(named).toBeGreaterThan(60);
    // Found and in the middle: at least one end of the ring is clear, with the name on it.
    const r = recorder();
    for (const ms of [0, 5000]) { r.wipe(); paintSky(r.ctx, picture({ lens }), 1, ms, true, undefined, { ...room, keepOff: room.keepOff.slice(0, 2) }); }
    const name = r.words.find((word) => word.text === "Orion")!, ring = Math.max(...r.arcs.map((a) => a.r));
    expect(Math.abs(name.y - 284)).toBeCloseTo(ring, 0);
  });

  it("keeps a name where it was while the hand sways", () => {
    // Rigel by the foot of the screen, where the place below it comes and goes.
    const r = recorder();
    const moment: SkyMoment = { ...MOMENT, things: [], figures: [], stars: [MOMENT.stars[1]!] };
    const sides: string[] = [];
    for (let i = 0; i < 40; i++) {
      const view = viewAt(187, 39 + 31 + (i % 2 ? 0.7 : -0.7));
      r.wipe();
      paintSky(r.ctx, picture({ view, moment, target: null, found: false }), 1, i * 16, true);
      sides.push(r.words[0]!.y > project(dir(187, 39), view, LENS)!.y ? "below" : "above");
    }
    expect(sides.slice(0, 2)).toEqual(["below", "above"]);
    expect(new Set(sides.slice(1)).size).toBe(1);
  });

  it("puts nothing on the sky when north is unsure, nor far away", () => {
    for (const p of [picture({ trust: "unsure" }), picture({ closeness: 0, found: false }), picture({ closeness: NaN, found: false })]) {
      const { words, arcs, names } = painted(p);
      expect(names).toEqual([]);
      expect(words).toEqual([]);
      expect(arcs).toEqual([]);
    }
  });

  it("looking round, still names what is there when north is unsure (DEC-081)", () => {
    expect(painted(picture({ trust: "unsure", survey: true, target: null, found: false })).names).not.toEqual([]);
  });

  it("fills the glass with ground when the phone points at the feet", () => {
    for (const alt of [-60, -89, -90]) {
      const r = recorder();
      paintSky(r.ctx, picture({ view: viewAt(180, alt), target: null, found: false, moment: { ...MOMENT, stars: [], figures: [], things: [] } }), 1, 0, true);
      const ys = r.points.map((p) => p.y);
      expect(Math.min(...ys), `${alt}`).toBeLessThanOrEqual(0);
      expect(Math.max(...ys), `${alt}`).toBeGreaterThanOrEqual(LENS.height);
    }
  });

  it("writes the compass on the ground, and only there", () => {
    const low = painted(picture({ view: viewAt(180, 8) }));
    expect(low.names).toContain("S");
    expect(low.words.find((w) => w.text === "S")!.y).toBeGreaterThan(project(dir(180, 0), viewAt(180, 8), LENS)!.y * 2);
    expect(painted(picture({ view: viewAt(180, 8), overCamera: true })).names).not.toContain("S");
  });

  it("draws no star under the ground, and no wild line from what is behind", () => {
    const at = project(dir(180, -4), viewAt(180, 8), LENS)!;
    expect(painted(picture({ view: viewAt(180, 8) })).arcs.some((a) => Math.hypot(a.x - at.x * 2, a.y - at.y * 2) < 2)).toBe(false);
    const long: SkyMoment = { ...MOMENT, figures: [{ name: "Orion", title: "Orion", lines: [[dir(180, 45), dir(20, 45), dir(350, 10)]] }] };
    for (let az = 0; az < 360; az += 10) for (const alt of [-30, 20, 80]) {
      for (const p of painted(picture({ moment: long, view: viewAt(az, alt), overCamera: true })).points) {
        expect(Number.isFinite(p.x + p.y)).toBe(true);
        expect(Math.hypot(p.x, p.y)).toBeLessThan(40000);
      }
    }
  });

  it("over the camera, clears and paints no sky of its own", () => {
    const over = painted(picture({ overCamera: true }));
    expect(over.calls.clear).toBe(2);
    expect(painted(picture()).calls.clear).toBe(0);
    expect(over.colors.has(VIEW_NIGHT.zenith)).toBe(false);
  });

  it("in red, every colour is red on black", () => {
    for (const overCamera of [false, true]) for (const dark of [true, false]) {
      const { colors } = painted(picture({ red: true, overCamera, moment: { ...MOMENT, dark, sun: dir(182, 44) }, view: viewAt(180, 30) }));
      expect(colors.size).toBeGreaterThan(6);
      for (const c of colors) {
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
        expect(g, c).toBeLessThanOrEqual(r * 0.36);
        expect(b, c).toBeLessThanOrEqual(r * 0.36);
      }
    }
  });

  it("the ring appears only when found, settles inward, and is still at once when asked", () => {
    const planet = thing("planet", "Jupiter", dir(180, 45));
    const p = picture({ target: planet, moment: { ...MOMENT, stars: [], figures: [], things: [planet] } });
    const ringR = (ms: number, still: boolean, found = true) => {
      const r = recorder();
      paintSky(r.ctx, { ...p, found }, 1, 0, still);
      r.wipe();
      paintSky(r.ctx, { ...p, found }, 1, ms, still);
      return Math.max(0, ...r.arcs.map((a) => a.r));
    };
    expect(ringR(5000, false, false)).toBeLessThan(20);
    expect(ringR(100, false)).toBeGreaterThan(40);
    expect(ringR(5000, false)).toBe(34);
    expect(ringR(1, true)).toBe(34);
  });

  it("stands still for a viewer who asked for less motion, and shimmers otherwise", () => {
    const at = (ms: number, still: boolean) => {
      const r = recorder();
      paintSky(r.ctx, picture({ found: false }), 1, ms, still);
      return JSON.stringify(r.arcs);
    };
    expect(at(1000, true)).toBe(at(1700, true));
    expect(at(1000, false)).not.toBe(at(1700, false));
  });

  it("is cheap: no blur, and no new gradient after the first frame", () => {
    const r = recorder();
    paintSky(r.ctx, picture(), 2, 0, false);
    const first = r.calls.gradients;
    for (let i = 1; i < 30; i++) paintSky(r.ctx, picture({ view: viewAt(180 + i / 9, 45) }), 2, i * 16, false);
    expect(r.calls.gradients).toBe(first);
    expect(r.calls.shadow).toBe(0);
  });

  it("remembers nothing of its own: a new sitting draws as the first did", () => {
    const r = recorder();
    const drawn = (): string => {
      r.wipe();
      // The first frame of a sitting, then the one with its names faded in.
      const mem = newSkyMemory();
      paintWith(r.ctx, picture({ found: false }), 1, 4000, false, mem);
      r.wipe();
      paintWith(r.ctx, picture({ found: false }), 1, 9000, false, mem);
      return JSON.stringify([r.words, r.arcs]);
    };
    const first = drawn();
    paintSky(r.ctx, picture({ view: viewAt(181, 44) }), 1, 0, false);
    expect(drawn()).toBe(first);
  });

  it("does not claim a shape for the Moon it was not given", () => {
    const moon = thing("moon", "Moon", dir(180, 45), "The Moon");
    const r = recorder();
    paintSky(r.ctx, picture({ target: moon, found: false, moment: { ...MOMENT, stars: [], figures: [], things: [moon] } }), 1, 0, true);
    expect(r.arcs).toEqual([]);
    expect(r.calls.rects).toBeGreaterThan(2);
  });
});
