/**
 * The nights somebody went out and looked. Kept on this device and nowhere
 * else, and never a streak: a missed night is not counted and not mentioned.
 */
import { civil } from "../engine/civil";

const KEY = "day4.nights";
const MOST = 400;

export interface Night {
  /** The evening it began on, "2026-12-22", also when it is past midnight. */
  readonly day: string;
  /** What the walk showed, "the Moon". */
  readonly seen: readonly string[];
}

export function nightOf(at: number): string {
  const c = civil(at - 12 * 3_600_000);
  return `${c.year}-${String(c.month + 1).padStart(2, "0")}-${String(c.day).padStart(2, "0")}`;
}

/** What storage holds is not trusted: only sound nights are read back. */
export function readNights(raw: string | null): readonly Night[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(list)) return [];
    return list.slice(-MOST).flatMap((n: unknown): Night[] => {
      const { day, seen } = (n ?? {}) as { day?: unknown; seen?: unknown };
      return typeof day === "string" && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(day) && Array.isArray(seen)
        ? [{ day, seen: seen.filter((s): s is string => typeof s === "string" && s.length < 40).slice(0, 6) }] : [];
    });
  } catch {
    return [];
  }
}

/** The list with this night in it once, whatever is pressed twice. */
export function withNight(nights: readonly Night[], at: number, seen: readonly string[]): readonly Night[] {
  const day = nightOf(at), had = nights.find((n) => n.day === day);
  const all = [...new Set([...(had?.seen ?? []), ...seen])].slice(0, 6);
  return [...nights.filter((n) => n.day !== day), { day, seen: all }].slice(-MOST);
}

export function loadNights(): readonly Night[] {
  try { return readNights(localStorage.getItem(KEY)); } catch { return []; }
}
/** Whether the device really kept it: storage can be full, or not allowed. */
export function keepNight(at: number, seen: readonly string[]): boolean {
  try {
    const text = JSON.stringify(withNight(loadNights(), at, seen));
    localStorage.setItem(KEY, text);
    return localStorage.getItem(KEY) === text;
  } catch {
    return false;
  }
}
/** The first two lines of the last screen. A night is only called kept if it was. */
export const keptLines = (saved: boolean, nights: number): readonly [title: string, line: string] =>
  saved ? ["This night is kept.", countWords(nights)]
    : ["You looked up tonight.", "This device could not save it, so it will not be on your list."];
export function forgetNights(): void {
  try { localStorage.removeItem(KEY); } catch { /* Nothing was kept. */ }
}

export const countWords = (n: number): string =>
  n === 0 ? "" : n === 1 ? "You have looked up on 1 night." : `You have looked up on ${n} nights.`;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function dayWords(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${MONTHS[m! - 1]} ${d}, ${y}`;
}
/** "the Moon, Saturn and Orion" */
export const listWords = (names: readonly string[]): string =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
