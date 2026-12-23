/**
 * FIND IT, the sky side — what is up, where, and what an eye can really see of
 * it (DEC-074, SEAM-005). Knows no phone and no pixels.
 *
 * Honest by construction:
 *  - Only what shows. Stars come out one by one as the Sun sinks, fewer under a
 *    bright Moon, and fewer near the horizon, where the air is thick.
 *  - One place for each thing. The direction, the words and the picture all
 *    come from one instant and one position, so they cannot disagree.
 *  - A thing named for a star, or the Moon or a planet, stands exactly where
 *    tonight.ts locate() puts it. A thing named for a SHAPE (CENTRED, below)
 *    stands at the middle of that shape, because a ring around Rigel does not
 *    say "Orion". The middle is never more than 10° from locate().
 *
 * Star places are J2000, exactly as the Constellations view and locate() use
 * them. The sky has turned about a third of a degree since, less than a finger
 * at arm's length and far less than a compass error. It would matter centuries
 * away, where this tool is not used. Star places leave out the bending of light
 * by the air, a tenth of a degree at the 8° floor.
 *
 * The darkness limits are a careful estimate for ordinary eyes and skies, not
 * a measurement of the viewer's own.
 */
import { frame } from "../engine/frame";
import { localSidereal, magnitude, moonLight, separationDeg, type Wanderer } from "../engine/nightsky";
import { sunPlace } from "../engine/sunplace";
import { altAz, CONSTELLATIONS, isDarkEnough } from "./constellations";
import type { FindSky, SkyFigure, SkyLight, SkyMoment, SkyStar, SkyThing } from "./findit-contract";
import type { Station } from "./location";
import { spot } from "./spots";
import { PATTERNS, wordsFor } from "./stories";
import { locate, whereWords } from "./tonight";
import type { SkyDirection, SkyTarget } from "./tonight-contract";

const RAD = Math.PI / 180;
/** The sky moves less than a hundredth of a degree in this long. */
const BUCKET_MS = 2000;
const FLOOR_DEG = 8;
const MAX_THINGS = 8;
const ANCHOR_DEG = [10, 75] as const;
/** The Sun's position is given a little before it rises and after it sets. */
const SUN_NEAR_DEG = -1;

/* ————— what an eye can see ————— */

/** The faintest star drawn overhead when the Sun is this low. */
const DUSK_MAG = 1;
const DARK_MAG = 3.8;
const DUSK_DEG = -6;
const DARK_DEG = -18;
/** What a full Moon, well up, takes from a dark sky. */
const MOON_COST = 0.9;
/** A light this bright shows at sunset itself: Venus, and nothing else. */
const SUNSET_MAG = -3.8;

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));

/**
 * The faintest magnitude an eye finds straight overhead, or -Infinity while the
 * Sun is up. From sunset to -6° only planets can pass it; stars wait for dark.
 */
export function faintestSeen(sunAltDeg: number, moonFraction: number, moonAltDeg: number): number {
  if (sunAltDeg >= 0) return -Infinity;
  if (sunAltDeg > DUSK_DEG) return SUNSET_MAG + (DUSK_MAG - SUNSET_MAG) * (sunAltDeg / DUSK_DEG);
  const night = Math.sin(clamp01((sunAltDeg - DUSK_DEG) / (DARK_DEG - DUSK_DEG)) * Math.PI / 2);
  // A half Moon gives far less than half the light of a full one.
  const moon = moonFraction ** 2 * clamp01(moonAltDeg / 20);
  return DUSK_MAG + (DARK_MAG - DUSK_MAG - MOON_COST * moon) * night;
}

/** Magnitudes lost to the air on the way down, against straight overhead:
 * 0.2 for each thickness of air (Kasten and Young's air mass). */
export function dimming(altitudeDeg: number): number {
  const h = Math.max(0, altitudeDeg);
  return 0.2 * (1 / (Math.sin(h * RAD) + 0.50572 * (h + 6.07995) ** -1.6364) - 1);
}

/* ————— shapes ————— */

type Point = readonly [raDeg: number, decDeg: number];

interface Shape {
  /** The stars that make it recognisable; all must be up. */
  readonly stars: readonly Point[];
  /** It can be made out once stars this faint are showing. */
  readonly need: number;
}

const BETELGEUSE: Point = [88.7929, 7.4071];
const RIGEL: Point = [78.6345, -8.2016];

/** Named for the shape, so found at its middle. */
const CENTRED: Readonly<Record<string, Shape>> = {
  Orion: {
    need: 2.1,
    stars: [BETELGEUSE, RIGEL, [81.2828, 6.3497], [86.9391, -9.6696],
      [85.1897, -1.9426], [84.0534, -1.2019], [83.0017, -0.2991]],
  },
  "Ursa Major": {
    need: 2.5,
    stars: [[165.932, 61.751], [165.4603, 56.3824], [178.4577, 53.6948], [183.8565, 57.0326],
      [193.5073, 55.9598], [200.9814, 54.9254], [206.8852, 49.3133]],
  },
  Cassiopeia: {
    need: 2.7,
    stars: [[28.5989, 63.6701], [21.454, 60.2353], [14.1772, 60.7167], [10.1268, 56.5373], [2.2945, 59.1498]],
  },
  Cygnus: {
    need: 2.9,
    stars: [[310.358, 45.2803], [305.5571, 40.2567], [311.5528, 33.9703], [296.2437, 45.1308], [292.6803, 27.9597]],
  },
  Gemini: { need: 1.6, stars: [[113.6494, 31.8883], [116.329, 28.0262]] },
  Crux: {
    need: 2.3,
    stars: [[186.6496, -63.0991], [191.9303, -59.6888], [187.7915, -57.1132], [183.7863, -58.7489]],
  },
};

/** Told by one bright star with a shape beside it, so found at that star. */
const BESIDE: Readonly<Record<string, Shape>> = {
  Taurus: { need: 2.9, stars: [[68.9802, 16.5093], [64.9483, 15.6276], [67.1542, 19.1804]] },
  Leo: { need: 2.7, stars: [[152.093, 11.9672], [154.9931, 19.8415], [146.4628, 23.7743]] },
  Scorpius: { need: 2.7, stars: [[247.3519, -26.432], [252.5409, -34.2932], [264.3297, -42.9978], [263.4022, -37.1038]] },
  // Alcyone is within half a degree of the middle of the huddle.
  Pleiades: { need: 3.2, stars: [[56.8712, 24.1051]] },
};

/** Named for a single star: how bright it is. */
const ALONE: Readonly<Record<string, number>> = {
  "Canis Major": -1.44, Lyra: 0.03, Aquila: 0.76, "Boötes": -0.05, Auriga: 0.08,
  Centaurus: -0.28, Carina: -0.62, "Piscis Austrinus": 1.17, Eridanus: 0.45,
};

function middle(points: readonly Point[]): Point {
  let x = 0, y = 0, z = 0;
  for (const [ra, dec] of points) {
    x += Math.cos(dec * RAD) * Math.cos(ra * RAD);
    y += Math.cos(dec * RAD) * Math.sin(ra * RAD);
    z += Math.sin(dec * RAD);
  }
  return [(Math.atan2(y, x) / RAD + 360) % 360, Math.atan2(z, Math.hypot(x, y)) / RAD];
}
const MIDDLES: ReadonlyMap<string, Point> =
  new Map(Object.entries(CENTRED).map(([name, shape]) => [name, middle(shape.stars)]));

/** The only stars named on the picture. Chart name to the name used here. */
const FAMOUS: ReadonlyMap<string, string> = new Map([
  "Sirius", "Canopus", "Arcturus", "Vega", "Capella", "Rigel", "Procyon", "Achernar", "Betelgeuse",
  "Altair", "Aldebaran", "Spica", "Antares", "Pollux", "Fomalhaut", "Deneb", "Regulus", "Castor", "Polaris",
].map((n): [string, string] => [n, n]).concat([["Rigil Kentaurus", "Alpha Centauri"]]));

/* ————— the bright-star file ————— */

export interface BrightSky {
  /** Brightest first. */
  readonly stars: readonly { readonly raDeg: number; readonly decDeg: number; readonly mag: number; readonly name: string }[];
  /** Turns of a figure where the charts have no star. */
  readonly points: readonly Point[];
  /** Constellation, then polylines of indices into stars, then points. */
  readonly figures: readonly (readonly [name: string, lines: readonly (readonly number[])[]])[];
}

/** Far more than any figure in the file has, and far less than would be slow. */
const MAX_LINES = 40;
const MAX_TURNS = 60;
const MAG_RANGE = [-2, 8] as const;

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isPlace = (ra: unknown, dec: unknown): boolean =>
  isNum(ra) && isNum(dec) && ra >= 0 && ra < 360 && Math.abs(dec) <= 90;

/** The file (scripts/build-brightsky.mjs), or null when any part of it is not
 * what it should be: half a sky would be a wrong one. */
export function parseBrightSky(raw: unknown): BrightSky | null {
  if (typeof raw !== "object" || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const { stars, points, figures } = o;
  if (o["format"] !== 1 || !Array.isArray(stars) || !Array.isArray(points) || !Array.isArray(figures)) return null;
  if (stars.length === 0 || stars.length > 2000 || points.length > 200 || figures.length > 100) return null;
  for (const s of stars as unknown[]) {
    if (!Array.isArray(s) || s.length !== 4 || !isPlace(s[0], s[1]) || !isNum(s[2]) || s[2] < MAG_RANGE[0] || s[2] > MAG_RANGE[1] ||
      typeof s[3] !== "string" || s[3].length > 60) return null;
  }
  for (const p of points as unknown[]) {
    if (!Array.isArray(p) || p.length !== 2 || !isPlace(p[0], p[1])) return null;
  }
  const known = new Set(CONSTELLATIONS.map((c) => c.name));
  const end = stars.length + points.length;
  const isIndex = (i: unknown): boolean => Number.isInteger(i) && (i as number) >= 0 && (i as number) < end;
  for (const f of figures as unknown[]) {
    if (!Array.isArray(f) || f.length !== 2 || typeof f[0] !== "string" || !known.has(f[0]) || !Array.isArray(f[1]) || f[1].length > MAX_LINES) return null;
    for (const line of f[1] as unknown[]) {
      if (!Array.isArray(line) || line.length < 2 || line.length > MAX_TURNS || !line.every(isIndex)) return null;
    }
  }
  return {
    stars: (stars as [number, number, number, string][]).map(([raDeg, decDeg, mag, name]) => ({ raDeg, decDeg, mag, name })),
    points: points as Point[],
    figures: figures as [string, number[][]][],
  };
}

/* ————— one instant ————— */

/** "South, about halfway up", from the very words Begin tonight uses. */
function where(d: SkyDirection): string {
  if (d.altitudeDeg <= 0) return "Below the horizon just now";
  const words = whereWords(d).replace(/^Look /, "").replace(/\.$/, "");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What height costs an old neck, or a view past rooftops: as in tonight.ts. */
const awkward = (alt: number): number => (alt < 15 ? 4 : alt < 22 ? 2.5 : alt > 75 ? 2 : 0);

const PLANETS = ["Venus", "Jupiter", "Mars", "Saturn", "Mercury"] as const;
const planetName = (name: string): Wanderer | null => PLANETS.find((p) => p === name) ?? null;

/** The light a thing's direction really is, as SkyThing.light has it. */
function lightOf({ kind, name }: SkyTarget, title: string): string {
  if (kind !== "constellation") return title;
  if (name === "Pleiades") return title; // half a degree across: a light to the eye
  if (ALONE[name] === undefined && BESIDE[name] === undefined) return "";
  const star = CONSTELLATIONS.find((c) => c.name === name)?.star ?? "";
  return star === "" ? "" : `The star ${FAMOUS.get(star) ?? star}`;
}

const EMPTY: SkyMoment = { dark: false, things: [], stars: [], figures: [], sun: null };

/** Everything true of one place for two seconds, worked out only when asked. */
class Instant {
  private readonly sun: SkyDirection;
  private readonly moon: SkyDirection;
  private readonly moonFraction: number;
  private readonly lst: number;
  private readonly limit: number;
  private readonly dark: boolean;
  private readonly known = new Map<string, SkyThing | null>();
  private made: SkyMoment | null = null;
  private places: readonly SkyDirection[] | null = null;

  constructor(readonly at: number, readonly station: Station, readonly sky: BrightSky | null, readonly behind = false) {
    this.sun = sunPlace(at, station.lat, station.lon);
    this.moon = locate({ kind: "moon", name: "Moon" }, at, station);
    this.moonFraction = moonLight(at).fraction;
    this.lst = localSidereal(at, station.lon);
    // Behind the daylight: the same sky, were the Sun not lighting the air.
    const sunAlt = behind ? Math.min(-30, this.sun.altitudeDeg) : this.sun.altitudeDeg;
    this.dark = isDarkEnough(sunAlt);
    this.limit = faintestSeen(sunAlt, this.moonFraction, this.moon.altitudeDeg);
  }

  private star([raDeg, decDeg]: Point): SkyDirection {
    const { azimuthDeg, altitudeDeg } = altAz(raDeg / 15, decDeg, this.lst, this.station.lat);
    return { azimuthDeg, altitudeDeg };
  }

  private shows(mag: number, d: SkyDirection): boolean {
    return d.altitudeDeg > 0 && mag + dimming(d.altitudeDeg) <= this.limit;
  }

  /** Whether an eye would really find it now. */
  private visible(target: SkyTarget, d: SkyDirection): boolean {
    if (target.kind === "moon") {
      // A thin Moon is close to the Sun: hard to see, and by day unsafe to seek.
      return d.altitudeDeg > 0 && this.moonFraction >= (this.sun.altitudeDeg > SUN_NEAR_DEG ? 0.2 : 0.06);
    }
    if (target.kind === "planet") {
      const name = planetName(target.name);
      return name !== null && this.shows(magnitude(name, this.at), d);
    }
    if (!this.dark) return false;
    if (target.kind === "spot") {
      const mag = spot(target.name)?.mag ?? null;
      return mag !== null && this.shows(mag, d);
    }
    const alone = ALONE[target.name];
    if (alone !== undefined) return this.shows(alone, d);
    const shape = CENTRED[target.name] ?? BESIDE[target.name];
    if (shape === undefined || !this.shows(shape.need, d)) return false;
    // Faint shapes drown beside a bright Moon.
    return !(PATTERNS[target.name]?.faint === true && this.moonFraction > 0.5 &&
      this.moon.altitudeDeg > 0 && separationDeg(d, this.moon) < 15);
  }

  private lookFor(target: SkyTarget): string {
    const words = wordsFor(target, this.moonFraction);
    if (words !== null) return words.lookFor;
    const star = CONSTELLATIONS.find((c) => c.name === target.name)?.star ?? "";
    const base = `Start with the star ${star}, then look for the fainter stars around it.`;
    const figure = this.sky?.figures.find(([name]) => name === target.name);
    const mags = (figure?.[1] ?? []).flat().map((i) => this.sky?.stars[i]?.mag ?? Infinity);
    return mags.length > 0 && Math.min(...mags) > 3.5
      ? `${base} They are all faint, so you need a dark place away from lights.`
      : base;
  }

  thing(target: SkyTarget): SkyThing | null {
    const key = `${target.kind}|${target.name}`;
    const hit = this.known.get(key);
    if (hit !== undefined) return hit;
    const made = this.makeThing(target);
    this.known.set(key, made);
    return made;
  }

  /** A place asked for by a telescope: never offered, only answered. */
  private makeSpot(target: SkyTarget): SkyThing | null {
    const s = spot(target.name);
    if (s === null) return null;
    const direction = this.star([s.raHours * 15, s.decDeg]);
    return {
      target, title: s.name, light: s.mag === null ? "" : `The star ${s.name}`,
      direction, where: where(direction), lookFor: s.look, anchor: false,
    };
  }

  private makeThing({ kind, name }: SkyTarget): SkyThing | null {
    if (kind === "spot") return this.makeSpot({ kind, name });
    const real = kind === "moon" ? name === "Moon"
      : kind === "planet" ? planetName(name) !== null
        : kind === "constellation" && CONSTELLATIONS.some((c) => c.name === name);
    if (!real) return null;
    const target: SkyTarget = { kind, name };
    const centre = kind === "constellation" ? MIDDLES.get(name) : undefined;
    const direction = centre !== undefined ? this.star(centre) : locate(target, this.at, this.station);
    const alt = direction.altitudeDeg;
    const unmistakable = kind === "moon" || name === "Venus" || name === "Jupiter" || name === "Canis Major";
    const title = wordsFor(target, this.moonFraction)?.title ?? name;
    return {
      target,
      title,
      light: lightOf(target, title),
      direction,
      where: where(direction),
      lookFor: this.lookFor(target),
      anchor: unmistakable && alt >= ANCHOR_DEG[0] && alt <= ANCHOR_DEG[1] && this.visible(target, direction),
    };
  }

  private things(): readonly SkyThing[] {
    const out: { readonly thing: SkyThing; readonly ease: number }[] = [];
    const offer = (target: SkyTarget, ease: number): void => {
      const thing = this.thing(target);
      if (thing === null || thing.direction.altitudeDeg < FLOOR_DEG || !this.visible(target, thing.direction)) return;
      out.push({ thing, ease: ease - awkward(thing.direction.altitudeDeg) });
    };
    offer({ kind: "moon", name: "Moon" }, 30);
    // The scale stories.ts and tonight.ts share: brighter is easier.
    for (const name of PLANETS) offer({ kind: "planet", name }, name === "Mercury" ? 9 : 13 - magnitude(name, this.at));
    for (const [name, words] of Object.entries(PATTERNS)) {
      const shape = CENTRED[name] ?? BESIDE[name];
      if (shape?.stars.some((p) => this.star(p).altitudeDeg < FLOOR_DEG)) continue;
      offer({ kind: "constellation", name }, words.ease);
    }
    return out.sort((a, b) => b.ease - a.ease).slice(0, this.behind ? out.length : MAX_THINGS).map(({ thing }) => thing);
  }

  /** Where every star, then every bare point, of the file stands. */
  private placed(sky: BrightSky): readonly SkyDirection[] {
    this.places ??= [
      ...sky.stars.map((s) => this.star([s.raDeg, s.decDeg])),
      ...sky.points.map((p) => this.star(p)),
    ];
    return this.places;
  }

  private stars(sky: BrightSky): readonly SkyStar[] {
    const places = this.placed(sky);
    const out: SkyStar[] = [];
    // The six Pleiades are close enough to help one another be seen, so they
    // come out together, when the eye can first make out the huddle.
    const heart = this.star(BESIDE["Pleiades"]!.stars[0]!);
    const huddle = this.visible({ kind: "constellation", name: "Pleiades" }, heart);
    sky.stars.forEach((s, i) => {
      const direction = places[i]!;
      const inHuddle = huddle && s.mag < 4.35 && direction.altitudeDeg > 0 && separationDeg(direction, heart) < 1;
      if (!inHuddle && (s.mag > DARK_MAG || !this.shows(s.mag, direction))) return;
      out.push({ direction, mag: s.mag, name: FAMOUS.get(s.name) ?? "" });
    });
    return out;
  }

  /** One figure, cut where it meets the horizon; null when none of it is up. */
  figure(name: string): SkyFigure | null {
    const found = this.sky?.figures.find(([n]) => n === name);
    if (this.sky === null || found === undefined) return null;
    const places = this.placed(this.sky);
    const lines: SkyDirection[][] = [];
    for (const line of found[1]) {
      let run: SkyDirection[] = [];
      for (const i of line) {
        const d = places[i]!;
        if (d.altitudeDeg > 0) run.push(d);
        else {
          if (run.length > 1) lines.push(run);
          run = [];
        }
      }
      if (run.length > 1) lines.push(run);
    }
    if (lines.length === 0) return null;
    const title = CENTRED[name] === undefined ? name : PATTERNS[name]?.title ?? name;
    return { name, title, lines };
  }

  /** Figures an eye could trace now: most of their stars are showing. */
  private figures(sky: BrightSky): readonly SkyFigure[] {
    const places = this.placed(sky);
    return sky.figures.flatMap(([name, lines]) => {
      const turns = [...new Set(lines.flat())];
      const seen = turns.filter((i) => this.shows(sky.stars[i]?.mag ?? Infinity, places[i]!)).length;
      const figure = seen >= 2 && seen >= 0.7 * turns.length ? this.figure(name) : null;
      return figure === null ? [] : [figure];
    });
  }

  moment(): SkyMoment {
    if (this.made !== null) return this.made;
    const dark = this.dark;
    const drawn = dark ? this.sky : null;
    this.made = {
      dark,
      things: this.things(),
      stars: drawn === null ? [] : this.stars(drawn),
      figures: drawn === null ? [] : this.figures(drawn),
      sun: this.sun.altitudeDeg > SUN_NEAR_DEG ? this.sun : null,
    };
    return this.made;
  }
}

/** FindSky, and one thing more: the figure being looked for, even when too
 * faint to be among `moment().figures`. Null until the file is in. */
export interface FindSkyWithFigures extends FindSky {
  figure(name: string, at: number, station: Station): SkyFigure | null;
  /** All that is up, daylight or not. `sun` still says where the Sun is. */
  behind(at: number, station: Station): SkyMoment;
  /** Memoised to the minute, and like the rest it never throws. */
  light(at: number, station: Station): SkyLight;
}

const MINUTE_MS = 60_000;
/** For an instant the engine cannot answer: night, and a plain round Moon. */
const PLAIN_LIGHT: SkyLight = { sun: { altitudeDeg: -90, azimuthDeg: 0 }, moon: { illuminatedFraction: 1, brightLimbRad: 0 } };

/** `base` is the directory of brightsky.json, relative to the page. */
export function findSky(base = "sky/"): FindSkyWithFigures {
  let sky: BrightSky | null = null;
  let loading: Promise<boolean> | null = null;
  const lasts: [Instant | null, Instant | null] = [null, null];

  const instant = (at: number, station: Station, behind = false): Instant => {
    let last = lasts[behind ? 1 : 0];
    const start = Math.floor(at / BUCKET_MS) * BUCKET_MS;
    if (last === null || last.at !== start || last.sky !== sky ||
      last.station.lat !== station.lat || last.station.lon !== station.lon) {
      last = lasts[behind ? 1 : 0] = new Instant(start, station, sky, behind);
    }
    return last;
  };
  let lit: { readonly key: string; readonly light: SkyLight } | null = null;
  const light = (at: number, { lat, lon }: Station): SkyLight => {
    const start = Math.floor(at / MINUTE_MS) * MINUTE_MS, key = `${start}|${lat}|${lon}`;
    if (lit?.key !== key) {
      const { sun, moon } = frame(start, lat, lon);
      lit = { key, light: { sun, moon } };
    }
    return lit.light;
  };
  // An instant or place outside what the engine can answer shows nothing.
  const safely = <T>(ask: () => T, otherwise: T): T => {
    try {
      return ask();
    } catch {
      return otherwise;
    }
  };

  return {
    load: () => {
      if (sky !== null) return Promise.resolve(true);
      loading ??= (async () => {
        try {
          const res = await fetch(`${base}brightsky.json`);
          if (res.ok) sky = parseBrightSky(await res.json());
        } catch {
          // No stars: the arrow, the words and the Moon and planets still work.
        }
        return sky !== null;
      })().finally(() => {
        // A failure is not kept, so opening the screen again asks again.
        loading = null;
      });
      return loading;
    },
    moment: (at, station) => safely(() => instant(at, station).moment(), EMPTY),
    behind: (at, station) => safely(() => instant(at, station, true).moment(), EMPTY),
    thing: (target, at, station) => safely(() => instant(at, station).thing(target), null),
    figure: (name, at, station) => safely(() => instant(at, station).figure(name), null),
    light: (at, station) => safely(() => light(at, station), PLAIN_LIGHT),
  };
}
