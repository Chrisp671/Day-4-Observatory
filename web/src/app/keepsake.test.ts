/** DEC-073 — the keepsake reads a date honestly, says what it assumed, and keeps nothing. */
import { describe, expect, it } from "vitest";
import { activeZone, useZone } from "../engine/civil";
import { cleanLine, FONT_SAMPLE, keepFontsHome } from "./keepsake";
import { clockOf, dayStamp, lightNote, readWhen, skyOver, skySentences, whenWords, type WhenForm } from "./keepsake-sky";
import { paintKeepsake } from "../ui/skydome";

const CHICAGO = "America/Chicago";
const form = (over: Partial<WhenForm> = {}): WhenForm =>
  ({ month: 6, day: "20", year: "1998", time: "21:00", timeUnknown: false, ...over });
const complaint = (over: Partial<WhenForm>): string => {
  const r = readWhen(form(over), CHICAGO);
  return r.ok ? "" : `${r.field}: ${r.message}`;
};

describe("reading the date", () => {
  it("reads it on the place's own clock, whatever the page or device is on", () => {
    useZone("Asia/Tokyo");
    try {
      expect(readWhen(form(), CHICAGO)).toEqual({ ok: true, at: Date.UTC(1998, 5, 21, 2) });
      expect(activeZone()).toBe("Asia/Tokyo");
    } finally { useZone(null); }
  });
  it("uses 9 pm when the time is not known, even with rubbish in the field", () => {
    expect(readWhen(form({ time: "", timeUnknown: true }), CHICAGO)).toEqual({ ok: true, at: Date.UTC(1998, 5, 21, 2) });
  });
  it("says what is wrong in words, and which field to mend", () => {
    expect(complaint({ month: 0 })).toMatch(/^month: .*choose the month/);
    expect(complaint({ month: 2, day: "30" })).toBe("day: February 1998 has 28 days. Please check the day.");
    expect(complaint({ month: 2, day: "29", year: "1900" })).toMatch(/1900 has 28 days/);
    expect(complaint({ day: "0" })).toMatch(/^day/);
    expect(complaint({ day: "2nd" })).toMatch(/^day: .*number/);
    expect(complaint({ year: "98" })).toMatch(/^year: .*four digits/);
    expect(complaint({ year: "1899" })).toMatch(/1900 to 2100/);
    expect(complaint({ year: "2101" })).toMatch(/1900 to 2100/);
    expect(complaint({ time: "" })).toMatch(/^time/);
  });
  it("takes both ends of the range", () => {
    expect(readWhen(form({ month: 1, day: "1", year: "1900" }), CHICAGO).ok).toBe(true);
    expect(readWhen(form({ month: 12, day: "31", year: "2100" }), CHICAGO).ok).toBe(true);
  });
  it("prints the hour that was drawn when the clocks skipped the one asked for", () => {
    const r = readWhen(form({ month: 3, day: "8", year: "2026", time: "02:30" }), CHICAGO);
    expect(r.ok && whenWords(r.at, CHICAGO)).toEqual({ date: "Sunday, March 8, 2026", time: "3:30 am" });
  });
  it("words midnight and noon as a clock does", () => {
    expect(whenWords(Date.UTC(1998, 5, 20, 0, 5), "UTC").time).toBe("12:05 am");
    expect(whenWords(Date.UTC(1998, 5, 20, 12), "UTC").time).toBe("12:00 pm");
  });
  it("falls back to the device's clock for a spot with none of its own", () => {
    expect(clockOf({ lat: 1, lon: 2, tz: CHICAGO })).toBe(CHICAGO);
    expect(clockOf({ lat: 1, lon: 2 })).toBe(new Intl.DateTimeFormat().resolvedOptions().timeZone);
  });
});

describe("the title", () => {
  it("caps and cleans it", () => {
    expect(cleanLine("  Our\n\twedding\u0000 ", 60)).toBe("Our wedding");
    expect(cleanLine("a\u202Eb\u2066c\uFEFF", 60)).toBe("abc");
    expect(Array.from(cleanLine("é".repeat(80), 60))).toHaveLength(60);
    expect(cleanLine("💒".repeat(80), 60)).toBe("💒".repeat(60)); // never half a character
    expect(cleanLine("José & Zoë <3", 60)).toBe("José & Zoë <3");
  });
});

const { readFileSync } = await import("node:fs" as string) as { readFileSync(path: URL, encoding: "utf8"): string };
const source = readFileSync(new URL("./keepsake.ts", import.meta.url), "utf8");
const painter = readFileSync(new URL("../ui/skydome.ts", import.meta.url), "utf8");
describe("nothing typed chooses a font file", () => {
  /** Paint a whole sheet on a stand-in canvas; every piece of text, and the face it was set in. */
  const painted = (title: string, place = "Chicago, Illinois, US"): readonly { text: string; font: string }[] => {
    const seen: { text: string; font: string }[] = [];
    const see = (text: string): void => { seen.push({ text, font: ctx.font }); };
    const gradient = { addColorStop: () => undefined };
    const own: Record<string, unknown> = {
      font: "", measureText: (t: string) => { see(t); return { width: t.length * 12 }; }, fillText: see, strokeText: see,
      createRadialGradient: () => gradient, createLinearGradient: () => gradient, createConicGradient: () => gradient,
    };
    const ctx = new Proxy(own, { get: (o, k: string) => (k in o ? o[k] : () => undefined) }) as unknown as CanvasRenderingContext2D;
    keepFontsHome(ctx, title);
    paintKeepsake(ctx, skyOver([], Date.UTC(1998, 5, 21, 2), { lat: 41.85, lon: -87.65 }).dome, {
      title, date: "Saturday, June 20, 1998", time: "9:00 pm", place, notes: [], verse: "He determines the number of the stars.", reference: "Psalm 147:4 · ESV",
    }, 1);
    return seen;
  };
  const WEB = /Cormorant|Cinzel/;
  it("asks for one fixed Latin sample", () => {
    expect(FONT_SAMPLE).toMatch(/^[ -~]+$/);
    expect(source.match(/fonts\.load\([^)]*\)/g)).toEqual(["fonts.load(f, FONT_SAMPLE)"]);
  });
  it("draws other alphabets in the device's own serif, and all of that title with them", () => {
    for (const title of ["Наша свадьба", "Our wedding · Наша свадьба", "結婚式", "Gdańsk ÿ", "Αγάπη"]) {
      const seen = painted(title, "Łódź, Łódź Voivodeship, PL");
      expect(seen.filter((s) => WEB.test(s.font) && /[^\u0000-\u00FF\u2000-\u206F]/.test(s.text)), title).toEqual([]);
      const lines = seen.filter((s) => s.text !== "" && title.includes(s.text) && /italic 600/.test(s.font));
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.filter((s) => WEB.test(s.font)), title).toEqual([]);
    }
  });
  it("leaves the rest of the sheet in its own faces, letter by letter", () => {
    const small = painted("Gdańsk Observatory 結婚式").filter((s) => s.text.length === 1 && s.text <= "~" && /17px/.test(s.font));
    expect(new Set(small.map((s) => s.text)).size).toBeGreaterThan(8); // "Day4 Observatory"
    expect(small.every((s) => WEB.test(s.font))).toBe(true);
  });
  it("keeps the engraved faces for a Latin title, accents and all", () => {
    const seen = painted("José & Zoë’s day");
    expect(seen.filter((s) => s.text === "José & Zoë’s day").every((s) => WEB.test(s.font))).toBe(true);
    expect(seen.every((s) => WEB.test(s.font))).toBe(true);
  });
  it("sets the fields and the places they find in the device's own serif too", () => {
    // Vitest blanks every .css import, so the file is read as a file.
    const css = readFileSync(new URL("../styles/keepsake.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    expect(css).toMatch(/\.keepsake :is\(input,\.ks-hits button\)\{font-family:Georgia/);
    expect(css.indexOf(":is(input,.ks-hits button)")).toBeGreaterThan(css.indexOf("font:500 20px/1.3 var(--serif)"));
  });
});

describe("the light", () => {
  it("says plainly that the stars were there behind the daylight", () => {
    expect(lightNote(40, false)).toBe("The sun was up. These stars were there, behind the daylight.");
    expect(lightNote(40, true)).toMatch(/will be there, behind the daylight/);
    expect(lightNote(-5, false)).toMatch(/twilight/);
    expect(lightNote(-20, false)).toBe("");
  });
  it("knows Chicago at a June noon from a June night", () => {
    const chicago = { lat: 41.85, lon: -87.65 };
    expect(lightNote(skyOver([], Date.UTC(1998, 5, 20, 17), chicago).sunAltitudeDeg, false)).toMatch(/daylight/);
    expect(lightNote(skyOver([], Date.UTC(1998, 5, 21, 5), chicago).sunAltitudeDeg, false)).toBe("");
  });
});

it("puts the sky in words", () => {
  // The total eclipse of 21 August 2017, from Hopkinsville: a new Moon on the Sun.
  const sky = skyOver([], Date.UTC(2017, 7, 21, 18, 26), { lat: 36.87, lon: -87.49 });
  const sun = sky.dome.bodies.find((b) => b.kind === "sun");
  const moon = sky.dome.bodies.find((b) => b.kind === "moon");
  expect(Math.hypot((sun?.x ?? 0) - (moon?.x ?? 99), (sun?.y ?? 0) - (moon?.y ?? 99))).toBeLessThan(2);
  expect(skySentences(sky)).toMatch(/^The Moon is new, in the south(west)?\. Planets above the horizon: .* and /);
});

it("stores nothing, sends nothing and writes no markup", () => {
  for (const text of [source, painter]) {
    expect(text).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|sendBeacon|XMLHttpRequest|history\.|location\.(hash|href|search)|innerHTML|insertAdjacentHTML|\bfetch\(|useZone\(/);
  }
});

describe("the seam (SEAM-004)", () => {
  it("leaves the screen and the painter without astronomy", () => {
    for (const text of [source, painter]) expect(text).not.toMatch(/engine\/|\bframe\(|planetBoard|altAz|[sS]idereal/);
  });
  it("names the file for the day on the place's own clock", () => {
    expect(dayStamp(Date.UTC(1998, 5, 21, 2), "America/Chicago")).toBe("1998-06-20");
    expect(dayStamp(Date.UTC(1998, 5, 21, 2), "Asia/Tokyo")).toBe("1998-06-21");
  });
});
