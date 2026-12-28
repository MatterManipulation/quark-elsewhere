/** The far shore's day, by the clock of the computer it shows on. */

type Vector = readonly [number, number, number];

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const eased = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** When the sun comes up and goes down, in hours: the same all year, as Matter
 * doesn't know where on Earth it is. */
const SUNRISE = 6.5;
const SUNSET = 19.5;

const MOODS = ["night", "dawn", "noon", "dusk"] as const;
export type Mood = (typeof MOODS)[number];

/** The hours at which one mood is whole; between two, the light passes from one to the other. */
const HOURS: readonly (readonly [hour: number, mood: Mood])[] = [
  [0, "night"],
  [4.9, "night"],
  [6.4, "dawn"],
  [7.7, "dawn"],
  [10.5, "noon"],
  [15.8, "noon"],
  [18.5, "dusk"],
  [19.7, "dusk"],
  [21.4, "night"],
  [24, "night"],
];

export interface Light {
  /** How much of each mood there is; together 1. */
  moods: Readonly<Record<Mood, number>>;
  /** 1 by day, 0 once the stars are out. */
  day: number;
  /** Toward the sun: x right, y up, z to the eye. The planet, the ground and the
   * sun's own place in the sky all follow it, so they always agree. */
  toward: Vector;
  /** Where the sun is seen, or where it went down or will come up, in lengths of the
   * eye from the middle of the horizon; nothing when it is beside or behind the eye. */
  seen: { x: number; up: number } | undefined;
  /** Which side the ground is lit from: −1 the left, 1 the right. */
  side: number;
  /** How far things are lit from behind, 0–1, as when the sun is low before the eye. */
  behind: number;
}

/** The way the sun comes up and goes down, in degrees left and right of straight ahead. */
const EDGE = 38;
/** How high it stands at midday, behind the eye. */
const NOON = 58;
const RADIANS = Math.PI / 180;

/** The light at `hour`, 0 to 24. The eye looks at the planet, and the sun comes
 * up left of it, climbs away out of sight behind the eye, and comes back to go
 * down on the right. So whenever sun and planet are seen together the planet is
 * a crescent lit from that side, and it is full while the sun is behind the eye. */
export function lightAt(hour: number): Light {
  const moods = { night: 0, dawn: 0, noon: 0, dusk: 0 };
  let next = 1;
  while (next < HOURS.length - 1 && hour >= (HOURS[next] as (typeof HOURS)[number])[0]) next++;
  const [from, before] = HOURS[next - 1] as (typeof HOURS)[number];
  const [to, after] = HOURS[next] as (typeof HOURS)[number];
  const by = eased(from, to, hour);
  moods[before] += 1 - by;
  moods[after] += by;

  const up = hour >= SUNRISE && hour <= SUNSET;
  const length = SUNSET - SUNRISE;
  const through = up ? (hour - SUNRISE) / length : ((hour - SUNSET + 24) % 24) / (24 - length);
  // Slow while it is before the eye, then round behind.
  const half = 1 - Math.abs(1 - through * 2);
  const round = EDGE + (180 - EDGE) * (up ? half ** 2.1 : half ** 0.8);
  // It rises on the left and sets on the right, and at night goes back the same way:
  // nobody sees it, and the planet is full for the night to be lit by.
  const left = up === through < 0.5;
  const azimuth = round * (left ? -1 : 1) * RADIANS;
  const high = Math.sin(through * Math.PI);
  const height = high * (up ? NOON : 24) * RADIANS;
  const toward: Vector = [
    Math.sin(azimuth) * Math.cos(height),
    Math.sin(height),
    -Math.cos(azimuth) * Math.cos(height),
  ];
  const day = eased(5.6, 7.1, hour) * (1 - eased(18.9, 20.6, hour));
  const edge = Math.tan((left ? -EDGE : EDGE) * RADIANS);
  const seen = up
    ? toward[2] < -0.12
      ? { x: -toward[0] / toward[2], up: -toward[1] / toward[2] }
      : undefined
    : { x: edge, up: -high * 1.6 };
  return {
    moods,
    day,
    toward,
    seen,
    // By night the ground is lit by the planet, which stands right of the middle.
    side: day * Math.max(-1, Math.min(1, toward[0] * 1.3)) + (1 - day) * 0.4,
    behind: day * clamp(-toward[2] * 1.2),
  };
}
