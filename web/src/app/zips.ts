/**
 * US ZIP codes in the city search (DEC-077): the format, the check, the lookup.
 *
 * The list is data the app ships (`public/zips/zips.txt`, GeoNames, CC BY 4.0,
 * built by `web/scripts/build-zips.mjs`), fetched whole from the app's own
 * origin the first time a digit is typed. The ZIP itself is looked up here and
 * goes nowhere. As with the city file, nothing is trusted until all of it has
 * passed, and a caller gets the complete list or null.
 *
 * Format 1, five sections parted by NUL, one entry to a line:
 *   "day4-zips 1", and the credit on the next line
 *   zones   IANA zone names
 *   areas   "region|zone-index"
 *   places  "name|area-index"
 *   zips    "zip|place-index|lat*100|lon*100", in ZIP order, none twice
 *
 * The rows are read a character at a time into plain numbers: an object for each
 * of forty thousand ZIPs froze a phone at the first digit typed.
 *
 * It is plain text on purpose. A gzipped copy unpacked with DecompressionStream
 * crashed WebKit about one load in thirty; the host's own compression does not.
 */
import { isKnownZone } from "../engine/civil";
import type { City } from "./cities";

export const ZIP_FILE = "zips/zips.txt";
const HEAD = "day4-zips 1";
/* The shipped file is about 1.5 million characters: 41,197 ZIPs, 29,670 places. */
export const MAX_ZIP_CHARS = 3_000_000;
const MAX = { zones: 100, areas: 1_000, places: 60_000, zips: 60_000 } as const;
const TEXT = /^[^\u0000-\u001f\u007f|]{1,80}$/;
const ZONE = /^[A-Za-z0-9_+-]{1,32}(\/[A-Za-z0-9_+-]{1,32}){0,3}$/;
const INDEX = /^\d{1,6}$/;

/** What was typed, if it is a ZIP or the start of one: "761", "76133", "76133-1234". */
export function zipTyped(query: string): { readonly zip: string; readonly whole: boolean } | null {
  const q = query.trim();
  if (/^\d{1,4}$/.test(q)) return { zip: q, whole: false };
  const m = /^(\d{5})(?:[-\s]\d{0,4})?$/.exec(q);
  return m === null ? null : { zip: m[1] as string, whole: true };
}

export interface ZipIndex {
  readonly size: number;
  find(zip: string): City | null;
}

const at = <T>(list: readonly T[], i: string | undefined): T | undefined =>
  i !== undefined && INDEX.test(i) ? list[Number(i)] : undefined;
/** Four numbers a row, or null unless every row is exactly of its form. */
function zipNumbers(text: string, places: number): Int32Array | null {
  let rows = 1;
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) rows++;
  if (rows > MAX.zips) return null;
  const out = new Int32Array(rows * 4);
  let i = 0;
  for (let row = 0; row < rows; row++) {
    for (let field = 0; field < 4; field++) {
      const minus = field > 1 && text.charCodeAt(i) === 45;
      if (minus) i++;
      const from = i;
      let v = 0;
      for (let c = text.charCodeAt(i); c >= 48 && c <= 57 && i - from < 7; c = text.charCodeAt(++i)) v = v * 10 + c - 48;
      const digits = i - from;
      if (field === 0 ? digits !== 5 || (row > 0 && v <= out[row * 4 - 4]!)
        : digits < 1 || (field === 1 ? digits > 6 || v >= places : digits > 5 || v > (field === 2 ? 9000 : 18000))) return null;
      out[row * 4 + field] = minus ? -v : v;
      const end = field < 3 ? 124 : row < rows - 1 ? 10 : -1;
      if (end === -1 ? i !== text.length : text.charCodeAt(i++) !== end) return null;
    }
  }
  return out;
}

/** The index for a ZIP file's text, or null unless every part is well formed. */
export function parseZips(text: string): ZipIndex | null {
  if (text.length > MAX_ZIP_CHARS) return null;
  const parts = text.split("\0", 6);
  if (parts.length !== 5) return null;
  const [head = [], zones = [], areaRows = [], placeRows = []] = parts.slice(0, 4).map((part) => part.split("\n"));
  if (head.length !== 2 || head[0] !== HEAD || (head[1] as string).length > 600) return null;
  if (zones.length > MAX.zones || areaRows.length > MAX.areas || placeRows.length > MAX.places) return null;
  if (!zones.every((z) => ZONE.test(z) && isKnownZone(z))) return null;

  const areas: { readonly region: string; readonly tz: string }[] = [];
  for (const row of areaRows) {
    const [region = "", z, ...more] = row.split("|");
    const tz = at(zones, z);
    if (!TEXT.test(region) || tz === undefined || more.length > 0) return null;
    areas.push({ region, tz });
  }
  const placeOf = (row: string): { readonly name: string; readonly region: string; readonly tz: string } | null => {
    const bar = row.indexOf("|"), name = row.slice(0, Math.max(0, bar)), area = at(areas, row.slice(bar + 1));
    return !TEXT.test(name) || area === undefined ? null : { name, region: area.region, tz: area.tz };
  };
  if (!placeRows.every((row) => placeOf(row) !== null)) return null;
  const rows = zipNumbers(parts[4]!, placeRows.length);
  if (rows === null) return null;
  return {
    size: rows.length / 4,
    find: (zip) => {
      if (!/^\d{5}$/.test(zip)) return null;
      const want = Number(zip);
      let lo = 0, hi = rows.length / 4 - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (rows[mid * 4]! < want) lo = mid + 1; else hi = mid;
      }
      const [found, p, lat, lon] = rows.subarray(lo * 4, lo * 4 + 4) as unknown as [number, number, number, number];
      const place = found === want ? placeOf(placeRows[p]!) : null;
      return place === null ? null : { ...place, country: "US", lat: lat / 100, lon: lon / 100 };
    },
  };
}

/** A body as text, or null once more than `max` bytes have come: a length may be
 * missing, or be that of a compressed body, so what arrives is counted. */
async function textUpTo(body: ReadableStream<Uint8Array<ArrayBuffer>>, max: number): Promise<string | null> {
  const reader = body.getReader();
  const decode = new TextDecoder("utf-8", { fatal: true });
  let text = "", size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decode.decode();
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    text += decode.decode(value, { stream: true });
  }
}

/** Fetch and check the ZIP file; null when it cannot be had. Never rejects. */
export async function loadZips(
  url: string = ZIP_FILE,
  get: (url: string) => Promise<Response> = (u) => fetch(u),
): Promise<ZipIndex | null> {
  try {
    const res = await get(url);
    if (!res.ok || res.body === null || Number(res.headers.get("content-length") ?? "0") > MAX_ZIP_CHARS) return null;
    const text = await textUpTo(res.body, MAX_ZIP_CHARS);
    return text === null ? null : parseZips(text);
  } catch {
    return null;
  }
}

export type ZipState = ZipIndex | "loading" | "failed";
export type ZipAnswer = { readonly zip: string; readonly city: City } | { readonly note: string };

/** What the search says to digits. A half-typed ZIP is not a wrong one. */
export function answerZip(typed: { readonly zip: string; readonly whole: boolean }, zips: ZipState): ZipAnswer {
  if (!typed.whole) return { note: "Keep typing: a ZIP code has five digits." };
  if (zips === "loading") return { note: "Looking up that ZIP code…" };
  if (zips === "failed") return { note: "ZIP codes could not be loaded. Try a city name instead." };
  const city = zips.find(typed.zip);
  return city === null ? { note: `No US ZIP code ${typed.zip}. Try a city name instead.` } : { zip: typed.zip, city };
}
