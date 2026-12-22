/**
 * CHK gate for the dial's words (DEC-073): no word may meet the band, the
 * cross, the Moon or another word, at any hour, either way up. Checked by
 * number across the whole day and every place the Moon can stand, because a
 * collision that happens for ten minutes at 6 PM is not seen in a screenshot.
 */
import { describe, expect, it } from "vitest";
import { FACE } from "./clockface";
import {
  allNumerals, crossStrokes, discGap, labelFontPx, LABEL_FLOOR_PX, moonPath, moonSpot,
  moonName as placeMoon, NAMES_FIT_PX, numeralWords, overlaps, reach, sunName as placeSun, sunSpot, touchesDisc, type Word,
} from "./labels";

/** Face radius in CSS px, fitted as shell.ts fits it: 320, 390 and 820 wide. */
const FACES = [288, 358, 468].map((w) => (w * 0.5 * FACE.dialOuter) / FACE.reteOuter);
const TURNS = [false, true];
/** On these faces a name always has a place; losing one is a failure, not a null. */
const placed = (w: Word | null): Word => { if (w === null) throw new Error("a name found no place"); return w; };
const moonName = (...a: Parameters<typeof placeMoon>): Word => placed(placeMoon(...a));
const HOURS = Array.from({ length: 72 }, (_, i) => i / 3);

const each = (check: (R: number, midnight: boolean) => void): void => {
  for (const R of FACES) for (const midnight of TURNS) check(R, midnight);
};

describe("the numerals", () => {
  it("puts NOON at the top with noon up and at the bottom with midnight up, MIDNIGHT opposite", () => {
    const y = (h: 0 | 12, midnight: boolean) => (numeralWords(h, 133, 1, midnight)[0] as Word).y;
    expect(y(12, false)).toBeLessThan(0);
    expect(y(0, false)).toBeGreaterThan(0);
    expect(y(12, true)).toBeGreaterThan(0);
    expect(y(0, true)).toBeLessThan(0);
  });

  it("puts 6 AM on the left with noon up and on the right with midnight up", () => {
    expect((numeralWords(6, 133, 1, false)[0] as Word).x).toBeLessThan(0);
    expect((numeralWords(18, 133, 1, false)[0] as Word).x).toBeGreaterThan(0);
    expect((numeralWords(6, 133, 1, true)[0] as Word).x).toBeGreaterThan(0);
  });

  it("is at least 12 CSS px on every face, at any pixel ratio", () => {
    for (const R of FACES) for (const dpr of [1, 2, 3]) {
      expect(labelFontPx(R * dpr, dpr) / dpr).toBeGreaterThanOrEqual(LABEL_FLOOR_PX);
    }
  });

  it("stays inside the band's line and clear of the cross and of one another", () => {
    each((R, midnight) => {
      const words = allNumerals(R, 1, midnight);
      const cross = crossStrokes(R, 1, midnight);
      words.forEach((w, i) => {
        expect(reach(w)).toBeLessThan(R * FACE.dialInner);
        expect(overlaps(w, cross.upright), w.text).toBe(false);
        expect(overlaps(w, cross.beam), w.text).toBe(false);
        for (const other of words.slice(i + 1)) expect(overlaps(w, other)).toBe(false);
      });
    });
  });

  it("meets no other mark, the Moon wherever it stands included, down to a 568×320 phone on its side", () => {
    // The dial is 166px there, 195 and 202 on taller phones, 249 at 320×480.
    for (const px of [166, 195, 202, 216, 230, 249, 270]) for (const dpr of [1, 2]) for (const midnight of TURNS) {
      const R = (px * dpr * 0.5 * FACE.dialOuter) / FACE.reteOuter;
      const words = allNumerals(R, dpr, midnight);
      const cross = crossStrokes(R, dpr, midnight);
      expect(-cross.head).toBeGreaterThan(R * FACE.earth);
      words.forEach((w, i) => {
        const at = `${px}px, midnight up ${midnight}: ${w.text}`;
        expect(overlaps(w, cross.upright) || overlaps(w, cross.beam), `${at} and the cross`).toBe(false);
        expect(touchesDisc(w, 0, 0, R * FACE.earth), `${at} and the Earth`).toBe(false);
        expect(reach(w), `${at} and the band`).toBeLessThan(R * FACE.dialInner);
        for (const other of words.slice(i + 1)) expect(overlaps(w, other), `${at} and ${other.text}`).toBe(false);
      });
      for (let h = 0; h < 24; h += 0.05) {
        const m = moonSpot(R, dpr, h, midnight);
        for (const w of words) expect(touchesDisc(w, m.x, m.y, m.r), `${px}px: ${w.text}, moon at ${h}`).toBe(false);
        expect(Math.hypot(m.x, m.y) - m.r).toBeGreaterThanOrEqual(R * FACE.earth - 1e-6);
      }
    }
    each((R, midnight) => {
      const words = allNumerals(R, 1, midnight);
      for (let h = 0; h < 24; h += 0.05) {
        const m = moonSpot(R, 1, h, midnight);
        for (const w of words) expect(touchesDisc(w, m.x, m.y, m.r), `${w.text}, moon at ${h}`).toBe(false);
      }
    });
  });
});

describe("the cross", () => {
  it("leaves the Moon's path where it was on every upright phone and larger", () => {
    for (const R of FACES) expect(moonPath(R, 1)).toBe(FACE.moonOrbit);
  });

  it("keeps its proportions on a 390px phone and larger", () => {
    for (const R of FACES.slice(1)) expect(crossStrokes(R, 1, false).foot).toBeGreaterThan(R * 0.7);
    for (const R of FACES) for (const midnight of TURNS) expect(crossStrokes(R, 1, midnight).head).toBeCloseTo(-0.6 * R, 6);
    expect(crossStrokes(FACES[2] as number, 1, false).foot).toBeCloseTo((FACES[2] as number) * 0.74, 6);
  });
});

describe("MOON", () => {
  it("stands beside its disc, touching nothing, at every hour", () => {
    each((R, midnight) => {
      const cross = crossStrokes(R, 1, midnight);
      const solid = [...allNumerals(R, 1, midnight), cross.upright, cross.beam];
      for (let h = 0; h < 24; h += 0.05) {
        const w = moonName(R, 1, h, midnight);
        const m = moonSpot(R, 1, h, midnight);
        const at = `R ${R.toFixed(0)}, moon at ${h.toFixed(2)}`;
        expect(touchesDisc(w, m.x, m.y, m.r), at).toBe(false);
        expect(touchesDisc(w, 0, 0, R * FACE.earth), at).toBe(false);
        for (const s of solid) expect(overlaps(w, s), at).toBe(false);
        // Beside it: no more than a word's length away.
        expect(Math.hypot(w.x - m.x, w.y - m.y), at).toBeLessThan(m.r + w.halfW + 26);
      }
    });
  });
});

describe("a face too small for names", () => {
  const face = (px: number): number => (px * 0.5 * FACE.dialOuter) / FACE.reteOuter;
  it("leaves both off on a phone on its side, at any pixel ratio", () => {
    for (const dpr of [1, 2]) {
      expect(placeSun(face(202) * dpr, dpr, 5, 4.5, false)).toBeNull();
      expect(placeMoon(face(202) * dpr, dpr, 4.5, false)).toBeNull();
    }
  });
  it("places both, clear of the Earth, at every hour from the smallest face that has them", () => {
    const R = face(NAMES_FIT_PX);
    for (const midnight of TURNS) for (let sun = 0; sun < 24; sun += 0.5) for (let moon = 0; moon < 24; moon += 0.5) {
      const w = placeSun(R, 1, sun, moon, midnight), s = sunSpot(R, sun, midnight);
      if (w === null) continue; // How often is counted below.
      const m = moonName(R, 1, moon, midnight);
      const own = discGap(w, s.x, s.y, s.r);
      if (touchesDisc(w, 0, 0, R * FACE.earth) || touchesDisc(m, 0, 0, R * FACE.earth) || overlaps(w, m) || own < 0 || own > R * 0.5) {
        expect.fail(`sun ${sun}, moon ${moon}, midnight up ${midnight}: ${own.toFixed(1)} px from the Sun`);
      }
    }
  }, 60_000);
});

describe("SUN", () => {
  it("touches nothing for any hour of the sun and any place of the moon, new moon included", () => {
    each((R, midnight) => {
      const cross = crossStrokes(R, 1, midnight);
      const numerals = allNumerals(R, 1, midnight);
      for (const sun of HOURS) for (let k = 0; k < 32; k++) {
        const moon = (sun + k * 0.75) % 24;
        const w = placeSun(R, 1, sun, moon, midnight);
        if (w === null) continue;
        const m = moonSpot(R, 1, moon, midnight);
        const at = `R ${R.toFixed(0)}, sun ${sun}, moon ${moon}, midnight up ${midnight}`;
        const hit = touchesDisc(w, m.x, m.y, m.r) || reach(w) >= R * FACE.ringBase ||
          touchesDisc(w, 0, 0, R * FACE.earth) ||
          [...numerals, moonName(R, 1, moon, midnight), cross.upright, cross.beam].some((s) => overlaps(w, s));
        if (hit) expect.fail(at);
      }
    });
  }, 30_000); // Some fourteen thousand placements: slow on a busy runner, not stuck.

  it("names the Sun and never the Moon: nearer its own disc at every quarter-hour of both", () => {
    for (const w of [288, 358]) for (const midnight of TURNS) {
      const R = (w * 0.5 * FACE.dialOuter) / FACE.reteOuter;
      for (let sun = 0; sun < 24; sun += 0.25) {
        const s = sunSpot(R, sun, midnight);
        for (let moon = 0; moon < 24; moon += 0.25) {
          const m = moonSpot(R, 1, moon, midnight);
          const name = placeSun(R, 1, sun, moon, midnight);
          if (name === null) continue;
          const own = discGap(name, s.x, s.y, s.r), other = discGap(name, m.x, m.y, m.r);
          const at = `${w}px, sun ${sun}, moon ${moon}, midnight up ${midnight}: ${own.toFixed(1)} px from the Sun, ${other.toFixed(1)} from the Moon`;
          if (own >= other || own < 0) expect.fail(at);
          // The long ticks overshoot the inner rule; the word stays inside them.
          if (reach(name) > R * (FACE.dialInner - 0.012)) expect.fail(`${at}: on the band`);
        }
      }
    }
  }, 60_000);

  it("is left off only when the Moon crowds it, and less often the larger the dial", () => {
    const missing = (px: number, hoursApart: number): number => {
      const R = (px * 0.5 * FACE.dialOuter) / FACE.reteOuter;
      let n = 0;
      for (const midnight of TURNS) for (let sun = 0; sun < 24; sun += 0.25) for (let moon = 0; moon < 24; moon += 0.25) {
        if (placeSun(R, 1, sun, moon, midnight) !== null) continue;
        n++;
        const apart = Math.abs(((moon - sun + 36) % 24) - 12);
        if (apart >= hoursApart) expect.fail(`${px}px: SUN left off with the Moon ${apart} h away, sun ${sun}`);
      }
      return n / (2 * 96 * 96);
    };
    expect(missing(288, 4)).toBeLessThan(0.12);
    expect(missing(358, 2)).toBeLessThan(0.06);
    expect(missing(588, 1)).toBeLessThan(0.01);
  }, 60_000);

  it("does not lie across the band near new moon on a 390px phone (Sol, PR #80)", () => {
    expect(placeSun(FACES[1] as number, 1, 5, 4.5, false)).toBeNull();
  });

  it("stays by the sun: within 60 CSS px on a 390px phone, and usually much nearer", () => {
    const R = FACES[1] as number;
    const gaps: number[] = [];
    for (const midnight of TURNS) for (const sun of HOURS) for (let k = 0; k < 24; k++) {
      const w = placeSun(R, 1, sun, (sun + k) % 24, midnight);
      if (w === null) continue;
      const a = ((sun / 24) * 2 + 0.5 + (midnight ? 1 : 0)) * Math.PI;
      gaps.push(Math.hypot(w.x - Math.cos(a) * R * 0.93, w.y - Math.sin(a) * R * 0.93));
    }
    gaps.sort((a, b) => a - b);
    expect(gaps[gaps.length - 1]).toBeLessThan(60);
    expect(gaps[gaps.length >> 1]).toBeLessThan(30);
  });
});
