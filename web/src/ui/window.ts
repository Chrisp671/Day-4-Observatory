/**
 * The window: tonight's true sky over the viewer's own hill, edge to edge.
 *
 * Unlike the finder's glass (ui/skyview.ts), nobody is matching this against
 * the sky through a camera, so it is stereographic: a wide view that keeps
 * small shapes true, where a camera's projection would stretch them.
 *
 * Only what a bare eye could see is drawn (SkyMoment has already decided), so
 * the real sky is never a disappointment after the picture. The one liberty is
 * the Moon's size, which every painter takes. Stars twinkle more toward the
 * horizon and planets hardly at all, because that is how to tell them apart.
 *
 * The near hill and the two people do not turn with the sky: they are us.
 */
import type { SkyFigure, SkyMoment } from "../app/findit-contract";
import type { SkyDirection } from "../app/tonight-contract";
import { PLANET_COLORS, THEME } from "./theme";

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
export const smooth = (x: number, from: number, to: number): number => {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export interface Pane {
  readonly width: number;
  readonly height: number;
  /** Where the ground begins, CSS px from the top: the true horizon at rest. */
  readonly groundY: number;
}
/** Where the viewer is facing. */
export interface Gaze { readonly azimuthDeg: number; readonly pitchDeg: number }
export interface Point { readonly x: number; readonly y: number }

/** Looking level enough that the horizon rests on the hill. */
export const REST_PITCH = 34;
export const MAX_PITCH = 72;
/** The middle of the view stands this far down the sky's part of the page. */
const EYE = 0.52;

/** Pixels per radian at the middle: the resting horizon lands on the hill. */
export const scaleOf = (p: Pane): number => (p.groundY * (1 - EYE)) / (2 * Math.tan((REST_PITCH / 2) * RAD));

/** Stereographic. Null for what is well behind the viewer. */
export function place(d: SkyDirection, gaze: Gaze, pane: Pane): Point | null {
  const turn = (d.azimuthDeg - gaze.azimuthDeg) * RAD;
  const a = d.altitudeDeg * RAD, p = gaze.pitchDeg * RAD;
  const z = Math.sin(a) * Math.sin(p) + Math.cos(a) * Math.cos(p) * Math.cos(turn);
  if (z < -0.5) return null;
  const k = (2 * scaleOf(pane)) / (1 + z);
  return {
    x: pane.width / 2 + k * Math.cos(a) * Math.sin(turn),
    y: pane.groundY * EYE - k * (Math.sin(a) * Math.cos(p) - Math.cos(a) * Math.sin(p) * Math.cos(turn)),
  };
}

/** Face a thing: level if it can be seen so, otherwise look up until it stands
 * clear of whatever is written across the top `clearY` px. */
export function gazeAt(d: SkyDirection, pane: Pane, clearY = 0): Gaze {
  let pitchDeg = REST_PITCH;
  while (pitchDeg < MAX_PITCH && (place(d, { azimuthDeg: d.azimuthDeg, pitchDeg }, pane)?.y ?? 0) < clearY) pitchDeg++;
  return { azimuthDeg: d.azimuthDeg, pitchDeg };
}

/* ————— the air ————— */

type Rgb = readonly [number, number, number];
interface Air { readonly sun: number; readonly top: Rgb; readonly mid: Rgb; readonly low: Rgb; readonly glow: Rgb; readonly glowing: number }
/** The sky's own colours at each height of the Sun, darkest first. */
const AIR: readonly Air[] = [
  { sun: -18, top: [7, 17, 43], mid: [15, 36, 76], low: [43, 78, 124], glow: [120, 120, 160], glowing: 0 },
  { sun: -12, top: [8, 18, 46], mid: [22, 46, 92], low: [66, 98, 146], glow: [214, 138, 112], glowing: 0.4 },
  { sun: -6, top: [20, 42, 88], mid: [54, 88, 142], low: [150, 150, 176], glow: [255, 164, 96], glowing: 0.85 },
  { sun: 0, top: [44, 88, 146], mid: [110, 150, 192], low: [240, 206, 164], glow: [255, 190, 110], glowing: 1 },
  { sun: 12, top: [34, 98, 172], mid: [92, 156, 214], low: [186, 218, 238], glow: [255, 240, 200], glowing: 0.5 },
];
export function airAt(sunAltDeg: number): Omit<Air, "sun"> {
  let i = 1;
  while (i < AIR.length - 1 && sunAltDeg > AIR[i]!.sun) i++;
  const a = AIR[i - 1]!, b = AIR[i]!;
  const t = clamp((sunAltDeg - a.sun) / (b.sun - a.sun), 0, 1);
  const rgb = (x: Rgb, y: Rgb): Rgb => [mix(x[0], y[0], t), mix(x[1], y[1], t), mix(x[2], y[2], t)];
  return { top: rgb(a.top, b.top), mid: rgb(a.mid, b.mid), low: rgb(a.low, b.low), glow: rgb(a.glow, b.glow), glowing: mix(a.glowing, b.glowing, t) };
}
const css = (c: Rgb, alpha = 1): string => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha})`;

/* ————— the picture ————— */

/** The colours an eye really notices in the brightest stars. */
const TINT: Readonly<Record<string, string>> = {
  Betelgeuse: "#FFC79A", Aldebaran: "#FFCB9C", Antares: "#FFB48C", Arcturus: "#FFD3A0", Pollux: "#FFE0B8",
  Capella: "#FFF0CC", Rigel: "#D2E2FF", Sirius: "#E6EFFF", Vega: "#DCE8FF", Spica: "#D2E2FF", Regulus: "#DCE8FF",
};

export interface WindowPicture {
  readonly pane: Pane;
  readonly gaze: Gaze;
  readonly moment: SkyMoment;
  readonly sun: SkyDirection;
  /** The figure lit in gold, and how much of it is drawn, 0 to 1. */
  readonly figure: SkyFigure | null;
  readonly drawn: number;
  /** What the child is pointing at. */
  readonly chosen: SkyDirection | null;
  /** 0 at dusk to 1 with every star out: the opening. */
  readonly nightfall: number;
  /** Seconds, for the twinkle; held still for reduced motion. */
  readonly seconds: number;
  /** The words over the sky: no name and no star is drawn behind them. */
  readonly words: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number } | null;
  readonly drawMoon: (ctx: CanvasRenderingContext2D, x: number, y: number, r: number) => void;
}

/** A repeatable 0..1 for a whole number. */
const chance = (n: number): number => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

let speck: HTMLCanvasElement | null = null;
/** Fine noise, so a long dark gradient does not fall into bands. */
function grain(doc: Document): HTMLCanvasElement | null {
  if (speck !== null) return speck;
  const c = doc.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (g === null) return null;
  const data = g.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i++) {
    data.data.fill(chance(i) * 255, i * 4, i * 4 + 3);
    data.data[i * 4 + 3] = 13;
  }
  g.putImageData(data, 0, 0);
  return (speck = c);
}

export function paintWindow(ctx: CanvasRenderingContext2D, pic: WindowPicture, dpr: number): void {
  const { pane, gaze, moment } = pic;
  const { width: w, height: h, groundY } = pane;
  if (!(w > 0 && h > 0 && groundY > 0)) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.lineCap = ctx.lineJoin = "round";
  const F = scaleOf(pane);
  const at = (d: SkyDirection): Point | null => place(d, gaze, pane);
  const glow = (x: number, y: number, r: number, color: Rgb, alpha: number): void => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, css(color, alpha));
    g.addColorStop(0.35, css(color, alpha * 0.36));
    g.addColorStop(1, css(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };

  /* the air */
  const sunAlt = mix(-3, pic.sun.altitudeDeg, pic.nightfall);
  const air = airAt(sunAlt);
  const horizonY = at({ azimuthDeg: gaze.azimuthDeg, altitudeDeg: 0 })?.y ?? groundY;
  const sky = ctx.createLinearGradient(0, horizonY - F * 1.6, 0, horizonY);
  sky.addColorStop(0, css(air.top));
  sky.addColorStop(0.55, css(air.mid));
  sky.addColorStop(1, css(air.low));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const set = at({ azimuthDeg: pic.sun.azimuthDeg, altitudeDeg: Math.max(-2, sunAlt) });
  if (set !== null && air.glowing > 0) {
    ctx.save();
    ctx.translate(set.x, set.y);
    ctx.scale(1.9, 0.8);
    glow(0, 0, F * 0.95, air.glow, 0.75 * air.glowing);
    ctx.restore();
  }
  const moonThing = moment.things.find((t) => t.target.kind === "moon");
  const moonAt = moonThing ? at(moonThing.direction) : null;
  const moonUp = moonAt !== null ? pic.nightfall : 0;
  if (moonAt !== null) glow(moonAt.x, moonAt.y, F * 0.8, [150, 184, 232], 0.3 * moonUp);

  /* the figures: barely there, except the one asked for */
  const trace = (lines: readonly (readonly SkyDirection[])[], share: number): void => {
    ctx.beginPath();
    let left = share * lines.reduce((n, l) => n + Math.max(0, l.length - 1), 0);
    for (const line of lines) {
      for (let i = 1; i < line.length && left > 0; i++, left--) {
        const a = at(line[i - 1]!), b = at(line[i]!);
        if (a === null || b === null || Math.hypot(a.x - b.x, a.y - b.y) > F) continue;
        const t = Math.min(1, left);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(mix(a.x, b.x, t), mix(a.y, b.y, t));
      }
    }
    ctx.stroke();
  };
  const linesIn = smooth(pic.nightfall, 0.75, 1);
  ctx.strokeStyle = "#BFD3EC";
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.2 * linesIn;
  for (const f of moment.figures) if (f.name !== pic.figure?.name) trace(f.lines, 1);
  if (pic.figure !== null) {
    ctx.strokeStyle = "#F7DE93";
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.9 * linesIn;
    trace(pic.figure.lines, pic.drawn);
  }
  ctx.globalAlpha = 1;

  /* the stars, brightest first to come out */
  const limit = mix(-2, 5, pic.nightfall);
  moment.stars.forEach((s, i) => {
    const out = smooth(limit - s.mag, 0, 1.2);
    if (out === 0) return;
    const p = at(s.direction);
    if (p === null || p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > groundY + 40 || within(pic, p.x, p.y, 4)) return;
    // Nor behind the brand and the place.
    if (p.y < 58 && (p.x < 165 || p.x > w - 175)) return;
    const low = 1 - smooth(s.direction.altitudeDeg, 8, 60);
    const beat = Math.sin(pic.seconds * (2.1 + 3 * chance(i)) + i * 1.7) * Math.sin(pic.seconds * (1.3 + chance(i + 9)) + i);
    const light = out * clamp(1.08 - 0.13 * s.mag, 0.5, 1) * (1 + (0.1 + 0.28 * low) * beat);
    const r = clamp(2.75 - 0.47 * s.mag, 0.95, 3.5);
    if (s.mag < 1.6) glow(p.x, p.y, r * 6, [190, 212, 255], clamp(0.34 * light, 0, 1));
    ctx.globalAlpha = clamp(light, 0, 1);
    ctx.fillStyle = TINT[s.name] ?? (s.mag < 2 ? "#FBFAFF" : "#DCE7F7");
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  });

  /* the wanderers, which hold steady */
  for (const t of moment.things) {
    if (t.target.kind !== "planet") continue;
    const p = at(t.direction);
    if (p === null) continue;
    const out = smooth(pic.nightfall, 0.1, 0.45);
    const color = PLANET_COLORS[t.target.name] ?? THEME.moonlight;
    const rgb: Rgb = [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)];
    glow(p.x, p.y, 34, rgb, 0.6 * out);
    ctx.globalAlpha = out;
    ctx.fillStyle = "#FFFDF6";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (moonAt !== null) {
    // It passes behind the brand and the place, as a moon behind a cloud.
    const under = moonAt.y < 84 && (moonAt.x < 190 || moonAt.x > w - 200);
    ctx.globalAlpha = under ? 0.16 : 1;
    pic.drawMoon(ctx, moonAt.x, moonAt.y, clamp(F * 0.062, 18, 30));
    ctx.globalAlpha = 1;
  }

  const dots = grain(ctx.canvas.ownerDocument);
  const weave = dots === null ? null : ctx.createPattern(dots, "repeat");
  if (weave !== null) {
    ctx.globalCompositeOperation = "overlay";
    ctx.fillStyle = weave;
    ctx.fillRect(0, 0, w, groundY + 60);
    ctx.globalCompositeOperation = "source-over";
  }

  names(ctx, pic, at);
  land(ctx, pic, at, air, moonUp);
}

const within = ({ words: b }: WindowPicture, x: number, y: number, by: number, half = 0): boolean =>
  b !== null && x + half > b.x0 - by && x - half < b.x1 + by && y > b.y0 - by && y < b.y1 + by;

/** The name beside each thing, the easiest first, none over another. */
function names(ctx: CanvasRenderingContext2D, pic: WindowPicture, at: (d: SkyDirection) => Point | null): void {
  const { pane, moment } = pic;
  const shown = smooth(pic.nightfall, 0.8, 1);
  if (shown === 0) return;
  const px = pane.width > 700 ? 24 : 21;
  ctx.font = `700 ${px}px Cormorant, Georgia, serif`;
  ctx.textBaseline = "middle";
  ctx.globalAlpha = shown;
  ctx.shadowColor = "rgba(3,8,20,.9)";
  ctx.shadowBlur = 6 * (ctx.getTransform().a || 1);
  // The two people keep their own place against the sky.
  const tall = 78 * sizeOf(pane) + crest(pane.width * 0.74, pane.width);
  const taken: number[][] = [];
  const body = [pane.width * 0.74 - 40 * sizeOf(pane), pane.width * 0.74 + 30 * sizeOf(pane)] as const;
  for (const t of moment.things) {
    const p = at(t.direction);
    if (p === null) continue;
    const half = ctx.measureText(t.title).width / 2;
    const off = t.target.kind === "moon" ? 44 : t.target.kind === "planet" ? 24 : 30;
    // A figure is named beneath its lowest star, never across its own lines.
    const lines = moment.figures.find((f) => f.name === t.target.name)?.lines.flat() ?? [];
    const feet = lines.map((d) => at(d)?.y ?? 0).filter((v) => Math.abs(v - p.y) < 180);
    const x = p.x;
    let y = Math.max(p.y + off, ...feet.map((v) => v + 20));
    // No room beneath, so it goes above.
    if (y > pane.groundY - crest(x, pane.width) - 22) y = p.y - off;
    if (x - half < 6 || x + half > pane.width - 6 || p.y > pane.groundY - 24 || y < 64 || within(pic, x, y, 14, half)) continue;
    if (y > pane.groundY - tall && x + half > body[0] && x - half < body[1]) continue;
    if (taken.some((b) => x + half > b[0]! - 8 && x - half < b[1]! + 8 && Math.abs(y - b[2]!) < px)) continue;
    taken.push([x - half, x + half, y]);
    ctx.textAlign = "center";
    ctx.fillStyle = pic.figure?.name === t.target.name ? "#F7DE93" : "#F3ECDA";
    ctx.fillText(t.title, x, y);
  }
  ctx.shadowBlur = 0;
  ctx.shadowColor = "transparent";
  ctx.globalAlpha = 1;
}

/* ————— the ground ————— */

const COMPASS = ["North", "Northeast", "East", "Southeast", "South", "Southwest", "West", "Northwest"] as const;

/** Far hills by bearing, in degrees above the horizon, so they turn with the sky. */
export const ridge = (azimuthDeg: number): number => {
  const a = azimuthDeg * RAD;
  return 2.6 + 1.1 * Math.sin(a * 3 + 1) + 0.7 * Math.sin(a * 7 + 2.2) + 0.35 * Math.sin(a * 17) + 0.16 * Math.sin(a * 41 + 0.6);
};

/** The near hill's crest, in px above the ground line. */
export const crest = (x: number, width: number): number => {
  const t = x / width;
  const span = clamp(width / 390, 1, 1.7);
  return span * (10 + 20 * Math.exp(-(((t - 0.76) / 0.26) ** 2)) + 5 * Math.sin(t * 5.2 + 0.4));
};

/** How large the two people stand: never so tall that they fill a short sky. */
const sizeOf = (p: Pane): number => clamp(Math.min(p.width / 390, p.groundY / 330), 0.62, 1.5);

function land(ctx: CanvasRenderingContext2D, pic: WindowPicture, at: (d: SkyDirection) => Point | null, air: Omit<Air, "sun">, moonlit: number): void {
  const { pane, gaze } = pic;
  const { width: w, height: h, groundY } = pane;
  // Distance is lighter: the far ridge takes on some of the air behind it.
  const far: Rgb = [mix(9, air.low[0], 0.24), mix(20, air.low[1], 0.24), mix(40, air.low[2], 0.24)];
  ctx.fillStyle = css(far);
  ctx.beginPath();
  ctx.moveTo(-10, h);
  const reach = Math.min(100, (Math.atan(w / 2 / (2 * scaleOf(pane))) * 2) / RAD + 25);
  for (let d = -reach; d <= reach; d += 0.8) {
    const p = at({ azimuthDeg: gaze.azimuthDeg + d, altitudeDeg: ridge(gaze.azimuthDeg + d) });
    // A wide view lifts the horizon at its ends; far hills must stay hills.
    if (p !== null) ctx.lineTo(p.x, groundY - 58 * Math.tanh((groundY - p.y) / 58));
  }
  ctx.lineTo(w + 10, h);
  ctx.closePath();
  ctx.fill();

  ctx.font = "700 18px Cormorant, Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#E3EBF5";
  COMPASS.forEach((word, i) => {
    const p = at({ azimuthDeg: i * 45, altitudeDeg: 0 });
    // Clear of the two people, and only while the horizon itself is in view.
    if (p === null || p.x < 44 || p.x > w * 0.6 || p.y > groundY + 24 || p.y < groundY - 58) return;
    ctx.fillText(word, p.x, groundY - crest(p.x, w) - 24);
  });

  const near = ctx.createLinearGradient(0, groundY - 30, 0, h);
  near.addColorStop(0, "#0A1526");
  near.addColorStop(0.22, "#070F1D");
  near.addColorStop(1, "#040913");
  const top = (x: number): number => groundY - crest(x, w);
  ctx.fillStyle = near;
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w + 6; x += 6) ctx.lineTo(x, top(x));
  ctx.lineTo(w + 6, h);
  ctx.closePath();
  ctx.fill();
  // Grass along the crest, leaning with one wind.
  ctx.strokeStyle = "#0A1526";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let x = 1, i = 0; x < w; x += 2.6 + 3 * chance(i + 40), i++) {
    const tall = 3 + 7 * chance(i) ** 2;
    const sway = 1.6 + 1.2 * Math.sin(pic.seconds * 0.9 + x * 0.03);
    ctx.moveTo(x, top(x) + 2);
    ctx.quadraticCurveTo(x + sway * 0.3, top(x) - tall * 0.6, x + sway, top(x) - tall);
  }
  ctx.stroke();

  const size = sizeOf(pane);
  people(ctx, w * 0.74, top, size, pic.chosen === null ? null : at(pic.chosen), moonlit);
}

/** A grown-up and a child, drawn from behind. The child points to the thing. */
function people(
  ctx: CanvasRenderingContext2D, x: number, top: (x: number) => number, size: number, target: Point | null, moonlit: number,
): void {
  const ink = "#050B16";
  const stand = (px: number, tall: number, paint: () => void): void => {
    ctx.save();
    ctx.translate(px, top(px) + 3);
    ctx.scale(tall, tall);
    if (moonlit > 0) {
      // Moonlight catches one edge of them, so they stand off the dark.
      ctx.fillStyle = ctx.strokeStyle = "#7F9CC4";
      ctx.globalAlpha = 0.9 * moonlit;
      ctx.translate(-0.7, -0.8);
      paint();
      ctx.translate(0.7, 0.8);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = ctx.strokeStyle = ink;
    paint();
    ctx.restore();
  };
  const limb = (width: number, ...pts: readonly (readonly [number, number])[]): void => {
    ctx.lineWidth = width;
    ctx.beginPath();
    pts.forEach(([a, b], i) => (i === 0 ? ctx.moveTo(a, b) : ctx.lineTo(a, b)));
    ctx.stroke();
  };
  const gap = 27 * size;

  // The grown-up: a long coat, weight on one leg, a hand on the child's shoulder.
  stand(x + gap / 2, size, () => {
    limb(6.4, [-3.6, -26], [-4.6, 0]);
    limb(6.4, [4, -26], [5.4, 0]);
    ctx.beginPath();
    ctx.moveTo(-9.5, -52);
    ctx.bezierCurveTo(-7, -57, 7, -57, 9.5, -52);
    ctx.bezierCurveTo(11, -42, 9.6, -30, 11.5, -19);
    ctx.quadraticCurveTo(0, -15.500, -10.5, -19);
    ctx.bezierCurveTo(-8.4, -30, -11, -42, -9.5, -52);
    ctx.fill();
    limb(5, [8.6, -51], [12, -39], [10.4, -27]);
    limb(5, [-8, -51], [-15, -42], [-22, -35.5]);
    limb(6, [0, -54], [0.8, -61]);
    ctx.beginPath();
    ctx.ellipse(1, -65, 5.7, 6.7, 0.12, 0, TAU);
    ctx.fill();
  });

  // The child, up on their toes.
  const cx = x - gap / 2;
  const aim = target === null ? null : Math.atan2(target.y - (top(cx) - 30 * size), target.x - cx);
  stand(cx, size, () => {
    limb(4.6, [-2.6, -17], [-3.4, 0]);
    limb(4.6, [2.6, -17], [3.6, 0]);
    ctx.beginPath();
    ctx.moveTo(-6, -32);
    ctx.quadraticCurveTo(0, -36, 6, -32);
    ctx.quadraticCurveTo(6, -22, 8, -12.5);
    ctx.quadraticCurveTo(0, -10, -8, -12.5);
    ctx.quadraticCurveTo(-6, -22, -6, -32);
    ctx.fill();
    // Never below level: an arm held out to the ground would be pointing at nothing.
    const way = aim === null ? -2.2 : clamp(aim > Math.PI / 2 ? -Math.PI : aim, -Math.PI + 0.2, -0.25);
    const from = way < -Math.PI / 2 ? -5 : 5;
    limb(3.6, [from, -31], [from + 17 * Math.cos(way), -31 + 17 * Math.sin(way)]);
    limb(3.6, [-from, -31], [-from * 1.7, -19]);
    limb(3.6, [0, -34], [0, -38]);
    ctx.beginPath();
    ctx.ellipse(-0.5, -42, 5, 5.6, -0.15, 0, TAU);
    ctx.fill();
  });
}
