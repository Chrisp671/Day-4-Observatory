/**
 * The Moon and the planets tonight, each in one plain sentence: up, coming up,
 * or not to be seen. The Planets page paints these words and works out none.
 */
import { nightAround, riseWithinDay, setWithinDay, type Wanderer } from "../engine/nightsky";
import { aimAtWanderer } from "../engine/telescope";
import { fmt12 } from "./clock12";
import { DARK_ENOUGH_ALTITUDE_DEG } from "./constellations";
import type { Station } from "./location";
import { windWord } from "./signs";
import { whereLine, type SkyTime } from "./telescope";

const MINUTE = 60_000;
const UP_DEG = 8;

export interface PlanetLine {
  readonly name: Wanderer;
  readonly state: "up" | "later" | "away";
  readonly words: string;
}
/** Every bright wanderer, and the plain truth about it tonight. */
export function planetLines(sky: SkyTime, { lat, lon }: Station): readonly PlanetLine[] {
  const night = sky.state === "none" ? null : nightAround(sky.viewAt, lat, lon, DARK_ENOUGH_ALTITUDE_DEG);
  const end = night?.until ?? sky.viewAt + 24 * 60 * MINUTE;
  const lines = (["Moon", "Venus", "Jupiter", "Saturn", "Mars", "Mercury"] as const).map((name): PlanetLine => {
    if (night === null) return { name, state: "away", words: "It does not get dark tonight." };
    const now = aimAtWanderer(name, sky.viewAt, lat, lon);
    if (now.altitudeDeg >= UP_DEG) {
      const set = setWithinDay(name, sky.viewAt, lat, lon);
      return { name, state: "up", words: `${whereLine(now)}. ${set === null || set >= end ? "Up all night." : `Goes down at ${fmt12(set)}.`}` };
    }
    // When it climbs clear of the roofs, whether it has risen already or not.
    let clear = sky.viewAt;
    let then = now;
    while (clear < end && then.altitudeDeg < UP_DEG) then = aimAtWanderer(name, clear += 10 * MINUTE, lat, lon);
    if (clear < end) {
      const wind = windWord(then.azimuthDeg);
      const rise = now.altitudeDeg > 0 ? null : riseWithinDay(name, sky.viewAt, lat, lon);
      return { name, state: "later", words: rise === null || rise > clear
        ? `Still low. Look ${wind} from about ${fmt12(clear)}.` : `Comes up in the ${wind} at ${fmt12(rise)}.` };
    }
    return { name, state: "away", words: "Not up in the dark tonight." };
  });
  const rank = { up: 0, later: 1, away: 2 } as const;
  return lines.sort((a, b) => rank[a.state] - rank[b.state]);
}
