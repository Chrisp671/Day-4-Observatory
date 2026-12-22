#!/usr/bin/env node
/**
 * Build web/public/sky/brightsky.json, the one small file Find it draws from
 * (DEC-074): the naked-eye stars, and every constellation's figure.
 *
 *   node scripts/build-brightsky.mjs            write the file
 *   node scripts/build-brightsky.mjs --check    fail if the file is out of date
 *
 * Its only input is the 88 charts already in web/public/charts/, so it holds
 * nothing they do not, and nothing is downloaded. The charts' own source and
 * licence are in web/public/charts/ATTRIBUTION.md. web/src/app/findsky.ts owns
 * the format and checks it before use.
 *
 * Format: { format, stars: [[RA°, Dec°, mag, name]…] brightest first,
 *           points: [[RA°, Dec°]…] where a figure turns at no charted star,
 *           figures: [[constellation, [[index…]…]]…] } an index past the last
 * star counts on into points.
 *
 * What is changed from the charts, and why:
 *  - A star is kept when it is bright enough to be drawn (MAG_LIMIT), or a
 *    figure turns at it, or it is one of the six Pleiades an eye can count.
 *  - A pair closer than an eye can split (PAIR_DEG) is one light: the brighter
 *    one's place and name, and the two brightnesses added together.
 *  - Orion, the Big Dipper and the Northern Cross are drawn as the shape a
 *    person knows, without the faint club, paws and wing tips. stories.ts
 *    describes exactly these shapes.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const FORMAT = 1;
const MAG_LIMIT = 3.8;
const PAIR_DEG = 0.05;
const PLEIADES = { raDeg: 56.8712, decDeg: 24.1051, withinDeg: 1, mag: 4.35 };
/** Kept parts of a figure: [polyline, first point, past the last point]. */
const SHAPE = {
  Orion: [[2, 0], [3, 0]],
  "Ursa Major": [[0, 0]],
  Cygnus: [[0, 1, 4], [1, 0]],
};

const pub = join(dirname(fileURLToPath(import.meta.url)), "..", "web", "public");
const out = join(pub, "sky", "brightsky.json");
const charts = readdirSync(join(pub, "charts"))
  .filter((f) => /^[A-Z][A-Za-z]{2}\.json$/.test(f)).sort()
  .map((f) => JSON.parse(readFileSync(join(pub, "charts", f), "utf8")));
if (charts.length !== 88) throw new Error(`expected 88 charts, found ${charts.length}`);

const RAD = Math.PI / 180;
const apart = (a, b) => {
  const s = (d) => Math.sin(d * RAD / 2) ** 2;
  return 2 * Math.asin(Math.sqrt(
    s(a[1] - b[1]) + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * s(a[0] - b[0]))) / RAD;
};
const at = (p) => `${p[0]},${p[1]}`;

const all = new Map();
// A star on a border is in two charts, and may be named in only one of them.
for (const s of charts.flatMap((c) => c.stars)) if (!all.get(at(s))?.[3]) all.set(at(s), s);

const figures = charts.map((c) => {
  const shape = SHAPE[c.name];
  const lines = shape === undefined ? c.lines : shape.map(([i, from, to]) => c.lines[i].slice(from, to));
  return [c.name, lines];
}).filter(([, lines]) => lines.length > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1));

/** The star a figure's point stands on, by its own address; null when the
 * charts carry none there (a few turns are at stars too faint, or variable). */
const starAt = (p) => all.get(at(p)) ?? [...all.values()].find((s) => apart(s, p) < PAIR_DEG) ?? null;
const turns = new Set();
const points = [];
const pointIndex = new Map();
for (const p of figures.flatMap(([, lines]) => lines.flat())) {
  const s = starAt(p);
  if (s !== null) turns.add(at(s));
  else if (!pointIndex.has(at(p))) pointIndex.set(at(p), points.push(p) - 1);
}

const core = [PLEIADES.raDeg, PLEIADES.decDeg];
const kept = [...all.values()]
  .filter((s) => s[2] <= MAG_LIMIT || turns.has(at(s)) ||
    (s[2] <= PLEIADES.mag && apart(s, core) <= PLEIADES.withinDeg))
  .sort((a, b) => a[2] - b[2] || a[0] - b[0]);

const stars = [];
const index = new Map();
for (const s of kept) {
  const near = stars.findIndex((t) => apart(s, t) < PAIR_DEG);
  if (near >= 0) {
    const t = stars[near];
    t[2] = Math.round(-250 * Math.log10(10 ** (-0.4 * t[2]) + 10 ** (-0.4 * s[2]))) / 100;
    index.set(at(s), near);
    console.log(`one light: ${t[3] || at(t)} with ${s[3] || at(s)} -> ${t[2]}`);
  } else {
    index.set(at(s), stars.length);
    stars.push([...s]);
  }
}
// Adding a companion can lift a star past its neighbours; keep brightest first.
const order = stars.map((_, i) => i).sort((a, b) => stars[a][2] - stars[b][2] || stars[a][0] - stars[b][0]);
const place = new Map(order.map((old, now) => [old, now]));
const json = JSON.stringify({
  format: FORMAT,
  stars: order.map((i) => stars[i]),
  points,
  figures: figures.map(([name, lines]) => [name, lines.map((l) => l.map((p) => {
    const s = starAt(p);
    return s === null ? stars.length + pointIndex.get(at(p)) : place.get(index.get(at(s)));
  }))]),
});

const sha = createHash("sha256").update(json).digest("hex");
if (process.argv.includes("--check")) {
  if (readFileSync(out, "utf8") !== json) throw new Error("web/public/sky/brightsky.json is out of date");
} else {
  // One line and no newline at the end, so no checkout can change its bytes.
  writeFileSync(out, json);
}
console.log(`${stars.length} stars, ${points.length} bare points, ${figures.length} figures, ${json.length} bytes, SHA-256 ${sha}`);
