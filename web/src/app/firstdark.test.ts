import { expect, it } from "vitest";
import { useZone } from "../engine/civil";
import { findSky } from "./findsky";
import { tonightPlan } from "./tonight";

it("sends nobody at first dusk to a thing that has not come out yet", () => {
  useZone("UTC");
  const sky = findSky(), wrong: string[] = [];
  let asked = 0;
  for (const [lat, lon] of [[32.65, -97.38], [40, -74], [51.5, 0], [-33.87, 151.2], [1.3, 103.8]] as const) {
    for (let day = 0; day < 365; day += 5) {
      const noon = Date.UTC(2027, 0, 1 + day, 12) - (lon / 15) * 3_600_000, s = { lat, lon };
      const plan = tonightPlan(noon, s);
      if (plan.state !== "waiting") continue;
      asked++;
      const first = plan.stops[0]!;
      if (!sky.moment(plan.viewAt, s).things.some((t) => t.target.name === first.target.name)) {
        wrong.push(`${lat} day ${day} ${first.title} ${first.direction.altitudeDeg.toFixed(0)}`);
      }
    }
  }
  expect(asked).toBeGreaterThan(300);
  expect(wrong).toEqual([]);
});
