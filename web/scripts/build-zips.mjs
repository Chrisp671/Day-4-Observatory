#!/usr/bin/env node
/**
 * Build web/public/zips/zips.bin, the US ZIP codes the app can find (DEC-077):
 * JSON, gzipped here because a third of the size reaches every host that way.
 *
 *   node web/scripts/build-zips.mjs <postal.txt> <cities500.txt>
 *
 * Both inputs are GeoNames (CC BY 4.0). postal.txt is the US, PR, GU, VI, AS
 * and MP files of https://download.geonames.org/export/zip/ joined in that
 * order; cities500.txt is from https://download.geonames.org/export/dump/.
 * GeoNames gives a ZIP a place and a position but no clock, so each takes the
 * IANA zone of the nearest town of 500 people or more in its own state. Beside
 * a zone line that cuts through a state this can be the neighbour's clock.
 *
 * Military mail codes (AA, AE, AP) are left out: they are not places. Inputs
 * are pinned by SHA-256; to take newer ones, change the pins in their own
 * commit. The output is data, checked field by field by web/src/app/zips.ts.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const PINS = ["dd894151adb19d7a21f158a2cede4e9bf03d2752dfbca876089f824d88bac9e6", "ac4ad102fd2060a67a579a0abf17aab753145f92f0d07bd66f3edddc4da29ba5"];
const FORMAT = 1;
const [postalPath, citiesPath] = process.argv.slice(2);
if (citiesPath === undefined) { console.error("usage: node web/scripts/build-zips.mjs <postal.txt> <cities500.txt>"); process.exit(1); }
const read = (path, pin) => {
  const bytes = readFileSync(path);
  const sha = createHash("sha256").update(bytes).digest("hex");
  if (sha !== pin) { console.error(`refusing ${path}: SHA-256 ${sha} is not the pinned ${pin}`); process.exit(1); }
  return bytes.toString("utf8").split("\n").map((l) => l.replace(/\r$/, "").split("\t"));
};
const postal = read(postalPath, PINS[0]);
const gazetteer = read(citiesPath, PINS[1]);

const TERRITORY = { PR: "Puerto Rico", GU: "Guam", VI: "U.S. Virgin Islands", AS: "American Samoa", MP: "Northern Mariana Islands" };
/** Nations served by the US mail, which the US file lists as if they were states. */
const BY_MAIL = ["FM", "MH", "PW"];
const towns = new Map();
for (const r of gazetteer) {
  const key = r[8] === "US" ? r[10] : TERRITORY[r[8]] === undefined && !BY_MAIL.includes(r[8]) ? null : r[8];
  if (key === null || r[8] === undefined || !r[17]) continue;
  if (!towns.has(key)) towns.set(key, []);
  towns.get(key).push([Number(r[4]), Number(r[5]), r[17]]);
}
const zoneAt = (key, lat, lon) => {
  let best = "", least = Infinity;
  const k = Math.cos((lat * Math.PI) / 180);
  for (const [a, o, tz] of towns.get(key) ?? []) {
    const d = (a - lat) ** 2 + ((o - lon) * k) ** 2;
    if (d < least) { least = d; best = tz; }
  }
  if (best === "") throw new Error(`no town to take a clock from: ${key}`);
  return best;
};
const index = (list, seen, value) => {
  if (!seen.has(value)) { seen.set(value, list.length); list.push(value); }
  return seen.get(value);
};
const zones = [], areas = [], places = [], zips = new Map();
const zs = new Map(), as = new Map(), ps = new Map();
let military = 0;
for (const r of postal) {
  if (r.length < 11) continue;
  const [country, zip, name, state, code] = r;
  if (["AA", "AE", "AP"].includes(code) || /^(APO|FPO|DPO)\b/.test(name)) { military++; continue; }
  if (!/^\d{5}$/.test(zip) || zips.has(zip)) continue;
  const region = TERRITORY[country] ?? state, key = country === "US" ? code : country;
  const lat = Number(r[9]), lon = Number(r[10]);
  if (!region || !name || !Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) { console.error("skipped", r.join(" ")); continue; }
  if (/[|\u0000-\u001f\u007f]/.test(name + region)) throw new Error(`cannot be written: ${name}`);
  const area = index(areas, as, `${region}|${index(zones, zs, zoneAt(key, lat, lon))}`);
  const place = index(places, ps, `${name}|${area}`);
  zips.set(zip, `${zip}|${place}|${Math.round(lat * 100)}|${Math.round(lon * 100)}`);
}
const rows = [...zips.keys()].sort().map((z) => zips.get(z));
const list = (a) => `[\n${a.map((v) => JSON.stringify(v)).join(",\n")}\n]`;
const out = `{
"format": ${FORMAT},
"source": ${JSON.stringify("GeoNames postal codes and cities500, (c) GeoNames, CC BY 4.0 (https://www.geonames.org/). Built by web/scripts/build-zips.mjs - do not edit.")},
"zones": ${list(zones)},
"areas": ${list(areas)},
"places": ${list(places)},
"zips": ${list(rows)}
}
`;
JSON.parse(out);
const packed = gzipSync(out, { level: 9 });
writeFileSync(fileURLToPath(new URL("../public/zips/zips.bin", import.meta.url)), packed);
console.log(`${rows.length} ZIP codes, ${places.length} places, ${zones.length} zones, ${military} military left out, ${out.length} characters in ${packed.length} bytes, SHA-256 ${createHash("sha256").update(packed).digest("hex")}`);
