/** One piece of the true sky, small enough for a card. */
import { STAR_TINT, WINDOW } from "../ui/theme";
import { place } from "../ui/window";
import type { SkyFigure, SkyStar } from "./findit-contract";
import type { SkyDirection } from "./tonight-contract";

/** A thing among its own stars, as it hangs in the sky at that moment, to fill a card. */
export function drawPatch(canvas: HTMLCanvasElement, aim: SkyDirection, f: SkyFigure | null, stars: readonly SkyStar[], dpr: number): void {
  const ctx = canvas.getContext("2d"), w = canvas.width, h = canvas.height;
  if (ctx === null) return;
  const flat = { width: 0, height: 0, groundY: 100 }, gaze = { azimuthDeg: aim.azimuthDeg, pitchDeg: aim.altitudeDeg };
  const at = (d: SkyDirection) => place(d, gaze, flat);
  const pts = (f?.lines.flat() ?? [aim]).map(at).filter((p) => p !== null);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = 20 * dpr;
  // Never closer than about fifteen degrees, or a small thing would be lost among nothing.
  const k = Math.min((w - pad * 2) / Math.max(x1 - x0, 20), (h - pad * 2) / Math.max(y1 - y0, 20));
  const on = (d: SkyDirection): readonly [number, number] | null => {
    const p = at(d);
    return p === null ? null : [w / 2 + (p.x - (x0 + x1) / 2) * k, h / 2 + (p.y - (y0 + y1) / 2) * k];
  };
  ctx.strokeStyle = WINDOW.chosen;
  ctx.lineWidth = 1.8 * dpr;
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  for (const l of f?.lines ?? []) l.forEach((d, i) => { const p = on(d); if (p !== null) { if (i === 0) ctx.moveTo(...p); else ctx.lineTo(...p); } });
  ctx.stroke();
  ctx.globalAlpha = 1;
  for (const s of stars) {
    const p = on(s.direction);
    if (p === null || p[0] < 0 || p[0] > w || p[1] < 0 || p[1] > h) continue;
    const r = Math.min(4.6, Math.max(1.1, 3.9 - 0.72 * s.mag)) * dpr;
    ctx.fillStyle = STAR_TINT[s.name] ?? (s.mag < 2 ? WINDOW.star : WINDOW.faint);
    if (s.mag < 2.2) { ctx.globalAlpha = 0.22; ctx.beginPath(); ctx.arc(...p, r * 2.5, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
    ctx.beginPath(); ctx.arc(...p, r, 0, 7); ctx.fill();
  }
}
