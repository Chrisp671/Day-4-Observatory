/**
 * The moon's quarters — new, first quarter, full, last quarter — as true
 * instants, for the rail's PHASE step (DEC-057, REQ-005).
 *
 * A quarter is the instant the moon's ecliptic longitude leads the sun's by a
 * multiple of 90°. They are not evenly spaced: the moon's eccentric orbit puts
 * them anywhere from about 6.6 to 8.4 days apart, so adding a mean quarter of
 * the synodic month (7.38 d) lands up to a day away from the event the step is
 * named for. This module asks astronomy-engine for the event itself.
 */
import { MoonPhase, SearchMoonPhase } from "astronomy-engine";

/**
 * How far past the start the search begins. A step that lands on a quarter
 * leaves the clock on that instant (to the millisecond; the engine finds it to
 * 0.1 s), so a second press must not find the same event again. One second
 * clears the engine's tolerance and is invisible beside a week-long step.
 */
const NUDGE_MILLIS = 1000;
/** Quarters are never more than about 8.4 days apart; ten days always reaches one. */
const WINDOW_DAYS = 10;

/**
 * The first true quarter strictly after `unixMillis` (dir 1) or strictly
 * before it (dir -1), as unix milliseconds. Repeated calls fed their own
 * answer walk the quarters one at a time, in either direction.
 */
export function quarterMoon(unixMillis: number, dir: 1 | -1): number {
  const start = new Date(unixMillis + dir * NUDGE_MILLIS);
  // Sun-moon elongation, 0..360: 0 new, 90 first quarter, 180 full, 270 last.
  const quarter = Math.floor(MoonPhase(start) / 90);
  // Forward seeks the next multiple of 90°; backward, the one just passed.
  const target = ((dir === 1 ? quarter + 1 : quarter) % 4) * 90;
  const hit = SearchMoonPhase(target, start, dir * WINDOW_DAYS);
  if (hit === null) throw new Error(`no moon quarter within ${WINDOW_DAYS} days of ${start.toISOString()}`);
  return hit.date.getTime();
}
