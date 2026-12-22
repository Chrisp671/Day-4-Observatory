/**
 * What a telescope needs that an eye does not: places for tonight's date, not
 * for the year 2000. The difference is a finger's width for most stars and
 * everything for Polaris, which stands so near the pole that the years since
 * have carried it half an hour round its clock.
 */
import { Body, DefineStar, Equator, Horizon, Illumination, Observer, SiderealTime } from "astronomy-engine";
import type { Place, Wanderer } from "./nightsky";

export interface Aim extends Place {
  /** Of date, as setting circles read. */
  readonly raHours: number;
  readonly decDeg: number;
}

function aim(body: Body, at: number, lat: number, lon: number): Aim {
  const date = new Date(at);
  const observer = new Observer(lat, lon, 0);
  const eq = Equator(body, date, observer, true, true);
  const hor = Horizon(date, observer, eq.ra, eq.dec, "normal");
  return { altitudeDeg: hor.altitude, azimuthDeg: hor.azimuth, raHours: eq.ra, decDeg: eq.dec };
}

/** A star or a deep-sky thing from its J2000 place. */
export function aimAtFixed(raHours: number, decDeg: number, at: number, lat: number, lon: number): Aim {
  DefineStar(Body.Star1, raHours, decDeg, 1000);
  return aim(Body.Star1, at, lat, lon);
}

export const aimAtWanderer = (name: Wanderer, at: number, lat: number, lon: number): Aim =>
  aim(Body[name], at, lat, lon);

/** J2000 place and yearly drift (hours, degrees) of the star by each pole. */
const POLE_STARS = {
  north: { ra: 2.530301, dec: 89.264109, raYear: 6.4e-5, decYear: -3.3e-6 },
  south: { ra: 21.146347, dec: -88.956499, raYear: 2.6e-5, decYear: 1.4e-6 },
} as const;
const J2000 = Date.UTC(2000, 0, 1, 12);
const YEAR = 365.25 * 86_400_000;

export interface PoleStar extends Aim {
  /** Hours since it stood highest, [0, 24). */
  readonly hourAngle: number;
  /** Degrees from the true pole. */
  readonly offDeg: number;
}

/** Polaris north of the equator, Sigma Octantis south of it. */
export function poleStar(at: number, lat: number, lon: number): PoleStar {
  const s = lat >= 0 ? POLE_STARS.north : POLE_STARS.south;
  const years = (at - J2000) / YEAR;
  const a = aimAtFixed(s.ra + s.raYear * years, s.dec + s.decYear * years, at, lat, lon);
  const h = SiderealTime(new Date(at)) + lon / 15 - a.raHours;
  return { ...a, hourAngle: ((h % 24) + 24) % 24, offDeg: 90 - Math.abs(a.decDeg) };
}

/** How open Saturn's rings look, degrees; 0 is edge on. */
export const ringTilt = (at: number): number => Math.abs(Illumination(Body.Saturn, new Date(at)).ring_tilt ?? 0);

/** Lit fraction of a planet's disc, 0..1. */
export const litFraction = (name: Wanderer, at: number): number => Illumination(Body[name], new Date(at)).phase_fraction;
