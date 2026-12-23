/**
 * The finder: which way a hand-held phone points, and which way to move it.
 * Knows how a phone is held and nothing about the sky (SEAM-004, DEC-073).
 *
 * The frames (W3C Device Orientation, section 3.1 and appendix A.1):
 * earth x east, y north, z up; device x right edge, y top edge, z out of the
 * screen; R = Rz(alpha) Rx(beta) Ry(gamma). The back camera looks along -z, so
 * every pose is read from R. `360 - alpha` is only right for a phone lying flat.
 *
 * iPhone. WebKit's WebCoreMotionManager.mm takes alpha from a Core Motion
 * attitude whose zero yaw is arbitrary, and webkitCompassHeading from
 * CLHeading.magneticHeading without setting headingOrientation. Apple documents
 * that default as the bearing of the TOP EDGE, not the camera, from magnetic
 * north. Top edge and camera agree while an upright-held phone leans back, but
 * past vertical the top edge swings to the opposite bearing, and field reports
 * disagree about what iOS then sends. So the compass is believed only while the
 * screen faces up; it fixes the unknown yaw, and the gyro carries that yaw as
 * the phone is raised.
 *
 * Android. Chrome's absolute event is a rotation vector, magnetic north again.
 * Its plain event starts from an arbitrary zero and is never used as a compass.
 *
 * So `trueNorth` is always false. No magnetic model is bundled and the finder is
 * given no place, so declination is stated, not guessed at.
 *
 * The poses, the compass rule and the sensor session below are shared with
 * app/tracker.ts, so the two cannot disagree about how a phone is held.
 */
import type { FinderStarter, FinderState, Guide, Heading } from "./tonight-contract";

export interface OrientationReading {
  readonly alpha: number | null;
  readonly beta: number | null;
  readonly gamma: number | null;
  readonly absolute?: boolean;
  readonly webkitCompassHeading?: number | null;
  readonly webkitCompassAccuracy?: number | null;
}

const RAD = Math.PI / 180;
/** An area of sky, a fist and a half at arm's length: room for an ordinary compass. */
const NEAR_DEG = 15;
const SILENT_MS = 3000;
/** A longer gap means the sensors stopped, and a new start may have a new zero. */
export const GAP_MS = 1000;
/** Compass poses: screen up, and top edge clear of vertical, both by 15 degrees. */
const CLEAR = Math.sin(15 * RAD);

export const turn360 = (deg: number): number => ((deg % 360) + 360) % 360;
/** (-180, 180] */
export const turn180 = (deg: number): number => 180 - turn360(180 - deg);
export const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
export const bearing = (east: number, north: number): number => turn360(Math.atan2(east, north) / RAD);

export type Vec = readonly [east: number, north: number, up: number];
export interface Pose {
  readonly right: Vec;
  readonly top: Vec;
  readonly camera: Vec;
}

export function poseOf(e: OrientationReading): Pose | null {
  if (!finite(e.alpha) || !finite(e.beta) || !finite(e.gamma)) return null;
  const [ca, sa] = [Math.cos(e.alpha * RAD), Math.sin(e.alpha * RAD)];
  const [cb, sb] = [Math.cos(e.beta * RAD), Math.sin(e.beta * RAD)];
  const [cg, sg] = [Math.cos(e.gamma * RAD), Math.sin(e.gamma * RAD)];
  return {
    right: [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg],
    top: [-sa * cb, ca * cb, sb],
    camera: [-ca * sg - sa * sb * cg, -sa * sg + ca * sb * cg, -cb * cg],
  };
}

/** Where the camera points, in whatever yaw frame the pose was given. */
function aim(pose: Pose, screenAngle: number): { azimuthDeg: number; altitudeDeg: number } {
  let [east, north] = pose.camera;
  const up = pose.camera[2];
  const level = Math.hypot(east, north);
  // Aimed at the ground or straight overhead the camera has no bearing of its
  // own, so ease over to the edge of the screen the viewer sees as the top.
  if (level < CLEAR) {
    const s = Math.sin(screenAngle * RAD), c = Math.cos(screenAngle * RAD);
    const ease = (1 - level / CLEAR) * (up < 0 ? 1 : -1);
    east += ease * (pose.top[0] * c + pose.right[0] * s);
    north += ease * (pose.top[1] * c + pose.right[1] * s);
  }
  return {
    azimuthDeg: bearing(east, north),
    altitudeDeg: Math.atan2(up, level) / RAD,
  };
}

const hasCompass = (e: OrientationReading): boolean =>
  finite(e.webkitCompassHeading) && !(finite(e.webkitCompassAccuracy) && e.webkitCompassAccuracy < 0);

/** Degrees to add to the pose's bearings, or null where the compass is ambiguous. */
export function compassYaw(e: OrientationReading, pose: Pose): number | null {
  if (!hasCompass(e)) return null;
  const [east, north] = pose.top;
  if (pose.camera[2] > -CLEAR || Math.hypot(east, north) < CLEAR) return null;
  return turn360(e.webkitCompassHeading! - bearing(east, north));
}

const compassError = (e: OrientationReading): number | null =>
  finite(e.webkitCompassAccuracy) && e.webkitCompassAccuracy >= 0 ? e.webkitCompassAccuracy : null;

/** iPhone yaw as an averaged vector, so 359 and 1 average to 0. */
export interface North {
  readonly x: number;
  readonly y: number;
  readonly n: number;
  readonly accuracyDeg: number | null;
}

/** North after one more event; unchanged where its compass is not to be believed. */
export function learnNorth(
  north: North | undefined, e: OrientationReading, pose: Pose, seconds: number,
): North | undefined {
  const found = compassYaw(e, pose);
  if (found === null) return north;
  const n = (north?.n ?? 0) + 1;
  const gain = Math.max(1 / n, seconds / (1 + seconds));
  const x = north?.x ?? 0, y = north?.y ?? 0;
  return {
    x: x + (Math.cos(found * RAD) - x) * gain,
    y: y + (Math.sin(found * RAD) - y) * gain,
    n,
    accuracyDeg: compassError(e),
  };
}

export const northYaw = (north: North): number => bearing(north.y, north.x);

/** How far the browser has turned the page from the phone's own top edge. */
export const screenAngle = (win: Window): number =>
  win.screen?.orientation?.angle ?? (win as { orientation?: number }).orientation ?? 0;

/**
 * One reading on its own. Null when it holds no north: missing angles, a
 * relative alpha, an invalid compass, or an iPhone raised too far for its
 * compass to mean one thing. `startFinder` remembers north through that last case.
 */
export function headingFrom(e: OrientationReading, screenAngle: number): Heading | null {
  const pose = poseOf(e);
  if (!pose) return null;
  const yaw = e.absolute === true ? 0 : compassYaw(e, pose);
  if (yaw === null) return null;
  const { azimuthDeg, altitudeDeg } = aim(pose, screenAngle);
  return {
    azimuthDeg: turn360(azimuthDeg + yaw),
    altitudeDeg,
    accuracyDeg: compassError(e),
    trueNorth: false,
  };
}

export const guide: Guide = (heading, target) => {
  const turnDeg = turn180(target.azimuthDeg - heading.azimuthDeg);
  const raiseDeg = target.altitudeDeg - heading.altitudeDeg;
  const a = heading.altitudeDeg * RAD, b = target.altitudeDeg * RAD;
  // Separation on the sky: a wrong bearing hardly matters near overhead.
  const cos = Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(turnDeg * RAD);
  const near = Math.acos(Math.max(-1, Math.min(1, cos))) / RAD <= NEAR_DEG;
  // One instruction at a time: whichever movement covers more sky.
  const across = Math.abs(turnDeg) * Math.cos(b);
  let words = "Look here";
  if (!near && across > Math.abs(raiseDeg)) {
    const side = turnDeg > 0 ? "right" : "left";
    words = Math.abs(turnDeg) < 30 ? `A little to the ${side}` : `Turn ${side}`;
  } else if (!near) {
    const little = Math.abs(raiseDeg) < 30;
    words = raiseDeg > 0 ? (little ? "A little higher" : "Raise the phone")
      : (little ? "A little lower" : "Lower the phone");
  }
  return { turnDeg, raiseDeg, near, words };
};

/** Heavy on a tremble, light on a real sweep: the further behind, the faster. */
const catchUp = (errorDeg: number, seconds: number): number =>
  seconds / (seconds + 0.25 / (1 + Math.abs(errorDeg) / 4));

type Askable = { requestPermission?: (absolute?: boolean) => Promise<string> };

/** The asking, the listening and the noticing of silence, apart from any reading. */
export interface Sensors {
  readonly stopped: boolean;
  readonly running: boolean;
  /** Whether an event held any north: a device that never does is unsupported. */
  north(found: boolean): void;
  /** A good reading is about to be given. False if the caller stopped meanwhile. */
  heard(): boolean;
  /** Readings are over for now, and the caller already knows it. */
  quiet(): void;
  stop(): void;
}

/** MUST be called directly from a tap. `read` is never called inside this call. */
export function openSensors(
  win: Window, onState: (s: FinderState) => void, read: (event: Event) => void,
): Sensors {
  let stopped = false;
  let running = false;
  let timer: number | undefined;
  /** Something answered, but with no north in it: this device has no compass to give. */
  let northless = false;
  let compassSeen = false;

  const watch = (): void => {
    win.clearTimeout(timer);
    timer = win.setTimeout(() => {
      if (stopped) return;
      // A hidden page is sent nothing; that is not a fault to report.
      if (win.document?.hidden) return watch();
      running = false;
      onState(northless && !compassSeen ? "unsupported" : "silent");
    }, SILENT_MS);
  };

  const listener = (event: Event): void => { if (!stopped) read(event); };

  const listen = (): void => {
    if (stopped) return;
    win.addEventListener("deviceorientationabsolute", listener);
    win.addEventListener("deviceorientation", listener);
    watch();
  };

  const refuse = (error?: unknown): void => {
    if (stopped) return;
    const name = (error as { name?: string } | undefined)?.name;
    onState(error === undefined || name === "NotAllowedError" ? "denied" : "unsupported");
  };

  const sensors: Sensors = {
    get stopped() { return stopped; },
    get running() { return running; },
    north(found) {
      if (found) compassSeen = true;
      else northless = true;
    },
    heard() {
      watch();
      if (!running) {
        running = true;
        onState("running");
      }
      return !stopped;
    },
    quiet() {
      if (stopped || !running) return;
      running = false;
      win.clearTimeout(timer);
      onState("silent");
    },
    stop() {
      if (stopped) return;
      stopped = true;
      running = false;
      win.clearTimeout(timer);
      win.removeEventListener("deviceorientationabsolute", listener);
      win.removeEventListener("deviceorientation", listener);
    },
  };

  const sensor = (win as unknown as { DeviceOrientationEvent?: Askable }).DeviceOrientationEvent;
  onState("starting");
  if (!sensor) {
    onState("unsupported");
    return sensors;
  }
  // Chrome has this method too since 151, so it says nothing about which phone
  // this is. `true` asks for the compass as well; Safari ignores the argument.
  if (typeof sensor.requestPermission !== "function") {
    listen();
    return sensors;
  }
  try {
    // No await before this line: the tap's permission to ask does not survive one.
    sensor.requestPermission(true).then(
      (answer) => (answer === "granted" ? listen() : refuse()),
      (error: unknown) => refuse(error ?? new Error()),
    );
  } catch (error) {
    refuse(error ?? new Error());
  }
  return sensors;
}

export const startFinder: FinderStarter = (win, onHeading, onState) => {
  let absoluteStream = false;
  let last: number | undefined;
  let north: North | undefined;
  let shown: { azimuthDeg: number; altitudeDeg: number } | undefined;

  const sensors = openSensors(win, onState, (event) => {
    const e = event as Event & OrientationReading;
    // One stream only: a browser's two events need not share a zero.
    if (event.type === "deviceorientationabsolute") {
      if (e.absolute === true && poseOf(e)) absoluteStream = true;
    } else if (absoluteStream) return;

    const pose = poseOf(e);
    const absolute = e.absolute === true;
    if (!pose || (!absolute && !finite(e.webkitCompassHeading))) return sensors.north(false);
    sensors.north(true);

    const gap = last === undefined ? 0 : event.timeStamp - last;
    last = event.timeStamp;
    if (gap > GAP_MS) north = shown = undefined;
    const seconds = Math.max(0, gap) / 1000;

    if (!absolute) {
      north = learnNorth(north, e, pose, seconds);
      if (!north) return; // Raised before north was ever known: say nothing, guess nothing.
    }
    const offset = !absolute && north ? northYaw(north) : 0;
    const accuracyDeg = !absolute && north ? north.accuracyDeg : null;

    const now = aim(pose, screenAngle(win));
    const azimuthDeg = turn360(now.azimuthDeg + offset);
    if (shown) {
      const turn = turn180(azimuthDeg - shown.azimuthDeg);
      const raise = now.altitudeDeg - shown.altitudeDeg;
      shown = {
        azimuthDeg: turn360(shown.azimuthDeg + turn * catchUp(turn, seconds)),
        altitudeDeg: shown.altitudeDeg + raise * catchUp(raise, seconds),
      };
    } else {
      shown = { azimuthDeg, altitudeDeg: now.altitudeDeg };
    }
    const heading: Heading = { ...shown, accuracyDeg, trueNorth: false };
    if (sensors.heard()) onHeading(heading);
  });
  return () => sensors.stop();
};
