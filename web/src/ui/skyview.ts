/**
 * The sky through the phone (SEAM-005, DEC-074): directions in, pixels out.
 * Knows no astronomy, no sensors and no elements.
 *
 * The projection is gnomonic, which is what a camera does: every great circle
 * is a straight line, so a figure's lines and the horizon need two points each
 * and stay true at any roll. Facing north, east is on the RIGHT. This is a
 * window, not a map.
 *
 * What is painted is a night, not a diagram: the few stars an eye can find, the
 * one figure being looked for in fine gold, the rest barely there. When north
 * is unsure there is nothing on the sky at all, because a label in the wrong
 * place is worse than none.
 */
import type { Lens, Project, ScreenPoint, SkyMoment, SkyPicture, SkyThing, Vec3, View } from "../app/findit-contract";
import type { SkyDirection } from "../app/tonight-contract";
import { litPath } from "./moon";
import { PLANET_COLORS, THEME } from "./theme";

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
/** 0 at `from`, 1 at `to`, and level at both ends, so nothing jumps there. */
function ease(x: number, from: number, to: number): number {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

/* ————— the lens ————— */

/**
 * Across the long side of a phone's 16:9 rear video, in degrees. A browser will
 * not say, so this is one number for every phone. Trimming a 4:3 picture to
 * 16:9 takes nothing off the long side, so it serves for both shapes.
 *
 * Apple's own format tables give 58.0 to 61.0 at 1280 × 720 from the iPhone 6 to
 * the X; a developer read 67.1 from an iPhone 13 Pro Max. Published Android
 * angles, taken as diagonals, work out at 64 to 72 before steadying crops the
 * picture. 65 is within about 7 of all of them: at the edge of a tall screen
 * that is a finger's width of drift, and none in the middle, where lining up is
 * done.
 */
export const VIDEO_LONG_FOV_DEG = 65;
/** With no camera there is nothing to match. Near enough to the video that
 * turning the camera on does not make the sky jump. */
export const SKY_LONG_FOV_DEG = 68;

/**
 * The lens for a screen of this size. Over the camera, pass the video's own
 * videoWidth and videoHeight once known: `object-fit: cover` fills the screen
 * by cutting two sides off, so less than the whole video's angle shows.
 */
export function defaultLens(
  width: number, height: number, overCamera: boolean,
  video?: { readonly width: number; readonly height: number },
): Lens {
  if (!overCamera || !(width > 0 && height > 0)) return { width, height, longFovDeg: SKY_LONG_FOV_DEG };
  const known = video && video.width > 0 && video.height > 0;
  // Unknown yet: 16:9, turned the way the screen is, as phones deliver it.
  const vw = known ? video.width : width > height ? 16 : 9;
  const vh = known ? video.height : width > height ? 9 : 16;
  const scale = Math.max(width / vw, height / vh);
  const focal = (scale * Math.max(vw, vh)) / 2 / Math.tan((VIDEO_LONG_FOV_DEG / 2) * RAD);
  return { width, height, longFovDeg: (2 * Math.atan(Math.max(width, height) / 2 / focal)) / RAD };
}

/** Pixels per unit of tangent. */
const focalOf = (lens: Lens): number =>
  Math.max(lens.width, lens.height) / 2 / Math.tan((clamp(lens.longFovDeg, 1, 170) / 2) * RAD);

/* ————— the projection ————— */

function vecOf(d: SkyDirection): Vec3 {
  const level = Math.cos(d.altitudeDeg * RAD);
  return [level * Math.sin(d.azimuthDeg * RAD), level * Math.cos(d.azimuthDeg * RAD), Math.sin(d.altitudeDeg * RAD)];
}
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Nearer than this to the plane of the phone is beside the viewer, not ahead. */
const AHEAD = 1e-3;

export const project: Project = (d, view, lens) => {
  const v = vecOf(d);
  const z = dot(v, view.forward);
  if (!(z > AHEAD)) return null;
  const k = focalOf(lens) / z;
  return { x: lens.width / 2 + k * dot(v, view.right), y: lens.height / 2 - k * dot(v, view.up) };
};

/** 0 at 30° away or more, 1 by 12°. */
export function closenessFor(separationDeg: number): number {
  return Number.isFinite(separationDeg) ? ease(separationDeg, 30, 12) : 0;
}

/* ————— the arrow at the edge ————— */

export interface EdgeArrow extends ScreenPoint {
  /** Clockwise from straight up the screen, for CSS `rotate()`. */
  readonly angleDeg: number;
}

export interface Insets { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number }
const ARROW_IN: Insets = { top: 40, right: 40, bottom: 40, left: 40 };

/**
 * Where the arrow sits, and which way it points, or null while the thing itself
 * is inside the insets. Pass larger insets to keep it clear of words and buttons.
 *
 * In front, it points along the glass to where the thing will come in. Behind,
 * the shortest way can be up over one's own head, so it eases over to the way a
 * person moves: turn round, then raise. That agrees with `guide` in pointing.ts.
 */
export function edgeArrow(target: SkyDirection, view: View, lens: Lens, inset: Insets = ARROW_IN): EdgeArrow | null {
  const at = project(target, view, lens);
  const left = Math.min(inset.left, lens.width / 2), right = Math.max(lens.width - inset.right, lens.width / 2);
  const top = Math.min(inset.top, lens.height / 2), bottom = Math.max(lens.height - inset.bottom, lens.height / 2);
  if (at && at.x >= left && at.x <= right && at.y >= top && at.y <= bottom) return null;

  const v = vecOf(target);
  let x = dot(v, view.right), y = -dot(v, view.up);
  const flat = Math.hypot(x, y) || 1;
  x /= flat; y /= flat;
  const turning = ease(dot(v, view.forward), 0.5, 0);
  if (turning > 0) {
    // The bearing of a phone held flat is that of its top edge, as in pointing.ts.
    const [fe, fn, fu] = view.forward;
    const tip = ease(Math.hypot(fe, fn), 0.26, 0) * (fu < 0 ? 1 : -1);
    const facing = Math.atan2(fe + tip * view.up[0], fn + tip * view.up[1]) / RAD;
    const turn = 180 - ((((180 - (target.azimuthDeg - facing)) % 360) + 360) % 360);
    const across = turn * Math.cos(target.altitudeDeg * RAD);
    const raise = target.altitudeDeg - Math.asin(clamp(fu, -1, 1)) / RAD;
    // Undo the roll: level and plumb as the screen shows them.
    const tilt = Math.atan2(view.right[2], view.up[2]);
    const far = Math.hypot(across, raise) || 1;
    const bx = (across * Math.cos(tilt) + raise * Math.sin(tilt)) / far;
    const by = (across * Math.sin(tilt) - raise * Math.cos(tilt)) / far;
    const mx = x + (bx - x) * turning, my = y + (by - y) * turning;
    // Exactly opposed, the two would cancel to no direction at all.
    if (Math.hypot(mx, my) > 0.05) { x = mx; y = my; } else { x = bx; y = by; }
  }
  if (Math.hypot(x, y) < 1e-9) x = 1; // squarely behind: either way round will do
  const cx = lens.width / 2, cy = lens.height / 2;
  const reach = Math.min(
    x > 0 ? (right - cx) / x : x < 0 ? (left - cx) / x : Infinity,
    y > 0 ? (bottom - cy) / y : y < 0 ? (top - cy) / y : Infinity,
  );
  return { x: cx + x * reach, y: cy + y * reach, angleDeg: Math.atan2(x, -y) / RAD };
}

/* ————— the palettes ————— */

interface Palette {
  readonly zenith: string; readonly low: string; readonly dayZenith: string; readonly dayLow: string;
  readonly ground: string; readonly groundDeep: string; readonly rim: string;
  readonly bright: string; readonly middling: string; readonly dim: string;
  readonly gold: string; readonly goldText: string; readonly other: string; readonly text: string; readonly soft: string;
  readonly moon: string; readonly moonDark: string; readonly sun: string; readonly edge: string;
  readonly planets: Readonly<Record<string, string>>;
}

const NIGHT: Palette = {
  zenith: "#040916", low: "#18345C", dayZenith: "#12335C", dayLow: "#4C7197",
  ground: "#070B12", groundDeep: "#020408", rim: "#3A5474",
  bright: "#FFF9EA", middling: "#DDE8F6", dim: "#A9C0DA",
  gold: "#E7BE5A", goldText: "#F7DE93", other: "#7E9CBD", text: "#F3ECDA", soft: "#C3D0DE",
  moon: THEME.moonlight, moonDark: "#1A2536", sun: "#FFE9A8", edge: "#02040A",
  planets: PLANET_COLORS,
};
/** Red light covers every pixel (DEC-074). The brightness of a thing survives,
 * its colour does not. */
const RED: Palette = {
  zenith: "#000000", low: "#1C0301", dayZenith: "#1C0301", dayLow: "#3A0804",
  ground: "#080100", groundDeep: "#000000", rim: "#5E150D",
  bright: "#FF5440", middling: "#DE4030", dim: "#A92C1F",
  gold: "#F04A36", goldText: "#FF5440", other: "#8E2217", text: "#F04A36", soft: "#DE4030",
  moon: "#F04A36", moonDark: "#2A0603", sun: "#FF5440", edge: "#000000",
  planets: {},
};

/* ————— what is kept between frames ————— */

/** Directions do not move while a moment is shown, so their sines are taken once. */
interface Kept {
  readonly stars: readonly Vec3[];
  readonly figures: readonly (readonly (readonly Vec3[])[])[];
}
const KEPT = new WeakMap<SkyMoment, Kept>();
function keptFor(moment: SkyMoment): Kept {
  let kept = KEPT.get(moment);
  if (!kept) {
    kept = {
      stars: moment.stars.map((s) => vecOf(s.direction)),
      figures: moment.figures.map((f) => f.lines.map((line) => line.map(vecOf))),
    };
    KEPT.set(moment, kept);
  }
  return kept;
}

interface Memory {
  /** One unit-sized glow per colour, placed by the transform. */
  readonly glows: Map<string, CanvasGradient>;
  readonly skies: Map<string, CanvasGradient>;
  /** Where each label last stood and since when, so it neither hops nor pops. */
  labels: Map<string, { readonly slot: number; readonly since: number; seen: number }>;
  foundAt: number | null;
  foundWhat: string;
}
const MEMORY = new WeakMap<CanvasRenderingContext2D, Memory>();
function memoryOf(ctx: CanvasRenderingContext2D): Memory {
  let m = MEMORY.get(ctx);
  if (!m) {
    m = { glows: new Map(), skies: new Map(), labels: new Map(), foundAt: null, foundWhat: "" };
    MEMORY.set(ctx, m);
  }
  return m;
}

/* ————— labels ————— */

export interface Rect { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }
const apart = (a: Rect, b: Rect): boolean => a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0;

/** Does the line from a to b pass through the rectangle? */
function crosses(ax: number, ay: number, bx: number, by: number, r: Rect): boolean {
  let t0 = 0, t1 = 1;
  for (let axis = 0; axis < 2; axis++) {
    const p = axis ? ay : ax, d = axis ? by - ay : bx - ax;
    const lo = axis ? r.y0 : r.x0, hi = axis ? r.y1 : r.x1;
    if (Math.abs(d) < 1e-9) {
      if (p < lo || p > hi) return false;
      continue;
    }
    const s = (lo - p) / d, e = (hi - p) / d;
    t0 = Math.max(t0, Math.min(s, e));
    t1 = Math.min(t1, Math.max(s, e));
  }
  return t0 < t1;
}

/** No word on the sky is smaller than this, in CSS px. */
export const LABEL_MIN_PX = 16;
interface Ring { readonly x: number; readonly y: number; readonly r: number; /** A great one carries the name on its rim. */ readonly named: boolean }
const EDGE = 10;

/** The part of the glass left to the sky: names keep out of `keepOff` (words,
 * buttons, the arrow), and a great ring is drawn to fit inside the insets. */
export interface Room extends Insets { readonly keepOff: readonly Rect[] }
const OPEN: Room = { top: 0, right: 0, bottom: 0, left: 0, keepOff: [] };
const TITLE_PX = 30, NAME_PX = 20, STAR_PX = LABEL_MIN_PX, CARDINAL_PX = 24, BETWEEN_PX = 17;
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
const FADE_MS = 260;

const fontOf = (px: number, caps = false): string =>
  caps ? `600 ${px}px ${THEME.fontCaps}` : `700 ${px}px Cormorant, Georgia, serif`;

interface LabelAsk {
  readonly text: string;
  readonly px: number;
  readonly caps?: boolean;
  readonly color: string;
  /** What it names, and how much room that takes. */
  readonly x: number; readonly y: number; readonly halfW: number; readonly halfH: number;
  /** Keep it even where it must be slid along the edge. The found thing only. */
  readonly must?: boolean;
  /** How many of below, above, right, left may be tried. */
  readonly slots?: number;
  /** Set on a ring of this radius, at the foot or the crown. */
  readonly rim?: number;
}

/** A label with its place. */
interface Word {
  readonly ask: LabelAsk;
  readonly x: number; readonly y: number; readonly halfW: number;
  readonly box: Rect; readonly slot: number; readonly since: number;
}

/** Would the ring's line run through the box? */
function straddles(b: Rect, ring: Ring): boolean {
  const near = Math.hypot(clamp(ring.x, b.x0, b.x1) - ring.x, clamp(ring.y, b.y0, b.y1) - ring.y);
  const far = Math.hypot(Math.max(ring.x - b.x0, b.x1 - ring.x), Math.max(ring.y - b.y0, b.y1 - ring.y));
  return near < ring.r + 3 && far > ring.r - 3;
}

/* ————— the painter ————— */

const starRadius = (mag: number): number => clamp(3.8 - 0.68 * mag, 0.9, 4.8);
const starLight = (mag: number): number => clamp(1.1 - 0.12 * mag, 0.45, 1);

/**
 * One frame. The canvas is lens.width × lens.height CSS px at `dpr`; everything
 * on it is replaced. It draws no arrow: that is the screen's, at `edgeArrow`.
 *
 * `moonLook` is the Moon's true shape as FrameState.moon gives it. Without it
 * the Moon is a soft light with no edge, since a round disc would be a claim.
 */
export function paintSky(
  ctx: CanvasRenderingContext2D, picture: SkyPicture, dpr: number, nowMs: number, reducedMotion: boolean,
  moonLook?: { readonly illuminatedFraction: number; readonly brightLimbRad: number },
  room: Room = OPEN,
): void {
  const { view, lens, moment, target, overCamera } = picture;
  const { width: w, height: h } = lens;
  if (!(w > 0 && h > 0)) return;
  const ink = picture.red ? RED : NIGHT;
  const tone = picture.red ? "red" : "night";
  const mem = memoryOf(ctx);
  const f = focalOf(lens);
  const cx = w / 2, cy = h / 2;
  const sure = picture.trust !== "unsure";
  const shown = sure ? clamp(picture.closeness, 0, 1) || 0 : 0;
  /** Words arrive after the lights, and never as a grey smudge. */
  const spoken = ease(shown, 0.25, 0.7);

  const base = (): void => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const glow = (x: number, y: number, r: number, color: string, alpha: number): void => {
    const key = color;
    let g = mem.glows.get(key);
    if (!g) {
      g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `${color}B0`);
      g.addColorStop(0.18, `${color}58`);
      g.addColorStop(0.45, `${color}1C`);
      g.addColorStop(1, `${color}00`);
      mem.glows.set(key, g);
    }
    ctx.setTransform(dpr * r, 0, 0, dpr * r, dpr * x, dpr * y);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    base();
  };
  const disc = (x: number, y: number, r: number): void => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  };

  base();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash([]);

  // The horizon is a great circle, so on the glass it is a straight line: `tilt`
  // is how far it leans, and `drop` how far below the middle it runs.
  const tilt = Math.atan2(view.right[2], view.up[2]);
  const lean = Math.hypot(view.right[2], view.up[2]);
  const drop = clamp((f * view.forward[2]) / Math.max(lean, 1e-6), -1e5, 1e5);
  const far = w + h;
  const level = (): void => {
    const c = Math.cos(tilt) * dpr, s = Math.sin(tilt) * dpr;
    ctx.setTransform(c, s, -s, c, cx * dpr, cy * dpr);
  };

  if (overCamera) {
    ctx.clearRect(0, 0, w, h);
  } else {
    // Flat overhead, and lighter toward the horizon, as a real night is.
    ctx.fillStyle = moment.dark ? ink.zenith : ink.dayZenith;
    ctx.fillRect(0, 0, w, h);
    const key = tone + moment.dark;
    let air = mem.skies.get(key);
    if (!air) {
      const low = moment.dark ? ink.low : ink.dayLow;
      air = ctx.createLinearGradient(0, 0, 0, -1);
      air.addColorStop(0, low);
      air.addColorStop(0.22, `${low}A8`);
      air.addColorStop(0.55, `${low}40`);
      air.addColorStop(1, `${low}00`);
      mem.skies.set(key, air);
    }
    if (drop > -far && drop < far + f) {
      level();
      ctx.transform(1, 0, 0, f * 0.95, 0, drop);
      ctx.fillStyle = air;
      ctx.fillRect(-far, -1, far * 2, 1.02);
      base();
    }
  }

  /* ————— lights and lines ————— */

  const taken: Rect[] = [...room.keepOff];
  const asks: LabelAsk[] = [];
  /** The gold lines as drawn, four numbers each, for names to keep off. */
  const gilt: number[] = [];
  /** Stars too bright to write over, three numbers each. */
  const lamps: number[] = [];
  let ring: Ring | null = null;
  const inView = (p: ScreenPoint, pad: number): boolean => p.x > -pad && p.x < w + pad && p.y > -pad && p.y < h + pad;

  if (shown > 0.004) {
    const kept = keptFor(moment);

    // Segments, clipped to what is in front, trimmed short of the stars they join.
    const strokeFigure = (lines: readonly (readonly Vec3[])[], trim: number, note = false): Rect | null => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const NEAR = 0.12;
      ctx.beginPath();
      for (const line of lines) {
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1]!, b = line[i]!;
          // Never a line under the ground: neither end there, or not at all.
          if (a[2] < 0 || b[2] < 0) continue;
          let az = dot(a, view.forward), bz = dot(b, view.forward);
          if (az < NEAR && bz < NEAR) continue;
          let ax = dot(a, view.right), ay = dot(a, view.up), bx = dot(b, view.right), by = dot(b, view.up);
          if (az < NEAR) {
            const t = (NEAR - az) / (bz - az);
            ax += (bx - ax) * t; ay += (by - ay) * t; az = NEAR;
          } else if (bz < NEAR) {
            const t = (NEAR - bz) / (az - bz);
            bx += (ax - bx) * t; by += (ay - by) * t; bz = NEAR;
          }
          const px = cx + (f * ax) / az, py = cy - (f * ay) / az, qx = cx + (f * bx) / bz, qy = cy - (f * by) / bz;
          x0 = Math.min(x0, px, qx); x1 = Math.max(x1, px, qx);
          y0 = Math.min(y0, py, qy); y1 = Math.max(y1, py, qy);
          if (Math.max(px, qx) < 0 || Math.min(px, qx) > w || Math.max(py, qy) < 0 || Math.min(py, qy) > h) continue;
          const long = Math.hypot(qx - px, qy - py);
          const cut = long > trim * 4 ? trim / long : 0;
          if (note) gilt.push(px, py, qx, qy);
          ctx.moveTo(px + (qx - px) * cut, py + (qy - py) * cut);
          ctx.lineTo(qx - (qx - px) * cut, qy - (qy - py) * cut);
        }
      }
      return x0 <= x1 ? { x0, y0, x1, y1 } : null;
    };

    let mine = -1;
    if (target && target.target.kind === "constellation") {
      mine = moment.figures.findIndex((g) => g.name === target.target.name);
    }
    // One path for all the others: barely there, and unnamed.
    // Looking around, every one is plain to see and has its name.
    const survey = picture.survey === true;
    ctx.strokeStyle = survey ? ink.gold : ink.other;
    ctx.lineWidth = survey ? 1.8 : 1;
    ctx.globalAlpha = (survey ? 0.75 : overCamera ? 0.2 : 0.22) * shown;
    for (let i = 0; i < kept.figures.length; i++) {
      if (i === mine || !moment.dark) continue;
      const box = strokeFigure(kept.figures[i]!, 6, survey);
      if (box === null) continue;
      ctx.stroke();
      // Named at the foot of as much of it as the open glass shows.
      const x0 = Math.max(box.x0, 0), x1 = Math.min(box.x1, w), y0 = Math.max(box.y0, room.top), y1 = Math.min(box.y1, h - room.bottom - 34);
      if (survey && x1 - x0 > 30 && y1 > y0) {
        asks.push({ text: moment.figures[i]!.title, px: NAME_PX, color: ink.goldText, x: (x0 + x1) / 2, y: y1, halfW: 0, halfH: 6 });
      }
    }

    let figure: Rect | null = null;
    if (mine >= 0) {
      figure = strokeFigure(kept.figures[mine]!, 8, true);
      if (figure) {
        if (overCamera) {
          ctx.strokeStyle = ink.edge;
          ctx.lineWidth = 5;
          ctx.globalAlpha = 0.6 * shown;
          ctx.stroke();
        }
        ctx.strokeStyle = ink.gold;
        ctx.lineWidth = 6;
        ctx.globalAlpha = (overCamera ? 0 : 0.1) * shown;
        ctx.stroke();
        ctx.lineWidth = overCamera ? 2.2 : 1.6;
        ctx.globalAlpha = 0.88 * shown;
        ctx.stroke();
      }
    }

    for (let i = 0; i < kept.stars.length; i++) {
      const v = kept.stars[i]!;
      const z = dot(v, view.forward);
      if (z < 0.12 || v[2] < 0) continue;
      const x = cx + (f * dot(v, view.right)) / z, y = cy - (f * dot(v, view.up)) / z;
      if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue;
      const star = moment.stars[i]!;
      const r = starRadius(star.mag);
      // A slow, slight shimmer, each star in its own time; more when low, as in life.
      const shimmer = reducedMotion ? 1 : 1 - (0.07 + 0.13 * (1 - v[2])) * (0.5 + 0.5 * Math.sin(nowMs * 0.0031 + i * 2.4));
      const light = starLight(star.mag) * shimmer * shown;
      const color = star.mag < 0.9 ? ink.bright : star.mag < 2.3 ? ink.middling : ink.dim;
      if (star.mag < 2.3) glow(x, y, r * 5.5, color, light * (star.mag < 0.9 ? 0.8 : 0.45));
      if (overCamera) {
        ctx.fillStyle = ink.edge;
        ctx.globalAlpha = 0.5 * shown;
        disc(x, y, r + 1.4);
      }
      ctx.fillStyle = color;
      ctx.globalAlpha = light;
      disc(x, y, r);
      if (star.mag < 2.3) lamps.push(x, y, r + 1);
      if (star.name !== "" && star.mag < 2.1) {
        asks.push({ text: star.name, px: STAR_PX, color: ink.soft, x, y, halfW: r + 4, halfH: r + 3 });
      }
    }

    const body = (thing: SkyThing, isTarget: boolean): void => {
      const { kind, name } = thing.target;
      if (kind === "constellation" || kind === "spot" || thing.direction.altitudeDeg < 0) return;
      const p = project(thing.direction, view, lens);
      if (!p || !inView(p, 40)) return;
      let r = 4.6;
      if (kind === "moon") {
        // Half a degree is a pea at arm's length. Drawn a little large, so that
        // its shape can be seen; never moved.
        r = Math.max(13, f * Math.tan(0.26 * RAD));
        const lit = moonLook ? clamp(moonLook.illuminatedFraction, 0, 1) : 0.6;
        glow(p.x, p.y, r * 5, ink.moon, (0.3 + 0.55 * lit) * shown);
        if (moonLook) {
          const above = project({ azimuthDeg: thing.direction.azimuthDeg, altitudeDeg: thing.direction.altitudeDeg + 0.5 }, view, lens);
          const up = above ? Math.atan2(above.x - p.x, p.y - above.y) : tilt;
          ctx.fillStyle = ink.moonDark;
          ctx.globalAlpha = shown;
          disc(p.x, p.y, r);
          ctx.translate(p.x, p.y);
          ctx.rotate(moonLook.brightLimbRad + up);
          ctx.fillStyle = ink.moon;
          litPath(ctx, r, lit);
          ctx.fill();
          base();
        } else {
          glow(p.x, p.y, r * 1.8, ink.moon, shown);
        }
      } else {
        const color = ink.planets[name] ?? ink.bright;
        glow(p.x, p.y, r * 6, color, 0.9 * shown);
        if (overCamera) {
          ctx.fillStyle = ink.edge;
          ctx.globalAlpha = 0.5 * shown;
          disc(p.x, p.y, r + 1.6);
        }
        // Steady, and no brighter than told: a planet does not twinkle.
        ctx.fillStyle = color;
        ctx.globalAlpha = shown;
        disc(p.x, p.y, r);
      }
      taken.push({ x0: p.x - r, y0: p.y - r, x1: p.x + r, y1: p.y + r });
      if (isTarget) ring = { x: p.x, y: p.y, r: Math.max(34, r + 18), named: false };
      else asks.unshift({ text: thing.title, px: NAME_PX, color: ink.text, x: p.x, y: p.y, halfW: r + 5, halfH: r + 4 });
    };
    for (const thing of moment.things) {
      if (!target || thing.target.kind !== target.target.kind || thing.target.name !== target.target.name) body(thing, false);
    }
    if (target) {
      body(target, true);
      if ((target.target.kind === "constellation" || target.target.kind === "spot") && target.direction.altitudeDeg >= 0) {
        const p = project(target.direction, view, lens);
        if (p && inView(p, 60)) {
          // Round the whole figure, or as much of it as the screen will hold.
          const size = figure ? Math.max(figure.x1 - figure.x0, figure.y1 - figure.y0) * 0.54 : 60;
          // Measured from the middle of the glass, where it will stand, so that
          // it does not breathe with the hand, and so that its foot or its crown,
          // whichever has the more room, is clear of the words and can be named.
          const most = Math.min(w / 2 - Math.max(room.left, room.right) - 14, h / 2 - Math.min(room.top, room.bottom) - 30);
          ring = { x: p.x, y: p.y, r: clamp(size, 60, Math.max(60, most)), named: figure !== null };
        }
      }
      const at = ring as Ring | null;
      if (at) {
        // A small ring has its name beneath it; a great one carries it on its rim.
        asks.unshift({
          text: target.title, px: TITLE_PX, color: ink.goldText, must: true, x: at.x, y: at.y,
          ...(at.named ? { rim: at.r, slots: 2, halfW: 0, halfH: 0 } : { halfW: at.r + 8, halfH: at.r + 5 }),
        });
      } else if (figure && figure.x1 > 0 && figure.x0 < w && figure.y1 > 0 && figure.y0 < h) {
        // Its middle is still off the glass: name the part that shows.
        asks.unshift({
          text: target.title, px: TITLE_PX, color: ink.goldText, must: true,
          x: (clamp(figure.x0, 0, w) + clamp(figure.x1, 0, w)) / 2, y: clamp(figure.y1, 0, h), halfW: 0, halfH: 6,
        });
      }
    }
    if (moment.sun && !overCamera) {
      const p = project(moment.sun, view, lens);
      if (p && inView(p, 120)) glow(p.x, p.y, 120, ink.sun, shown);
    }
  }

  /* ————— the ground ————— */

  if (!overCamera && drop < far + 60) {
    level();
    ctx.globalAlpha = 1;
    let soil = mem.skies.get(`ground ${tone}`);
    if (!soil) {
      soil = ctx.createLinearGradient(0, 0, 0, 1);
      soil.addColorStop(0, ink.ground);
      soil.addColorStop(1, ink.groundDeep);
      mem.skies.set(`ground ${tone}`, soil);
    }
    // Low hills, the same ones each time round, so that turning looks like
    // turning. Under a degree and a half: nothing worth finding is that low.
    const facing = Math.atan2(view.forward[0], view.forward[1]) / RAD;
    ctx.beginPath();
    ctx.moveTo(-far * 4, drop + far * 3);
    ctx.lineTo(-far * 4, drop);
    if (lean > 0.05) {
      for (let az = Math.ceil((facing - 78) / 2) * 2; az <= facing + 78; az += 2) {
        const across = Math.tan((az - facing) * RAD);
        const a = az * RAD;
        const hill = 0.75 + 0.34 * Math.sin(3 * a + 1) + 0.22 * Math.sin(7 * a + 2.2) + 0.12 * Math.sin(16 * a);
        ctx.lineTo((f / lean) * across, drop - ((f / lean / lean) * Math.hypot(1, across) * hill * RAD));
      }
    }
    ctx.lineTo(far * 4, drop);
    ctx.lineTo(far * 4, drop + far * 3);
    ctx.closePath();
    ctx.fillStyle = ink.ground;
    ctx.fill();
    ctx.strokeStyle = ink.rim;
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = 0.55;
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Darker toward the feet, inside the outline just drawn.
    ctx.transform(1, 0, 0, f * 0.5, 0, drop + 1);
    ctx.fillStyle = soil;
    ctx.fillRect(-far * 4, 0, far * 8, 1);
    base();

    if (spoken > 0) {
      for (let i = 0; i < 8; i++) {
        const p = project({ azimuthDeg: i * 45, altitudeDeg: 0 }, view, lens);
        if (!p) continue;
        // Just under the line, on the earth.
        const x = p.x - Math.sin(tilt) * 24, y = p.y + Math.cos(tilt) * 24;
        asks.splice(target ? 1 : 0, 0, {
          text: COMPASS[i]!, px: i % 2 ? BETWEEN_PX : CARDINAL_PX, caps: true, color: i % 2 ? ink.other : ink.text,
          x, y: y - (i % 2 ? BETWEEN_PX : CARDINAL_PX) * 0.62, halfW: 0, halfH: 0, slots: 1,
        });
      }
    }
  }

  /* ————— names: placed first, so the ring can open for its own ————— */

  const labels = mem.labels;
  const mark = ring as Ring | null;
  const round = picture.found && sure && mark !== null && shown > 0;
  const words: Word[] = [];
  if (spoken > 0) {
    for (const ask of asks) {
      ctx.font = fontOf(ask.px, ask.caps);
      const halfW = ctx.measureText(ask.text).width / 2 + 4;
      const halfH = ask.px * 0.62;
      const last = labels.get(ask.text);
      let least = Infinity;
      let best: Word | null = null;
      for (let k = 0; k < (ask.slots ?? 4) && least > 0; k++) {
        let x = ask.x + (k === 2 ? ask.halfW + halfW : k === 3 ? -ask.halfW - halfW : 0);
        let y = ask.y + (ask.rim
          ? (k === 0 ? ask.rim : -ask.rim)
          : k === 0 ? ask.halfH + halfH : k === 1 ? -ask.halfH - halfH : 0);
        let slid = 0;
        if (ask.must) {
          const [px, py] = [x, y];
          const x0 = Math.max(EDGE, room.left) + halfW, y0 = Math.max(EDGE, room.top) + halfH;
          x = clamp(x, x0, Math.max(x0, w - Math.max(EDGE, room.right) - halfW));
          y = clamp(y, y0, Math.max(y0, h - Math.max(EDGE, room.bottom) - halfH));
          slid = Math.hypot(x - px, y - py);
        }
        const box = { x0: x - halfW, x1: x + halfW, y0: y - halfH, y1: y + halfH };
        if (box.x0 < EDGE || box.x1 > w - EDGE || box.y0 < EDGE || box.y1 > h - EDGE) continue;
        if (!taken.every((t) => apart(t, box))) continue;
        // Off the gold lines if it can be, and never over a bright star unless
        // it must. Where it stood last wins unless elsewhere is clearly
        // better, or a name would hop as the hand sways.
        let cost = 1 + k * 0.1 - (last && last.slot === k ? 1.05 : 0);
        let hidden = 0;
        for (let i = 0; i < lamps.length; i += 3) {
          const r = lamps[i + 2]!;
          if (lamps[i]! + r > box.x0 && lamps[i]! - r < box.x1 && lamps[i + 1]! + r > box.y0 && lamps[i + 1]! - r < box.y1) hidden++;
        }
        if (hidden > 0 && !ask.must) continue;
        // Pushed in from the edge it would stand on its own light or ring.
        if (slid > 1) cost += 1.5;
        cost += hidden * 4;
        for (let i = 0; i < gilt.length; i += 4) if (crosses(gilt[i]!, gilt[i + 1]!, gilt[i + 2]!, gilt[i + 3]!, box)) cost++;
        if (round && !ask.must && straddles(box, mark)) cost += 1.5;
        if (cost >= least) continue;
        least = cost;
        best = { ask, x, y, halfW, box, slot: k, since: last ? last.since : nowMs };
      }
      if (!best) continue;
      taken.push(best.box);
      words.push(best);
      labels.set(ask.text, { slot: best.slot, since: best.since, seen: nowMs });
    }
  }
  for (const [text, l] of labels) if (l.seen !== nowMs) labels.delete(text);

  /* ————— found ————— */

  const what = target ? `${target.target.kind} ${target.target.name}` : "";
  if (!picture.found || !sure || mem.foundWhat !== what) mem.foundAt = null;
  mem.foundWhat = what;
  if (round) {
    mem.foundAt ??= nowMs;
    const t = reducedMotion ? 1 : clamp((nowMs - mem.foundAt) / 900, 0, 1);
    const settled = 1 - (1 - t) ** 3;
    const r = mark.r * (1 + 0.6 * (1 - settled));
    // A great ring opens where its name is set, at the foot or the crown.
    const named = words[0]?.ask.rim ? words[0] : null;
    let from = 0, gap = 0;
    if (named && Math.abs(named.x - mark.x) < 1 && Math.abs(Math.abs(named.y - mark.y) - mark.r) < 1) {
      from = named.slot === 0 ? Math.PI / 2 : -Math.PI / 2;
      gap = Math.asin(Math.min(0.9, (named.halfW + 6) / r));
    }
    ctx.beginPath();
    ctx.arc(mark.x, mark.y, r, from + gap, from + TAU - gap);
    ctx.strokeStyle = ink.edge;
    ctx.lineWidth = 6;
    ctx.globalAlpha = 0.55 * settled * shown;
    ctx.stroke();
    ctx.strokeStyle = ink.gold;
    ctx.lineWidth = 10;
    ctx.globalAlpha = 0.14 * settled * shown;
    ctx.stroke();
    ctx.lineWidth = mark.named ? 2.2 : 3;
    ctx.globalAlpha = settled * shown;
    ctx.stroke();
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.strokeStyle = ink.edge;
  ctx.lineWidth = overCamera ? 5 : 3.5;
  for (const { ask, x, y, since } of words) {
    ctx.font = fontOf(ask.px, ask.caps);
    ctx.globalAlpha = spoken * (reducedMotion ? 1 : clamp((nowMs - since) / FADE_MS, 0, 1));
    ctx.strokeText(ask.text, x, y);
    ctx.fillStyle = ask.color;
    ctx.fillText(ask.text, x, y);
  }
  ctx.globalAlpha = 1;
}
