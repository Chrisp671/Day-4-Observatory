/**
 * Public invariants of the Scene's core half: the light follows the sun,
 * the band's hours are ordered, the sun stands where the clock says, and
 * nothing throws in the polar night.
 */
import { describe, expect, it } from "vitest";
import { frame } from "../engine/frame";
import { FACE, localHoursOfDay } from "../ui/clockface";
import {
  sceneBand,
  sceneEarth,
  sceneLight,
  sceneMarks,
  sceneMoon,
  sceneSun,
  type CoreInput,
} from "./scene-core";

const NYC = { lat: 40.0, lon: -74.0 };
const HOUR = 3600000;

/** A CoreInput for one displayed instant, live unless `now` is given. */
function at(displayed: number, station = NYC, now = displayed): CoreInput {
  return {
    frame: frame(displayed, station.lat, station.lon),
    request: { displayedUnixMillis: displayed, nowUnixMillis: now, station, lit: null, chart: null },
  };
}

// Instants are fixed in UTC so the tests mean the same thing on any machine:
// 17:00Z is solar noon at 74°W on 21 Jun 2026; 05:00Z is the small hours.
const NOON = Date.UTC(2026, 5, 21, 17, 0, 0);
const MIDNIGHT = Date.UTC(2026, 5, 21, 5, 0, 0);

describe("sceneLight", () => {
  it("has no ground at night and full ground at noon", () => {
    expect(sceneLight(at(MIDNIGHT)).ground).toBe(0);
    expect(sceneLight(at(NOON)).ground).toBe(1);
  });

  it("keys the light so it changes across the day but not across a minute at noon", () => {
    expect(sceneLight(at(MIDNIGHT)).key).not.toBe(sceneLight(at(NOON)).key);
    expect(sceneLight(at(NOON)).key).toBe(sceneLight(at(NOON + 60000)).key);
  });

  it("keeps every scalar in 0..1 and every colour a hex string", () => {
    for (const t of [MIDNIGHT, NOON, NOON + 7 * HOUR]) {
      const l = sceneLight(at(t));
      for (const v of [l.stars, l.horizonGlow, l.ground, l.axis, l.night]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      for (const c of [l.field, l.deep, l.sunColor]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe("the hand-over from sun to moon (DEC-073)", () => {
  it("is one number everywhere, and it follows the real solar altitude", () => {
    for (let k = 0; k < 24; k++) {
      const i = at(NOON + k * HOUR);
      const { night } = sceneLight(i);
      expect(sceneMoon(i).night).toBe(night);
      expect(sceneMarks(i).night).toBe(night);
      expect(sceneSun(i).day).toBeCloseTo(1 - night, 12);
      if (i.frame.sun.altitudeDeg >= 0) expect(night).toBe(0);
      if (i.frame.sun.altitudeDeg <= -12) expect(night).toBe(1);
    }
  });
});

describe("sceneBand", () => {
  it("spans a long summer day between sunrise and sunset", () => {
    // Dial hours are in the viewer's zone, so "rise before set" is not an
    // invariant; the daylight span (set minus rise, round the dial) is.
    const b = sceneBand(at(NOON));
    expect(b.riseHours).not.toBeNull();
    expect(b.setHours).not.toBeNull();
    const span = (((b.setHours as number) - (b.riseHours as number)) % 24 + 24) % 24;
    expect(span).toBeGreaterThan(13);
    expect(span).toBeLessThan(16);
  });

  it("marks solar noon at the sixth hour", () => {
    const b = sceneBand(at(NOON));
    expect(b.passion).not.toBeNull();
    expect(b.noonHours).toBe(b.passion?.fromHours);
    expect(b.passion?.fromHours as number).toBeLessThan(b.passion?.toHours as number);
  });
});

describe("sceneSun / sceneEarth", () => {
  it("stands the sun at the displayed instant's civil hour", () => {
    for (const t of [MIDNIGHT, NOON, NOON + 5 * HOUR]) {
      const s = sceneSun(at(t));
      expect(s.hours).toBeGreaterThanOrEqual(0);
      expect(s.hours).toBeLessThan(24);
      expect(s.hours).toBe(localHoursOfDay(t));
      expect(sceneEarth(at(t)).sunHours).toBe(s.hours);
    }
  });

  it("colours the sun from the same palette as the light", () => {
    expect(sceneSun(at(NOON)).color).toBe(sceneLight(at(NOON)).sunColor);
  });
});

describe("sceneMoon", () => {
  it("rides the fixed orbit and keeps its hours on the dial", () => {
    const m = sceneMoon(at(NOON));
    expect(m.orbit).toBe(FACE.moonOrbit);
    expect(m.hours).toBeGreaterThanOrEqual(0);
    expect(m.hours).toBeLessThan(24);
    expect(m.phaseAngleDeg).toBeGreaterThanOrEqual(0);
    expect(m.phaseAngleDeg).toBeLessThan(360);
  });

  it("gives an up-arc with both ends, or none at all", () => {
    const m = sceneMoon(at(NOON));
    if (m.upArc !== null) {
      expect(typeof m.upArc.riseHours).toBe("number");
      expect(typeof m.upArc.setHours).toBe("number");
    } else {
      expect(m.upArc).toBeNull();
    }
  });

  it("holds the up-arc steady across the calendar day (memoised by date)", () => {
    const morning = sceneMoon(at(new Date(2026, 7, 21, 6, 0).getTime())).upArc;
    const night = sceneMoon(at(new Date(2026, 7, 21, 23, 30).getTime())).upArc;
    expect(morning).toEqual(night);
  });
});

describe("sceneMarks", () => {
  it("is live when displayed equals now, travelled an hour away", () => {
    expect(sceneMarks(at(NOON)).travelled).toBe(false);
    const away = sceneMarks(at(NOON + HOUR, NYC, NOON));
    expect(away.travelled).toBe(true);
    expect(away.nowHours).toBe(localHoursOfDay(NOON));
  });
});

describe("polar night (85°N, December)", () => {
  // 88°N in December: the sun stays well below -18° all day, in any zone.
  const ARCTIC = { lat: 88.0, lon: 0.0 };
  const T = Date.UTC(2026, 11, 15, 12, 0, 0);
  const input = at(T, ARCTIC);

  it("returns from every slice without throwing", () => {
    expect(() => sceneLight(input)).not.toThrow();
    expect(() => sceneBand(input)).not.toThrow();
    expect(() => sceneSun(input)).not.toThrow();
    expect(() => sceneMoon(input)).not.toThrow();
    expect(() => sceneEarth(input)).not.toThrow();
    expect(() => sceneMarks(input)).not.toThrow();
  });

  it("gives nulls where the sky gives no event", () => {
    const b = sceneBand(input);
    expect(b.riseHours).toBeNull();
    expect(b.setHours).toBeNull();
    expect(b.passion).toBeNull();
    expect(b.noonHours).toBeNull();
    // The light still speaks: the sun is simply below the horizon.
    expect(sceneLight(input).ground).toBe(0);
    expect(sceneLight(input).stars).toBe(1);
  });
});
