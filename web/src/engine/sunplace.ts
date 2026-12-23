/**
 * Where the Sun stands, for Find it (DEC-074): how dark it is, and which way a
 * phone must not be pointed. frame() answers this too, but only along with a
 * day of rise and set searches, far too much to ask every two seconds.
 */
import { Body, Equator, Horizon, Observer } from "astronomy-engine";
import type { Place } from "./nightsky";

export function sunPlace(at: number, lat: number, lon: number): Place {
  const date = new Date(at);
  const observer = new Observer(lat, lon, 0);
  const eq = Equator(Body.Sun, date, observer, true, true);
  // The same refraction as frame() and nightsky.ts, so the page has one Sun.
  const hor = Horizon(date, observer, eq.ra, eq.dec, "normal");
  return { altitudeDeg: hor.altitude, azimuthDeg: hor.azimuth };
}
