import { Body, Observer, SearchHourAngle, SearchRiseSet } from "astronomy-engine";
import { describe, expect, it } from "vitest";
import { frame } from "./frame";
import { PLANETS, planetBoard } from "./planets";
import { nextEvent } from "./upcoming";

const HOUR = 3_600_000, MIN = 60_000;

describe("the next event, remembered until it happens", () => {
  it("searches again only once it has passed, or for an instant before the search", () => {
    let asked = 0;
    const daily = (from: number): number => { asked++; return (Math.floor(from / (24 * HOUR)) + 1) * 24 * HOUR; };
    const t = 100 * 24 * HOUR + 10 * HOUR;
    for (const by of [0, MIN, 5 * HOUR, -5 * HOUR, 13 * HOUR]) expect(nextEvent("a", t + by, daily)).toBe(101 * 24 * HOUR);
    expect(asked).toBe(1);
    // The event itself has passed at its own instant; and one key never answers for another.
    expect(nextEvent("a", 101 * 24 * HOUR, daily)).toBe(102 * 24 * HOUR);
    expect(nextEvent("b", t, () => null)).toBeNull();
    expect(nextEvent("b", t, daily)).toBe(101 * 24 * HOUR);
  });

  it.each([["Fort Worth", 32.65, -97.38], ["Tromsø", 69.65, 18.96], ["Sydney", -33.87, 151.21], ["the Pole", 89.5, 0]] as const)(
    "%s: a hand going forward and back gets what a fresh search finds", (_, lat, lon) => {
      const o = new Observer(lat, lon, 0);
      const near = (got: number | null, fresh: number | null, what: string): void => {
        if (got === null || fresh === null) expect([what, got]).toEqual([what, fresh]);
        else expect(Math.abs(got - fresh), what).toBeLessThan(1000);
      };
      const rs = (b: Body, d: 1 | -1, t: number): number | null => SearchRiseSet(b, o, d, new Date(t), 2)?.date.getTime() ?? null;
      let t = Date.UTC(2026, 11, 20, 3);
      for (const by of [0, 7, 40, -20, 300, 900, -600, 1440, 4000, -2880, 90 * 1440, 60, -365 * 1440, 180 * 1440, 33]) {
        t += by * MIN;
        const f = frame(t, lat, lon);
        near(f.sun.dayRiseUnixMillis, dayRise(t), `sunrise ${by}`);
        for (const [i, p] of planetBoard(t, lat, lon).entries()) {
          const body = PLANETS[i]![1];
          near(p.riseUnixMillis, rs(body, 1, t), `${p.name} rise ${by}`);
          near(p.setUnixMillis, rs(body, -1, t), `${p.name} set ${by}`);
          near(p.transitUnixMillis, SearchHourAngle(body, o, 0, new Date(t), 1).time.date.getTime(), `${p.name} peak ${by}`);
        }
      }
      /** The sunrise of the day in hand: the last one while the Sun is up, else the next. */
      function dayRise(at: number): number | null {
        const rise = rs(Body.Sun, 1, at), set = rs(Body.Sun, -1, at);
        return rise !== null && set !== null && set < rise ? SearchRiseSet(Body.Sun, o, 1, new Date(at), -2)?.date.getTime() ?? null : rise;
      }
    });
});
