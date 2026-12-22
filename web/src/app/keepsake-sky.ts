/**
 * The keepsake's sky (DEC-073, SEAM-004): the model half of "the sky on the day
 * that mattered". It turns a date and a place into what stood overhead, in the
 * picture's own units, and into words. The screen (app/keepsake.ts) and the
 * painter (ui/skydome.ts) are handed the result and know no astronomy.
 *
 * The chosen place is read on its own clock through civilIn/instantIn, so the
 * page's zone is never touched.
 */
import { civilIn, instantIn } from "../engine/civil";
import { frame } from "../engine/frame";
import { ofDate } from "../engine/ofdate";
import { planetBoard } from "../engine/planets";
import { DISC, domePoint, type Dome, type DomeBody, type DomeFigure, type DomeStar, type Point } from "../ui/skydome";
import type { Chart } from "./charts";
import { altAz } from "./constellations";
import type { Station } from "./location";
import { compassPoint } from "./transcript";

export const YEAR_MIN = 1900;
export const YEAR_MAX = 2100;
/** 9 pm: dark in most places for most of the year, and what "that night" means. */
const DEFAULT_HOUR = 21;

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const PHASES = [
  "new", "a waxing crescent", "at first quarter", "waxing gibbous",
  "full", "waning gibbous", "at last quarter", "a waning crescent",
] as const;

type WhenField = "month" | "day" | "year" | "time";
export interface WhenForm {
  /** 1–12, or 0 when none is chosen. */
  readonly month: number;
  readonly day: string;
  readonly year: string;
  /** "21:00", as a time field gives it. */
  readonly time: string;
  readonly timeUnknown: boolean;
}
export type When =
  | { readonly ok: true; readonly at: number }
  | { readonly ok: false; readonly field: WhenField; readonly message: string };

/** The instant meant by the form on a place's own clock, or what is wrong, in words. */
export function readWhen(f: WhenForm, tz: string): When {
  const no = (field: WhenField, message: string): When => ({ ok: false, field, message });
  if (!Number.isInteger(f.month) || f.month < 1 || f.month > 12) return no("month", "Please choose the month.");
  if (!/^\d{1,2}$/.test(f.day.trim())) return no("day", "Please type the day as a number, like 14.");
  if (!/^\d{4}$/.test(f.year.trim())) return no("year", "Please type all four digits of the year, like 1985.");
  const y = Number(f.year), d = Number(f.day);
  if (y < YEAR_MIN || y > YEAR_MAX) return no("year", `Please choose a year from ${YEAR_MIN} to ${YEAR_MAX}.`);
  const days = new Date(Date.UTC(y, f.month, 0)).getUTCDate();
  if (d < 1 || d > days) return no("day", `${MONTHS[f.month - 1]} ${y} has ${days} days. Please check the day.`);
  let hour = DEFAULT_HOUR, minute = 0;
  if (!f.timeUnknown) {
    const m = /^(\d{2}):(\d{2})/.exec(f.time);
    hour = Number(m?.[1]);
    minute = Number(m?.[2]);
    if (m === null || hour > 23 || minute > 59) {
      return no("time", "Please enter the time, or tick “I don’t know the time”.");
    }
  }
  return { ok: true, at: instantIn(tz, y, f.month - 1, d, hour, minute) };
}

/** The clock a place is read on: its own, or the device's for a bare spot (DEC-060). */
export function clockOf(station: Station): string {
  return station.tz ?? new Intl.DateTimeFormat("en-US").resolvedOptions().timeZone ?? "UTC";
}

/** "Saturday, June 20, 1998" and "9:00 pm", read back from the instant, so an
 * hour the clocks skipped prints as the hour that was drawn. */
export function whenWords(at: number, tz: string): { readonly date: string; readonly time: string } {
  const c = civilIn(tz, at);
  return {
    date: `${WEEKDAYS[c.weekday]}, ${MONTHS[c.month]} ${c.day}, ${c.year}`,
    time: `${c.hour % 12 || 12}:${String(c.minute).padStart(2, "0")} ${c.hour < 12 ? "am" : "pm"}`,
  };
}

/** What the light was doing, when the stars could not all be seen. */
export function lightNote(sunAltitudeDeg: number, future: boolean): string {
  // The engine's altitude is of the Sun's centre with refraction; its upper
  // edge clears the horizon about a quarter of a degree sooner.
  if (sunAltitudeDeg > -0.27) {
    return future
      ? "The sun will be up. These stars will be there, behind the daylight."
      : "The sun was up. These stars were there, behind the daylight.";
  }
  if (sunAltitudeDeg > -12) {
    return future
      ? "It will be twilight. The fainter stars will still be hidden."
      : "It was twilight. The fainter stars were still hidden.";
  }
  return "";
}

export interface KeepsakeSky {
  readonly dome: Dome;
  readonly sunAltitudeDeg: number;
  readonly moonPhase: string;
}

/** Everything above one horizon, in sheet units about the disc's centre. The
 * charts are J2000; each address is first carried to the picture's own date. */
export function buildDome(
  charts: readonly Chart[], bodies: readonly DomeBody[], unixMillis: number, lstHours: number, latitudeDeg: number,
  radius: number = DISC.r,
): Dome {
  const dated = ofDate(unixMillis);
  const at = (ra2000: number, dec2000: number): Point & { readonly alt: number } => {
    const { raDeg, decDeg } = dated(ra2000, dec2000);
    const h = altAz(raDeg / 15, decDeg, lstHours, latitudeDeg);
    const p = domePoint(h.altitudeDeg, h.azimuthDeg);
    return { x: p.x * radius, y: p.y * radius, alt: h.altitudeDeg };
  };
  const stars: DomeStar[] = [];
  const seen = new Set<string>();
  const figures: DomeFigure[] = [];
  for (const chart of charts) {
    for (const s of chart.stars) {
      const key = `${s.raDeg},${s.decDeg}`;
      if (seen.has(key)) continue; // a star two charts share is one star
      seen.add(key);
      const p = at(s.raDeg, s.decDeg);
      if (p.alt > 0) stars.push({ x: p.x, y: p.y, mag: s.mag, name: s.name });
    }
    const segments: (readonly [Point, Point])[] = [];
    let up = 0, all = 0, sx = 0, sy = 0;
    for (const line of chart.lines) {
      const pts = line.map(([ra, dec]) => at(ra, dec));
      pts.forEach((p, i) => {
        all++;
        if (p.alt > 0) { up++; sx += p.x; sy += p.y; }
        const q = pts[i + 1];
        if (q !== undefined && (p.alt > 0 || q.alt > 0)) segments.push([p, q]);
      });
    }
    if (segments.length > 0) {
      figures.push({ name: chart.name, segments, middle: up / all > 0.8 ? { x: sx / up, y: sy / up } : null });
    }
  }
  // Brightest last, so no faint dot is stamped over a bright one.
  stars.sort((a, b) => b.mag - a.mag);

  const grid: Point[][] = [];
  const trace = (points: Iterable<readonly [number, number]>): void => {
    let run: Point[] = [];
    for (const [ra, dec] of points) {
      const p = at(ra, dec);
      if (p.alt > -4) run.push({ x: p.x, y: p.y });
      else { if (run.length > 1) grid.push(run); run = []; }
    }
    if (run.length > 1) grid.push(run);
  };
  for (const dec of [-60, -30, 0, 30, 60]) {
    trace(Array.from({ length: 121 }, (_, i) => [i * 3, dec] as const));
  }
  for (let h = 0; h < 24; h += 3) {
    trace(Array.from({ length: 41 }, (_, i) => [h * 15, -60 + i * 3] as const));
  }

  return {
    stars, figures, grid,
    bodies: bodies.filter((b) => b.altitudeDeg > 0).map((b) => {
      const p = domePoint(b.altitudeDeg, b.azimuthDeg);
      return { ...b, x: p.x * radius, y: p.y * radius };
    }),
  };
}

/** The sky itself: fixed stars turned by sidereal time, wanderers from the engine. */
export function skyOver(charts: readonly Chart[], at: number, station: Station): KeepsakeSky {
  const f = frame(at, station.lat, station.lon);
  const bodies: DomeBody[] = [
    { kind: "sun", name: "Sun", altitudeDeg: f.sun.altitudeDeg, azimuthDeg: f.sun.azimuthDeg },
    {
      kind: "moon", name: "Moon", altitudeDeg: f.moon.altitudeDeg, azimuthDeg: f.moon.azimuthDeg,
      illuminatedFraction: f.moon.illuminatedFraction, brightLimbRad: f.moon.brightLimbRad,
    },
    ...planetBoard(at, station.lat, station.lon).map((p): DomeBody => (
      { kind: "planet", name: p.name, altitudeDeg: p.altitudeDeg, azimuthDeg: p.azimuthDeg })),
  ];
  return {
    dome: buildDome(charts, bodies, at, f.siderealHours + station.lon / 15, station.lat),
    sunAltitudeDeg: f.sun.altitudeDeg,
    moonPhase: PHASES[Math.floor(f.moon.phaseAngleDeg / 45 + 0.5) % 8] as string,
  };
}

/** The picture in words: for its alt text, and in the open for everyone. */
export function skySentences(sky: KeepsakeSky): string {
  const moon = sky.dome.bodies.find((b) => b.kind === "moon");
  const planets = sky.dome.bodies.filter((b) => b.kind === "planet")
    .map((p) => `${p.name} in the ${compassPoint(p.azimuthDeg)}`);
  const listed = planets.length < 2 ? planets.join("")
    : `${planets.slice(0, -1).join(", ")} and ${planets[planets.length - 1]}`;
  return [
    moon === undefined
      ? "The Moon is below the horizon."
      : `The Moon is ${sky.moonPhase}, in the ${compassPoint(moon.azimuthDeg)}.`,
    planets.length === 0 ? "None of the five bright planets is up." : `Planets above the horizon: ${listed}.`,
  ].join(" ");
}

/** "1998-06-20", the day on the place's own clock, for the picture's file name. */
export function dayStamp(at: number, tz: string): string {
  const c = civilIn(tz, at);
  return [c.year, c.month + 1, c.day].map((n) => String(n).padStart(2, "0")).join("-");
}
