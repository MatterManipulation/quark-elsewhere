import { DISC, dot, EARTH, SUN_SIZE, sunAt, type Vector } from "./earthrise-sky.ts";
import type { Stage } from "./earthrise-stage.ts";
import { smooth } from "./noise.ts";

/** Everything the hour decides. */
export interface Light {
  /** Toward the Sun as the ground has it, and from the Earth's disc's own directions. */
  sun: Vector;
  onEarth: { toward: Vector; x: number; y: number };
  /** Where the Sun is on the stage, if it is before the eye. */
  seen: { x: number; y: number } | undefined;
  /** How much of the Sun the Earth leaves bare, 1 to 0. */
  bare: number;
  /** How strongly the ground gets each light, as an eye used to the hour sees it: the
   * Sun's, the copper light round the Earth, the Earth's own, and what comes from the lit
   * ground and the stars. */
  sunlight: number;
  copper: number;
  earthlight: number;
  fill: number;
  /** How gold the Sun is, low over the hills. */
  gold: number;
  /** How well stars show. */
  stars: number;
  /** How well an eye sees the Earth's night side. */
  dark: number;
  /** How brightly the dust over the horizon shines, as the Sun comes and goes. */
  loft: number;
}

const DEGREES = 180 / Math.PI;
/** How much of a disc of `size` another of radius 1, `apart` from it, leaves bare. */
function left(apart: number, size: number): number {
  if (apart >= 1 + size) return 1;
  if (apart <= 1 - size) return 0;
  const a = Math.acos((apart * apart + size * size - 1) / (2 * apart * size));
  const b = Math.acos((apart * apart + 1 - size * size) / (2 * apart));
  const both = size * size * (a - Math.sin(2 * a) / 2) + b - Math.sin(2 * b) / 2;
  return 1 - both / (Math.PI * size * size);
}

/** Where the ground is lit from. Before it sets the Sun is low behind the eye, where it would
 * flatten every slope: it stands half as far from square to the view as it truly does, and a
 * little higher. */
function besideEye(sun: Vector, high: number): Vector {
  const round = Math.atan2(sun[0], sun[2]);
  if (Math.abs(round) > SQUARE) return sun;
  const to = round + 0.5 * (SQUARE - round) * smooth(-4, -1.5, high);
  const up = (high + 5 * smooth(0, 7, high) * smooth(30, 14, high)) / DEGREES;
  return [Math.sin(to) * Math.cos(up), Math.sin(up), Math.cos(to) * Math.cos(up)];
}
const SQUARE = 86 / DEGREES;

export function lightAt(hour: number, stage: Stage): Light {
  const sun = sunAt(hour);
  const toward: Vector = [dot(DISC[0], sun), dot(DISC[1], sun), dot(DISC[2], sun)];
  const { focal, earth } = stage;
  const before = sun[2] < -0.05;
  const seen = before
    ? { x: stage.middle - (sun[0] / sun[2]) * focal, y: stage.horizon + (sun[1] / sun[2]) * focal }
    : undefined;
  const x = seen ? (seen.x - earth.x) / earth.radius : 99;
  const y = seen ? (earth.y - seen.y) / earth.radius : 99;
  const bare = left(Math.hypot(x, y), SUN_SIZE);
  const high = Math.asin(sun[1]) * DEGREES;
  const day = smooth(-1.4, 2.5, high);
  // As it rises the mountain keeps the Sun from the eye a while longer.
  const seenDay = smooth(before ? 5.5 : -1.4, before ? 10.5 : 2.5, high);
  const full = (1 - dot(EARTH, sun)) / 2;
  const copper = day * smooth(0.45, 0, bare);
  return {
    sun: besideEye(sun, high),
    onEarth: { toward, x, y },
    seen,
    bare,
    sunlight: day * bare ** 0.33 * (before ? 1.05 + 0.75 * smooth(26, 5, high) : 1.18),
    copper: 1.4 * copper,
    earthlight: (0.3 + 0.8 * (1 - day)) * full ** 0.7,
    fill: (before ? 0.1 : 0.075) * day * bare + 0.12 * (1 - day) + 0.05 * copper,
    gold: before ? 1 - smooth(9, 32, high) : 1 - smooth(1, 11, high),
    stars: (1 - seenDay) * (1 - 0.72 * smooth(0.25, 0.95, full)) + 1.25 * copper,
    dark: 0.55 + 0.6 * (1 - day) + 0.65 * copper,
    loft: (before ? 1 : 0.55) * Math.exp(-(((high + 1) / 5) ** 2)),
  };
}
