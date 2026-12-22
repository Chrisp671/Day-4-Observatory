/**
 * The keepsake's picture (DEC-073): the whole sky over one place at one
 * moment, engraved in gold on Prussian blue, with a caption beneath it.
 *
 * The map is what a person lying on their back sees, feet to the south: the
 * zenith at the centre, the horizon at the rim, north at the top and EAST ON
 * THE LEFT. It is stereographic, so a figure keeps its shape wherever it
 * stands. Everything above the painter is pure and pinned by test; the
 * painter only strokes what the layout decided, in units of a 1200 × 1500
 * sheet (an 8 × 10 in frame, 150 units to the inch).
 */
import { altAz } from "../app/constellations";
import type { Chart } from "../app/charts";
import { drawMoonDisc } from "./moon";
import { goldLeaf, PLANET_COLORS, THEME } from "./theme";

export const SHEET = { w: 1200, h: 1500 } as const;
export const DISC = { cx: 600, cy: 530, r: 420 } as const;
/** The caption stands between these; the maker's line has the foot to itself. */
export const CAPTION = { top: 1012, bottom: 1412, width: 980 } as const;
const FOOT_Y = 1444;

const TAU = Math.PI * 2;
const rad = (deg: number): number => (deg * Math.PI) / 180;

export interface Point { readonly x: number; readonly y: number }
export interface Box extends Point { readonly w: number; readonly h: number }

/** A direction in the sky → the unit disc, y down. (0,0) is straight up and
 * radius 1 is the horizon; below the horizon falls outside the circle. */
export function domePoint(altitudeDeg: number, azimuthDeg: number): Point {
  // Held off the nadir, where the projection runs to infinity.
  const r = Math.tan(rad(90 - Math.max(-80, altitudeDeg)) / 2);
  const az = rad(azimuthDeg);
  return { x: -r * Math.sin(az), y: -r * Math.cos(az) };
}

/** The engine gives the Moon's bright limb for someone FACING the Moon, with
 * the zenith overhead. On this map the zenith is the centre, so turn the disc
 * until its "up" points there. Clockwise from page right, for the painter. */
export function limbOnDome(brightLimbRad: number, azimuthDeg: number): number {
  return brightLimbRad + Math.PI - rad(azimuthDeg);
}

export interface DomeBody {
  readonly kind: "sun" | "moon" | "planet";
  readonly name: string;
  readonly altitudeDeg: number;
  readonly azimuthDeg: number;
  /** The Moon only. */
  readonly illuminatedFraction?: number;
  readonly brightLimbRad?: number;
}

export interface DomeStar extends Point { readonly mag: number; readonly name: string }
export interface DomeFigure {
  readonly name: string;
  /** Segments with at least one end up; the rim cuts them. */
  readonly segments: readonly (readonly [Point, Point])[];
  /** Middle of the figure, only when nearly all of it is up. */
  readonly middle: Point | null;
}
export interface Dome {
  readonly stars: readonly DomeStar[];
  readonly figures: readonly DomeFigure[];
  readonly bodies: readonly (DomeBody & Point)[];
  /** Faint celestial grid: hour circles and parallels, as polylines. */
  readonly grid: readonly (readonly Point[])[];
}

/** Everything above one horizon, in sheet units about the disc's centre. */
export function buildDome(
  charts: readonly Chart[], bodies: readonly DomeBody[], lstHours: number, latitudeDeg: number, radius: number = DISC.r,
): Dome {
  const at = (raDeg: number, decDeg: number): Point & { readonly alt: number } => {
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

/** A star's dot by magnitude: Sirius plain across a room, fifth a pinprick. */
export const starSize = (mag: number): number => Math.max(0.8, 5 * 10 ** (-0.135 * mag));

const BODY_R = { sun: 14, moon: 16, planet: 6.5 } as const;
/** The room each takes with its rays or ring. */
const BODY_ROOM = { sun: 26, moon: 17, planet: 11.5 } as const;

/* ————— names on the map ————— */

/** The names most people have heard, and no others. */
const STAR_NAMES = new Set([
  "Sirius", "Canopus", "Arcturus", "Vega", "Capella", "Rigel", "Procyon", "Betelgeuse", "Altair",
  "Aldebaran", "Antares", "Spica", "Pollux", "Fomalhaut", "Deneb", "Regulus", "Polaris", "Achernar",
]);
const FIGURE_NAMES = [
  "Orion", "Ursa Major", "Cassiopeia", "Scorpius", "Crux", "Leo", "Cygnus", "Pegasus", "Taurus", "Gemini",
  "Sagittarius", "Boötes", "Andromeda", "Hercules", "Virgo", "Centaurus", "Draco", "Aquarius", "Pisces",
];

export type LabelKind = "body" | "star" | "figure";
export interface DomeLabel extends Box { readonly text: string; readonly kind: LabelKind }
export const LABEL_SIZE: Readonly<Record<LabelKind, number>> = { body: 25, star: 21, figure: 18 };
const FIGURE_TRACKING = 3;

/** Text width in sheet units, tracking included. */
export type Measure = (text: string, font: string, tracking: number) => number;

const LABEL_FONT: Readonly<Record<LabelKind, string>> = {
  body: `600 ${LABEL_SIZE.body}px 'Cormorant', Georgia, serif`,
  star: `italic 500 ${LABEL_SIZE.star}px 'Cormorant', Georgia, serif`,
  figure: `500 ${LABEL_SIZE.figure}px 'Cinzel', 'Times New Roman', serif`,
};

export const overlaps = (a: Box, b: Box, gap = 0): boolean =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** How far a point stands outside a box. */
const apart = (b: Box, p: Point): number =>
  Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h));

const about = (p: Point, r: number): Box => ({ x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r });

/**
 * Names in order of what matters: the wanderers, then the famous stars, then
 * the figures. One that cannot be set clear of the rest is left off — a
 * missing name is quiet, two on top of each other are a mistake in a frame.
 */
export function domeLabels(dome: Dome, measure: Measure, radius: number = DISC.r): readonly DomeLabel[] {
  const marks: Box[] = [
    ...dome.bodies.map((b) => about(b, BODY_ROOM[b.kind] + 1)),
    ...dome.stars.filter((s) => s.mag < 2.6).map((s) => about(s, starSize(s.mag) + 2)),
  ];
  // Where the figures' lines run, so a name can prefer clear sky.
  const inkOf = (f: DomeFigure): readonly Point[] => f.segments.flatMap(([a, b]) => {
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 8));
    return Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }));
  });
  const inks = new Map(dome.figures.map((f) => [f.name, inkOf(f)] as const));
  const ink = [...inks.values()].flat();
  const placed: DomeLabel[] = [];
  const lights: readonly Point[] = [...dome.bodies, ...dome.stars.filter((s) => s.mag < 1.7)];
  const inside = (b: Box): boolean =>
    [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]
      .every(([x, y]) => Math.hypot(x as number, y as number) < radius - 8);
  const place = (text: string, kind: LabelKind, spots: (w: number, h: number) => readonly Point[], own: readonly Point[] = [], of: Point | null = null): void => {
    const w = measure(text, LABEL_FONT[kind], kind === "figure" ? FIGURE_TRACKING : 0);
    const h = LABEL_SIZE[kind];
    let best: DomeLabel | null = null;
    let bestCost = Infinity;
    spots(w, h).forEach((p, i) => {
      const box: DomeLabel = { x: p.x, y: p.y, w, h, text, kind };
      if (!inside(box) || marks.some((m) => overlaps(box, m)) || placed.some((l) => overlaps(box, l, 7))) return;
      // A figure's name belongs to the figure it touches: near its own lines
      // and near its middle, or it would seem to name the neighbour.
      // A name that stands as near another light as its own is a wrong name.
      // (A planet's bolder type cannot be taken for a star's.)
      const rivals = kind === "body" ? dome.bodies : lights;
      if (of !== null && rivals.some((q) => q !== of && apart(box, q) < apart(box, of) + 5)) return;
      const stray = own.length === 0 ? 0 : Math.min(...own.map((q) => apart(box, q)));
      if (stray > 16) return;
      const cost = ink.filter((q) => overlaps(box, about(q, 1))).length + i * (own.length === 0 ? 0.6 : 0.12) + stray * 0.3;
      if (cost < bestCost) { best = box; bestCost = cost; }
    });
    if (best !== null) placed.push(best);
  };
  const beside = (p: Point, r: number) => (w: number, h: number): readonly Point[] => {
    // Close in on all sides, then a little farther out: a crowded sky still
    // deserves its planets' names.
    return [r + 6, r + 16].flatMap((g) => [
      { x: p.x + g, y: p.y - h / 2 }, { x: p.x - g - w, y: p.y - h / 2 },
      { x: p.x - w / 2, y: p.y - g - h }, { x: p.x - w / 2, y: p.y + g },
      { x: p.x + g * 0.7, y: p.y + g * 0.7 }, { x: p.x - g * 0.7 - w, y: p.y + g * 0.7 },
      { x: p.x + g * 0.7, y: p.y - g * 0.7 - h }, { x: p.x - g * 0.7 - w, y: p.y - g * 0.7 - h },
    ]);
  };
  // Planets first: a Sun or Moon without its name is still plainly itself.
  for (const b of [...dome.bodies].sort((p, q) => BODY_R[p.kind] - BODY_R[q.kind])) {
    place(b.name, "body", beside(b, BODY_ROOM[b.kind]), [], b);
  }
  for (let i = dome.stars.length - 1; i >= 0; i--) {
    const s = dome.stars[i] as DomeStar;
    if (STAR_NAMES.has(s.name)) place(s.name, "star", beside(s, starSize(s.mag) + 1), [], s);
  }
  for (const name of FIGURE_NAMES) {
    const mid = dome.figures.find((f) => f.name === name)?.middle;
    if (mid === null || mid === undefined) continue;
    place(name.toUpperCase(), "figure", (w, h) => {
      const out: Point[] = [];
      for (let dy = -90; dy <= 90; dy += 10) for (let dx = -120; dx <= 120; dx += 15) {
        out.push({ x: mid.x - w / 2 + dx, y: mid.y - h / 2 + dy });
      }
      // Nearest the middle first; an upright offset costs less than a sideways one.
      const far = (p: Point): number => Math.hypot((p.x + w / 2 - mid.x) * 0.8, p.y + h / 2 - mid.y);
      return out.sort((a, b) => far(a) - far(b));
    }, inks.get(name));
  }
  return placed;
}

/* ————— the caption ————— */

export interface Caption {
  /** Already cleaned and capped; "" when the viewer gave none. */
  readonly title: string;
  readonly date: string;
  /** "" when the time is not known; a note says so instead. */
  readonly time: string;
  readonly place: string;
  readonly notes: readonly string[];
  readonly verse: string;
  /** "Psalm 147:4 · ESV" */
  readonly reference: string;
}

/** Break to a width, at spaces where there are any; a word longer than the
 * line is broken inside rather than run off the sheet. */
export function wrapText(text: string, width: number, measure: (s: string) => number): readonly string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ").filter((w) => w !== "")) {
    const joined = line === "" ? word : `${line} ${word}`;
    if (measure(joined) <= width) { line = joined; continue; }
    if (line !== "") lines.push(line);
    line = "";
    for (const ch of word) {
      if (line !== "" && measure(line + ch) > width) { lines.push(line); line = ch; } else line += ch;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
}

/** Lines of near-equal length: the narrowest width that needs no more lines.
 * A caption with one word alone on its last line looks like an accident. */
export function balance(text: string, width: number, measure: (s: string) => number): readonly string[] {
  const full = wrapText(text, width, measure);
  // A word already broken inside gains nothing from a narrower line.
  if (full.length < 2 || full.join(" ") !== text) return full;
  let lo = width / 2, hi = width;
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2;
    const tried = wrapText(text, mid, measure);
    if (tried.length <= full.length && tried.join(" ") === text) hi = mid; else lo = mid;
  }
  return wrapText(text, hi, measure);
}

export interface CaptionLine {
  readonly text: string;
  readonly font: string;
  readonly size: number;
  readonly tracking: number;
  readonly color: string;
  /** Middle of the line, sheet units. */
  readonly y: number;
}
export interface CaptionLayout {
  readonly lines: readonly CaptionLine[];
  /** Where the small ornament stands between the facts and the verse. */
  readonly ruleY: number;
  readonly bottom: number;
}

const GOLD = "#E7BE5A";
const PARCHMENT = "#F3ECDA";
const serif = (style: string, size: number): string => `${style} ${size}px 'Cormorant', Georgia, serif`;
const caps = (weight: number, size: number): string => `${weight} ${size}px 'Cinzel', 'Times New Roman', serif`;

interface Block {
  readonly text: readonly string[];
  readonly font: string;
  readonly size: number;
  readonly tracking: number;
  readonly color: string;
  readonly lead: number;
  readonly gap: number;
}

/** The caption, sized to its room: the title and verse give way first, and
 * whatever height is left over opens the gaps instead of pooling at the foot. */
export function layoutCaption(c: Caption, measure: Measure): CaptionLayout {
  const block = (
    text: string, font: string, size: number, color: string, gap: number, tracking = 0,
    lead = 1.18, width: number = CAPTION.width,
  ): Block => ({
    text: balance(text, width, (s) => measure(s, font, tracking)), font, size, color, tracking, lead, gap,
  });
  // With no title the date is the headline, in the title's own face.
  const head = c.title === "" ? c.date : c.title;
  const under = [c.title === "" ? "" : c.date, c.time].filter((s) => s !== "").join("  ·  ");
  let blocks: Block[] = [];
  let ruleAt = 0;
  let height = Infinity;
  const room = CAPTION.bottom - CAPTION.top;
  for (const [titleSize, verseSize] of [[70, 31], [62, 30], [54, 29], [46, 27], [40, 25], [34, 23]] as const) {
    const first = block(head, serif("italic 600", titleSize), titleSize, PARCHMENT, 0, 0, 1.05);
    blocks = [first];
    if (under !== "") blocks.push(block(under.toUpperCase(), caps(600, 23), 23, GOLD, 16, 3, 1.3));
    blocks.push(block(c.place.toUpperCase(), caps(500, 20), 20, THEME.inkHi, 9, 3, 1.35));
    for (const n of c.notes) blocks.push(block(n, serif("italic 500", 23), 23, THEME.inkMid, 7));
    ruleAt = blocks.length;
    blocks.push(block(c.verse, serif("italic 500", verseSize), verseSize, PARCHMENT, titleSize > 50 ? 46 : 34, 0, 1.2, 900));
    blocks.push(block(c.reference.toUpperCase(), caps(600, 18), 18, GOLD, 9, 4));
    height = blocks.reduce((h, b) => h + b.gap + b.text.length * b.size * b.lead, 0);
    if (height <= room && first.text.length <= 2) break;
  }
  const gaps = blocks.reduce((h, b) => h + b.gap, 0);
  const slack = Math.max(0, room - height);
  const stretch = 1 + Math.min(0.75, (slack * 0.7) / gaps);
  let y = CAPTION.top + (slack - gaps * (stretch - 1)) / 2;
  let ruleY = 0;
  const lines: CaptionLine[] = [];
  blocks.forEach((b, i) => {
    const gap = b.gap * stretch;
    if (i === ruleAt) ruleY = y + gap / 2;
    y += gap;
    for (const text of b.text) {
      lines.push({ text, font: b.font, size: b.size, tracking: b.tracking, color: b.color, y: y + (b.size * b.lead) / 2 });
      y += b.size * b.lead;
    }
  });
  return { lines, ruleY, bottom: y };
}

/** Every face the sheet sets, for the page to load before it draws. */
export const KEEPSAKE_FONTS: readonly string[] = [
  serif("italic 600", 40), serif("italic 500", 30), serif("600", 25), caps(500, 20), caps(600, 20),
];

/* ————— the painter ————— */

type Ctx = CanvasRenderingContext2D;

// Letter by letter, because Safari only lately learned canvas letterSpacing.
function measureOn(ctx: Ctx): Measure {
  return (text, font, tracking) => {
    ctx.font = font;
    if (tracking === 0) return ctx.measureText(text).width;
    let w = 0;
    for (const ch of text) w += ctx.measureText(ch).width + tracking;
    return Math.max(0, w - tracking);
  };
}

/** Set a line from its left edge, middle on `y`. */
function setText(ctx: Ctx, text: string, x: number, y: number, tracking: number, halo = false): void {
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const put = (s: string): void => { if (halo) ctx.strokeText(s, x, y); else ctx.fillText(s, x, y); };
  if (tracking === 0) { put(text); return; }
  for (const ch of text) {
    put(ch);
    x += ctx.measureText(ch).width + tracking;
  }
}

function dot(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

function diamond(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.fill();
}

/** A bright star as an engraver cuts it: a dot with four fine points. */
function cutStar(ctx: Ctx, s: DomeStar): void {
  const r = starSize(s.mag);
  if (s.mag < 1.7) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const q = i % 2 === 0 ? r * 3.1 : r * 0.42;
      ctx.lineTo(s.x + q * Math.cos(a), s.y + q * Math.sin(a));
    }
    ctx.closePath();
    ctx.fill();
  }
  dot(ctx, s.x, s.y, r);
  ctx.fill();
}

function paintBody(ctx: Ctx, b: DomeBody & Point): void {
  const r = BODY_R[b.kind];
  if (b.kind === "moon") {
    drawMoonDisc(ctx, b.x, b.y, r, b.illuminatedFraction ?? 1, limbOnDome(b.brightLimbRad ?? 0, b.azimuthDeg), 1);
    // The dark part keeps an edge, or a crescent would read as a scratch.
    ctx.strokeStyle = THEME.moonlight;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1;
    dot(ctx, b.x, b.y, r);
    ctx.stroke();
    ctx.globalAlpha = 1;
    return;
  }
  const color = b.kind === "sun" ? THEME.sunlight : PLANET_COLORS[b.name] ?? THEME.inkHi;
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  dot(ctx, b.x, b.y, r);
  ctx.fill();
  ctx.lineWidth = 1.3;
  if (b.kind === "planet") {
    // One fine ring marks a wanderer among the fixed stars.
    dot(ctx, b.x, b.y, r + 4);
  } else {
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i * TAU) / 16, far = r + (i % 2 === 0 ? 11 : 7);
      ctx.moveTo(b.x + (r + 3) * Math.cos(a), b.y + (r + 3) * Math.sin(a));
      ctx.lineTo(b.x + far * Math.cos(a), b.y + far * Math.sin(a));
    }
  }
  ctx.stroke();
}

function paintSky(ctx: Ctx, dome: Dome, measure: Measure): void {
  const R = DISC.r;
  ctx.save();
  ctx.translate(DISC.cx, DISC.cy);

  // The ground: the night, a little lighter overhead.
  const field = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
  field.addColorStop(0, "#173A63");
  field.addColorStop(0.62, "#112C4E");
  field.addColorStop(1, "#0A1D37");
  ctx.fillStyle = field;
  dot(ctx, 0, 0, R);
  ctx.fill();

  ctx.save();
  dot(ctx, 0, 0, R);
  ctx.clip();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = THEME.inkMid;
  ctx.globalAlpha = 0.13;
  ctx.lineWidth = 0.8;
  for (const run of dome.grid) {
    ctx.beginPath();
    run.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
  }
  // The figures: gold, and quiet enough that the stars still lead.
  ctx.strokeStyle = GOLD;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (const f of dome.figures) for (const [a, b] of f.segments) {
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();
  for (const s of dome.stars) {
    // A dark collar lifts a joint star off the line that runs through it.
    if (s.mag < 3.6) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#112C4E";
      dot(ctx, s.x, s.y, starSize(s.mag) + 2);
      ctx.fill();
    }
    ctx.fillStyle = s.mag < 2 ? "#FFF9E8" : THEME.inkHi;
    ctx.globalAlpha = Math.max(0.45, Math.min(1, 1.25 - s.mag * 0.14));
    cutStar(ctx, s);
  }
  for (const l of domeLabels(dome, measure)) {
    ctx.font = LABEL_FONT[l.kind];
    ctx.fillStyle = l.kind === "body" ? "#FFF9E8" : l.kind === "star" ? "#CFE0F1" : GOLD;
    // A mapmaker's halo: lines and faint stars stop short of the letters.
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = "#112C4E";
    ctx.lineWidth = 6;
    setText(ctx, l.text, l.x, l.y + l.h / 2, l.kind === "figure" ? FIGURE_TRACKING : 0, true);
    ctx.globalAlpha = l.kind === "figure" ? 0.9 : 1;
    setText(ctx, l.text, l.x, l.y + l.h / 2, l.kind === "figure" ? FIGURE_TRACKING : 0);
  }
  ctx.restore();

  // The horizon: gold leaf, with a graduated circle cut round it.
  // The leaf runs past the foot, whose shadow side would sink into the blue.
  ctx.strokeStyle = goldLeaf(ctx, -R, R * 1.7);
  ctx.lineWidth = 3;
  dot(ctx, 0, 0, R);
  ctx.stroke();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  for (let d = 0; d < 360; d += 2) {
    if (d % 90 === 0) continue;
    const a = rad(d), far = R + (d % 30 === 0 ? 15 : d % 10 === 0 ? 11 : 7);
    ctx.moveTo((R + 4) * Math.cos(a), (R + 4) * Math.sin(a));
    ctx.lineTo(far * Math.cos(a), far * Math.sin(a));
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = GOLD;
  ctx.font = caps(600, 26);
  for (const [letter, az] of [["N", 0], ["E", 90], ["S", 180], ["W", 270]] as const) {
    const p = domePoint(0, az);
    diamond(ctx, p.x * (R + 9), p.y * (R + 9), 4.5);
    const w = ctx.measureText(letter).width;
    setText(ctx, letter, p.x * (R + 33) - w / 2, p.y * (R + 33) + 1, 0);
  }
  // Over the rim, so one just rising is whole. Largest first, so a planet
  // beside the Moon is never hidden behind it.
  for (const b of [...dome.bodies].sort((p, q) => BODY_R[q.kind] - BODY_R[p.kind])) paintBody(ctx, b);
  ctx.restore();
}

/** Paint the whole sheet. The canvas is SHEET × `scale`; fonts must be in. */
export function paintKeepsake(ctx: Ctx, dome: Dome, caption: Caption, scale: number): void {
  const { w, h } = SHEET;
  const measure = measureOn(ctx);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const ground = ctx.createRadialGradient(DISC.cx, DISC.cy, 200, DISC.cx, DISC.cy, 1150);
  ground.addColorStop(0, THEME.printField);
  ground.addColorStop(1, THEME.printDeep);
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, w, h);

  // The border: a rule and a hairline, a diamond set in each corner.
  ctx.strokeStyle = goldLeaf(ctx, 0, h * 1.35);
  ctx.lineWidth = 2.4;
  ctx.strokeRect(26, 26, w - 52, h - 52);
  ctx.strokeStyle = GOLD;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 1;
  ctx.strokeRect(35, 35, w - 70, h - 70);
  ctx.globalAlpha = 1;
  ctx.fillStyle = GOLD;
  for (const x of [50, w - 50]) for (const y of [50, h - 50]) diamond(ctx, x, y, 5);

  paintSky(ctx, dome, measure);

  const centred = (text: string, font: string, tracking: number, color: string, y: number): void => {
    const width = measure(text, font, tracking);
    ctx.font = font;
    ctx.fillStyle = color;
    setText(ctx, text, (w - width) / 2, y, tracking);
  };
  const layout = layoutCaption(caption, measure);
  for (const l of layout.lines) centred(l.text, l.font, l.tracking, l.color, l.y);
  ctx.strokeStyle = GOLD;
  ctx.fillStyle = GOLD;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 110, layout.ruleY); ctx.lineTo(w / 2 - 14, layout.ruleY);
  ctx.moveTo(w / 2 + 14, layout.ruleY); ctx.lineTo(w / 2 + 110, layout.ruleY);
  ctx.stroke();
  diamond(ctx, w / 2, layout.ruleY, 5);
  ctx.globalAlpha = 1;
  centred("Day4 Observatory", caps(500, 17), 2, THEME.inkMid, FOOT_Y);
}
