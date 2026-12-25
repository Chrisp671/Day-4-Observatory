/**
 * Twelve-hour time, everywhere a human reads it (REQ-012).
 *
 * "Most astronomers don't use military time" — Parker, watching himself
 * translate 2100 into 9 o'clock. The engine keeps 24-hour math internally;
 * this module owns the words: 12:00 am is midnight, 12:00 pm is noon.
 */
import { civil, civilIn } from "../engine/civil";

/** "9:07 pm", "12:00 am" (midnight), "12:30 pm" (after noon). By the page's clock, or by that of a zone. */
export function fmt12(unixMillis: number, tz?: string): string {
  const d = tz === undefined ? civil(unixMillis) : civilIn(tz, unixMillis);
  const h24 = d.hour;
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  const m = String(d.minute).padStart(2, "0");
  return `${h}:${m} ${h24 < 12 ? "am" : "pm"}`;
}

/** For running text: a time never breaks across two lines. */
export const unbroken = (words: string): string => words.replace(/(\d) (am|pm)\b/g, "$1\u00a0$2");

/** Compact form for tight cells: "9:07p", "12:00a". */
export function fmt12c(unixMillis: number): string {
  const d = civil(unixMillis);
  const h24 = d.hour;
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  const m = String(d.minute).padStart(2, "0");
  return `${h}:${m}${h24 < 12 ? "a" : "p"}`;
}

/** With seconds, for the corner clock: "5:08:29 pm". */
export function fmt12s(unixMillis: number): string {
  const d = civil(unixMillis);
  const h24 = d.hour;
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  const m = String(d.minute).padStart(2, "0");
  const s = String(d.second).padStart(2, "0");
  return `${h}:${m}:${s} ${h24 < 12 ? "am" : "pm"}`;
}
