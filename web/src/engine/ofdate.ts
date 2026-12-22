/**
 * Star addresses carried from the catalogue's epoch to another date.
 *
 * The charts give J2000 positions, but sidereal time and the engine's Sun, Moon
 * and planets stand in the equator of the date asked for. Between the two the
 * sky's pole swings about a degree and a half in a century, so a picture of 1900
 * or 2100 that skipped this would set its stars beside the wrong horizon.
 */
import { MakeTime, RotateVector, Rotation_EQJ_EQD, Vector } from "astronomy-engine";

const RAD = Math.PI / 180;

export interface Address {
  readonly raDeg: number;
  readonly decDeg: number;
}

/** Turns J2000 addresses into addresses of date. One turn serves a whole sky. */
export function ofDate(unixMillis: number): (raDeg: number, decDeg: number) => Address {
  const time = MakeTime(new Date(unixMillis));
  const turn = Rotation_EQJ_EQD(time);
  return (raDeg, decDeg) => {
    const c = Math.cos(decDeg * RAD);
    const v = RotateVector(turn, new Vector(c * Math.cos(raDeg * RAD), c * Math.sin(raDeg * RAD), Math.sin(decDeg * RAD), time));
    return {
      raDeg: ((Math.atan2(v.y, v.x) / RAD) % 360 + 360) % 360,
      decDeg: Math.asin(Math.max(-1, Math.min(1, v.z))) / RAD,
    };
  };
}
