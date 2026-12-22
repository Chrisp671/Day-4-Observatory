/**
 * The fiducial: the mark holding the hour the observer is actually living in.
 *
 * An astrolabe carries a fiducial — a fixed reference you read positions
 * against. Scrub the sun forward and it leaves this mark behind, so the gap
 * between them *is* how far you have travelled; live, the two sit together.
 *
 * It is a gnomon, not a cross. The cross belongs to the axis and to the sixth
 * hour (DEC-022); an index that says "you are here at 7pm" is a pointer, and
 * a pointer is all it should look like.
 *
 * Paints SceneMarks: the present hour and whether the viewer has travelled.
 * Deciding "travelled" belongs to the Scene, and the rule it applies is tested
 * there — `scene-core.test.ts` pins that the mark is live at the present and
 * holds when the viewer has travelled an hour away. This file only draws it.
 */
import { FACE, hourToAngle, pointOnCircle } from "./clockface";
import { THEME } from "./theme";
import { hoursCross } from "./passion";
import type { SceneBand, SceneMarks } from "../app/scene";

/** Clear space between the pointer and the cross, in CSS px. */
const AIR = 2;

/** The pointer: how far out its centre rides, and its size from there. The tip
 * is `tip` inward, the base `base` outward and `half` to each side. */
export interface Pointer {
  readonly angle: number;
  readonly centreR: number;
  readonly tip: number;
  readonly base: number;
  readonly half: number;
}

/**
 * It rides just outside the rim, and yields to the small cross over the
 * darkened hours: about one o'clock the two would share a place, and the cross
 * stays (DEC-073). Then the pointer steps outward along its own hour, still
 * aimed at it, until its tip is clear above the cross.
 */
export function pointerFor(R: number, dpr: number, nowHours: number, band?: SceneBand, dialRotation = 0): Pointer {
  const angle = hourToAngle(nowHours);
  const rOut = R * FACE.dialOuter;
  const width = rOut - R * FACE.dialInner;
  // The mark rides just outside the rim: live, the sun sits under it rather
  // than beneath it, so neither obscures the other.
  const arm = width * 0.56;
  const at = { angle, centreR: rOut + width * 0.62, tip: arm * 0.95, base: arm * 0.62, half: arm * 0.72 };
  const cross = band === undefined ? null : hoursCross(R, dpr, band);
  if (cross === null) return at;
  // The cross's box, seen along the pointer's own radius and across it.
  const along = cross.centre.x * Math.cos(angle) + cross.centre.y * Math.sin(angle);
  const across = cross.centre.y * Math.cos(angle) - cross.centre.x * Math.sin(angle);
  const c = Math.abs(Math.cos(angle + dialRotation));
  const s = Math.abs(Math.sin(angle + dialRotation));
  const reachAcross = cross.halfW * s + cross.halfH * c;
  const reachAlong = cross.halfW * c + cross.halfH * s;
  // On the far side of the dial it is across from nothing.
  if (along < 0 || Math.abs(across) >= at.half + reachAcross + AIR * dpr) return at;
  return { ...at, centreR: Math.max(at.centreR, along + reachAlong + AIR * dpr + at.tip) };
}

export function drawFiducial(
  ctx: CanvasRenderingContext2D,
  R: number,
  dpr: number,
  marks: SceneMarks,
  band?: SceneBand,
  dialRotation = 0,
): void {
  const { travelled } = marks;
  const p = pointerFor(R, dpr, marks.nowHours, band, dialRotation);
  const centre = pointOnCircle(p.angle, p.centreR);

  ctx.save();
  ctx.translate(centre.x, centre.y);
  ctx.rotate(p.angle + Math.PI / 2); // the gnomon points along the radius
  ctx.fillStyle = travelled ? THEME.sunlight : THEME.inkHi;
  // Full strength by day, when now is the brightest thing; at night it yields
  // a little to the moon (DEC-073).
  ctx.globalAlpha = 1 - 0.2 * marks.night;

  // A plain index: a wedge aimed at the hour it marks.
  ctx.beginPath();
  ctx.moveTo(0, p.tip);
  ctx.lineTo(-p.half, -p.base);
  ctx.lineTo(p.half, -p.base);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;
}
