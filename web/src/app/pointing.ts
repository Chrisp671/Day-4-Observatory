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
 */
import type { FinderStarter, Guide, Heading } from "./tonight-contract";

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
const GAP_MS = 1000;
/** Compass poses: screen up, and top edge clear of vertical, both by 15 degrees. */
const CLEAR = Math.sin(15 * RAD);

const turn360 = (deg: number): number => ((deg % 360) + 360) % 360;
/** (-180, 180] */
const turn180 = (deg: number): number => 180 - turn360(180 - deg);
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const bearing = (east: number, north: number): number => turn360(Math.atan2(east, north) / RAD);

type Vec = readonly [east: number, north: number, up: number];
interface Pose {
  readonly right: Vec;
  readonly top: Vec;
  readonly camera: Vec;
}

function poseOf(e: OrientationReading): Pose | null {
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
function compassYaw(e: OrientationReading, pose: Pose): number | null {
  if (!hasCompass(e)) return null;
  const [east, north] = pose.top;
  if (pose.camera[2] > -CLEAR || Math.hypot(east, north) < CLEAR) return null;
  return turn360(e.webkitCompassHeading! - bearing(east, north));
}

const compassError = (e: OrientationReading): number | null =>
  finite(e.webkitCompassAccuracy) && e.webkitCompassAccuracy >= 0 ? e.webkitCompassAccuracy : null;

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

export const startFinder: FinderStarter = (win, onHeading, onState) => {
  let stopped = false;
  let running = false;
  let timer: number | undefined;
  /** Something answered, but with no north in it: this device has no compass to give. */
  let northless = false;
  let compassSeen = false;
  let absoluteStream = false;
  let last: number | undefined;
  /** iPhone yaw as an averaged vector, so 359 and 1 average to 0. */
  let yaw: { x: number; y: number; n: number; accuracyDeg: number | null } | undefined;
  let shown: { azimuthDeg: number; altitudeDeg: number } | undefined;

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

  const read = (event: Event): void => {
    if (stopped) return;
    const e = event as Event & OrientationReading;
    // One stream only: a browser's two events need not share a zero.
    if (event.type === "deviceorientationabsolute") {
      if (e.absolute === true && poseOf(e)) absoluteStream = true;
    } else if (absoluteStream) return;

    const pose = poseOf(e);
    const absolute = e.absolute === true;
    if (!pose || (!absolute && !finite(e.webkitCompassHeading))) {
      northless = true;
      return;
    }
    compassSeen = true;

    const gap = last === undefined ? 0 : event.timeStamp - last;
    last = event.timeStamp;
    if (gap > GAP_MS) yaw = shown = undefined;
    const seconds = Math.max(0, gap) / 1000;

    let offset = 0;
    let accuracyDeg: number | null = null;
    if (!absolute) {
      const found = compassYaw(e, pose);
      if (found !== null) {
        const n = (yaw?.n ?? 0) + 1;
        const gain = Math.max(1 / n, seconds / (1 + seconds));
        const x = yaw?.x ?? 0, y = yaw?.y ?? 0;
        yaw = {
          x: x + (Math.cos(found * RAD) - x) * gain,
          y: y + (Math.sin(found * RAD) - y) * gain,
          n,
          accuracyDeg: compassError(e),
        };
      }
      if (!yaw) return; // Raised before north was ever known: say nothing, guess nothing.
      offset = bearing(yaw.y, yaw.x);
      accuracyDeg = yaw.accuracyDeg;
    }

    const angle = win.screen?.orientation?.angle ?? (win as { orientation?: number }).orientation ?? 0;
    const now = aim(pose, angle);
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

    watch();
    if (!running) {
      running = true;
      onState("running");
      if (stopped) return;
    }
    onHeading(heading);
  };

  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    win.clearTimeout(timer);
    win.removeEventListener("deviceorientationabsolute", read);
    win.removeEventListener("deviceorientation", read);
  };

  const listen = (): void => {
    if (stopped) return;
    win.addEventListener("deviceorientationabsolute", read);
    win.addEventListener("deviceorientation", read);
    watch();
  };

  const refuse = (error?: unknown): void => {
    if (stopped) return;
    const name = (error as { name?: string } | undefined)?.name;
    onState(error === undefined || name === "NotAllowedError" ? "denied" : "unsupported");
  };

  const sensor = (win as unknown as { DeviceOrientationEvent?: Askable }).DeviceOrientationEvent;
  onState("starting");
  if (stopped) return stop;
  if (!sensor) {
    onState("unsupported");
    return stop;
  }
  // Chrome has this method too since 151, so it says nothing about which phone
  // this is. `true` asks for the compass as well; Safari ignores the argument.
  if (typeof sensor.requestPermission !== "function") {
    listen();
    return stop;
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
  return stop;
};
