import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guide, headingFrom, startFinder, type OrientationReading } from "./pointing";
import type { FinderState, Heading } from "./tonight-contract";

const off = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);
const android = (alpha: number, beta: number, gamma: number): OrientationReading =>
  ({ alpha, beta, gamma, absolute: true });

function expectAim(h: { azimuthDeg: number; altitudeDeg: number } | null | undefined, az: number, alt: number, within = 1e-6) {
  expect(h).toBeTruthy();
  expect(h!.azimuthDeg).toBeGreaterThanOrEqual(0);
  expect(h!.azimuthDeg).toBeLessThan(360);
  expect(off(h!.azimuthDeg, az)).toBeLessThanOrEqual(within);
  expect(Math.abs(h!.altitudeDeg - alt)).toBeLessThanOrEqual(within);
}

/* Angles worked by hand from the W3C axes (x right edge, y top edge, z out of
 * the screen), each line a posture a reader can copy with a phone. */
describe("headingFrom: where the back camera points", () => {
  it.each([
    ["north", 0, 0], ["west", 90, 270], ["south", 180, 180], ["east", 270, 90],
  ])("upright in portrait facing %s", (_name, alpha, az) => {
    expectAim(headingFrom(android(alpha, 90, 0), 0), az, 0);
  });

  it.each([
    ["tilted 45 down", 45, -45], ["tilted 45 up", 135, 45], ["80 up", 170, 80],
  ])("%s keeps the bearing it was turned to", (_name, beta, alt) => {
    expectAim(headingFrom(android(270, beta, 0), 0), 90, alt);
  });

  it("gives one answer for the two spellings of one posture past vertical", () => {
    // (a, b, g) and (a + 180, 180 - b, g - 180) are the same rotation.
    const one = headingFrom(android(200, 100, 5), 0)!;
    const two = headingFrom(android(20, 80, -175), 0)!;
    expectAim(two, one.azimuthDeg, one.altitudeDeg);
  });

  it("is steady at vertical, where alpha and gamma trade freely", () => {
    for (const gamma of [-60, -20, 0, 35, 80]) {
      expectAim(headingFrom(android(270 - gamma, 90, gamma), 0), 90, 0);
    }
  });

  it("reads both landscapes, level and raised", () => {
    // Top edge to the west, right edge up; then top edge to the east, right edge down.
    expectAim(headingFrom(android(90, 0, -90), 90), 0, 0);
    expectAim(headingFrom(android(270, 0, 90), 270), 0, 0);
    // The first of those with the camera lifted 30 degrees: screen past vertical.
    expectAim(headingFrom(android(270, 180, 60), 90), 0, 30);
  });

  it("lying flat, takes the bearing of the edge the viewer sees as the top", () => {
    expectAim(headingFrom(android(270, 0, 0), 0), 90, -90);
    expectAim(headingFrom(android(0, 0, 0), 90), 90, -90);
    expectAim(headingFrom(android(0, 0, 0), 270), 270, -90);
    // Held overhead, screen down: the bearing it was raised along.
    expectAim(headingFrom(android(270, 180, 0), 0), 90, 90);
  });

  it("calls north magnetic and gives no accuracy the platform did not", () => {
    expect(headingFrom(android(0, 90, 0), 0)).toMatchObject({ trueNorth: false, accuracyDeg: null });
  });

  it("never treats a relative or missing angle as a compass", () => {
    expect(headingFrom({ alpha: 10, beta: 45, gamma: 0, absolute: false }, 0)).toBeNull();
    expect(headingFrom({ alpha: 10, beta: 45, gamma: 0 }, 0)).toBeNull();
    expect(headingFrom({ alpha: null, beta: null, gamma: null, absolute: true }, 0)).toBeNull();
    expect(headingFrom({ alpha: NaN, beta: 45, gamma: 0, absolute: true }, 0)).toBeNull();
  });
});

describe("headingFrom: iPhone, whose alpha has an arbitrary zero", () => {
  it("takes the yaw from the compass, whatever alpha says", () => {
    for (const alpha of [0, 77, 301]) {
      const h = headingFrom({ alpha, beta: 45, gamma: 0, webkitCompassHeading: 90, webkitCompassAccuracy: 12 }, 0);
      expectAim(h, 90, -45);
      expect(h).toMatchObject({ accuracyDeg: 12, trueNorth: false });
    }
  });

  it("knows the compass names the top edge, not the camera, when held sideways", () => {
    // Top edge west, right edge up, screen leaning back 30: the camera looks north, down 30.
    // Right = (0, .5, .87), top = (-1, 0, 0), camera = (0, .87, -.5).
    const h = headingFrom({ alpha: 90 + 40, beta: 0, gamma: -60, webkitCompassHeading: 270, webkitCompassAccuracy: 5 }, 90);
    expectAim(h, 0, -30);
  });

  it("refuses a compass that is invalid, or that a raised phone has made ambiguous", () => {
    expect(headingFrom({ alpha: 5, beta: 45, gamma: 0, webkitCompassHeading: 0, webkitCompassAccuracy: -1 }, 0)).toBeNull();
    for (const beta of [85, 90, 135]) {
      expect(headingFrom({ alpha: 5, beta, gamma: 0, webkitCompassHeading: 90, webkitCompassAccuracy: 5 }, 0)).toBeNull();
    }
  });
});

describe("guide", () => {
  const at = (azimuthDeg: number, altitudeDeg: number) => ({ azimuthDeg, altitudeDeg });

  it("turns the short way across north", () => {
    expect(guide(at(350, 30), at(10, 30)).turnDeg).toBe(20);
    expect(guide(at(10, 30), at(350, 30)).turnDeg).toBe(-20);
    expect(guide(at(0, 30), at(180, 30)).turnDeg).toBe(180);
    expect(guide(at(180, 30), at(0, 30)).turnDeg).toBe(180);
  });

  it("gives one plain instruction, the larger movement first", () => {
    expect(guide(at(0, 20), at(90, 40)).words).toBe("Turn right");
    expect(guide(at(90, 20), at(0, 40)).words).toBe("Turn left");
    expect(guide(at(0, 20), at(25, 20)).words).toBe("A little to the right");
    expect(guide(at(0, 20), at(5, 40)).words).toBe("A little higher");
    expect(guide(at(0, -45), at(5, 40))).toMatchObject({ words: "Raise the phone", raiseDeg: 85 });
    expect(guide(at(0, 40), at(5, 20)).words).toBe("A little lower");
    expect(guide(at(0, 80), at(5, 20)).words).toBe("Lower the phone");
  });

  it("measures near on the sky, so bearing matters less near overhead", () => {
    expect(guide(at(0, 10), at(14, 10))).toMatchObject({ near: true, words: "Look here" });
    expect(guide(at(0, 10), at(17, 10)).near).toBe(false);
    expect(guide(at(0, 80), at(60, 80)).near).toBe(true);
    expect(guide(at(0, 89), at(180, 89)).near).toBe(true);
  });
});

/** Enough of a Window for the finder, counting its listeners. */
function phone(options: { ask?: (absolute?: boolean) => Promise<string>; sensor?: boolean } = {}) {
  const listeners = new Map<string, Set<(e: Event) => void>>();
  const doc = { hidden: false };
  const win = {
    ...(options.sensor === false ? {} : { DeviceOrientationEvent: options.ask ? { requestPermission: options.ask } : {} }),
    document: doc,
    screen: { orientation: { angle: 0 } },
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms),
    clearTimeout: (t: ReturnType<typeof setTimeout>) => clearTimeout(t),
    addEventListener: (type: string, f: (e: Event) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(f);
    },
    removeEventListener: (type: string, f: (e: Event) => void) => { listeners.get(type)?.delete(f); },
  };
  let now = 1000;
  return {
    win: win as unknown as Window,
    doc,
    count: () => [...listeners.values()].reduce((n, set) => n + set.size, 0),
    send(e: OrientationReading, type = "deviceorientation", ms = 16) {
      now += ms;
      for (const f of [...(listeners.get(type) ?? [])]) f({ ...e, type, timeStamp: now } as unknown as Event);
    },
  };
}

function begin(p: ReturnType<typeof phone>) {
  const states: FinderState[] = [];
  const headings: Heading[] = [];
  const stop = startFinder(p.win, (h) => headings.push(h), (s) => states.push(s));
  return { states, headings, stop, latest: () => headings[headings.length - 1] };
}

const ABS = "deviceorientationabsolute";

describe("startFinder", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("asks inside the tap, and listens only once allowed", async () => {
    const ask = vi.fn(async () => "granted");
    const p = phone({ ask });
    const f = begin(p);
    expect(ask).toHaveBeenCalledExactlyOnceWith(true);
    expect(p.count()).toBe(0);
    expect(f.states).toEqual(["starting"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(p.count()).toBe(2);
    p.send(android(270, 100, 0), ABS);
    expect(f.states).toEqual(["starting", "running"]);
    expectAim(f.latest(), 90, 10);
  });

  it("says denied on a refusal, answered or thrown", async () => {
    const refusal = Object.assign(new Error(), { name: "NotAllowedError" });
    for (const ask of [
      async () => "denied",
      async () => { throw refusal; },
      () => { throw refusal; },
    ]) {
      const p = phone({ ask });
      const f = begin(p);
      await vi.advanceTimersByTimeAsync(5000);
      expect(f.states).toEqual(["starting", "denied"]);
      expect(p.count()).toBe(0);
    }
  });

  it("stopping while the question is open cancels its answer", async () => {
    let answer!: (s: string) => void;
    const p = phone({ ask: () => new Promise((resolve) => { answer = resolve; }) });
    const f = begin(p);
    f.stop();
    answer("granted");
    await vi.advanceTimersByTimeAsync(5000);
    expect(p.count()).toBe(0);
    expect(f.states).toEqual(["starting"]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stop removes everything, and may be called twice", () => {
    const p = phone();
    const f = begin(p);
    p.send(android(0, 90, 0), ABS);
    expect(p.count()).toBe(2);
    f.stop();
    f.stop();
    expect(p.count()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(f.headings).toHaveLength(1);
  });

  it("without the sensor at all is unsupported at once", () => {
    expect(begin(phone({ sensor: false })).states).toEqual(["starting", "unsupported"]);
  });

  it("goes silent after three seconds of nothing, and recovers on a late reading", () => {
    const p = phone();
    const f = begin(p);
    vi.advanceTimersByTime(2900);
    expect(f.states).toEqual(["starting"]);
    vi.advanceTimersByTime(200);
    expect(f.states).toEqual(["starting", "silent"]);
    p.send(android(0, 90, 0), ABS);
    expect(f.states).toEqual(["starting", "silent", "running"]);
    vi.advanceTimersByTime(3100);
    expect(f.states[3]).toBe("silent");
  });

  it("does not call a hidden page's quiet a fault", () => {
    const p = phone();
    const f = begin(p);
    p.doc.hidden = true;
    vi.advanceTimersByTime(20000);
    expect(f.states).toEqual(["starting"]);
    p.doc.hidden = false;
    vi.advanceTimersByTime(3100);
    expect(f.states).toEqual(["starting", "silent"]);
  });

  it("calls a relative-only or empty sensor unsupported, never a heading", () => {
    for (const e of [
      { alpha: 10, beta: 45, gamma: 0, absolute: false },
      { alpha: null, beta: null, gamma: null, absolute: true },
    ]) {
      const p = phone();
      const f = begin(p);
      p.send(e);
      vi.advanceTimersByTime(3100);
      expect(f.headings).toEqual([]);
      expect(f.states).toEqual(["starting", "unsupported"]);
    }
  });

  it("on Android ignores the relative stream beside the absolute one", () => {
    const p = phone();
    const f = begin(p);
    for (let i = 0; i < 20; i++) {
      p.send({ alpha: 45, beta: 90, gamma: 0, absolute: false });
      p.send(android(270, 90, 0), ABS);
      // A plain event may call itself absolute too; its zero need not match.
      p.send(android(100, 90, 0));
    }
    expect(f.headings).toHaveLength(20);
    expectAim(f.latest(), 90, 0);
  });

  it("smooths a tremble across north without swinging through south", () => {
    const p = phone();
    const f = begin(p);
    for (let i = 0; i < 200; i++) p.send(android(i % 2 ? 2 : 358, 90, 0), ABS);
    for (const h of f.headings) expect(off(h.azimuthDeg, 0)).toBeLessThanOrEqual(2 + 1e-6);
    const [a, b] = f.headings.slice(-2);
    expect(off(a!.azimuthDeg, b!.azimuthDeg)).toBeLessThan(0.6);
  });

  it("keeps up with a real sweep and settles at once", () => {
    const p = phone();
    const f = begin(p);
    // 90 degrees a second through north, 60 readings a second.
    for (let i = 0; i <= 60; i++) {
      const az = 315 + i * 1.5;
      p.send(android((720 - az) % 360, 90, 0), ABS);
      expect(off(f.latest()!.azimuthDeg, az)).toBeLessThan(12);
    }
    for (let i = 0; i < 30; i++) p.send(android(315, 90, 0), ABS);
    expect(off(f.latest()!.azimuthDeg, 45)).toBeLessThan(1);
  });

  // The documented top edge, and the camera that some field reports describe.
  it.each([["top edge", true], ["camera", false]])(
    "carries an iPhone's north past vertical if its compass follows the %s", (_name, topEdge) => {
      const p = phone();
      const f = begin(p);
      const ZERO = 123; // alpha's arbitrary start; truly facing east, alpha 270
      const hold = (beta: number) => p.send({
        alpha: (270 + ZERO) % 360, beta, gamma: 0,
        webkitCompassHeading: topEdge && beta > 90 ? 270 : 90, webkitCompassAccuracy: 10,
      });
      for (let beta = 40; beta <= 150; beta++) hold(beta);
      for (let i = 0; i < 120; i++) hold(150);
      expectAim(f.latest(), 90, 60, 0.01);
      expect(f.latest()!.accuracyDeg).toBe(10);
      for (let beta = 150; beta >= 40; beta--) hold(beta);
      expect(f.states).toEqual(["starting", "running"]);
      for (const h of f.headings) expect(off(h.azimuthDeg, 90)).toBeLessThan(0.01);
    });

  it("averages an iPhone compass that wavers across north", () => {
    const p = phone();
    const f = begin(p);
    for (let i = 0; i < 300; i++) {
      p.send({ alpha: 50, beta: 45, gamma: 0, webkitCompassHeading: i % 2 ? 350 : 10, webkitCompassAccuracy: 10 });
    }
    expect(off(f.latest()!.azimuthDeg, 0)).toBeLessThan(0.5);
  });

  it("an iPhone started already raised says nothing until it is lowered", () => {
    const p = phone();
    const f = begin(p);
    p.send({ alpha: 5, beta: 120, gamma: 0, webkitCompassHeading: 90, webkitCompassAccuracy: 5 });
    vi.advanceTimersByTime(3100);
    expect(f.headings).toEqual([]);
    expect(f.states).toEqual(["starting", "silent"]);
    p.send({ alpha: 5, beta: 45, gamma: 0, webkitCompassHeading: 90, webkitCompassAccuracy: 5 });
    expectAim(f.latest(), 90, -45);
  });

  it("forgets an iPhone's north when the sensors have been away", () => {
    const p = phone();
    const f = begin(p);
    p.send({ alpha: 5, beta: 45, gamma: 0, webkitCompassHeading: 90, webkitCompassAccuracy: 5 });
    p.send({ alpha: 200, beta: 120, gamma: 0, webkitCompassHeading: 90, webkitCompassAccuracy: 5 }, undefined, 5000);
    expect(f.headings).toHaveLength(1);
  });

  it("may be stopped from inside a callback", () => {
    const p = phone();
    const seen: Heading[] = [];
    const stop: () => void = startFinder(p.win, (h) => { seen.push(h); stop(); }, () => {});
    p.send(android(0, 90, 0), ABS);
    p.send(android(0, 90, 0), ABS);
    expect(seen).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
