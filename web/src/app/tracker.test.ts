import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrientationReading } from "./pointing";
import type { FinderState, SkyDirection } from "./tonight-contract";
import type { TrackerReading, Vec3 } from "./findit-contract";
import { startTracker } from "./tracker";

/* A second, separate telling of the W3C frames: whole matrices multiplied out,
 * where the module works from expanded formulas and vectors. */
type M3 = readonly (readonly number[])[];
const D = Math.PI / 180;
const mul = (a: M3, b: M3): M3 => a.map((row) => [0, 1, 2].map((j) => row.reduce((n, v, k) => n + v * b[k]![j]!, 0)));
const Rx = (d: number): M3 => { const c = Math.cos(d * D), s = Math.sin(d * D); return [[1, 0, 0], [0, c, -s], [0, s, c]]; };
const Ry = (d: number): M3 => { const c = Math.cos(d * D), s = Math.sin(d * D); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; };
const Rz = (d: number): M3 => { const c = Math.cos(d * D), s = Math.sin(d * D); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; };
const col = (m: M3, i: number, sign = 1): Vec3 => [m[0]![i]! * sign, m[1]![i]! * sign, m[2]![i]! * sign];

/** A phone in the hand: camera toward (az, alt), then rolled clockwise. Columns are its edges. */
const held = (az: number, alt: number, roll = 0): M3 => mul(mul(Rz(-az), Rx(90 + alt)), Rz(-roll));
/** The angles a phone held like this would report. */
function angles(m: M3): { alpha: number; beta: number; gamma: number } {
  return {
    alpha: Math.atan2(-m[0]![1]!, m[1]![1]!) / D,
    beta: Math.asin(Math.max(-1, Math.min(1, m[2]![1]!))) / D,
    gamma: Math.atan2(-m[2]![0]!, m[2]![2]!) / D,
  };
}
/** Android's compass event, its north wrong by `error` degrees. */
const absolute = (m: M3, error = 0): OrientationReading => ({ ...angles(mul(Rz(-error), m)), absolute: true });
/** A gyro whose zero is `zero` degrees off. */
const relative = (m: M3, zero = 140): OrientationReading => ({ ...angles(mul(Rz(-zero), m)), absolute: false });
/** iPhone: the same gyro, plus the compass bearing of the top edge. */
function iphone(m: M3, { zero = 77, error = 0, accuracy = 10 as number | null } = {}): OrientationReading {
  const heading = (Math.atan2(m[0]![1]!, m[1]![1]!) / D + error + 720) % 360;
  return { ...angles(mul(Rz(-zero), m)), webkitCompassHeading: heading, webkitCompassAccuracy: accuracy };
}

const dir = (az: number, alt: number): Vec3 =>
  [Math.sin(az * D) * Math.cos(alt * D), Math.cos(az * D) * Math.cos(alt * D), Math.sin(alt * D)];
const at = (azimuthDeg: number, altitudeDeg: number): SkyDirection => ({ azimuthDeg, altitudeDeg });
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const apart = (a: Vec3, b: Vec3): number => Math.atan2(Math.hypot(...cross(a, b)), dot(a, b)) / D;

function expectVec(got: Vec3, want: Vec3, within = 1e-5) {
  expect(apart(got, want), `${got} is not ${want}`).toBeLessThanOrEqual(within);
}
function expectSquare({ view }: TrackerReading) {
  for (const v of [view.forward, view.right, view.up]) expect(Math.hypot(...v)).toBeCloseTo(1, 9);
  const c = cross(view.right, view.up);
  for (const i of [0, 1, 2] as const) expect(c[i]).toBeCloseTo(-view.forward[i], 9);
}

let seed = 1;
const random = (from: number, to: number): number => {
  seed = (seed * 48271) % 2147483647;
  return from + (seed / 2147483647) * (to - from);
};

/** The poses on the way from one hold to another, as an arm would take them. */
type Hold = readonly [az: number, alt: number, roll: number];
const sweep = (a: Hold, b: Hold, steps = 40): M3[] => Array.from({ length: steps }, (_, i) => {
  const t = (i + 1) / steps;
  return held(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
});

const ABS = "deviceorientationabsolute";
const REL = "deviceorientation";

function phone(options: { ask?: () => Promise<string>; angle?: number } = {}) {
  const heard = new Map<string, Set<(e: Event) => void>>();
  const on = (type: string, f: (e: Event) => void) => { heard.set(type, (heard.get(type) ?? new Set()).add(f)); };
  const off = (type: string, f: (e: Event) => void) => { heard.get(type)?.delete(f); };
  const doc = { hidden: false, addEventListener: on, removeEventListener: off };
  const screen = { orientation: { angle: options.angle ?? 0 } };
  const win = {
    DeviceOrientationEvent: options.ask ? { requestPermission: options.ask } : {},
    document: doc, screen, addEventListener: on, removeEventListener: off,
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms),
    clearTimeout: (t: ReturnType<typeof setTimeout>) => clearTimeout(t),
  };
  const readings: TrackerReading[] = [];
  const states: FinderState[] = [];
  const fire = (type: string, e: object) => { for (const f of [...(heard.get(type) ?? [])]) f({ ...e, type } as unknown as Event); };
  let now = 1000;
  const tracker = startTracker(win as unknown as Window, (r) => readings.push(r), (s) => states.push(s));
  const p = {
    tracker, readings, states, screen,
    listeners: () => [...heard.values()].reduce((n, set) => n + set.size, 0),
    last: () => readings[readings.length - 1]!,
    send(e: OrientationReading, type = REL, ms = 16) {
      now += ms;
      fire(type, { ...e, timeStamp: now });
    },
    /** Both Android events, 8 ms apart. */
    both(m: M3, error = 0, zero = 140) {
      p.send(relative(m, zero), REL, 8);
      p.send(absolute(m, error), ABS, 8);
    },
    hide(hidden: boolean) { doc.hidden = hidden; fire("visibilitychange", {}); },
  };
  return p;
}

beforeEach(() => { vi.useFakeTimers(); seed = 20261222; });
afterEach(() => { vi.useRealTimers(); });

describe("the pose", () => {
  it("the test's own angles rebuild the matrix they came from", () => {
    for (let i = 0; i < 200; i++) {
      const m = held(random(0, 360), random(-90, 90), random(-180, 180));
      const { alpha, beta, gamma } = angles(m);
      const back = mul(mul(Rz(alpha), Rx(beta)), Ry(gamma));
      for (const r of [0, 1, 2]) for (const c of [0, 1, 2]) expect(back[r]![c]).toBeCloseTo(m[r]![c]!, 9);
    }
  });

  it("gives forward, right and up exactly, at any roll and overhead too", () => {
    for (let i = 0; i < 300; i++) {
      const az = random(0, 360);
      const alt = i % 10 === 0 ? 90 : random(-89, 90);
      const m = held(az, alt, random(-180, 180));
      const p = phone();
      p.send(absolute(m), ABS);
      expectVec(p.last().view.forward, dir(az, alt));
      expectVec(p.last().view.right, col(m, 0));
      expectVec(p.last().view.up, col(m, 1));
      expectSquare(p.last());
    }
  });

  it("reads any W3C angles at all, past the usual ranges", () => {
    for (let i = 0; i < 200; i++) {
      const [alpha, beta, gamma] = [random(0, 360), random(-180, 180), random(-90, 90)];
      const m = mul(mul(Rz(alpha), Rx(beta)), Ry(gamma));
      const p = phone();
      p.send({ alpha, beta, gamma, absolute: true }, ABS);
      expectVec(p.last().view.forward, col(m, 2, -1));
      expectVec(p.last().view.right, col(m, 0));
    }
  });

  // Facing north, level. Whichever way the phone is turned, the reader's right is east.
  it.each([[0, 0], [90, -90], [180, 180], [270, 90]])("page turned %i: right is still right", (angle, roll) => {
    const p = phone({ angle });
    p.send(absolute(held(0, 0, roll)), ABS);
    expectVec(p.last().view.forward, [0, 1, 0]);
    expectVec(p.last().view.right, [1, 0, 0]);
    expectVec(p.last().view.up, [0, 0, 1]);
    expectSquare(p.last());
  });

  it("follows the page the moment it turns", () => {
    const p = phone();
    for (let i = 0; i < 10; i++) p.send(absolute(held(0, 0, -90)), ABS);
    expectVec(p.last().view.up, [-1, 0, 0]);
    p.screen.orientation.angle = 90;
    p.send(absolute(held(0, 0, -90)), ABS);
    expectVec(p.last().view.up, [0, 0, 1]);
  });
});

describe("smoothing", () => {
  it("trails a fast turn by less than a tenth of a second, and settles", () => {
    for (const speed of [45, 90, 180, 360]) {
      const p = phone();
      for (let i = 0; i <= 120; i++) {
        const az = 300 + i * speed * 0.016;
        p.send(absolute(held(az, 20)), ABS);
        expect(apart(p.last().view.forward, dir(az, 20))).toBeLessThan(speed * 0.1 * Math.cos(20 * D));
      }
      const end = 300 + 120 * speed * 0.016;
      for (let i = 0; i < 60; i++) p.send(absolute(held(end, 20)), ABS);
      expectVec(p.last().view.forward, dir(end, 20), 0.1);
    }
  });

  it("holds still under a tremble", () => {
    const p = phone();
    const m = () => held(random(-0.5, 0.5), 40 + random(-0.5, 0.5), random(-0.5, 0.5));
    for (let i = 0; i < 100; i++) p.send(absolute(m()), ABS);
    let steps = 0;
    for (let i = 0; i < 400; i++) {
      const before = p.last().view.forward;
      p.send(absolute(m()), ABS);
      steps += apart(before, p.last().view.forward);
      expect(apart(p.last().view.forward, dir(0, 40))).toBeLessThan(0.35);
    }
    expect(steps / 400).toBeLessThan(0.07); // the raw steps average about 0.5
  });

  it("swings straight over the top without spinning, square all the way", () => {
    const p = phone();
    for (let alt = 60; alt <= 120; alt += 1) {
      const m = held(30, alt);
      p.send(absolute(m), ABS);
      expect(apart(p.last().view.right, col(m, 0))).toBeLessThan(0.01);
      expect(apart(p.last().view.forward, col(m, 2, -1))).toBeLessThan(4);
      expectSquare(p.last());
    }
  });

  it("stays square through a thousand random moves", () => {
    const p = phone();
    let [az, alt, roll] = [0, 0, 0];
    for (let i = 0; i < 1000; i++) {
      az += random(-5, 5); alt += random(-5, 5); roll += random(-5, 5);
      p.send(absolute(held(az, alt, roll)), ABS);
    }
    expectSquare(p.last());
  });
});

describe("trust before any line-up", () => {
  it("Android gives no error, so it is unsure until lined up: it may be 40 degrees out", () => {
    const p = phone();
    for (let i = 0; i < 80; i++) p.send(absolute(held(156, 54), 40), ABS);
    expect(p.last()).toMatchObject({ trust: "unsure", accuracyDeg: null });
    expect(p.tracker.lineUp(at(156, 54))).toBe("ok");
    p.send(absolute(held(156, 54), 40), ABS);
    expect(p.last().trust).toBe("lined-up");
    p.tracker.clearLineUp();
    p.both(held(156, 54), 40);
    expect(p.last().trust).toBe("unsure");
  });

  it.each([[10, "compass"], [20, "compass"], [21, "unsure"], [null, "unsure"]] as const)(
    "iPhone compass good to %s is %s", (accuracy, trust) => {
      const p = phone();
      p.send(iphone(held(10, -40), { accuracy }));
      expect(p.last()).toMatchObject({ trust, accuracyDeg: accuracy });
    });

  it("an iPhone's north, not heard for ten minutes, is unsure until it is lowered", () => {
    const p = phone();
    p.send(iphone(held(10, -40)));
    for (let i = 0; i < 1210; i++) p.send(iphone(held(10, 40)), REL, 500);
    expect(p.last().trust).toBe("unsure");
    p.send(iphone(held(10, -40)));
    expect(p.last().trust).toBe("compass");
  });
});

describe("iPhone", () => {
  it("carries north on the gyro when raised, whatever the compass then says", () => {
    const p = phone();
    for (let alt = -50; alt <= 60; alt++) p.send(iphone(held(90, alt), { error: alt > -14 ? 180 : 0 }));
    for (let i = 0; i < 100; i++) p.send(iphone(held(90, 60), { error: 180 }));
    expectVec(p.last().view.forward, dir(90, 60), 0.01);
  });

  it("begun already raised, says nothing until lowered", () => {
    const p = phone();
    p.send(iphone(held(90, 30)));
    expect(p.readings).toHaveLength(0);
    expect(p.tracker.lineUp(at(90, 30))).toBe("no-reading");
    for (const m of sweep([90, 30, 0], [90, -40, 0])) p.send(iphone(m));
    for (let i = 0; i < 80; i++) p.send(iphone(held(90, -40)));
    expect(p.states).toEqual(["starting", "running"]);
    expectVec(p.last().view.forward, dir(90, -40), 0.01);
  });

  it("after a line-up the compass has no say, however it is held", () => {
    const p = phone();
    for (let i = 0; i < 60; i++) p.send(iphone(held(100, -40), { error: 18 }));
    for (let alt = -40; alt <= 30; alt++) p.send(iphone(held(100, alt), { error: 18 }));
    for (let i = 0; i < 60; i++) p.send(iphone(held(100, 30), { error: 18 }));
    expect(apart(p.last().view.forward, dir(100, 30))).toBeGreaterThan(14);
    expect(p.tracker.lineUp(at(100, 30))).toBe("ok");
    p.send(iphone(held(100, 30)));
    expect(p.last()).toMatchObject({ trust: "lined-up", accuracyDeg: null });
    expectVec(p.last().view.forward, dir(100, 30), 0.01);
    for (const m of sweep([100, 30, 0], [100, -40, 0])) p.send(iphone(m));
    for (let i = 0; i < 600; i++) p.send(iphone(held(100, -40), { error: random(-90, 90), accuracy: 50 }));
    expect(p.last().trust).toBe("lined-up");
    expectVec(p.last().view.forward, dir(100, -40), 0.01);
  });
});

describe("lineUp", () => {
  const settle = (p: ReturnType<typeof phone>, m: M3, error = 0) => { for (let i = 0; i < 80; i++) p.both(m, error); };

  it("puts the light in the middle at any height, roll and compass error, and it stays right all round", () => {
    for (let i = 0; i < 60; i++) {
      const p = phone();
      const [az, alt, roll, error] = [random(0, 360), random(-5, 79), random(-180, 180), random(-40, 40)];
      settle(p, held(az, alt, roll), error);
      expect(p.tracker.lineUp(at(az, alt)), `${alt} ${error}`).toBe("ok");
      p.both(held(az, alt, roll), error);
      expectVec(p.last().view.forward, dir(az, alt), 0.01);
      const m = held(az + 137, 88 - alt, roll + 50);
      for (const step of sweep([az, alt, roll], [az + 137, 88 - alt, roll + 50])) p.both(step, error);
      settle(p, m, error);
      expectVec(p.last().view.forward, dir(az + 137, 88 - alt), 0.01);
      expectVec(p.last().view.up, col(m, 1), 0.01);
      expect(p.last().trust).toBe("lined-up");
    }
  });

  it("does not jump as Android changes streams, even in mid-turn", () => {
    for (const speed of [0, 5, 30]) {
      const p = phone();
      for (let i = 0; i < 100; i++) p.both(held(200 + i * speed * 0.016, 35), 25);
      const before = p.last().view;
      const truth = at(200 + 99 * speed * 0.016, 35);
      // The picture is already right apart from yaw: take out exactly what is being shown.
      expect(p.tracker.lineUp(truth)).toBe("ok");
      let was: Vec3 | undefined;
      for (let i = 100; i < 200; i++) {
        p.both(held(200 + i * speed * 0.016, 35), 25);
        const f = p.last().view.forward;
        expect(apart(f, dir(200 + i * speed * 0.016, 35))).toBeLessThan(speed * 0.1 + 0.01);
        if (was) expect(apart(was, f)).toBeLessThan(speed * 0.016 * 1.5 + 0.01);
        was = f;
      }
      expect(before.up[2]).toBeCloseTo(p.last().view.up[2], 3);
    }
  });

  it("then ignores Android's compass entirely, and gives one reading per gyro event", () => {
    const p = phone();
    settle(p, held(50, 30));
    p.tracker.lineUp(at(50, 30));
    const n = p.readings.length;
    for (let i = 0; i < 500; i++) p.both(held(50, 30), 15 * Math.sin(i / 40));
    expect(p.readings).toHaveLength(n + 500);
    for (const r of p.readings.slice(n)) expectVec(r.view.forward, dir(50, 30), 0.01);
  });

  it("with only a compass stream, holds a fixed offset for a shorter time", () => {
    const p = phone();
    for (let i = 0; i < 40; i++) p.send(absolute(held(50, 30), 20), ABS);
    expect(p.tracker.lineUp(at(50, 30))).toBe("ok");
    for (const m of sweep([50, 30, 0], [120, 10, 0])) p.send(absolute(m, 20), ABS);
    for (let i = 0; i < 80; i++) p.send(absolute(held(120, 10), 20), ABS);
    expectVec(p.last().view.forward, dir(120, 10), 0.01);
    expect(p.last().trust).toBe("lined-up");
    for (let i = 0; i < 365; i++) p.send(absolute(held(120, 10), 20), ABS, 500);
    expect(p.last().trust).toBe("unsure");
    expectVec(p.last().view.forward, dir(120, 10), 0.01);
  });

  it("takes out a small tilt error, which travels with the phone", () => {
    for (const [tilt, left] of [[3, 0], [-4, 0], [9, 4], [-9, 4]] as const) {
      const p = phone();
      settle(p, held(80, 40));
      expect(p.tracker.lineUp(at(80, 40 + tilt))).toBe("ok");
      p.both(held(80, 40));
      expectVec(p.last().view.forward, dir(80, 40 + tilt - Math.sign(tilt) * left), 0.01);
      expectSquare(p.last());
      for (const m of sweep([80, 40, 0], [260, 20, 0])) p.both(m);
      settle(p, held(260, 20));
      expectVec(p.last().view.forward, dir(260, 20 + tilt - Math.sign(tilt) * left), 0.01);
    }
  });

  it("does not pile one correction on another", () => {
    const p = phone();
    settle(p, held(80, 40));
    for (let i = 0; i < 5; i++) {
      expect(p.tracker.lineUp(at(90, 44))).toBe("ok");
      p.both(held(80, 40));
      expectVec(p.last().view.forward, dir(90, 44), 0.01);
    }
  });

  it("refuses overhead at either end, forced or not, and changes nothing", () => {
    for (const [phoneAlt, truthAlt] of [[50, 81], [82, 78], [89.9, 89.9], [98, 75]] as const) {
      const p = phone();
      settle(p, held(80, phoneAlt), 10);
      const before = p.last();
      expect(p.tracker.lineUp(at(80, truthAlt))).toBe("too-high");
      expect(p.tracker.lineUp(at(80, truthAlt), true)).toBe("too-high");
      p.both(held(80, phoneAlt), 10);
      expectVec(p.last().view.forward, before.view.forward, 0.01);
      expect(p.last().trust).toBe("unsure");
    }
  });

  it("refuses the wrong light until forced", () => {
    for (const truth of [at(300, 40), at(20 + 61, 40), at(20 - 61, 40), at(300, 25)]) {
      const p = phone();
      settle(p, held(20, 40));
      expect(p.tracker.lineUp(truth)).toBe("too-far");
      p.both(held(20, 40));
      expect(p.last().trust).toBe("unsure");
      expectVec(p.last().view.forward, dir(20, 40), 0.01);
      expect(p.tracker.lineUp(truth, true)).toBe("ok");
      p.both(held(20, 40));
      expect(p.last().trust).toBe("lined-up");
      const f = p.last().view.forward;
      expect(((Math.atan2(f[0], f[1]) / D - truth.azimuthDeg + 540) % 360 + 360) % 360).toBeCloseTo(180, 2);
    }
    const p = phone();
    settle(p, held(20, 40));
    expect(p.tracker.lineUp(at(79, 40))).toBe("ok");
  });

  it("refuses a light at the wrong height however sure the viewer is", () => {
    for (const [phoneAlt, truthAlt] of [[10, 54], [40, 65], [40, 15], [-90, 30]] as const) for (const az of [20, 300]) {
      const p = phone();
      settle(p, held(20, phoneAlt));
      for (const force of [false, true]) expect(p.tracker.lineUp(at(az, truthAlt), force), `${phoneAlt} ${truthAlt}`).toBe("wrong-height");
      p.both(held(20, phoneAlt));
      expect(p.last().trust).toBe("unsure");
      if (phoneAlt > 0) expectVec(p.last().view.forward, dir(20, phoneAlt), 0.01);
    }
  });

  it("has no reading before one, after silence, after stop, or for nonsense", () => {
    const p = phone();
    expect(p.tracker.lineUp(at(0, 30))).toBe("no-reading");
    settle(p, held(0, 30));
    expect(p.tracker.lineUp(at(NaN, 30))).toBe("no-reading");
    vi.advanceTimersByTime(3100);
    expect(p.states).toEqual(["starting", "running", "silent"]);
    expect(p.tracker.lineUp(at(0, 30))).toBe("no-reading");
    p.both(held(0, 30));
    expect(p.tracker.lineUp(at(0, 30))).toBe("ok");
    p.tracker.stop();
    expect(p.tracker.lineUp(at(0, 30))).toBe("no-reading");
  });

  it("clearLineUp gives the compass back", () => {
    const p = phone();
    settle(p, held(50, 30), 20);
    p.tracker.lineUp(at(50, 30));
    settle(p, held(50, 30), 20);
    p.tracker.clearLineUp();
    p.both(held(50, 30), 20);
    expect(p.last().trust).toBe("unsure");
    expectVec(p.last().view.forward, dir(70, 30), 0.01);
  });
});

describe("losing a line-up is never silent", () => {
  const lined = (error = 20) => {
    const p = phone();
    for (let i = 0; i < 80; i++) p.both(held(50, 30), error);
    expect(p.tracker.lineUp(at(50, 30))).toBe("ok");
    p.both(held(50, 30), error);
    expect(p.last().trust).toBe("lined-up");
    return p;
  };

  it("after ten minutes it is unsure, but the sky does not move; lining up again restores it", () => {
    const p = lined();
    for (let i = 0; i < 1190; i++) p.send(relative(held(50, 30)), REL, 500);
    expect(p.last().trust).toBe("lined-up");
    for (let i = 0; i < 20; i++) p.send(relative(held(50, 30)), REL, 500);
    expect(p.last().trust).toBe("unsure");
    expectVec(p.last().view.forward, dir(50, 30), 0.01);
    expect(p.tracker.lineUp(at(50, 30))).toBe("ok");
    p.both(held(50, 30), 20);
    expect(p.last().trust).toBe("lined-up");
  });

  it("a gap, a new zero without one, and a hidden page each hand Android back to its compass", () => {
    const breaks: ((p: ReturnType<typeof phone>) => void)[] = [
      (p) => p.send(relative(held(50, 30)), REL, 1500),
      (p) => p.both(held(50, 30), 20, 260),
      (p) => { p.hide(true); p.hide(false); },
    ];
    for (const breakIt of breaks) {
      const p = lined();
      breakIt(p);
      p.both(held(50, 30), 20);
      expect(p.last().trust).toBe("unsure");
      expectVec(p.last().view.forward, dir(70, 30), 0.01);
    }
  });

  it("the gyro stream alone dying hands over within about a second", () => {
    const p = lined();
    for (let i = 0; i < 70; i++) p.send(absolute(held(50, 30), 20), ABS);
    expect(p.last().trust).toBe("unsure");
    expectVec(p.last().view.forward, dir(70, 30), 0.01);
  });

  it("a quick real turn is not mistaken for a new zero", () => {
    const p = lined();
    // Up to over 600 degrees a second within a tenth of a second, and back to rest.
    let az = 50;
    for (const step of [1, 3, 5, 7, 9, 10, 10, 10, 10, 10, 9, 6, 3, 1, 0, 0]) p.both(held(az += step, 30), 20);
    expect(p.last().trust).toBe("lined-up");
    // And with events late, lost or told twice.
    for (const [step, ms] of [[2, 8], [4, 8], [0, 8], [10, 8], [6, 3], [18, 24], [6, 8], [3, 8], [0, 8]] as const) {
      const m = held(az += step, 30);
      p.send(relative(m), REL, ms);
      p.send(absolute(m, 20), ABS, 8);
    }
    expect(p.last().trust).toBe("lined-up");
  });

  it.each([16, 33])("a new zero with no pause is noticed from ten degrees up, at one event in %i ms", (ms) => {
    for (const jump of [10, -10, 19, 25, 90]) {
      const p = lined();
      for (let i = 0; i < 20; i++) { p.send(relative(held(50, 30)), REL, ms / 2); p.send(absolute(held(50, 30), 20), ABS, ms / 2); }
      expect(p.last().trust).toBe("lined-up");
      for (let i = 0; i < 3; i++) { p.send(relative(held(50, 30), 140 + jump), REL, ms / 2); p.send(absolute(held(50, 30), 20), ABS, ms / 2); }
      expect(p.last().trust, `Android ${jump}`).toBe("unsure");

      const q = phone();
      for (let alt = -40; alt <= 30; alt += 2) q.send(iphone(held(50, alt)), REL, ms);
      for (let i = 0; i < 40; i++) q.send(iphone(held(50, 30)), REL, ms);
      expect(q.tracker.lineUp(at(50, 30))).toBe("ok");
      q.send(iphone(held(50, 30)), REL, ms);
      q.send(iphone(held(50, 30), { zero: 77 + jump }), REL, ms);
      expect(q.states[q.states.length - 1], `iPhone ${jump}`).toBe("silent");
    }
  });

  it("a raised iPhone that loses its zero says so at once, and waits to be lowered", () => {
    const breaks: ((p: ReturnType<typeof phone>) => void)[] = [
      (p) => p.send(iphone(held(50, 30), { zero: 200 }), REL, 1500),
      (p) => p.send(iphone(held(50, 30), { zero: 200 })),
      (p) => { p.hide(true); p.hide(false); p.send(iphone(held(50, 30), { zero: 200 })); },
    ];
    for (const breakIt of breaks) {
      const p = phone();
      p.send(iphone(held(50, -40)));
      p.send(iphone(held(50, -40)));
      for (let alt = -40; alt <= 30; alt += 2) p.send(iphone(held(50, alt)));
      expect(p.tracker.lineUp(at(50, 30))).toBe("ok");
      p.send(iphone(held(50, 30)));
      expect(p.last().trust).toBe("lined-up");
      const n = p.readings.length;
      breakIt(p);
      expect(p.readings).toHaveLength(n);
      expect(p.states).toEqual(["starting", "running", "silent"]);
      expect(p.tracker.lineUp(at(50, 30))).toBe("no-reading");
      p.send(iphone(held(50, -40), { zero: 200 }), REL, 500);
      expect(p.states).toEqual(["starting", "running", "silent", "running"]);
      expect(p.last().trust).toBe("compass");
      expectVec(p.last().view.forward, dir(50, -40), 0.5);
    }
  });
});

describe("starting and stopping", () => {
  it("a refusal is denied and leaves nothing listening for the sensors", async () => {
    const p = phone({ ask: async () => "denied" });
    await vi.advanceTimersByTimeAsync(5000);
    expect(p.states).toEqual(["starting", "denied"]);
    p.send(absolute(held(0, 0)), ABS);
    expect(p.readings).toHaveLength(0);
    p.tracker.stop();
    expect(p.listeners()).toBe(0);
  });

  it("stopping while the question is open cancels its answer", async () => {
    let answer!: (s: string) => void;
    const p = phone({ ask: () => new Promise((resolve) => { answer = resolve; }) });
    p.tracker.stop();
    answer("granted");
    await vi.advanceTimersByTimeAsync(5000);
    expect(p.states).toEqual(["starting"]);
    expect(p.listeners()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stop removes everything, and may be called twice", () => {
    const p = phone();
    p.both(held(0, 0));
    p.tracker.stop();
    p.tracker.stop();
    expect(p.listeners()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    p.both(held(0, 0));
    expect(p.readings).toHaveLength(1);
  });

  it("a gyro with no compass anywhere is unsupported, never a guess", () => {
    const p = phone();
    for (let i = 0; i < 5; i++) p.send(relative(held(0, 30)));
    vi.advanceTimersByTime(3100);
    expect(p.readings).toHaveLength(0);
    expect(p.states).toEqual(["starting", "unsupported"]);
  });

  it("ignores a plain event that calls itself absolute beside the real one", () => {
    const p = phone();
    for (let i = 0; i < 20; i++) {
      p.send(absolute(held(90, 10)), ABS);
      p.send(absolute(held(90, 10), 100), REL);
    }
    expect(p.readings).toHaveLength(20);
    expectVec(p.last().view.forward, dir(90, 10), 0.01);
  });
});
