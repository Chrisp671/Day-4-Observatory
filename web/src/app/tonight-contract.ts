/**
 * SEAM-004 — "Begin tonight" and its companions (DEC-073).
 *
 * Types only, locked before any body was written. Three sides meet here:
 *   - the model (app/tonight.ts, app/signs.ts) knows the sky and the words;
 *   - the finder (app/pointing.ts) knows how a phone is held, and no sky;
 *   - the screens (app/experience.ts, app/keepsake.ts) know elements, and
 *     neither astronomy nor sensors. They show strings that arrive final.
 *
 * Privacy: nothing here transmits or stores a place, a date, a name or a
 * sensor reading. A keepsake leaves the device only when its viewer shares it.
 */
import type { Station } from "./location";
import type { Verse } from "./verse";

/** "spot": one star or deep-sky place by name (app/spots.ts), for a telescope. */
export type TargetKind = "moon" | "planet" | "constellation" | "spot";

export interface SkyTarget {
  readonly kind: TargetKind;
  readonly name: string;
}

/** Degrees. Azimuth from TRUE north through east, [0, 360). */
export interface SkyDirection {
  readonly azimuthDeg: number;
  readonly altitudeDeg: number;
}

/** One thing to find. Every string is final, plain, and safe for textContent. */
export interface TonightStop {
  readonly target: SkyTarget;
  /** Where it stands at the plan's `viewAt`. */
  readonly direction: SkyDirection;
  /** "Saturn" */
  readonly title: string;
  /** "Look southwest, a little under halfway up." */
  readonly where: string;
  /** "Up until 11:32 pm" */
  readonly until: string;
  /** What the bare eye will really see: "A steady, pale gold light that does not twinkle." */
  readonly lookFor: string;
  /** Two or three short true sentences. */
  readonly story: string;
  readonly verse: Verse;
  /** The Moon stop only: its true shape at `viewAt`, so the drawing never
   * contradicts the words. Angles as in FrameState.moon. */
  readonly moon?: {
    readonly illuminatedFraction: number;
    readonly brightLimbRad: number;
  };
}

/** One noteworthy thing about this date, or an ordinary honest one. */
export interface DailySign {
  /** "Winter solstice" */
  readonly title: string;
  /** "The longest night of the year. From here the days grow." */
  readonly line: string;
}

export interface TonightPlan {
  /** dark: go now. waiting: worded for first dark. none: no dark or nothing up. */
  readonly state: "dark" | "waiting" | "none";
  /** The instant every direction and time in the plan describes. */
  readonly viewAt: number;
  /** The one invitation: "Saturn is up in the southwest until 11:32 pm." */
  readonly headline: string;
  /** "Go look." / "Dark enough from 6:28 pm." / why there is nothing. */
  readonly line: string;
  /** At most three, easiest first. Empty only when state is "none". */
  readonly stops: readonly TonightStop[];
  readonly sign: DailySign;
}

/** app/tonight.ts. Pure, memoised inside, never throws. Sets no global zone:
 * callers have already called useZone(station.tz). */
export type TonightPlanner = (at: number, station: Station) => TonightPlan;
export type TargetLocator = (target: SkyTarget, at: number, station: Station) => SkyDirection;

/* ————— the finder ————— */

/** Where the back of the phone points. North may be magnetic: see `trueNorth`. */
export interface Heading extends SkyDirection {
  /** The platform's own compass error in degrees, or null when it gives none. */
  readonly accuracyDeg: number | null;
  readonly trueNorth: boolean;
}

export interface Guidance {
  /** Degrees to turn, (-180, 180]; positive = right. */
  readonly turnDeg: number;
  /** Degrees to raise; negative = lower. */
  readonly raiseDeg: number;
  /** Close enough to look up. An AREA of sky, never a claim of a precise hit. */
  readonly near: boolean;
  /** "Turn right" / "A little higher" / "Look here" */
  readonly words: string;
}

export type FinderState = "starting" | "running" | "denied" | "unsupported" | "silent";

/** app/pointing.ts. MUST be called directly from a tap: iOS asks permission
 * only then. Returns a stop function that removes every listener. */
export type FinderStarter = (
  win: Window,
  onHeading: (h: Heading) => void,
  onState: (s: FinderState) => void,
) => () => void;

export type Guide = (heading: SkyDirection, target: SkyDirection) => Guidance;

/* ————— the screens ————— */

export interface ExperienceHost {
  /** The displayed instant (which may be travelled or held). */
  at(): number;
  /** True while the instrument follows the present; the finder needs it. */
  live(): boolean;
  station(): Station;
  /** "Chicago"; the short name the page is using. */
  placeName(): string;
  /** True while the station is only a guess from the device's time zone. */
  guessed(): boolean;
  /** Close is already done by the caller; opens the page's location editor. */
  chooseLocation(): void;
}

export interface CityHit {
  readonly label: string;
  readonly station: Station;
}

export interface KeepsakeHost {
  station(): Station;
  placeName(): string;
  /** At most six, or words to show instead: a ZIP code half typed, unknown, or
   * still being looked up (DEC-077). [] until the city list is in. */
  searchCities(query: string): readonly CityHit[] | string;
}

/** Both mount one <dialog> of their own at the end of body, once. */
export interface Screen {
  open(): void;
}
export type MountExperience = (doc: Document, host: ExperienceHost) => Screen;
export interface KeepsakeScreen extends Screen {
  /** Ask again for the place being typed: more is known now. */
  searchAgain(): void;
}
export type MountKeepsake = (doc: Document, host: KeepsakeHost) => KeepsakeScreen;
