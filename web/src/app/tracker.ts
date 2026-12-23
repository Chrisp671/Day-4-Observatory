/**
 * The tracker: how the screen is held, as three directions in the sky, and how
 * far that may be trusted (SEAM-005, DEC-074). It knows no sky. The frames, the
 * platforms and the iPhone compass rule are told in app/pointing.ts.
 *
 * Two kinds of stream. The COMPASS stream (Android's absolute event) already
 * faces north, but keeps turning itself to follow the magnetometer. The GYRO
 * stream (the plain event: Android's relative one, and the iPhone's only one)
 * starts from an arbitrary yaw and then stays put. On an iPhone the compass,
 * believed only while the screen faces up, tells us that yaw.
 *
 * Line it up. One known light fixes yaw outright, so from then on the gyro
 * stream alone carries the sky and no compass is consulted. A phone that gives
 * only the compass stream can have no more than a fixed offset on it: a compass
 * that wanders afterwards takes the sky along and we cannot see it happen. That
 * is why its line-up is believed for a much shorter time.
 *
 * Each stream is smoothed in its own frame, before any correction. So a
 * correction lands whole, and changing streams at a line-up moves nothing but
 * the error being taken out.
 */
import {
  GAP_MS, bearing, finite, learnNorth, northYaw, openSensors, poseOf, screenAngle, turn180, turn360,
  type North, type OrientationReading, type Pose, type Vec,
} from "./pointing";
import type { Tracker, TrackerReading, TrackerStarter, Trust, View } from "./findit-contract";

const RAD = Math.PI / 180;
/** Worse than this and a label would sit on somebody else's star. */
const POOR_DEG = 20;
/** Gravity is known far better than north, so tilt is only ever nudged. */
const MAX_TILT_DEG = 5;
/** The wrong light: this much turn, or this far from the height gravity gives. */
const FAR_TURN_DEG = 60;
const FAR_TILT_DEG = 20;
/** Within 10 degrees of overhead a bearing means nothing. */
const HIGH_DEG = 80;
/**
 * How long a gyro may carry yaw unaided. Phones do not report their drift. The
 * one part that can be reckoned is the Earth's own turn, 15 degrees an hour,
 * which a gyro cannot tell from its own error: up to 2.5 degrees in ten
 * minutes. Double that for the sensor and it is three fingers at arm's length.
 * A judgement, to be measured outdoors.
 */
const GYRO_LIFE_MS = 10 * 60_000;
/** A line-up that a compass can still pull about. Also a judgement. */
const OFFSET_LIFE_MS = 3 * 60_000;
/**
 * A step about the vertical no hand could make, so the stream has started again
 * from another zero. A wrist can reach some 600 degrees a second and needs a
 * good part of a tenth of a second to do it; a new zero comes in one event, out
 * of a hand that was nearly still. So a step is judged against the pace it
 * comes from: twice that pace (for an event lost), plus what a hard flick adds.
 */
const JUMP_DEG = 3;
const FLICK_DEG_S2 = 6000;
/** Event times are not exact; two are never taken as closer than this. */
const TICK_S = 1 / 60;
/** The two Android streams are the same instant if this close. */
const TOGETHER_MS = 250;

const clamp = (n: number, most: number): number => Math.max(-most, Math.min(most, n));
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** p·a + q·b */
const mix = (a: Vec, p: number, b: Vec, q: number): Vec =>
  [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q];
const unit = (a: Vec): Vec => mix(a, 1 / Math.hypot(...a), a, 0);
const altitude = (v: Vec): number => Math.atan2(v[2], Math.hypot(v[0], v[1])) / RAD;

/** Right-handed, about a unit axis. */
function spin(v: Vec, axis: Vec, rad: number): Vec {
  const c = Math.cos(rad);
  return mix(mix(v, c, cross(axis, v), Math.sin(rad)), 1, axis, dot(axis, v) * (1 - c));
}
const spinPose = (p: Pose, axis: Vec, rad: number): Pose => {
  // Squared up again each time, or a night of small steps would shear the picture.
  const camera = unit(spin(p.camera, axis, rad));
  const r = spin(p.right, axis, rad);
  const right = unit(mix(r, 1, camera, -dot(r, camera)));
  return { camera, right, top: cross(right, camera) };
};

/** The one rotation that takes pose `a` to pose `b`. */
function between(a: Pose, b: Pose): { axis: Vec; rad: number } {
  const v = mix(mix(cross(a.right, b.right), 1, cross(a.top, b.top), 1), 1, cross(a.camera, b.camera), 1);
  const size = Math.hypot(...v);
  const rad = Math.atan2(size, dot(a.right, b.right) + dot(a.top, b.top) + dot(a.camera, b.camera) - 1);
  return { axis: size > 1e-12 ? unit(v) : [0, 0, 1], rad };
}

/** One stream, smoothed as a whole pose so that roll and overhead are nothing special. */
class Stream {
  last: number | undefined;
  shown: Pose | undefined;
  seconds = 0;
  private raw: Pose | undefined;
  /** Lately, in degrees a second. It fades slowly: a phone may repeat a reading
   * and then make up for it, or slow for one event in mid-turn. */
  private pace = 0;

  /** False when this reading cannot be joined to the one before: a gap, or a new zero. */
  take(pose: Pose, time: number): boolean {
    const gap = this.last === undefined ? 0 : Math.max(0, time - this.last);
    this.seconds = gap / 1000;
    this.last = time;
    const step = this.raw && between(this.raw, pose);
    const moved = step ? step.rad / RAD : 0, tick = Math.max(this.seconds, TICK_S);
    // A real turn that quick would tip the phone as well.
    const leapt = step !== undefined && Math.abs(step.axis[2]) > 0.95 &&
      moved > JUMP_DEG + (this.pace * 2 + FLICK_DEG_S2 * tick) * tick;
    this.pace = leapt || gap > GAP_MS ? 0 : Math.max(moved / tick, this.pace * 0.85);
    this.raw = pose;
    if (gap > GAP_MS || leapt || !this.shown) {
      const joined = gap <= GAP_MS && !leapt;
      this.shown = pose;
      return joined;
    }
    const { axis, rad } = between(this.shown, pose);
    // Two tenths of a second on a tremble. In a steady turn of w degrees a
    // second it trails by e where e(1 + e) = w / 5: about 40 ms at a quick 90.
    const gain = this.seconds / (this.seconds + 0.2 / (1 + rad / RAD));
    this.shown = spinPose(this.shown, axis, rad * gain);
    return true;
  }

  reset(): void {
    this.last = this.shown = this.raw = undefined;
    this.pace = 0;
  }
  fresh(time: number, within: number): boolean {
    return this.last !== undefined && time - this.last <= within;
  }
}

interface Correction {
  readonly yawDeg: number;
  /** About an axis across the screen, in the phone's own edges: the tilt error
   * travels with the phone (its sensor, its camera), not with the horizon. */
  readonly tilt?: { readonly right: number; readonly top: number; readonly rad: number };
}

function corrected(p: Pose, by: Correction): Pose {
  // Bearings run clockwise, so adding to one turns the other way about "up".
  const turned = spinPose(p, [0, 0, 1], -by.yawDeg * RAD);
  if (!by.tilt) return turned;
  return spinPose(turned, unit(mix(turned.right, by.tilt.right, turned.top, by.tilt.top)), by.tilt.rad);
}

/** The page turned `angle` within the phone: only right and up change hands. */
function viewOf(p: Pose, angle: number): View {
  const c = Math.cos(angle * RAD), s = Math.sin(angle * RAD);
  return { forward: p.camera, right: mix(p.right, c, p.top, -s), up: mix(p.top, c, p.right, s) };
}

export const startTracker: TrackerStarter = (win, onReading, onState) => {
  const compass = new Stream();
  const gyro = new Stream();
  /** The compass has an event of its own, so a plain event calling itself absolute is ignored. */
  let ownEvent = false;
  let android = false;
  /** iPhone: how far the gyro's zero is from north, and when that was last heard. */
  let north: North | undefined;
  let northAt = 0;
  let lined: (Correction & { stream: Stream; at: number }) | undefined;
  /** The last reading given, while it still stands. */
  let given: { forward: Vec; stream: Stream; time: number } | undefined;

  const broken = (stream: Stream): void => {
    if (lined?.stream === stream) lined = undefined;
    if (given?.stream === stream) given = undefined;
    if (stream === gyro) north = undefined;
  };

  const trustNow = (stream: Stream, time: number): Trust => {
    // Too old: the sky stays where the viewer put it, being a better guess than
    // the compass it replaced, but it no longer claims to be right.
    if (lined) return time - lined.at <= (stream === gyro ? GYRO_LIFE_MS : OFFSET_LIFE_MS) ? "lined-up" : "unsure";
    // Android's compass event never states its error, and one 40 degrees out
    // looks just like a good one. Only a line-up earns the picture.
    if (stream === compass) return "unsure";
    const error = north?.accuracyDeg ?? null;
    return error !== null && error <= POOR_DEG && time - northAt <= GYRO_LIFE_MS ? "compass" : "unsure";
  };

  const sensors = openSensors(win, onState, (event) => {
    const e = event as Event & OrientationReading;
    const time = event.timeStamp;
    const pose = poseOf(e);
    if (!pose) return sensors.north(false);
    const absolute = e.absolute === true;
    if (event.type === "deviceorientationabsolute") {
      if (!absolute) return sensors.north(false);
      if (!ownEvent) {
        ownEvent = true;
        if (android) {
          broken(compass);
          compass.reset();
        }
      }
    } else if (absolute && ownEvent) return;

    const stream = absolute ? compass : gyro;
    if (!stream.take(pose, time)) broken(stream);
    if (absolute) {
      android = true;
      sensors.north(true);
    } else {
      const learnt = learnNorth(north, e, pose, stream.seconds);
      if (learnt !== north) {
        north = learnt;
        northAt = time;
      }
      sensors.north(finite(e.webkitCompassHeading));
    }

    // One stream speaks at a time.
    if (lined && lined.stream !== stream) {
      if (lined.stream.fresh(time, GAP_MS)) return;
      broken(lined.stream); // The gyro has stopped under us; back to the compass.
    }
    if (!lined && stream === gyro) {
      if (android) return;
      if (!north) return sensors.quiet(); // An iPhone must be lowered to find north again.
    }

    const by = lined ?? { yawDeg: stream === gyro && north ? northYaw(north) : 0 };
    const view = viewOf(corrected(stream.shown!, by), screenAngle(win));
    given = { forward: view.forward, stream, time };
    const reading: TrackerReading = {
      view,
      // The compass's error says nothing about a sky it no longer steers.
      accuracyDeg: lined || stream === compass ? null : north!.accuracyDeg,
      trust: trustNow(stream, time),
    };
    if (sensors.heard()) onReading(reading);
  });

  // A hidden page may come back to a new zero, and sooner than a gap would show.
  const page = win.document as Document | undefined;
  const hidden = (): void => {
    if (!page?.hidden) return;
    for (const stream of [compass, gyro]) {
      broken(stream);
      stream.reset();
    }
  };
  page?.addEventListener?.("visibilitychange", hidden);

  const tracker: Tracker = {
    lineUp(truth, force = false) {
      if (!given || !sensors.running || !finite(truth.azimuthDeg) || !finite(truth.altitudeDeg)) return "no-reading";
      // The gyro whenever there is one: only it can hold still afterwards.
      const stream = gyro.fresh(given.time, TOGETHER_MS) ? gyro : given.stream;
      const pose = stream.shown;
      if (!pose) return "no-reading";
      const height = altitude(pose.camera);
      if (truth.altitudeDeg > HIGH_DEG || height > HIGH_DEG) return "too-high";
      const raise = truth.altitudeDeg - height;
      // Gravity cannot be talked out of this one. Nor has a phone flat on its
      // back any bearing, and no light is down there.
      if (Math.abs(raise) > FAR_TILT_DEG || height < -HIGH_DEG) return "wrong-height";
      const turn = turn180(truth.azimuthDeg - bearing(given.forward[0], given.forward[1]));
      if (!force && Math.abs(turn) > FAR_TURN_DEG) return "too-far";

      // Level, and square to where the camera looks: turning about it only raises.
      const across = unit(cross(pose.camera, [0, 0, 1]));
      lined = {
        stream,
        at: stream.last!,
        yawDeg: turn360(truth.azimuthDeg - bearing(pose.camera[0], pose.camera[1])),
        tilt: {
          right: dot(across, pose.right),
          top: dot(across, pose.top),
          rad: clamp(raise, MAX_TILT_DEG) * RAD,
        },
      };
      return "ok";
    },
    clearLineUp() {
      lined = undefined;
    },
    stop() {
      sensors.stop();
      page?.removeEventListener?.("visibilitychange", hidden);
      lined = given = undefined;
    },
  };
  return tracker;
};
