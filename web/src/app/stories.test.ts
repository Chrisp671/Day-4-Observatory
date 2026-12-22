import { describe, expect, it } from "vitest";
import { CONSTELLATIONS } from "./constellations";
import { moonWords, PATTERNS, verseFor, wordsFor, type TargetWords } from "./stories";
import type { SkyTarget } from "./tonight-contract";
import { VERSES } from "./verse";

const ALL: readonly TargetWords[] = [
  ...["Mercury", "Venus", "Mars", "Jupiter", "Saturn"].map((name) => wordsFor({ kind: "planet", name })!),
  ...Object.values(PATTERNS),
  ...[0.1, 0.5, 0.8, 1].map(moonWords),
];

describe("stories", () => {
  it("places every pattern by a real catalogue entry", () => {
    const names = new Set(CONSTELLATIONS.map((c) => c.name));
    for (const name of Object.keys(PATTERNS)) expect(names.has(name), name).toBe(true);
  });

  for (const w of ALL) {
    it(`${w.title}: two or three short sentences, and real verses`, () => {
      const sentences = w.story.match(/[^.?!]+[.?!]/g) ?? [];
      expect(sentences.length).toBeGreaterThanOrEqual(2);
      expect(sentences.length).toBeLessThanOrEqual(3);
      expect(w.story.length).toBeLessThan(260);
      for (const r of w.verses) expect(VERSES.some((v) => v.reference === r), r).toBe(true);
    });
    it(`${w.title}: promises the bare eye nothing a telescope is needed for`, () => {
      expect(w.lookFor).not.toMatch(/ring|telescope|binocular|moons/i);
      // Half the world sees every pattern the other way up.
      expect(w.lookFor).not.toMatch(/\b(above|below|under|upper|lower|top|bottom)\b/i);
    });
  }

  it("names no second star without saying where it is, so the plan can check it is up", () => {
    const stars = ["Betelgeuse", "Rigel", "Castor", "Pollux", ...CONSTELLATIONS.map((c) => c.star)];
    for (const [name, words] of Object.entries(PATTERNS)) {
      const own = CONSTELLATIONS.find((c) => c.name === name)?.star;
      // "Only Sirius is brighter" compares; it does not send anyone to Sirius.
      const sends = words.lookFor.replace("Only Sirius is brighter", "");
      const others = [...new Set(stars)].filter((s) => s !== own && new RegExp(`\\b${s}\\b`).test(sends));
      expect((words.also ?? []).map((a) => a.star).sort(), name).toEqual(others.sort());
    }
  });
  it("never repeats a verse while a fresh one remains", () => {
    const used = new Set<string>();
    for (let i = 0; i < 3; i++) used.add(verseFor(wordsFor({ kind: "planet", name: "Saturn" })!, used).reference);
    expect(used.size).toBe(3);
  });

  it("has no words for a name it was not given", () => {
    const odd: SkyTarget[] = [{ kind: "planet", name: "Neptune" }, { kind: "constellation", name: "toString" }];
    for (const t of odd) expect(wordsFor(t)).toBeNull();
  });
});
