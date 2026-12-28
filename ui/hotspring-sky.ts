import { pixelArt } from "@matter/ui";
import { along, blend, type Color, type Stops, type Stuffs, times } from "./hotspring-colors.ts";
import type { Body, Day } from "./hotspring-light.ts";
import { layered, noise, once, smooth } from "./noise.ts";
import { keep } from "./steps.ts";

const { hash } = pixelArt;
const RADIANS = Math.PI / 180;

/** The colour of the clear sky `up` degrees over the skyline and `aside` right of
 * straight ahead. */
export function skyOf(stuffs: Stuffs, day: Day) {
  const { light } = stuffs;
  const low = smooth(22, 2, day.sun.up) * smooth(-17.5, -1, day.sun.up);
  // Below the skyline the sun still lights the air above it, and opposite it the
  // Earth's own shadow climbs with a rose band over it.
  const shadow = Math.max(0, -day.sun.up) * 1.1;
  // The moon lights the air as the sun does, and without it the air still glows a little,
  // most where we look along it.
  const [deep, thin] = [0.085 + 0.055 * day.moonlight, 0.24 + 0.14 * day.moonlight];
  const zenith = blend(times(light.night, deep), times(light.high, 0.5), day.day);
  const ring = blend(times(light.night, thin), times(light.haze, 0.8), day.day);
  const silver = moonColor(stuffs, day.moon);
  return (aside: number, up: number): Color => {
    const lift = 1 - Math.exp(-Math.max(0, up) / 9);
    let color = blend(ring, zenith, lift * (0.82 + 0.18 * day.day));
    const apart = Math.abs(((aside - day.sun.aside + 540) % 360) - 180);
    const facing = 0.5 + 0.5 * Math.cos(apart * RADIANS);
    const glow = low * facing ** 1.6;
    if (glow > 0.01) {
      const high = blend(light.gold, light.rose, smooth(2, 13, up));
      const hot = blend(
        high,
        light.ember,
        0.75 * Math.exp(-((up / 5) ** 2)) * smooth(9, -2, day.sun.up),
      );
      color = blend(
        color,
        times(hot, 1.05 + 0.35 * smooth(3, -3, day.sun.up)),
        glow * (0.86 * Math.exp(-up / 13) + 0.05),
      );
      // Round the sun itself the air is bright.
      const near = Math.hypot(apart * Math.cos(up * RADIANS), up - day.sun.up);
      const halo =
        smooth(-3, 1, day.sun.up) *
        smooth(0.01, 0.05, glow) *
        (0.75 * Math.exp(-near / 5.5) +
          0.3 * Math.exp(-near / 18) +
          // Once it is low enough to look at, it burns into the air round it.
          0.5 * smooth(16, 12, day.sun.up) * Math.exp(-near / 3));
      const own = blend(light.gold, light.ember, 0.4 * smooth(16, 3, day.sun.up));
      const burn = 1.5 + 0.25 * smooth(16, 12, day.sun.up) * Math.exp(-near / 3);
      color = blend(color, times(own, burn), Math.min(0.94, halo * 0.95));
    }
    if (day.moonlight > 0) {
      const near = Math.hypot((aside - day.moon.aside) * Math.cos(up * RADIANS), up - day.moon.up);
      const halo = 0.34 * Math.exp(-near / 4) + 0.2 * Math.exp(-near / 17);
      color = blend(color, silver, day.moonlight * halo);
    }
    const away = low * (1 - facing) ** 1.5;
    if (away > 0.01) {
      const band = Math.exp(-(((up - shadow - 5.5) / 5) ** 2));
      color = blend(
        color,
        times(light.rose, 0.78 + 0.25 * smooth(2, -5, day.sun.up)),
        0.8 * away * band,
      );
      color = blend(
        color,
        times(light.violet, 0.34),
        0.62 * away * smooth(shadow + 2, shadow - 2, up) * smooth(1, -3, day.sun.up),
      );
    }
    return color;
  };
}

/** Cloud over a place in the sky, 0–1, and how much lies toward the sun beyond it. */
export function cloudAt(day: Day, right: number, up: number): number {
  const amount =
    0.5 *
    smooth(6, 9, day.hour) *
    smooth(21.5, 19.6, day.hour) *
    (0.55 + 0.45 * smooth(12, 16, day.hour));
  if (amount <= 0.01 || up <= 0.012) return 0;
  // A sheet high over the land: far off it closes up toward the skyline.
  const far = 1 / (up + 0.07);
  const [x, z] = [right * far * 0.72 + day.hour * 0.32 + 60, far * 0.95 + 20];
  const torn = layered(x * 1.1 + 0.7 * noise(x * 2, z * 2, 256, 47), z * 1.25, 256, 6, 41);
  const wisps = layered(x * 0.8 + z * 0.3 + 90, z * 3.4, 256, 4, 45);
  return (
    smooth(0.6 - 0.2 * amount, 0.84 - 0.14 * amount, 0.8 * torn + 0.24 * wisps) *
    smooth(0.0, 0.05, up)
  );
}

/** The moon's colour: silver, and gold as it goes down through thick air. */
export const moonColor = ({ light }: Stuffs, moon: Body): Color =>
  blend(blend(light.star, light.night, 0.28), light.gold, 0.85 * smooth(11, 1, moon.up));

/** How far across the moon is drawn, in degrees from its middle, as long a lens as the sun's. */
const MOON = 1.7;
/** How bright the moon is at a place in the sky, by degrees right of its middle and over
 * it; less than nothing past its edge. The half toward the sun that went down is lit. */
export function moonAt(right: number, up: number): number {
  const from = Math.hypot(right, up);
  if (from > MOON) return -1;
  const lit = (right * 0.72 - up * 0.69) / MOON;
  const seas = 0.34 * smooth(0.46, 0.62, layered(right * 1.1 + 40, up * 1.1 + 40, 256, 3, 87));
  return 0.04 + smooth(-0.12, 0.2, lit) * (1 - seas) * smooth(MOON, MOON - 0.2, from);
}

/** The Milky Way along itself and across, and where on it its heart is; so many cells
 * to a length of the eye. */
const [BAND, BROAD, HEART, FINE] = [690, 190, 230, 340] as const;
/** Clouds of glowing gas along it: where, and how big, in cells. */
const GAS = [
  [249, 12, 4],
  [283, -15, 3],
  [288, -10, 2.5],
  [336, 7, 5],
  [341, 1, 3],
  [198, -10, 4],
  [412, -8, 4],
  [510, 5, 6],
] as const;
/** The Milky Way as a long look in the dark has it: a warm heart, clouds of far suns,
 * and dust before them that splits it and sends branches out. `light` is how bright,
 * `warm` runs from the blue of young suns over gold at 1 to the rose of gas at 2. */
const milky = keep(function* () {
  const light = new Float32Array(BAND * BROAD);
  const warm = new Float32Array(BAND * BROAD);
  for (let y = 0; y < BROAD; y++) {
    yield;
    for (let x = 0; x < BAND; x++) {
      const b = y - BROAD / 2;
      // From here on the noise lays its dust well.
      const along = x + 100;
      const [u, v] = [along / 26, b / 26];
      const heart = Math.exp(-(((x - HEART) / 74) ** 2));
      const bend = 9 * (noise(along / 90 + 7, 3, 256, 88) - 0.5);
      const wide = 27 + 17 * heart + 14 * noise(along / 60 + 40, 9, 256, 89);
      const body = Math.exp(-(((b - bend) / wide) ** 2));
      if (body < 0.015) continue;
      const bulge = Math.exp(-(((x - HEART) / 46) ** 2) - ((b + 3) / 21) ** 2);
      const clouds = smooth(0.28, 0.74, layered(u * 1.1 + 20, v * 1.3 + 20, 256, 5, 81));
      const suns = body * (0.4 + 0.75 * clouds) * (0.46 + 0.42 * heart) + 0.85 * bulge;
      // The rift wanders along the middle, and thins out on one side in streaks.
      const rift = b - bend - 5 - 15 * (layered(along / 52 + 50, 4, 256, 3, 83) - 0.5);
      const ragged = layered(u * 1.5 + 0.8 * v + 70, v * 2.6 + 70, 256, 4, 85);
      const lane = Math.exp(-((rift / (6 + 5 * heart)) ** 2)) * smooth(0.3, 0.6, ragged) * 2;
      const beside = Math.exp(-(((rift - 9) / 24) ** 2));
      const streak =
        beside < 0.05
          ? 0
          : 1 - Math.abs(layered(u * 0.8 - v * 0.9 + 30, v * 1.1 + 90, 256, 4, 86) * 2 - 1);
      const branch = smooth(0.8, 0.97, streak) * beside * 1.5;
      const dust = lane + branch;
      let gas = 0;
      for (const [gx, gy, size] of GAS)
        gas += Math.exp(-((x - gx) ** 2 + (b - bend - gy) ** 2) / (size * size));
      if (gas > 0.01) gas *= smooth(0.38, 0.62, layered(u * 6 + 11, v * 6 + 11, 256, 3, 90));
      const i = y * BAND + x;
      // It is made of suns too small to see one by one.
      light[i] = (suns * Math.exp(-dust) + 0.45 * gas) * (0.74 + 0.52 * hash(x, y + 700));
      // Dust takes the blue out of what comes through it.
      const gold = 1.05 * bulge + 0.5 * heart * body + 0.3 * Math.min(1, dust) * body;
      warm[i] = Math.min(1, gold) * (1 - Math.min(1, gas)) + 2 * Math.min(1, gas);
    }
  }
  return { light, warm };
});
export const milkyInSteps = milky.steps;

/** How far the night sky has turned by an hour, as a cosine and a sine: slower than it
 * would, so that the Milky Way stays before us all night. */
export function skyTurn(hour: number): readonly [number, number] {
  const turn = -(((hour + 12) % 24) - 8) * 4 * RADIANS;
  return [Math.cos(turn), Math.sin(turn)];
}
/** The place on the skyline it all turns about, in lengths of the eye. */
export const TURNS_AT = [0.03, 0.035] as const;
/** The Milky Way's slope over the skyline at nightfall. */
const TILT = [Math.cos(64 * RADIANS), Math.sin(64 * RADIANS)] as const;

const TINTS = 64;
/** The Milky Way's light at a place in the sky, `right` and `up` in lengths of the eye:
 * how much, and in what colour. */
export function galaxyOf({ light }: Stuffs) {
  const { light: shines, warm } = milky.get();
  const stops: Stops = [
    [0, blend(light.star, light.night, 0.5)],
    [0.45, blend(light.star, light.violet, 0.12)],
    [1, blend(light.gold, light.star, 0.2)],
    [2, light.rose],
  ];
  const tints = Array.from({ length: TINTS + 1 }, (_, n) => along(stops, (n / TINTS) * 2));
  let [c, s] = [1, 0];
  const cellAt = (right: number, up: number): number => {
    const [x, y] = [right - TURNS_AT[0], up - TURNS_AT[1]];
    const a = (x * c + y * s) * FINE + HEART;
    const b = (y * c - x * s) * FINE + BROAD / 2;
    return a < 0 || b < 0 || a >= BAND || b >= BROAD ? -1 : (b | 0) * BAND + (a | 0);
  };
  return {
    turn(hour: number) {
      const [cos, sin] = skyTurn(hour);
      [c, s] = [cos * TILT[0] - sin * TILT[1], sin * TILT[0] + cos * TILT[1]];
    },
    at(right: number, up: number): number {
      const cell = cellAt(right, up);
      return cell < 0 ? 0 : (shines[cell] as number);
    },
    tint(right: number, up: number): Color {
      const cell = cellAt(right, up);
      return tints[cell < 0 ? 0 : ((warm[cell] as number) * 0.5 * TINTS) | 0] as Color;
    },
  };
}
export interface Star {
  x: number;
  y: number;
  bright: number;
  /** Which of three colours it has, and when it twinkles, 0–1. */
  warm: number;
  beat: number;
  /** How thick the Milky Way must be for it to show; 0 for a star of our own sky. */
  thick: number;
}
const [STREWN, FAINT] = [6400, 8000];
/** Stars strewn all over the sky, and faint ones that crowd in the Milky Way. */
export const starsOf = once((): Star[] =>
  Array.from({ length: STREWN + FAINT }, (_, n) => {
    const faint = n >= STREWN;
    return {
      x: hash(n, 1) * 2.6 - 1.3,
      y: hash(n, 2) * 2.6 - 1.3,
      bright: faint ? 0.14 + 0.34 * hash(n, 3) ** 3 : 0.12 + 1.2 * hash(n, 3) ** 6,
      warm: hash(n, 4),
      beat: hash(n, 5),
      thick: faint ? 0.2 + 0.8 * hash(n, 6) : 0,
    };
  }),
);
