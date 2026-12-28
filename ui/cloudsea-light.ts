import { lightAt, type Mood } from "./farshore-light.ts";
import { ringProfile, VIEW } from "./farshore-model.ts";
import { smooth } from "./noise.ts";

type Vector = readonly [number, number, number];

const RADIANS = Math.PI / 180;
/** Where on the planet we float, and how far north the sun stands: at 28° the rings
 * are a tall arch over the equator's side of the sky, and this late in spring the
 * day lasts the 13 hours it has on Far shore, whose dawns and dusks these are. */
const LATITUDE = 28 * RADIANS;
const DECLINATION = 13.7 * RADIANS;
/** The middle of the day, so the planet's shadow stands highest at one at night. */
const NOON = 13;
const [COS, SIN] = [Math.cos(LATITUDE), Math.sin(LATITUDE)];

/** A direction in the sky: degrees round from the arch's crest, right being west, and up. */
interface Heading {
  round: number;
  up: number;
}

/** A place in planet radii: out toward the arch's crest, west, and along the axis. */
const headingOf = ([x, y, z]: Vector): Heading => {
  const high = x * COS + z * SIN;
  const south = x * SIN - z * COS;
  return {
    round: Math.atan2(y, south) / RADIANS,
    up: Math.atan2(high, Math.hypot(y, south)) / RADIANS,
  };
};
const sunOver = (hour: number): Vector => {
  const turn = (hour - NOON) * 15 * RADIANS;
  return [
    Math.cos(DECLINATION) * Math.cos(turn),
    Math.cos(DECLINATION) * Math.sin(turn),
    Math.sin(DECLINATION),
  ];
};

/** The sky as the stage shows it: 210° of it, true in the middle and squeezed to
 * the sides, so that both feet of the arch and the sun's rising and setting are in it. */
const SQUEEZE = 0.857;
export interface Lens {
  middle: number;
  horizon: number;
  /** Pixels from the middle to the sides of the sky, and to a degree of height. */
  across: number;
  degree: number;
}
export const onStage = (lens: Lens, { round, up }: Heading) => ({
  x: lens.middle + lens.across * Math.sin(Math.max(-90, Math.min(90, round * SQUEEZE)) * RADIANS),
  y: lens.horizon - lens.degree * up,
});

/** The light clouds take from a heading, as right, up and away from the eye. The
 * higher it stands the more it comes from behind the eye, or noon's towers would
 * all show their shaded side. */
const towardOf = ({ round, up }: Heading): Vector => {
  const aside = round * 0.5 * RADIANS;
  const flat = Math.cos(up * RADIANS);
  const high = Math.sin(up * RADIANS);
  const way = [Math.sin(aside) * flat, high, Math.cos(aside) * flat - 0.3 * high] as const;
  const long = Math.hypot(...way);
  return [way[0] / long, way[1] / long, way[2] / long];
};

export interface SeaLight {
  moods: Readonly<Record<Mood, number>>;
  /** 1 by day, 0 once the stars are out. */
  day: number;
  sun: Heading;
  /** The planet's own sunward way, which its shadow on the rings falls along. */
  sunward: Vector;
  /** Toward what lights the clouds: the sun, and at night what the shadow leaves of the arch. */
  toward: Vector;
  /** How much of the arch over the horizon is lit, 0–1. */
  arch: number;
}

/** How much of the sun reaches a place among the rings, past the planet. */
export function sunPast(x: number, y: number, sunward: Vector): number {
  const along = x * sunward[0] + y * sunward[1];
  if (along >= 0) return 1;
  return smooth(0.95, 1.05, Math.sqrt(x * x + y * y - along * along));
}

export function seaLightAt(hour: number): SeaLight {
  const { moods, day } = lightAt(hour);
  const sunward = sunOver(hour);
  const sun = headingOf(sunward);
  // What lights the night: the bright ring, wherever over the horizon the sun reaches it.
  let [round, up, lit, all] = [0, 0, 0, 0];
  for (let turn = -60; turn <= 60; turn += 4) {
    const [x, y] = [1.8 * Math.cos(turn * RADIANS), 1.8 * Math.sin(turn * RADIANS)];
    const at = headingOf([x - COS, y, -SIN]);
    if (at.up <= 0) continue;
    const share = sunPast(x, y, sunward);
    all++;
    lit += share;
    round += at.round * share;
    up += at.up * share;
  }
  const ring = towardOf({ round: (round / lit) * 1.2, up: up / lit + 14 });
  const own = towardOf({ round: sun.round, up: Math.max(3, sun.up) });
  const by = smooth(0.25, 0.75, day);
  const toward = ring.map((value, axis) => value + ((own[axis] as number) - value) * by);
  const long = Math.hypot(...toward);
  return {
    moods,
    day,
    sun,
    sunward,
    toward: toward.map((value) => value / long) as unknown as Vector,
    arch: lit / all,
  };
}

/** The rings as they cross the stage: each pixel they show at, and what shows there. */
export interface Arch {
  pixels: Int32Array;
  /** The place of the ring behind each, in planet radii from its middle. */
  x: Float32Array;
  y: Float32Array;
  /** How much of the sky the ice hides, how it is lit in full sun, and its hue. */
  opacity: Float32Array;
  light: Float32Array;
  tone: Float32Array;
}

/** Every pixel is looked through to the plane of the rings, which are Far shore's:
 * the same planet's, seen from under them. */
export function raiseArch(lens: Lens, width: number): Arch {
  const { axis } = VIEW;
  const over = Math.sin(DECLINATION);
  const rings = ringProfile([axis[0] * over, axis[1] * over, axis[2] * over]);
  // A column is one way round and a row one height, so each angle is worked out once.
  const [ACROSS, DOWN] = [2, 4];
  const ways = Float64Array.from({ length: width * ACROSS }, (_, n) => {
    const side = ((n + 0.5) / ACROSS - lens.middle) / lens.across;
    return Math.abs(side) < 1 ? Math.asin(side) / SQUEEZE : Number.NaN;
  });
  const [ahead, aside] = [ways.map(Math.cos), ways.map(Math.sin)];
  const flat = new Float64Array(DOWN);
  const high = new Float64Array(DOWN);

  const most = width * lens.horizon;
  const arch: Arch = {
    pixels: new Int32Array(most),
    x: new Float32Array(most),
    y: new Float32Array(most),
    opacity: new Float32Array(most),
    light: new Float32Array(most),
    tone: new Float32Array(most),
  };
  let found = 0;
  for (let py = 0; py < lens.horizon; py++) {
    for (let n = 0; n < DOWN; n++) {
      const up = ((lens.horizon - py - (n + 0.5) / DOWN) / lens.degree) * RADIANS;
      flat[n] = Math.cos(up);
      high[n] = Math.sin(up);
    }
    // One side of the arch is the other in a mirror.
    for (let px = 0; px < width / 2; px++) {
      let opacity = 0;
      let light = 0;
      let tone = 0;
      let x = 0;
      let y = 0;
      let seen = 0;
      for (let n = 0; n < ACROSS * DOWN; n++) {
        const way = px * ACROSS + (n % ACROSS);
        const level = flat[n >> 1] as number;
        const rise = high[n >> 1] as number;
        // Where the plane of the rings is met, going that way from the eye.
        const south = level * (ahead[way] as number);
        const down = rise * SIN - south * COS;
        if (!(down < -0.001)) continue;
        const far = SIN / -down;
        const out = COS + far * (rise * COS + south * SIN);
        const west = far * level * (aside[way] as number);
        const square = out * out + west * west;
        if (square < 0.9 ** 2 || square > 2.5 ** 2) continue;
        x += out;
        y += west;
        seen++;
        const at = rings.at(Math.sqrt(square));
        if (at < 0) continue;
        const own = rings.opacity[at] as number;
        opacity += own;
        light += (rings.light[at] as number) * own;
        tone += (rings.tone[at] as number) * own;
      }
      if (opacity < 0.08) continue;
      const mirrored = width - 1 - px;
      for (const column of mirrored === px ? [px] : [px, mirrored]) {
        arch.pixels[found] = py * width + column;
        arch.x[found] = x / seen;
        arch.y[found] = ((column === px ? 1 : -1) * y) / seen;
        arch.opacity[found] = opacity / (ACROSS * DOWN);
        arch.light[found] = light / opacity;
        arch.tone[found] = tone / opacity;
        found++;
      }
    }
  }
  return {
    pixels: arch.pixels.slice(0, found),
    x: arch.x.slice(0, found),
    y: arch.y.slice(0, found),
    opacity: arch.opacity.slice(0, found),
    light: arch.light.slice(0, found),
    tone: arch.tone.slice(0, found),
  };
}

/** Far shore, the moon the other picture stands on: it keeps a little behind the full,
 * so it is up at night, on its way round in the rings' own plane. */
export const moonOver = (sunward: Vector): Heading => {
  const turn = Math.atan2(sunward[1], sunward[0]) + 152 * RADIANS;
  return headingOf([5.2 * Math.cos(turn) - COS, 5.2 * Math.sin(turn), -SIN]);
};
