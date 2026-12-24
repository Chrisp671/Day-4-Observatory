/**
 * Which clock the instrument is reporting in.
 *
 * The engine works in absolute UTC and the station is a latitude/longitude,
 * but the readouts are rendered in the *device's* timezone. Point the station
 * somewhere else and the two silently disagree: you get New York's sunrise
 * printed on a Chicago clock. Nothing here changes the astronomy — it names
 * the clock being used, and says plainly when the station is somewhere that
 * keeps a different one.
 */

import { offsetMillisIn } from "../engine/civil";

/**
 * e.g. "CDT", "GMT+2" — whatever the device calls its own zone right now.
 * With no locale asked for, American English is tried first because it knows
 * CST and PDT, then British, which knows BST and CET: a reader in Chicago
 * should see CST and not GMT-6.
 */
/** Making one is slow, and the label is wanted every second. */
const zoneLabels = new Map<string, Intl.DateTimeFormat>();

export function deviceZoneLabel(
  unixMillis: number,
  locale?: string,
  timeZone?: string,
): string {
  if (locale === undefined) {
    const us = deviceZoneLabel(unixMillis, "en-US", timeZone);
    return /^GMT[+-]/.test(us) ? deviceZoneLabel(unixMillis, "en-GB", timeZone) : us;
  }
  const key = `${locale}|${timeZone}`;
  let labels = timeZone === undefined ? undefined : zoneLabels.get(key);
  if (labels === undefined) {
    labels = new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      timeZoneName: "short",
      ...(timeZone === undefined ? {} : { timeZone }),
    });
    // The device's own zone may change under an open page, so it is not kept.
    if (timeZone !== undefined) zoneLabels.set(key, labels);
  }
  const parts = labels.formatToParts(new Date(unixMillis));
  return parts.find((p) => p.type === "timeZoneName")?.value ?? "";
}

/**
 * The zone a longitude would keep if the world had no politics: 15° per hour.
 * Real civil zones are drawn by governments and shift for daylight saving, so
 * this is a sanity check, never a clock to display.
 */
export function nominalOffsetHours(longitudeDeg: number): number {
  return Math.round(longitudeDeg / 15);
}

/** The device's own UTC offset in hours (east-positive), e.g. -5 for CDT. */
export function deviceOffsetHours(unixMillis: number): number {
  return -new Date(unixMillis).getTimezoneOffset() / 60;
}

/** Below this the station and the device keep near enough the same clock. */
export const MISMATCH_TOLERANCE_HOURS = 1.5;

export interface ZoneReport {
  /** What the displayed times are actually in. */
  readonly label: string;
  /** Whole hours between the device's clock and the station's longitude. */
  readonly offsetDeltaHours: number;
  /** True when the readouts are in a clock the station does not keep. */
  readonly mismatched: boolean;
}

/**
 * Describe the clock the readouts are in, relative to where the instrument
 * is pointed.
 */
export function zoneReport(
  unixMillis: number,
  stationLonDeg: number,
  locale?: string,
): ZoneReport {
  const delta = deviceOffsetHours(unixMillis) - nominalOffsetHours(stationLonDeg);
  return {
    label: deviceZoneLabel(unixMillis, locale),
    offsetDeltaHours: delta,
    mismatched: Math.abs(delta) >= MISMATCH_TOLERANCE_HOURS,
  };
}

/** "2h behind this location" / "1h ahead of this location" — for the mismatch note. */
export function mismatchPhrase(offsetDeltaHours: number): string {
  const whole = Math.round(Math.abs(offsetDeltaHours));
  const hours = `${whole}h`;
  return offsetDeltaHours < 0 ? `${hours} behind this location` : `${hours} ahead of this location`;
}

/** "15h", "5h 30m", "45m" — a clock difference in plain words. */
function spanWords(hours: number): string {
  const totalMin = Math.round(Math.abs(hours) * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export interface StationClock {
  /** The short name of the clock the readouts are in: "CDT", "GMT+9". */
  readonly label: string;
  /** One line naming the clock when it could be mistaken; "" otherwise. */
  readonly note: string;
}

/**
 * The clock the readouts are in, and the line that keeps it from being
 * mistaken (DEC-060). A picked city's zone is always the clock its readouts
 * use, so the note says only how it differs from the device in the reader's
 * hand. A typed or located spot keeps the device's clock, and the note warns
 * when that is not the clock the spot keeps (zoneReport).
 */
export function stationClock(
  unixMillis: number,
  station: { readonly lon: number; readonly tz?: string; readonly city?: string },
): StationClock {
  if (station.tz !== undefined) {
    const label = deviceZoneLabel(unixMillis, undefined, station.tz);
    const delta = offsetMillisIn(station.tz, unixMillis) / 3_600_000 - deviceOffsetHours(unixMillis);
    const town = (station.city ?? "").split(",")[0]?.trim() || station.tz;
    const note = Math.abs(delta) < 1 / 120
      ? ""
      : `readouts on ${town} time (${station.tz}) — ${spanWords(delta)} ${delta > 0 ? "ahead of" : "behind"} this device`;
    return { label, note };
  }
  const zone = zoneReport(unixMillis, station.lon);
  return {
    label: zone.label,
    note: zone.mismatched ? `readouts in ${zone.label} — ${mismatchPhrase(zone.offsetDeltaHours)}` : "",
  };
}
