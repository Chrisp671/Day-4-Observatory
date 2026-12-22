/**
 * The rete — the planet rings outside the band ("the rings are a nice visual
 * cue to show me how long something is gonna be up", Parker, DEC-031; the
 * original's most-loved element, archived in analysis/observatory/original-app).
 *
 * The band is the Sun's sphere. Outside it the five rings step outward in
 * the true order from the Sun — Mercury first, then Venus, Mars, Jupiter,
 * Saturn — each spanning the hours its planet is above the horizon this
 * calendar day, with a gold diamond at its peak. No words on the dial: the
 * TONIGHT ledger is the legend, in the same order.
 *
 * Paints Scene.rete and nothing more. Each SceneRing arrives with its radius
 * (a fraction of R), its colour, its rise, set and peak in dial hours, and
 * its weight already judged — honest by night and day, or one ring lit and
 * the rest yielding. Ring order, planet colours, the night-overlap rule and
 * the tap that lights a ring all live on the far side of the seam; here a
 * weight is a stroke width, an alpha and, for the lit ring, a glow.
 */
import { hourToAngle, pointOnCircle } from "./clockface";
import { goldLeaf, THEME } from "./theme";
import type { RingWeight, SceneRing } from "../app/scene";

/** The dark bed under every ring, as colour and alpha, so the contrast gate
 * (DEC-053, contrast.test.ts) measures a ring on the bed it is actually drawn
 * on and not on the bare sky. Both keels below are derived from it, so the gate
 * can never measure a bed the painter does not draw. */
export const RING_KEEL = { color: THEME.keel, alpha: 0.55 } as const;
/** "#040A16" → "4,10,22": the keel colour as the channels of an rgba(). */
export const keelChannels = (hex: string): string =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",");
const KEEL = `rgba(${keelChannels(RING_KEEL.color)},${RING_KEEL.alpha})`;
const KEEL_DEEP = `rgba(${keelChannels(RING_KEEL.color)},0.8)`;

const STROKE: Readonly<Record<RingWeight, { readonly width: number; readonly alpha: number }>> = {
  lit: { width: 2.4, alpha: 1 },
  bright: { width: 1.6, alpha: 0.92 },
  faint: { width: 1.6, alpha: 0.32 },
  dim: { width: 1.6, alpha: 0.24 },
};

/** The weight ladder, dimmest last — "honest by night and day" (DEC-036). */
export const RING_STROKE = STROKE;

/**
 * How much of its night strength a ring keeps (DEC-073). By day the sun leads,
 * so every ring recedes to half; the lit one keeps enough to stay readable at
 * every hour. Through dusk they come up with the real solar altitude.
 */
export function ringPresence(weight: RingWeight, night: number): number {
  const day = weight === "lit" ? 0.92 : 0.5;
  return day + (1 - day) * night;
}

/**
 * How many hours of the dial one ring spans, from rise to set.
 *
 * The scene hands over plain local hours, so a planet that rises at 23:58 and
 * sets at 14:22 tomorrow arrives with `setHours < riseHours`. **That is correct,
 * not a bug**: the dial is cyclic and `ctx.arc` sweeps clockwise and wraps at a
 * full turn, so `arc(a0, a1)` with `a1 < a0` draws the sweep the long way
 * round — which for a body up across midnight is the right way round. About 46%
 * of rise/set pairs cross midnight, so this is the common case, not an edge one.
 *
 * **Do not "fix" this by normalising the end below the start.** Doing so would
 * draw a planet that is up 14 hours as a 10-hour arc the wrong side of the dial.
 * The same reasoning gives `bandArcs` its `+ 24` in dial.ts.
 */
export function ringSweepHours(riseHours: number, setHours: number): number {
  return (((setHours - riseHours) % 24) + 24) % 24;
}

/** A small radially-aligned diamond, centred on the ring at `angle`. */
function diamond(
  ctx: CanvasRenderingContext2D,
  angle: number,
  r: number,
  halfLong: number,
  halfWide: number,
): void {
  const p = pointOnCircle(angle, r);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(halfLong, 0);
  ctx.lineTo(0, halfWide);
  ctx.lineTo(-halfLong, 0);
  ctx.lineTo(0, -halfWide);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawRete(
  ctx: CanvasRenderingContext2D,
  R: number,
  dpr: number,
  rete: readonly SceneRing[],
): void {
  ctx.save();
  ctx.lineCap = "round";

  for (const ring of rete) {
    const r = R * ring.radius;
    const a0 = hourToAngle(ring.riseHours);
    const a1 = hourToAngle(ring.setHours);
    const { width } = STROKE[ring.weight];
    const presence = ringPresence(ring.weight, ring.night ?? 1);
    const alpha = STROKE[ring.weight].alpha * presence;
    const isLit = ring.weight === "lit";

    // Keel: a dark bed under the colour so it holds against the field.
    ctx.globalAlpha = presence;
    ctx.strokeStyle = KEEL;
    ctx.lineWidth = (width + 1.6) * dpr;
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a1);
    ctx.stroke();

    // The planet's own colour; the lit ring glows a little
    // after dark, and never enough to rival the sun, the moon or the cross.
    ctx.save();
    if (isLit) {
      ctx.shadowColor = ring.color;
      ctx.shadowBlur = 2.5 * dpr * (ring.night ?? 1);
    }
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = width * dpr;
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a1);
    ctx.stroke();
    ctx.restore();

    // Peak mark: a gold diamond, long axis radial, on a dark keel diamond.
    if (ring.peakHours !== null) {
      const ta = hourToAngle(ring.peakHours);
      const halfLong = R * 0.016;
      const halfWide = R * 0.010;
      const py = pointOnCircle(ta, r).y;
      ctx.globalAlpha = (ring.weight === "dim" ? 0.35 : 1) * presence;
      ctx.fillStyle = KEEL_DEEP;
      diamond(ctx, ta, r, halfLong + 1.2 * dpr, halfWide + 1.2 * dpr);
      ctx.fillStyle = goldLeaf(ctx, py - halfLong, py + halfLong);
      diamond(ctx, ta, r, halfLong, halfWide);
    }
  }

  ctx.restore();
  ctx.globalAlpha = 1;
}
