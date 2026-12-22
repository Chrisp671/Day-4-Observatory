/**
 * US ZIP codes in the city search (DEC-077): the format, the check, the lookup.
 *
 * The list is data the app ships (`public/zips/zips.bin`, GeoNames, CC BY 4.0,
 * gzipped, built by `web/scripts/build-zips.mjs`), fetched whole from the app's own
 * origin the first time a digit is typed. The ZIP itself is looked up here and
 * goes nowhere. As with the city file, nothing is trusted until all of it has
 * passed, and a caller gets the complete list or null.
 *
 * Format 1:
 *   zones   IANA zone names
 *   areas   "region|zone-index"
 *   places  "name|area-index"
 *   zips    "zip|place-index|lat*100|lon*100", in ZIP order
 */
import { isKnownZone } from "../engine/civil";
import type { City } from "./cities";

export const ZIP_FILE = "zips/zips.bin";
const FORMAT = 1;
const KEYS = ["areas", "format", "places", "source", "zips", "zones"];
/* The shipped file is about 1.5 million bytes unpacked: 41,197 ZIPs, 29,670 places. */
export const MAX_ZIP_BYTES = 3_000_000;
const MAX = { zones: 100, areas: 1_000, places: 60_000, zips: 60_000 } as const;
const TEXT = /^[^\u0000-\u001f\u007f|]{1,80}$/;
const ZONE = /^[A-Za-z0-9_+-]{1,32}(\/[A-Za-z0-9_+-]{1,32}){0,3}$/;
const INDEX = /^\d{1,6}$/;
const HUNDREDTHS = /^-?\d{1,5}$/;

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

function strings(value: unknown, max: number): readonly string[] | null {
  return Array.isArray(value) && value.length <= max && value.every((v) => typeof v === "string") ? value as string[] : null;
}
const at = <T>(list: readonly T[], i: string | undefined): T | undefined =>
  i !== undefined && INDEX.test(i) ? list[Number(i)] : undefined;
const degrees = (text: string | undefined, limit: number): number => {
  if (text === undefined || !HUNDREDTHS.test(text)) return NaN;
  const v = Number(text) / 100;
  return Math.abs(v) <= limit ? v : NaN;
};

/** The index for a parsed ZIP file, or null unless every part is well formed. */
export function parseZips(raw: unknown): ZipIndex | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const file = raw as Record<string, unknown>;
  const keys = Object.keys(file).sort();
  if (keys.length !== KEYS.length || keys.some((k, i) => k !== KEYS[i]) || file["format"] !== FORMAT) return null;
  if (typeof file["source"] !== "string" || file["source"].length > 600) return null;
  const zones = strings(file["zones"], MAX.zones);
  const areaRows = strings(file["areas"], MAX.areas);
  const placeRows = strings(file["places"], MAX.places);
  const zipRows = strings(file["zips"], MAX.zips);
  if (zones === null || areaRows === null || placeRows === null || zipRows === null) return null;
  if (!zones.every((z) => ZONE.test(z) && isKnownZone(z))) return null;

  const areas: { readonly region: string; readonly tz: string }[] = [];
  for (const row of areaRows) {
    const [region = "", z, ...more] = row.split("|");
    const tz = at(zones, z);
    if (!TEXT.test(region) || tz === undefined || more.length > 0) return null;
    areas.push({ region, tz });
  }
  const places: { readonly name: string; readonly region: string; readonly tz: string }[] = [];
  for (const row of placeRows) {
    const [name = "", a, ...more] = row.split("|");
    const area = at(areas, a);
    if (!TEXT.test(name) || area === undefined || more.length > 0) return null;
    places.push({ name, ...area });
  }
  const byZip = new Map<string, City>();
  for (const row of zipRows) {
    const [zip = "", p, latText, lonText, ...more] = row.split("|");
    const place = at(places, p);
    const lat = degrees(latText, 90), lon = degrees(lonText, 180);
    if (!/^\d{5}$/.test(zip) || byZip.has(zip) || place === undefined || Number.isNaN(lat) || Number.isNaN(lon) || more.length > 0) return null;
    byZip.set(zip, { ...place, country: "US", lat, lon });
  }
  return { size: byZip.size, find: (zip) => byZip.get(zip) ?? null };
}

/** The text of a gzipped body, or null once it passes `max` bytes: the limit is
 * on what comes out, so a small file cannot unfold into an endless one. */
async function unpack(body: ReadableStream<Uint8Array<ArrayBuffer>>, max: number): Promise<string | null> {
  const reader = body.pipeThrough(new DecompressionStream("gzip")).getReader();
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

/** Fetch, unpack and check the ZIP file; null when it cannot be had, or in a
 * browser too old to unpack it (before Safari 16.4). Never rejects. */
export async function loadZips(
  url: string = ZIP_FILE,
  get: (url: string) => Promise<Response> = (u) => fetch(u),
): Promise<ZipIndex | null> {
  try {
    const res = await get(url);
    if (!res.ok || res.body === null || Number(res.headers.get("content-length") ?? "0") > MAX_ZIP_BYTES) return null;
    const text = await unpack(res.body, MAX_ZIP_BYTES);
    return text === null ? null : parseZips(JSON.parse(text) as unknown);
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
