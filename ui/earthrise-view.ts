import { pixelArt } from "@matter/ui";
import { EYE, heightAt, type Land, rowOf } from "./earthrise-land.ts";
import { DRAWN, facesOf, type Rock } from "./earthrise-rocks.ts";
import type { Vector } from "./earthrise-sky.ts";
import type { Stage } from "./earthrise-stage.ts";
import { layered, noise, smooth } from "./noise.ts";
import type { Steps } from "./steps.ts";

const { seeded } = pixelArt;

/** The land as the eye sees it: for each of its pixels, where that ground is and which way
 * it faces. */
export interface View {
  /** The stage's pixels that show land. */
  pixels: Uint32Array;
  /** Across, height over the eye, depth. */
  xs: Float32Array;
  ys: Float32Array;
  zs: Float32Array;
  /** Which way the ground faces: right, up, toward the eye. */
  normals: Float32Array;
  pale: Float32Array;
  /** How warm its own colour is, below 0 for cool. */
  tints: Float32Array;
  /** Whether it is bare rock, not dust. */
  bare: Uint8Array;
  stones: Stones;
  /** The land's highest pixel in each column. */
  skyline: Int16Array;
}

/** The drawn stones as they stand before the eye: how far off each pixel's stone is, and how
 * thick it may be, and the part of the stage and the depth their shadows can reach. */
interface Stones {
  fronts: Float32Array;
  thick: Float32Array;
  left: number;
  right: number;
  top: number;
  far: number;
}
/** The tracks of boulders: where across the stage each began, how far below the skyline, and how
 * far down it went, as shares of the stage. */
const TRACKS = [
  [0.09, 0.07, 0.15],
  [0.155, 0.045, 0.1],
  [0.175, 0.06, 0.19],
  [0.27, 0.05, 0.09],
] as const;
/** How far off the mountains begin. */
const MOUNTAINS = 5_200;
/** Stones wider than this many pixels across half of them throw shadows as they are drawn. */
const GREAT = 6;

export function* viewOf(land: Land, stage: Stage, rocks: readonly Rock[]): Steps<View> {
  const { width, height, focal, middle, horizon } = stage;
  const { heights, pale, columns, rows, aside, depths } = land;
  const level = (heights[Math.round(aside + middle)] as number) + EYE;
  const [pixels, xs, ys, zs, ns, ps, tints] = [[], [], [], [], [], [], []] as [
    number[],
    number[],
    number[],
    number[],
    number[],
    number[],
    number[],
  ];
  const skyline = new Int16Array(width).fill(height);
  const places = new Int32Array(width * height).fill(-1);
  for (let x = 0; x < width; x++) {
    yield;
    const column = x + aside;
    let top = height;
    let before = Number.POSITIVE_INFINITY;
    for (let row = 0; row < rows - 2 && top > 0; row++) {
      const depth = depths[row] as number;
      const i = row * columns + column;
      const y = horizon - ((heights[i] as number) - level) * (focal / depth);
      if (y < top - 0.5) {
        const from = Math.min(before, height + 40);
        for (let py = top - 1; py + 0.5 >= y && py >= 0; py--) {
          const share = Math.min(1, Math.max(0, (from - py - 0.5) / Math.max(1e-6, from - y)));
          const at = Math.max(0, row - 1 + share);
          const r = Math.floor(at);
          const fy = at - r;
          const z = (depths[r] as number) * (1 - fy) + (depths[r + 1] as number) * fy;
          const h = heightAt(land, column, at);
          const pace = z / focal;
          const k = r * columns + column;
          const beside = (o: number) =>
            (heights[k + o] as number) * (1 - fy) + (heights[k + columns + o] as number) * fy;
          const slopeX = (beside(1) - beside(-1)) / (2 * pace);
          const steep = (at: number) => {
            const [a, b] = [Math.max(0, at - 1), Math.min(rows - 1, at + 1)];
            const [near, far] = [heights[a * columns + column], heights[b * columns + column]];
            return (
              ((far as number) - (near as number)) / ((depths[b] as number) - (depths[a] as number))
            );
          };
          const deeper = steep(r) * (1 - fy) + steep(r + 1) * fy;
          // Along a column the ground also moves aside as it deepens.
          const slopeZ = deeper - slopeX * ((x + 0.5 - middle) / focal);
          const size = Math.hypot(slopeX, 1, slopeZ);
          // Dust and pebbles, too small for the grid: as fine as the eye tells apart. It never
          // moves, so they keep to the picture's own places.
          const near = smooth(horizon, height, py);
          const fine = noise(x / 2.3, py / 1.5, 256, 3) - 0.5;
          const broad = noise(x / 8, py / 3.6, 256, 13) - 0.5;
          const lean = (0.05 + 0.09 * near) * (noise(x / 2.4 + 90, py / 1.7 + 40, 256, 23) - 0.5);
          const across = ((x + 0.5 - middle) / focal) * z;
          // The mountains' skin, creased by all that has crept down it.
          const face = smooth(3_500, 6_500, z);
          const [u0, v0] = [x / 9 + py / 16 + 30, py / 6 - x / 30 + 30];
          const crease = face > 0 ? face * (layered(u0, v0, 256, 3, 181) - 0.5) : 0;
          const fold = face > 0 ? face * (layered(u0 + 50, v0, 256, 3, 191) - 0.5) : 0;
          // Broad folds run down it slantwise, sharp along their crests.
          const [u1, v1] = [x / 21 + py / 34 + 30, py / 46 - x / 90 + 30];
          const pleat =
            face > 0 ? face * (Math.abs(2 * layered(u1, v1, 256, 2, 193) - 1) - 0.25) : 0;
          places[py * width + x] = pixels.length;
          pixels.push(py * width + x);
          xs.push(across);
          ys.push(h - level);
          zs.push(z);
          ns.push(
            -slopeX / size + lean + 1.05 * crease - 0.7 * pleat,
            1 / size + 0.6 * fold,
            slopeZ / size + (0.07 + 0.1 * near) * fine,
          );
          const light = pale[k] as number;
          ps.push(light * (1 + 0.2 * fine + 0.2 * broad + 0.5 * crease));
          // Old soil is warm; what was thrown out lately, and the bay's youngest lava, is bluer.
          const [u, v] = [(across / z) * 5 + 40, Math.log(z) * 4.5];
          const soil = layered(u, v, 256, 3, 151) - 0.5;
          const crust = smooth(-150, 250, h - level + 100) * smooth(3_000, 6_000, z);
          tints.push(
            1.5 * soil + 0.35 * crust + 0.5 * fine * near - 0.9 * Math.max(0, light - 1.05),
          );
          top = py;
        }
      }
      before = y;
    }
    skyline[x] = top;
  }
  // Craters on the mountains too small for the grid: each a hollow a few pixels wide.
  const next = seeded(0xc4a7);
  for (let n = 0; n < width * height * 0.0022; n++) {
    if (n % 64 === 0) yield;
    const [cx, cy] = [next() * width, height * (0.4 + 0.32 * next())];
    const radius = 0.9 + 7 * next() ** 4.5;
    const deep = 0.35 + 0.5 * next();
    const span = Math.ceil(radius + 1);
    for (let j = -span; j <= span; j++)
      for (let i = -span; i <= span; i++) {
        const [px, py] = [Math.floor(cx) + i, Math.floor(cy) + j];
        if (px < 0 || px >= width || py < 0 || py >= height) continue;
        const place = places[py * width + px] as number;
        if (place < 0 || (zs[place] as number) < MOUNTAINS) continue;
        const [dx, dy] = [(px + 0.5 - cx) / radius, (py + 0.5 - cy) / (radius * 0.72)];
        const from = Math.hypot(dx, dy);
        if (from > 1.5) continue;
        // Inside it faces its own middle, and outside the rim away from it.
        const tilt = from < 1 ? -deep : 0.45 * deep * (1.5 - from);
        ns[place * 3] = (ns[place * 3] as number) + tilt * dx;
        ns[place * 3 + 1] = (ns[place * 3 + 1] as number) - tilt * dy;
        ps[place] = (ps[place] as number) * (from < 1 ? 1 - 0.16 * deep : 1 + 0.22 * deep);
      }
  }
  // Where boulders rolled down the mountain, and came to rest.
  for (const [from, down, long] of TRACKS) {
    let x = from * width;
    const start = (skyline[Math.floor(x)] as number) + down * height;
    for (let k = 0; k < long * height; k++) {
      const [px, py] = [Math.floor(x), Math.floor(start + k)];
      x += 0.4 + 1.5 * (noise(k / 5 + 9, from * 50, 256, 197) - 0.45);
      const place = places[py * width + px] as number;
      if (place < 0 || (zs[place] as number) < MOUNTAINS) continue;
      if (noise(k / 2.5 + 40, from * 90, 256, 199) < 0.3) continue;
      const beside = places[py * width + px + 1] as number;
      ps[place] = (ps[place] as number) * 0.64;
      ps[beside] = (ps[beside] as number) * 1.24;
    }
    const rest = places[Math.floor(start + long * height) * width + Math.floor(x)] as number;
    if (rest >= 0 && (zs[rest] as number) >= MOUNTAINS) ps[rest] = 1.7;
  }
  const bare = new Uint8Array(width * height);
  const stones: Stones = {
    fronts: new Float32Array(width * height).fill(Number.POSITIVE_INFINITY),
    thick: new Float32Array(width * height),
    left: width,
    right: 0,
    top: height,
    far: 0,
  };
  for (const rock of rocks) {
    const scale = focal / rock.z;
    if (rock.radius * scale <= DRAWN) continue;
    const foot = horizon - (rock.ground - level) * scale;
    const middleX = middle + rock.x * scale;
    for (const { px, py, out, normal, pale: light, dust } of yield* facesOf(rock, scale)) {
      const x = Math.floor(middleX + px);
      const y = Math.floor(foot - py);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const z = rock.z - out * rock.radius;
      const pixel = y * width + x;
      const place = places[pixel] as number;
      // Its foot is in the dust, and whatever is nearer hides it.
      if (place >= 0 && (zs[place] as number) < z - 0.05 * rock.radius) continue;
      const at = place < 0 ? pixels.length : place;
      places[pixel] = at;
      pixels[at] = pixel;
      xs[at] = ((x + 0.5 - middle) / focal) * z;
      ys[at] = ((horizon - y - 0.5) / focal) * z;
      zs[at] = z;
      for (const k of [0, 1, 2] as const) ns[at * 3 + k] = normal[k];
      ps[at] = light;
      tints[at] = 0.22 * dust - 0.3 * (1 - dust) + 0.5 * (noise(x / 5, y / 4, 256, 157) - 0.5);
      bare[at] = dust < 0.5 ? 1 : 0;
      if (rock.radius * scale < GREAT) continue;
      stones.fronts[pixel] = z;
      stones.thick[pixel] = rock.radius;
      stones.left = Math.min(stones.left, x - 3 * rock.radius * scale);
      stones.right = Math.max(stones.right, x + 3 * rock.radius * scale);
      stones.top = Math.min(stones.top, y);
      stones.far = Math.max(stones.far, z + 3 * rock.radius);
    }
  }
  yield;
  const floats: Float32Array[] = [];
  for (const list of [xs, ys, zs, ns, ps, tints]) {
    floats.push(Float32Array.from(list));
    yield;
  }
  const [across, up, deep, normals, light, warmth] = floats as [
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
  ];
  return {
    pixels: Uint32Array.from(pixels),
    xs: across,
    ys: up,
    zs: deep,
    normals,
    pale: light,
    tints: warmth,
    bare,
    stones,
    skyline,
  };
}

/** Whether a drawn stone stands between a place and a light, as far as the eye can tell from
 * where it stands. */
export function shaded(
  { fronts, thick, left, right, top, far }: Stones,
  { width, height, focal, middle, horizon }: Stage,
  x: number,
  y: number,
  z: number,
  toward: Vector,
): boolean {
  const column = middle + (x / z) * focal;
  if (z > far || column < left || column > right || horizon - (y / z) * focal < top) return false;
  for (let s = 0.045; s < 5; s *= 1.22) {
    const depth = z - toward[2] * s;
    if (depth < NEAREST_STONE) return false;
    const px = Math.floor(middle + ((x + toward[0] * s) / depth) * focal);
    const py = Math.floor(horizon - ((y + toward[1] * s) / depth) * focal);
    if (px < 0 || px >= width || py < 0) return false;
    if (py >= height) continue;
    const i = py * width + px;
    const inside = depth - (fronts[i] as number);
    if (inside > 0.02 && inside < (thick[i] as number)) return true;
  }
  return false;
}
const NEAREST_STONE = 2;

/** Each step toward a light is longer than the last by this: nearby, where a pebble may
 * stand in the way, and farther off, where only a hill can. */
const STRIDE = 1.3;
const LEAP = 1.55;

/** How much of a light, `wide` across as a slope, reaches a place in the open: 0 in full
 * shadow and 1 in full light. */
export function reaches(
  land: Land,
  stage: Stage,
  level: number,
  x: number,
  y: number,
  z: number,
  toward: Vector,
  wide: number,
): number {
  const flat = Math.hypot(toward[0], toward[2]);
  const climb = toward[1] / flat;
  const [dx, dz] = [toward[0] / flat, -toward[2] / flat];
  const { focal, middle } = stage;
  const edge = land.columns - 1.01;
  const last = land.rows - 1.01;
  // Only the mountains stand high enough to shade from afar.
  const farthest = climb > 0.32 ? 1.6 * z : 26_000;
  let least = 1;
  if (dz < 0 && z < 100) {
    // A light from behind comes over the ledge the eye stands on, which runs on to either side
    // of what the grid holds. It is the top of a knoll: the bay beyond gets the light past it.
    const s = -z / dz;
    least = Math.min(1, 0.5 + ((y + EYE) / s + climb + 0.004) / wide);
    if (least <= 0) return 0;
  }
  // Nor is the knoll's own slope, out of sight below, what the light from behind meets.
  const nearest = z > 560 ? 560 : 2.7;
  for (let s = 0.016 * z; s < farthest; s *= s < 1.5 * z ? STRIDE : LEAP) {
    const depth = z + dz * s;
    if (depth <= nearest) break;
    const column = middle + land.aside + ((x + dx * s) / depth) * focal - 0.5;
    if (column < 0 || column >= edge) break;
    const row = rowOf(depth);
    if (row >= last) break;
    const over = y + climb * s - (heightAt(land, column, row) - level);
    const clear = 0.5 + (over / s + 0.004) / wide;
    if (clear < least) {
      least = clear;
      if (least <= 0) return 0;
    }
  }
  return least;
}
