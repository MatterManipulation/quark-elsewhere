import { lightAt, type Mood } from "./farshore-light.ts";
import { smooth } from "./noise.ts";

/** The light under the ice, by the clock: the same sun and the same day as the far shore's. */
export interface SeaLight {
  /** How much of each mood there is; together 1. */
  moods: Readonly<Record<Mood, number>>;
  /** 1 by day, 0 at night. */
  day: number;
  /** How far light goes to the right for every length it goes down. */
  lean: number;
  /** How strong the light in the shafts is: the sun's, or at night the planet's. */
  strong: number;
  /** How far the tide has opened the cracks, 0 to 1. */
  tide: number;
}

/** When the sun is highest, and how long it takes to come down from there, in hours. */
const NOON = 13;
const HALF_DAY = 6.5;
/** Water bends light toward the vertical: even from a sun at the horizon it comes
 * down no flatter than 49° from it. */
const BENDS = 1.33;
const RIGHT_ANGLE = Math.PI / 2;
/** The planet hangs still over a moon that always turns it the same face. */
const PLANET = { lean: -0.32, strong: 0.5 } as const;
/** When the tide is highest, in hours; it comes twice a day. */
const HIGH_TIDE = 10.5;

/** The light at `hour`, 0 to 24. */
export function seaLightAt(hour: number): SeaLight {
  const { moods, day } = lightAt(hour);
  const down = Math.min(1, Math.abs(hour - NOON) / HALF_DAY);
  const bent = Math.asin(Math.sin(down * RIGHT_ANGLE) / BENDS);
  const sun = smooth(1, 0.86, down);
  const night = smooth(20, 21.6, hour) + smooth(6.2, 4.8, hour);
  return {
    moods,
    day,
    // It comes up on the left, so in the morning its light goes to the right.
    lean: down < 1 ? Math.tan(bent) * Math.sign(NOON - hour) : PLANET.lean,
    strong: Math.max(sun, PLANET.strong * night),
    tide: 0.5 + 0.5 * Math.cos(((hour - HIGH_TIDE) / 6) * Math.PI),
  };
}
