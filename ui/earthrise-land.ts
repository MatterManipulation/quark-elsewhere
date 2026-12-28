import { pixelArt } from "@matter/ui";
import type { Stage } from "./earthrise-stage.ts";
import { layered, noise, smooth } from "./noise.ts";
import type { Steps } from "./steps.ts";

const { hash, seeded } = pixelArt;

/** The Moon's ground as heights over a grid whose columns are the stage's own, and some to
 * either side for what throws its shadow in from there, and whose rows go from the eye's
 * feet to the farthest hills, each a little deeper than the last. Metres throughout. */
export interface Land {
  heights: Float32Array;
  /** How much of the light the ground gives back, 1 as most of it does. */
  pale: Float32Array;
  columns: number;
  rows: number;
  /** Columns left of the stage. */
  aside: number;
  depths: Float32Array;
}

/** The eye's height over the ground it stands on. */
export const EYE = 1.75;
const NEAREST = 2.6;
/** How much deeper each row is than the one before it, up to a depth: finest where the eye sees
 * most of the ground, on the ledge it stands on, over the bay and up the mountains' faces. */
const PACES = [
  [26, 0.0095],
  [560, 0.035],
  [5_000, 0.011],
  [17_000, 0.0068],
  [34_000, 0.02],
] as const;

const depths = (() => {
  const all = [NEAREST];
  for (const [until, pace] of PACES)
    while ((all.at(-1) as number) < until) all.push((all.at(-1) as number) * (1 + pace));
  return Float32Array.from(all);
})();
/** Where each stretch of even paces begins: its row, its depth, and how its rows grow. */
const STRETCHES = PACES.map(([, pace], k) => {
  const from = k === 0 ? NEAREST : (PACES[k - 1] as (typeof PACES)[number])[0];
  const row = depths.findIndex((depth) => depth >= from);
  return { row, depth: depths[row] as number, grows: Math.log(1 + pace) };
});

/** The row, and part of one, at `depth`. */
export function rowOf(depth: number): number {
  let k = STRETCHES.length - 1;
  while (k > 0 && depth < (STRETCHES[k] as (typeof STRETCHES)[number]).depth) k--;
  const { row, depth: from, grows } = STRETCHES[k] as (typeof STRETCHES)[number];
  return row + Math.log(depth / from) / grows;
}

/** A crater: where it lies, its radius, how deep it is to its width, how worn, and how fresh
 * and bright its ground. */
interface Crater {
  x: number;
  z: number;
  radius: number;
  depth: number;
  worn: number;
  bright: number;
}

/** How far the bay's floor lies below the ledge the eye stands on. */
const DROP = 190;

/** The shape of the land before anything struck it: a ledge high on the bay's shore, the
 * bay's floor below, and the worn mountains round it. */
function lie(x: number, z: number, { spread, rise }: Stage): number {
  // To the left it breaks off at the eye's feet.
  // Its edge has slumped in bites, and stands out in noses between them.
  const bitten =
    0.75 * smooth(24, 5, z) * (noise(x * 0.42 + 60, z * 0.3 + 40, 256, 9) - 0.5) +
    0.3 * smooth(16, 5, z) * (noise(x * 1.3 + 60, z * 0.9 + 40, 256, 15) - 0.5);
  const ledge = smooth(-0.55, 0.3, x / z / spread + bitten);
  const down = smooth(2.5 + 7 * ledge, 120 + 310 * ledge ** 1.5, z);
  let height = -DROP * down - 0.012 * Math.min(z, 60);
  // The ledge rolls, more to the right.
  height += (1 - down) * 0.05 * z * (0.35 * (x / z / spread) - 0.1) * smooth(4, 40, z);
  height += (1 - down) * 1.1 * smooth(8, 34, z) * (noise(x / 13 + 60, z / 22 + 3, 256, 5) - 0.5);
  if (z < 560) return height;
  // The floor swells in long low ridges.
  height += 34 * smooth(560, 3_200, z) * (layered(x / 1900 + 70, z / 1500 + 9, 256, 3, 7) - 0.42);
  if (z < 3500) return height;
  let mountain = 0;
  for (const { at, wide, far, deep, high, seed } of HILLS) {
    const over = (z - far) / deep;
    if (over < -1.15 || over > 1.6) continue;
    const broad = wide * spread * far;
    const dx = (x - at * spread * far) / broad;
    if (Math.abs(dx) > 1.5) continue;
    const bend = 0.5 * (layered(dx * 1.6 + 9, over * 1.6 + 5, 256, 3, seed) - 0.5);
    const from = Math.hypot(dx + bend, over * 0.9 + bend * 0.7);
    // Battered by dust for four billion years: round tops, straight flanks, soft feet.
    const body = smooth(1.12, 0.05, from) ** 1.12;
    if (body <= 0) continue;
    // Spurs run down it from the top, with gullies between where the ground crept away.
    const round = Math.atan2(dx + bend, -over);
    const beside = Math.abs(2 * layered(round * 2.7 + 60, from * 1.5 + 7, 256, 3, seed + 5) - 1);
    const gully = (1 - smooth(0, 0.42, beside)) * smooth(0.12, 0.5, from);
    const spurs = 1 - Math.abs(2 * layered(x / 1_500 + 60, z / 3_600 + 7, 256, 3, seed + 3) - 1);
    const top =
      (high * rise + DROP) * body * (0.78 + 0.36 * spurs * smooth(0, 0.4, body) - 0.25 * gully) -
      DROP;
    if (top > height) {
      height = top;
      mountain = body;
    }
  }
  if (mountain > 0) {
    const shows = smooth(0, 0.3, mountain);
    const knobs = layered(x / 900 + 40, z / 900 + 40, 256, 4, 163) - 0.5;
    height += 330 * knobs * shows;
    // Old slumps left it in steps, broken off and taken up again along its face.
    const step = height / 270 + 1.6 * noise(x / 1500 + 9, z / 1500 + 9, 256, 167);
    const broken = smooth(0.42, 0.7, noise(x / 1100 + 70, z / 1300 + 30, 256, 173));
    height += 24 * Math.sin(step * Math.PI * 2) * broken * shows;
  }
  return height;
}
/** The mountains: where across the stage, how wide, how far off, how deep and how high. */
const HILLS = [
  { at: -0.86, wide: 0.86, far: 9_200, deep: 5_400, high: 2_050, seed: 101 },
  { at: -0.36, wide: 0.3, far: 14_500, deep: 3_600, high: 950, seed: 113 },
  { at: -0.02, wide: 0.34, far: 24_000, deep: 5_000, high: 880, seed: 127 },
  { at: 0.3, wide: 0.27, far: 21_000, deep: 5_000, high: 1_050, seed: 131 },
  { at: 0.58, wide: 0.3, far: 17_000, deep: 4_400, high: 1_120, seed: 139 },
  { at: 1.08, wide: 0.46, far: 12_500, deep: 4_800, high: 1_420, seed: 149 },
] as const;

/** Craters worth the walk: where across the view, how far off, and how wide. */
const LANDMARKS = [
  [-0.4, 1_270, 118],
  [-0.06, 2_250, 230],
] as const;

/** Every crater there is, the largest first so later ones cut into them. The smaller, the more,
 * as the impacts come: twice as small, four times as many. */
function craters(stage: Stage): Crater[] {
  const next = seeded(0x54e7);
  const all: Crater[] = [];
  const { boulder, crater } = stage;
  const reach = (stage.width * 0.75) / stage.focal;
  /** `count` of them between two depths, from `least` to `most` metres across the rim. */
  const strew = (count: number, near: number, far: number, least: number, most: number) => {
    for (let i = 0; i < count; i++) {
      const z = near * (far / near) ** (next() ** 0.75);
      const radius = least * (most / least) ** (next() ** 1.9);
      const fresh = next() ** 2.6;
      const x = (next() * 2 - 1) * reach * z;
      const depth = 0.04 + 0.13 * fresh + 0.03 * next();
      // None so near and wide that it would be the whole view.
      if (z > 100 && radius > 0.055 * z) continue;
      // The great boulder came to rest on whole ground.
      if (Math.hypot(x - boulder.x, z - boulder.z) < radius * 1.6 + 2.6 && radius > 0.4) continue;
      all.push({
        x,
        z,
        radius,
        depth,
        worn: 1 - fresh,
        bright: fresh > 0.4 ? 0.4 * (fresh - 0.3) : 0,
      });
    }
  };
  strew(120, 1_500, 17_000, 130, 560);
  strew(520, 760, 7_000, 32, 190);
  strew(1_300, 700, 7_000, 9, 50);
  strew(520, 4_500, 12_500, 45, 230);
  strew(60, 12, 40, 0.9, 2.6);
  strew(520, 4, 40, 0.16, 0.9);
  strew(900, 2.8, 24, 0.05, 0.22);
  // Two in the bay that struck deep, and the one before us, where the ground was thrown up not
  // long ago.
  for (const [across, z, radius] of LANDMARKS)
    all.push({
      x: across * reach * z,
      z,
      radius,
      depth: 0.17,
      worn: 0.25,
      bright: 0.16,
    });
  all.push({ ...crater, depth: 0.13, worn: 0.45, bright: 0.1 });
  return all.sort((a, b) => b.radius - a.radius);
}

/** Cuts a crater into the land: a bowl, a raised rim, and what was thrown out of it. */
function strike(land: Land, stage: Stage, crater: Crater) {
  const { heights, pale, columns, aside } = land;
  const { x, z, radius, worn } = crater;
  const wide = 2.3;
  const first = Math.max(0, Math.floor(rowOf(Math.max(NEAREST, z - radius * wide))));
  const last = Math.min(land.rows - 1, Math.ceil(rowOf(z + radius * wide)));
  // Smaller than the grid can hold: leave it.
  if (last - first < 3) return;
  const deep = crater.depth * radius * 2;
  const rim = deep * (0.27 - 0.13 * worn);
  const seed = Math.floor(hash(Math.round(x * 10), Math.round(z * 10)) * 200);
  for (let row = first; row <= last; row++) {
    const depth = depths[row] as number;
    const dz = (depth - z) / radius;
    const span = Math.sqrt(Math.max(0, wide * wide - dz * dz)) * radius;
    const scale = stage.focal / depth;
    const from = Math.max(0, Math.ceil(stage.middle + aside + (x - span) * scale));
    const to = Math.min(columns - 1, Math.floor(stage.middle + aside + (x + span) * scale));
    for (let column = from; column <= to; column++) {
      const dx = ((column - aside - stage.middle) / scale - x) / radius;
      // No rim is a true circle.
      const uneven = 1 + 0.2 * (noise(dx * 1.6 + 20, dz * 1.6 + 20, 256, seed) - 0.5) * 2;
      const r = Math.sqrt(dx * dx + dz * dz) * uneven;
      if (r >= wide) continue;
      const i = row * columns + column;
      let change: number;
      if (r < 1) change = -deep * (1 - r * r) ** (1 + 0.5 * worn) + rim * smooth(0.55, 1, r);
      else change = rim * (1 - smooth(1, wide, r)) ** 2.2;
      heights[i] = (heights[i] as number) + change;
      if (crater.bright > 0)
        pale[i] = (pale[i] as number) + crater.bright * (1 - smooth(0.7, wide, r));
    }
  }
}

export function* makeLand(stage: Stage): Steps<Land> {
  const aside = Math.round(stage.width * 0.24);
  const columns = stage.width + aside * 2;
  const rows = depths.length;
  const heights = new Float32Array(columns * rows);
  const pale = new Float32Array(columns * rows);
  for (let row = 0; row < rows; row++) {
    yield;
    const z = depths[row] as number;
    // The finest roughness the row can hold, and three coarser.
    const size = z * 0.012;
    for (let column = 0; column < columns; column++) {
      const across = (column - aside - stage.middle) / stage.focal;
      const x = across * z;
      const i = row * columns + column;
      const rough = layered(x / (size * 14) + 90, row / 38, 256, 3, 19) - 0.5;
      heights[i] = lie(x, z, stage) + rough * size * (0.95 - 0.7 * smooth(60, 1_200, z));
      // The bay is dark lava; the mountains are the old pale crust.
      const lava = layered(x / 2600 + 90, Math.log(z) * 2.2, 256, 3, 29) - 0.5;
      const crust = smooth(0, 160, (heights[i] as number) + DROP) * smooth(3_000, 5_000, z);
      pale[i] = 0.86 + 0.34 * lava + 0.1 * rough + 0.16 * crust;
    }
  }
  const land = { heights, pale, columns, rows, aside, depths };
  for (const crater of craters(stage)) {
    strike(land, stage, crater);
    yield;
  }
  return land;
}

/** The land's height at a column and row of its grid, and parts of them. */
export function heightAt(land: Land, column: number, row: number): number {
  const { heights, columns } = land;
  const c = Math.floor(column);
  const r = Math.floor(row);
  const fx = column - c;
  const fy = row - r;
  const i = r * columns + c;
  const upper = (heights[i] as number) * (1 - fx) + (heights[i + 1] as number) * fx;
  const lower =
    (heights[i + columns] as number) * (1 - fx) + (heights[i + columns + 1] as number) * fx;
  return upper * (1 - fy) + lower * fy;
}
