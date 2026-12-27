import { smooth } from "./noise.ts";

const RADIANS = Math.PI / 180;
/** Late September in Yellowstone, by its summer clock: day and night are even, the
 * sun comes up at 7:20, stands highest at 13:20 and goes down at 19:20. */
const LATITUDE = 44.5 * RADIANS;
const NOON = 13.33;
/** The way the eye looks, in degrees from north: a little south of west, so that the
 * sun comes up behind it, crosses high on the left, and goes down before it. */
const LOOKS = 252;
/** The moon is near its first quarter, a little north of the sun's way: high on the left at
 * nightfall, round before us by eleven, and down behind the hills soon after one. */
const BEHIND = 5.6;
const NORTH = 9 * RADIANS;

type Vector = readonly [number, number, number];

/** The sun or the moon: the way to it (right, up and away from the eye), how high it
 * stands and how far right of straight ahead, in degrees. */
export interface Body {
  toward: Vector;
  up: number;
  aside: number;
}

export interface Day {
  hour: number;
  sun: Body;
  moon: Body;
  /** The one of them that casts the shadows. */
  lamp: Body;
  /** The side the sky is bright on. */
  glow: Vector;
  /** How dark it is, and how much moonlight there is in it, 0–1. */
  dark: number;
  moonlight: number;
  /** How much of day there is, 0–1, and of the colours at either end of it. */
  day: number;
  twilight: number;
  /** The year, which one day carries: 0 the depth of winter, 1 high summer. */
  summer: number;
  /** How far snow has come down over the basin, 0–1. */
  winter: number;
  /** How cold the air is, 0–1: cold air makes the most of the steam. */
  cold: number;
}

/** A value that passes through `points`, eased between them. */
function through(points: readonly (readonly [hour: number, value: number])[], hour: number) {
  let next = 1;
  while (next < points.length - 1 && hour >= (points[next] as readonly [number, number])[0]) next++;
  const [from, a] = points[next - 1] as readonly [number, number];
  const [to, b] = points[next] as readonly [number, number];
  return a + (b - a) * smooth(from, to, hour);
}

/** Where a body stands that was highest `past` hours ago, `north` of the sky's middle. */
function bodyAt(past: number, north: number): Body {
  const turn = past * 15 * RADIANS;
  const height = Math.asin(
    Math.sin(LATITUDE) * Math.sin(north) + Math.cos(LATITUDE) * Math.cos(north) * Math.cos(turn),
  );
  const azimuth =
    Math.atan2(
      Math.sin(turn),
      Math.sin(LATITUDE) * Math.cos(turn) - Math.cos(LATITUDE) * Math.tan(north),
    ) /
      RADIANS +
    180;
  const aside = ((azimuth - LOOKS + 540) % 360) - 180;
  const flat = Math.cos(height);
  return {
    toward: [Math.sin(aside * RADIANS) * flat, Math.sin(height), Math.cos(aside * RADIANS) * flat],
    up: height / RADIANS,
    aside,
  };
}

export function dayAt(hour: number): Day {
  const sun = bodyAt(hour - NOON, 0);
  const moon = bodyAt(hour - NOON - BEHIND, NORTH);
  const { up } = sun;
  // Night takes over only once the sun has none of its own light left on the land.
  const dark = smooth(-1.3, -13, up);
  const moonlight = dark * smooth(-0.5, 9, moon.up);
  return {
    hour,
    sun,
    moon,
    lamp: dark > 0 ? moon : sun,
    // With neither up, the Milky Way before us is the brightest there is.
    glow: [0, 1, 2].map(
      (axis) =>
        (sun.toward[axis] as number) * (1 - dark) +
        (moon.toward[axis] as number) * moonlight +
        ([0.15, 0.3, 0.6][axis] as number) * (dark - moonlight),
    ) as unknown as Vector,
    dark,
    moonlight,
    day: smooth(-14, 3, up),
    twilight: Math.exp(-(((up - 0.5) / 6.5) ** 2)),
    summer: through(
      [
        [0, 0],
        [7.5, 0.04],
        [12.4, 1],
        [16.5, 1],
        [20.5, 0.45],
        [22.5, 0],
        [24, 0],
      ],
      hour,
    ),
    winter: through(
      [
        [0, 1],
        [7.4, 1],
        [11.4, 0],
        [19.2, 0],
        [20.8, 1],
        [24, 1],
      ],
      hour,
    ),
    cold: through(
      [
        [0, 0.76],
        [5, 1],
        [8.2, 0.95],
        [11.6, 0.3],
        [15, 0.28],
        [18.8, 0.62],
        [21, 0.6],
        [24, 0.76],
      ],
      hour,
    ),
  };
}
