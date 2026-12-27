import { pixelArt } from "@matter/ui";
import { noise, smooth, sweep } from "./noise.ts";
import type { Making } from "./sun-making.ts";
import type { View } from "./sun-view.ts";

const { hash } = pixelArt;

/** Light and shade the Sun is made of, a number a pixel, unwrapped from its round face so
 * they narrow toward its edge as it turns away. */
export interface Patterns {
  /** Fine grain, for the field to draw out into threads. */
  grain: Float32Array;
  /** How bright the surface is, as a power of e: a net of bright clumps where its cells
   * meet, mottled down to the pixel. */
  skin: Float32Array;
  /** The bright sponge at the feet of hot loops, 0 to 1. */
  moss: Float32Array;
  /** The slowest: which parts are brighter or dimmer than others. */
  drift: Float32Array;
}

/** How far a place is from the border of the cell it lies in, 0 on it, and that cell's own
 * number. Cells are of every size, as the Sun's are. */
function cellAt(x: number, y: number, seed: number): [border: number, own: number] {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  let [first, second, own] = [9, 9, 0];
  for (let b = j - 1; b <= j + 1; b++)
    for (let a = i - 1; a <= i + 1; a++) {
      const h = hash(a * 3 + seed, b);
      const [dx, dy] = [a + h - x, b + hash(b * 5 + seed, a) - y];
      const far = Math.sqrt(dx * dx + dy * dy) + 0.35 * h;
      if (far < first) [second, first, own] = [first, far, h];
      else if (far < second) second = far;
    }
  return [second - first, own];
}

/** Which pixels are on the Sun's face, and not beyond its edge. */
export function faceOf({ width, height, cx, cy, radius }: View): Uint8Array {
  const face = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (Math.hypot(x + 0.5 - cx, cy - y - 0.5) < radius) face[y * width + x] = 1;
  return face;
}

/** The patterns of one age of the surface: `age` tells them apart. */
export function* patternsOf(
  { width, height, cx, cy, radius }: View,
  age: number,
): Making<Patterns> {
  const size = width * height;
  const [grain, skin, moss, drift] = [0, 1, 2, 3].map(() => new Float32Array(size)) as [
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
  ];
  for (let y = 0; y < height; y++) {
    yield;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const [u, v] = [(x + 0.5 - cx) / radius, (cy - y - 0.5) / radius];
      const far = Math.hypot(u, v);
      if (far >= 1) {
        const [a, b] = [Math.atan2(u, v) * 60, Math.log(far) * 60];
        grain[i] =
          0.1 * hash(x, y) +
          0.42 * noise(a * 2.2, b, 256, 3) +
          0.48 * noise(a * 0.8, b * 0.5, 256, 4);
        drift[i] = sweep(a * 0.16, b * 0.16, 3, 11);
        continue;
      }
      const wide = far > 0 ? Math.asin(far) / far : 1;
      const [a, b] = [u * wide * 24 + 40 + 57 * age, v * wide * 24 + 40 + 23 * age];
      grain[i] = 0.35 * hash(x, y) + 0.65 * noise(a * 11, b * 11, 256, 2);
      const [p, q] = [
        sweep(a * 0.5, b * 0.5, 3, 21) - 0.5,
        sweep(a * 0.5 + 9, b * 0.5, 3, 25) - 0.5,
      ];
      const [c, d] = [a + 1.2 * p, b + 1.2 * q];
      // Finer light is torn a little by what is coarser, so nothing stays round.
      const [e, f] = [
        noise(c * 3.1, d * 3.1, 256, 31) - 0.5,
        noise(c * 3.1 + 7, d * 3.1, 256, 35) - 0.5,
      ];
      const [border, own] = cellAt(c * 0.8 + 0.5 * e, d * 0.8 + 0.5 * f, 5);
      const clump = noise(c * 1.3 + 0.5 * e, d * 1.3 + 0.5 * f, 256, 41);
      const net = smooth(0.4, 0, border) * smooth(0.3, 0.8, clump);
      const lumps = noise(c * 3.7 + 0.5 * e, d * 3.7 + 0.5 * f, 256, 43) - 0.5;
      const crumbs = noise(c * 7.9 + 0.6 * e, d * 7.9 + 0.6 * f, 256, 44) - 0.5;
      const fine = noise(c * 14.3, d * 14.3, 256, 45) - 0.5;
      const dust = hash(x, y) - 0.5;
      // Here and there a point far brighter than all round it.
      const spark =
        smooth(0.8, 0.95, noise(c * 5.3 + 3, d * 5.3, 256, 46)) * smooth(0.45, 0.7, clump);
      skin[i] =
        1.1 * net +
        0.45 * (own - 0.6) +
        1.5 * (clump - 0.5) +
        1.1 * lumps +
        1.15 * crumbs +
        0.75 * fine +
        0.35 * dust +
        1.1 * spark -
        0.25;
      moss[i] = smooth(0.34, 0.8, 0.5 + 0.7 * lumps + 0.9 * crumbs + 0.7 * fine + 0.2 * dust);
      drift[i] = sweep(a * 0.15 + 0.7 * p, b * 0.15 + 0.7 * q, 3, 12);
    }
  }
  return { grain, skin, moss, drift };
}
