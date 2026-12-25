/**
 * SEAM-005 — Find it: one tool that is an arrow far away and a picture close
 * up (DEC-074). Types only, locked before any body was written.
 *
 *   - the tracker (app/tracker.ts) knows how a phone is held, and no sky;
 *   - the sky (app/findsky.ts) knows what is up and where, and no phone;
 *   - the projection and painter (ui/skyview.ts) know neither: directions in,
 *     pixels out;
 *   - the camera (app/camera.ts) is only a moving backdrop;
 *   - the screen (app/findit.ts) joins them, and is the only one with elements.
 *
 * Privacy: camera frames are shown in a <video> and nowhere else. They are
 * never drawn to a canvas, read, stored or sent. No sensor reading, line-up or
 * found thing is stored. Everything stops when the screen closes or is hidden.
 */
import type { FinderState, SkyDirection, SkyTarget } from "./tonight-contract";
import type { Station } from "./location";

/** Unit vector: east, north, up. */
export type Vec3 = readonly [east: number, north: number, up: number];

/* ————— the tracker ————— */

/**
 * How the SCREEN is held, as the viewer sees it, any display rotation applied.
 * Orthonormal: right × up = −forward. This is what lets the picture roll with
 * the phone, which an azimuth and an altitude alone cannot.
 */
export interface View {
  /** Out of the back camera. */
  readonly forward: Vec3;
  /** Toward the right edge of the screen as it is being read. */
  readonly right: Vec3;
  /** Toward the top edge of the screen as it is being read. */
  readonly up: Vec3;
}

/** How far the drawn sky may honestly be trusted. */
export type Trust =
  /** The viewer matched a real light this session and nothing has broken it. */
  | "lined-up"
  /** The phone's own compass, as good as it says it is. */
  | "compass"
  /** Poor or unknown compass error: show the arrow, not labels on the sky.
   * Android never states its error, so there it is this until a line-up. */
  | "unsure";

export interface TrackerReading {
  readonly view: View;
  readonly accuracyDeg: number | null;
  readonly trust: Trust;
}

export type LineUpResult = "ok" | "too-far" | "wrong-height" | "too-high" | "no-reading";

export interface Tracker {
  /**
   * "What is in the middle of my screen is really THERE." Corrects yaw (and
   * the small tilt error) for every later reading, and from then on the gyro
   * carries it: a wandering compass may not quietly undo it. A sensor gap or a
   * new zero drops trust, it never pretends.
   * "too-high": within 10° of overhead, where a bearing means nothing.
   * "too-far": would need more than 60° of turn, so probably the wrong light;
   * passing `force` accepts it.
   * "wrong-height": gravity says the phone points well above or below that
   * light, so it is another one. Never waived, `force` or not.
   */
  lineUp(truth: SkyDirection, force?: boolean): LineUpResult;
  clearLineUp(): void;
  stop(): void;
}

/** MUST be called directly from a tap (iOS motion permission). */
export type TrackerStarter = (
  win: Window,
  onReading: (r: TrackerReading) => void,
  onState: (s: FinderState) => void,
) => Tracker;

/* ————— the sky ————— */

export interface SkyThing {
  readonly target: SkyTarget;
  /** "Saturn", "The Big Dipper" */
  readonly title: string;
  readonly direction: SkyDirection;
  /** "South, about halfway up" */
  readonly where: string;
  /** One short honest line on what the eye sees. */
  readonly lookFor: string;
  /** The one light, or tight huddle, that `direction` really is: "The Moon",
   * "The star Vega". "" when it is the middle of a shape or a star too faint to
   * be told from its neighbours: nobody can centre that. */
  readonly light: string;
  /** Good to line up on: one unmistakable bright light, 10° to 75° up. */
  readonly anchor: boolean;
}

/** A star as drawn. Only what a naked eye could see under this sky now. */
export interface SkyStar {
  readonly direction: SkyDirection;
  readonly mag: number;
  /** "" for all but the few best known. */
  readonly name: string;
}

export interface SkyFigure {
  /** Catalogue name, "Orion". */
  readonly name: string;
  readonly title: string;
  readonly lines: readonly (readonly SkyDirection[])[];
}

export interface SkyMoment {
  /** Too bright for stars: only the Moon and planets that can really be seen. */
  readonly dark: boolean;
  readonly things: readonly SkyThing[];
  readonly stars: readonly SkyStar[];
  readonly figures: readonly SkyFigure[];
  /** Safety: where the Sun is while it is up; else null. Never a target. */
  readonly sun: SkyDirection | null;
}

/** What lights a picture of the sky: where the Sun stands, up or down, and the
 * Moon's true shape. */
export interface SkyLight {
  readonly sun: SkyDirection;
  readonly moon: { readonly illuminatedFraction: number; readonly brightLimbRad: number };
}

/** app/findsky.ts. `load` fetches the bright-star data once; `moment` is pure,
 * memoised to a few seconds, works before `load` resolves (no stars yet), and
 * never throws. `things` is easiest first, only what is up at least 8°. */
export interface FindSky {
  load(): Promise<boolean>;
  moment(at: number, station: Station): SkyMoment;
  /** One thing by target, even when it is not in `things`; null if unknown. */
  thing(target: SkyTarget, at: number, station: Station): SkyThing | null;
}

/* ————— the picture ————— */

export interface Lens {
  readonly width: number;
  readonly height: number;
  /** Across the longer side of the screen. */
  readonly longFovDeg: number;
}

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

/** Gnomonic, matching a camera. Null behind the viewer. */
export type Project = (d: SkyDirection, view: View, lens: Lens) => ScreenPoint | null;

export interface SkyPicture {
  readonly view: View;
  readonly lens: Lens;
  readonly moment: SkyMoment;
  readonly target: SkyThing | null;
  /** Nothing is sought: every figure is drawn plainly and named. */
  readonly survey?: boolean;
  readonly trust: Trust;
  /** 0 far away (arrow only) to 1 (picture fully in). */
  readonly closeness: number;
  readonly found: boolean;
  readonly red: boolean;
  /** True over camera video: paint no ground, lines need a dark edge. */
  readonly overCamera: boolean;
}

/* ————— the camera ————— */

export type CameraState = "off" | "starting" | "on" | "denied" | "unavailable";
export interface CameraBackdrop {
  /** MUST be called from a tap. Resolves to where it ended up; never throws. */
  start(): Promise<CameraState>;
  /** Stops every track at once. Idempotent; also cancels a pending start. */
  stop(): void;
}

/* ————— the screen ————— */

export interface FindItHost {
  at(): number;
  live(): boolean;
  station(): Station;
  placeName(): string;
  guessed(): boolean;
  chooseLocation(): void;
}

export interface FindItOptions {
  /** Straight to finding this. Omitted: the list of what is up now. */
  readonly target?: SkyTarget;
  /** Look around with the camera: everything named, nothing sought. */
  readonly look?: boolean;
  readonly red?: boolean;
  /** Not now but then: the sky as it will stand, with no sensors and no finding. */
  readonly when?: number;
  /** For setting up a telescope: "I see it" is an answer, and nothing is made of it. */
  readonly plain?: boolean;
  /** What the way on is called once it is found. Omitted: "Find another", which does. */
  readonly next?: string;
  /** Read aloud, for whoever asked the caller for it: each line as it changes,
   * paced for the ear. "" stops what is being said. */
  readonly say?: (words: string) => void;
  /** Called once on the way out. `found` when the viewer said "I see it". */
  readonly onDone?: (result: { readonly found: boolean; readonly red: boolean }) => void;
}

export interface FindIt {
  /** Called from a tap. With a target, sensors start inside this very call. */
  open(options?: FindItOptions): void;
  close(): void;
}
export type MountFindIt = (doc: Document, host: FindItHost) => FindIt;
