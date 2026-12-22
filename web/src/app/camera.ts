/**
 * The camera, as a moving backdrop and nothing more (SEAM-005, DEC-074).
 *
 * The stream goes into the <video> it is given and nowhere else: this file has
 * no canvas and no recorder, and never reads a frame. It opens only
 * inside `start`, asks for no sound, and is off by the time `stop` returns.
 */
import type { CameraBackdrop, CameraState } from "./findit-contract";

/** Why there is no picture, for a screen that wants to say so in plain words. */
export type CameraTrouble = "denied" | "no-camera" | "busy" | "insecure" | "ended";

/** `trouble` comes only with "denied" and "unavailable". */
export type OnCameraState = (state: CameraState, trouble?: CameraTrouble) => void;

/** 1280 × 720 is plenty behind a drawing, and kind to the battery. `ideal`
 * throughout: a phone that cannot match it still shows what it has. */
export const CAMERA_REQUEST: MediaStreamConstraints = {
  audio: false,
  video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
};

function troubleOf(error: unknown): CameraTrouble {
  switch ((error as { name?: string } | null | undefined)?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "denied";
    case "NotFoundError":
    case "OverconstrainedError":
      return "no-camera";
    default:
      // NotReadableError and AbortError: another app has it, or it would not start.
      return "busy";
  }
}

const release = (stream: MediaStream): void => {
  for (const track of stream.getTracks()) track.stop();
};

export function cameraBackdrop(win: Window, video: HTMLVideoElement, onState: OnCameraState): CameraBackdrop {
  let state: CameraState = "off";
  let stream: MediaStream | null = null;
  let pending: Promise<CameraState> | null = null;
  /** Every stop moves this on, so a late grant can see it is no longer wanted. */
  let turn = 0;

  const say = (next: CameraState, trouble?: CameraTrouble): CameraState => {
    state = next;
    onState(next, trouble);
    return next;
  };

  const drop = (): void => {
    turn++;
    pending = null;
    if (stream) release(stream);
    stream = null;
    video.srcObject = null;
  };

  const stop = (): void => {
    const was = state;
    drop();
    if (was !== "off") say("off");
  };

  const fail = (trouble: CameraTrouble): CameraState => {
    drop();
    return say(trouble === "denied" ? "denied" : "unavailable", trouble);
  };

  const open = async (mine: number, asking: Promise<MediaStream>): Promise<CameraState> => {
    let got: MediaStream;
    try {
      got = await asking;
    } catch (error) {
      return mine === turn ? fail(troubleOf(error)) : state;
    }
    if (mine !== turn) {
      release(got);
      return state;
    }
    stream = got;
    // Unplugged, revoked, or taken by a phone call. Our own stop() fires no event.
    for (const track of got.getVideoTracks()) {
      track.addEventListener("ended", () => {
        if (mine === turn) fail("ended");
      });
    }
    // iOS opens a player over the page without playsinline, and refuses to
    // start by itself without muted. The attributes matter as well as the flags.
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    video.srcObject = got;
    try {
      await video.play();
    } catch {
      return mine === turn ? fail("busy") : state;
    }
    if (mine !== turn) return state;
    pending = null;
    return say("on");
  };

  return {
    start(): Promise<CameraState> {
      if (state === "on") return Promise.resolve(state);
      if (pending) return pending;
      const media = win.navigator?.mediaDevices as MediaDevices | undefined;
      if (win.isSecureContext === false) return Promise.resolve(fail("insecure"));
      if (typeof media?.getUserMedia !== "function") return Promise.resolve(fail("no-camera"));
      const mine = ++turn;
      say("starting");
      // The listener may have changed its mind already.
      if (mine !== turn) return Promise.resolve(state);
      let asking: Promise<MediaStream>;
      try {
        // No await before this line: the tap is what permits the question.
        asking = Promise.resolve(media.getUserMedia(CAMERA_REQUEST));
      } catch (error) {
        return Promise.resolve(fail(troubleOf(error)));
      }
      pending = open(mine, asking);
      return pending;
    },
    stop,
  };
}
