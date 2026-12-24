/**
 * What an eye at a small telescope would see of a Messier object, drawn: grey,
 * soft and small, from its true size, shape and kind. A photograph would only
 * promise what no eyepiece keeps. The same number always draws the same stars.
 *
 * Every mark is the ink of the screen it is on, so red light turns it red.
 */
import type { Messier } from "./messier";

const NS = "http://www.w3.org/2000/svg";
/** Across the drawn field, in arcminutes: a wide eyepiece at low power. */
const FIELD = 60;
const TAU = Math.PI * 2;

/** The Pleiades as they stand, north up and east to the left: arcminutes from
 * Alcyone, and a size. The one cluster people know by its shape. */
const PLEIADES = [[0, 0, 4.4], [-23, 3, 3.4], [-23, -2, 2.2], [16, 9, 3.2], [36, 0, 3.5], [23, -16, 3.3], [31, -22, 3], [37, -11, 2.1]] as const;

/** Light spread over a wide patch is a dim patch: a large galaxy with a bright
 * number still looks faint. The number, made fainter by the size. */
const surface = (m: Messier): number => m.kind === "g" ? m.mag : m.mag + Math.max(0, 1.1 * Math.log10(m.long * m.wide / 60));

/** The same few numbers for the same object, always. */
export function seeded(n: number): () => number {
  let a = (n * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The soft light all the drawings share. Put one in the dialog that shows them. */
export function glowDefs(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(NS, "svg");
  svg.setAttribute("class", "ms-defs");
  svg.setAttribute("aria-hidden", "true");
  const g = doc.createElementNS(NS, "radialGradient");
  g.id = "ms-glow";
  for (const [at, o] of [[0, 0.95], [0.18, 0.62], [0.5, 0.24], [1, 0]] as const) {
    const s = doc.createElementNS(NS, "stop");
    s.setAttribute("offset", String(at));
    s.setAttribute("stop-color", "currentColor");
    s.setAttribute("stop-opacity", String(o));
    g.append(s);
  }
  svg.append(g);
  return svg;
}

export function eyepiece(doc: Document, m: Messier, small = false): SVGSVGElement {
  const svg = doc.createElementNS(NS, "svg"), next = seeded(m.n);
  svg.setAttribute("viewBox", "-100 -100 200 200");
  svg.setAttribute("class", small ? "ms-eye ms-small" : "ms-eye");
  svg.setAttribute("aria-hidden", "true");
  const add = (tag: string, attrs: Readonly<Record<string, string | number>>): void => {
    const e = doc.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, typeof v === "number" ? String(Math.round(v * 100) / 100) : v);
    svg.append(e);
  };
  const star = (x: number, y: number, r: number, o = 1): void => {
    if (Math.hypot(x, y) < 93) add("circle", { cx: x, cy: y, r: small ? r * 1.7 : r, opacity: o, class: "ms-star" });
  };
  const glow = (x: number, y: number, rx: number, ry: number, turn: number, o: number): void =>
    add("ellipse", { cx: 0, cy: 0, rx, ry, opacity: o, class: "ms-glow", transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(0)})` });
  /** A place in an oval, thicker toward its middle as `tight` grows. */
  const inside = (rx: number, ry: number, turn: number, tight: number): readonly [number, number] => {
    const a = next() * TAU, d = next() ** tight, x = Math.cos(a) * d * rx, y = Math.sin(a) * d * ry, t = turn * Math.PI / 180;
    return [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
  };

  add("circle", { r: 96, class: "ms-field" });
  // As large as it is in the field, but never too small to see nor past the rim.
  const least = small ? 34 : 13;
  const rx = Math.min(80, Math.max(least, m.long / FIELD * 100)), ry = Math.max(small ? 14 : 5, rx * (m.wide / m.long));
  const turn = next() * 140 - 70, bright = Math.min(m.ease === 3 ? 0.4 : 1, Math.max(0.3, 1.28 - surface(m) * 0.085));
  const loose = (count: number, tight: number, big: number): void => {
    for (let i = 0; i < count; i++) star(...inside(rx, ry, turn, tight), 0.9 + next() ** 3 * big, 0.55 + next() * 0.45);
  };
  for (let i = 0; i < (small ? 5 : 22); i++) star(...inside(94, 94, 0, 0.5), 0.6 + next() * 0.7, 0.35 + next() * 0.3);

  switch (m.kind) {
    case "o":
      if (m.n === 45) {
        for (const [x, y, r] of PLEIADES) star((x - 7) * 1.9, (y + 6) * 1.9, small ? r * 0.8 : r);
        if (!small) loose(26, 0.8, 0.5);
      } else {
        // Many faint stars are a dusting; a few bright ones are a scatter.
        const dust = m.mag > 5;
        loose(small ? (dust ? 20 : 13) : dust ? 78 : 40, 0.8, dust ? 1 : m.mag < 4 ? 3 : 2);
      }
      break;
    case "g":
      glow(0, 0, rx * 1.5, ry * 1.5, 0, bright);
      glow(0, 0, rx * 0.7, ry * 0.7, 0, bright * 0.8);
      if (!small && m.mag < 7) for (let i = 0; i < 46; i++) star(...inside(rx * 1.15, ry * 1.15, 0, 1.1), 0.7 + next() * 0.4, 0.75);
      break;
    case "x":
      glow(0, 0, rx * 1.25, ry * 1.25, turn, bright * 0.8);
      glow(0, 0, Math.min(rx, ry) * 0.55, Math.min(rx, ry) * 0.5, turn, bright);
      if (m.n === 51) glow(rx * 0.9, rx * 0.95, rx * 0.5, rx * 0.5, 0, bright);
      break;
    case "p":
      if (m.n === 57) add("ellipse", { rx: rx * 0.8, ry: rx * 0.62, "stroke-width": rx * 0.42, transform: "rotate(-25)", class: "ms-ring" });
      else if (m.n === 27 || m.n === 76) {
        glow(-rx * 0.5, 0, rx * 0.85, rx, 0, bright);
        glow(rx * 0.5, 0, rx * 0.85, rx, 0, bright);
      } else add("circle", { r: rx * 0.9, opacity: 0.32, class: "ms-star" });
      break;
    case "c": case "n":
      for (let i = 0; i < 4; i++) glow(...inside(rx * 0.45, ry * 0.45, turn, 0.8), rx * (0.6 + next() * 0.4), ry * (0.6 + next() * 0.4), turn, bright * (m.kind === "n" ? 0.3 : 0.62));
      loose(m.kind === "n" ? 12 : small ? 3 : 7, 0.8, 1.8);
      break;
    case "r": glow(0, 0, rx * 1.4, ry * 1.5, turn, bright * 0.75); break;
    case "m": glow(0, 0, 86, 46, turn, 0.4); loose(small ? 30 : 130, 0.6, 1.3); break;
    case "d": star(-7, 2, 2.4); star(7, -3, 2.1, 0.9); break;
    case "a": for (const [x, y] of [[-9, 5], [2, 9], [8, -1], [-1, -8]] as const) star(x * (small ? 2 : 1), y * (small ? 2 : 1), 1.6, 0.9); break;
  }
  return svg;
}

/** Every one of the 110 as a small light, lit once it is found. */
export function board(doc: Document, found: ReadonlyMap<number, string>, words: string, fresh = 0): SVGSVGElement {
  const svg = doc.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 220 50");
  svg.setAttribute("preserveAspectRatio", "xMinYMid");
  svg.setAttribute("class", "ms-board");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", words);
  for (let i = 0; i < 110; i++) {
    const c = doc.createElementNS(NS, "circle");
    c.setAttribute("cx", String(5 + (i % 22) * 10));
    c.setAttribute("cy", String(5 + Math.floor(i / 22) * 10));
    c.setAttribute("r", found.has(i + 1) ? "3.9" : "2.4");
    if (found.has(i + 1)) c.setAttribute("class", i + 1 === fresh ? "on new" : "on");
    svg.append(c);
  }
  return svg;
}
