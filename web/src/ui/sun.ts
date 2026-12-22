/**
 * The sun — the instrument's only hour hand (DEC-004/DEC-008): a brand-gold
 * disc riding the dial band at the current civil time, with a faint
 * chart-annotation radial tying it to the face center.
 *
 * Paints SceneSun: an hour and a colour. The colour follows the light
 * (DEC-010) but that reckoning is the Scene's; the disc is simply filled
 * with what it is handed.
 *
 * By day it carries a halo in its own colour, because by day it is the light
 * of the page (DEC-073); the halo goes as the evening comes. Given the moon,
 * it also writes SUN beside itself, clear of the moon and of every numeral.
 */

/** The name's ink: the sun's gold, lifted until it clears AA at every hour and
 * stands apart from the paler leaf of the numerals. */
export const SUN_NAME_INK = "#FFC83A";

import { FACE, hourToAngle, pointOnCircle, TAU } from "./clockface";
import { allNumerals, labelFontPx, moonName, sparing, sunName, writeWord } from "./labels";
import { THEME } from "./theme";
import type { SceneMoon, SceneSun } from "../app/scene";

export function drawSun(
  ctx: CanvasRenderingContext2D,
  R: number,
  dpr: number,
  sun: SceneSun,
  moon?: SceneMoon,
  dialRotation = 0,
): void {
  const a = hourToAngle(sun.hours);
  const rMid = (R * (FACE.dialOuter + FACE.dialInner)) / 2;
  const pos = pointOnCircle(a, rMid);

  const midnight = dialRotation !== 0;
  const name = moon && sunName(R, dpr, sun.hours, moon.hours, midnight, moon.orbit);

  // Annotation radial: the sun is the hand. It breaks for any word in its way.
  ctx.save();
  if (moon && name) {
    ctx.rotate(-dialRotation);
    sparing(ctx, R, dpr, [...allNumerals(R, dpr, midnight), name, moonName(R, dpr, moon.hours, midnight, moon.orbit)]);
    ctx.rotate(dialRotation);
  }
  const from = pointOnCircle(a, R * FACE.sunAnnotationInner);
  ctx.lineWidth = 0.7 * dpr;
  ctx.strokeStyle = THEME.inkLow;
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(pos.x, pos.y);
  ctx.stroke();
  ctx.restore();

  if (sun.day > 0.01) {
    const halo = ctx.createRadialGradient(pos.x, pos.y, R * FACE.sunDisc * 0.8, pos.x, pos.y, R * FACE.sunGlow);
    halo.addColorStop(0, sun.color);
    halo.addColorStop(0.35, `${sun.color}66`);
    halo.addColorStop(1, `${sun.color}00`);
    ctx.globalAlpha = 0.8 * sun.day;
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, R * FACE.sunGlow, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = sun.color;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, R * FACE.sunDisc, 0, TAU);
  ctx.fill();
  ctx.lineWidth = 1 * dpr;
  ctx.strokeStyle = THEME.inkHi;
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, R * FACE.sunDisc, 0, TAU);
  ctx.stroke();
  ctx.globalAlpha = 1;

  if (name) {
    ctx.save();
    ctx.rotate(-dialRotation);
    writeWord(ctx, name, `600 ${labelFontPx(R, dpr)}px ${THEME.fontCaps}`, dpr, SUN_NAME_INK);
    ctx.restore();
  }
}
