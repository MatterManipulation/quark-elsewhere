import { layered, noise, once, smooth } from "./noise.ts";
import { keep, type Steps } from "./steps.ts";

/** The ground, in metres: `x` to the right of the eye, `z` away from it, and
 * heights above the pool's brim. */
export const LAND = { left: -190, near: 46, cell: 0.8, wide: 490, deep: 350 } as const;
/** The great pool's middle, and how far it reaches along its own two ways. */
export const POOL = { x: 40, z: 147, long: 63, short: 43, turn: -0.2 } as const;
/** Boiling where it comes up, so high, and the air it cools toward, in °C. */
export const [HOT, AIR] = [84, 12];

export interface Land {
  /** Metres, water's own surface where there is any. */
  height: Float32Array;
  /** Metres past the pool's brim; less than nothing inside it. */
  shore: Float32Array;
  /** How much water runs over a place, and how warm it is, in °C. */
  flow: Float32Array;
  heat: Float32Array;
  /** How much runs close by, 0–1: ground that is never quite dry. */
  damp: Float32Array;
  /** Where rain runs, 0–1: the fine branching lines all over the basin. */
  rills: Float32Array;
}

const TURN = Math.PI * 2;
/** The brim's distance from the middle on a way round: lobes of every size, their
 * points turned in, as silica builds a brim out between them. */
function brimAt(way: number, scalloped: boolean): number {
  const turn = way / TURN + 0.5;
  const [c, s] = [Math.cos(way), Math.sin(way)];
  const round = 1 / Math.hypot(c / POOL.long, s / POOL.short);
  const lobes = (count: number, seed: number) =>
    Math.abs(noise(turn * count + 0.6 * noise(turn * 7, 3, 7, seed + 5), 0.5, count, seed) - 0.5) *
    2;
  const broad = 0.86 + 0.26 * noise(turn * 5, 0.5, 5, 61);
  // A corner drawn out where most of the water leaves.
  const corner =
    0.13 * Math.exp(-(((way + 2.55) / 0.3) ** 2)) + 0.1 * Math.exp(-(((way - 0.5) / 0.22) ** 2));
  if (!scalloped) return round * (broad + corner - 0.03);
  return (
    round *
    (broad +
      corner -
      0.2 * noise(turn * 9, 0.5, 9, 44) * (1 - lobes(13, 21)) ** 3 -
      0.09 * noise(turn * 11, 0.5, 11, 46) * (1 - lobes(37, 33)) ** 2)
  );
}
const brims = once(() =>
  [true, false].map((scalloped) =>
    Float32Array.from({ length: 2048 }, (_, n) => brimAt((n / 2048 - 0.5) * TURN, scalloped)),
  ),
);

/** Metres from the pool's brim, less than nothing inside; without its scallops, from
 * the line they are cut into. */
function shoreAt(x: number, z: number, scalloped = true): number {
  const [dx, dz] = [x - POOL.x, z - POOL.z];
  const [c, s] = [Math.cos(POOL.turn), Math.sin(POOL.turn)];
  const [a, b] = [dx * c + dz * s, dz * c - dx * s];
  const at = (Math.atan2(b, a) / TURN + 0.5) * 2048;
  const from = Math.floor(at) & 2047;
  const brim = brims()[scalloped ? 0 : 1] as Float32Array;
  const reach =
    (brim[from] as number) +
    ((brim[(from + 1) & 2047] as number) - (brim[from] as number)) * (at - Math.floor(at));
  const away = Math.hypot(a, b);
  // Flat ways round, the distance to an ellipse is less than along the ray.
  const round = 1 / Math.hypot(a / away / POOL.long, b / away / POOL.short) || POOL.short;
  const slant = (Math.hypot(a / POOL.long ** 2, b / POOL.short ** 2) * round * round) / (away || 1);
  return (away - reach) / Math.max(1, slant);
}

/** The ground as it lies before water has worked on it. */
function lie(x: number, z: number, shore: number): number {
  const [dx, dz] = [x - POOL.x, z - POOL.z];
  // Low backs of silica part the streams, and wander as they go out.
  const way =
    (Math.atan2(dz, dx) / TURN + 0.5) * 46 +
    5 * (layered(x / 17 + 80, z / 17 + 80, 256, 3, 73) - 0.5);
  const backs = noise(way, 0.5, 46, 75) - 0.5;
  const out = Math.max(0, shore);
  const broad = layered(x / 58 + 9, z / 46 + 5, 256, 2, 71) - 0.5;
  const fine = layered(x / 13 + 40, z / 10 + 3, 256, 2, 77) - 0.5;
  // A low mound of its own silica, falling away faster toward us and to the left.
  const fall = 0.024 * out + 0.00013 * out * out;
  const tilt = 0.016 * (POOL.z - z) + 0.008 * (POOL.x - x);
  return (
    -fall -
    tilt * smooth(0, 14, out) +
    2.6 * broad * smooth(0, 30, out) +
    0.8 * backs * smooth(2, 20, out) +
    fine * (0.1 * smooth(0, 5, out) + 0.6 * smooth(6, 46, out))
  );
}

/** Cells in order of how they drain: each comes after every cell it can run into.
 * Hollows are filled to their lip, or water would end in them. */
function* drain(height: Float32Array, wide: number, deep: number): Steps<Int32Array> {
  const count = wide * deep;
  const order = new Int32Array(count);
  const heap = new Int32Array(count);
  const seen = new Uint8Array(count);
  let size = 0;
  let found = 0;
  const push = (cell: number) => {
    let at = size++;
    const own = height[cell] as number;
    while (at > 0) {
      const up = (at - 1) >> 1;
      const other = heap[up] as number;
      if ((height[other] as number) <= own) break;
      heap[at] = other;
      at = up;
    }
    heap[at] = cell;
  };
  const pop = () => {
    const top = heap[0] as number;
    const last = heap[--size] as number;
    const own = height[last] as number;
    let at = 0;
    for (;;) {
      let down = at * 2 + 1;
      if (down >= size) break;
      if (
        down + 1 < size &&
        (height[heap[down + 1] as number] as number) < (height[heap[down] as number] as number)
      )
        down++;
      if ((height[heap[down] as number] as number) >= own) break;
      heap[at] = heap[down] as number;
      at = down;
    }
    heap[at] = last;
    return top;
  };
  for (let i = 0; i < count; i++) {
    const [x, z] = [i % wide, Math.floor(i / wide)];
    if (x > 0 && z > 0 && x < wide - 1 && z < deep - 1) continue;
    seen[i] = 1;
    push(i);
  }
  while (size > 0) {
    const cell = pop();
    order[found++] = cell;
    if (found % BREATH === 0) yield;
    const [x, z] = [cell % wide, Math.floor(cell / wide)];
    const own = height[cell] as number;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const [nx, nz] = [x + dx, z + dz];
        if (nx < 0 || nz < 0 || nx >= wide || nz >= deep) continue;
        const next = nz * wide + nx;
        if (seen[next]) continue;
        seen[next] = 1;
        height[next] = Math.max(height[next] as number, own + 2e-4);
        push(next);
      }
  }
  return order;
}

/** How many cells are worked out in one step. */
const BREATH = 2048;

/** How often water runs over the ground to shape it. */
const ROUNDS = 3;
const AROUND = [-1, 0, 1, 0, 0, -1, 0, 1, -1, -1, 1, -1, -1, 1, 1, 1] as const;

/** Values spread out over the ground beside them, in place, once for each reach. */
function spread(values: Float32Array, reaches: readonly number[]): Float32Array {
  const { wide, deep } = LAND;
  const line = new Float32Array(Math.max(wide, deep));
  const along = (first: number, step: number, count: number, reach: number) => {
    let sum = 0;
    for (let n = 0; n < count; n++) line[n] = values[first + n * step] as number;
    for (let n = -reach; n < count; n++) {
      if (n + reach < count) sum += line[n + reach] as number;
      if (n - reach - 1 >= 0) sum -= line[n - reach - 1] as number;
      if (n >= 0) values[first + n * step] = sum / (reach * 2 + 1);
    }
  };
  for (const reach of reaches) {
    for (let z = 0; z < deep; z++) along(z * wide, 1, wide, reach);
    for (let x = 0; x < wide; x++) along(x, wide, deep, reach);
  }
  return values;
}

/** Rain falls everywhere alike and runs together. */
function* rillsOf(height: Float32Array, order: Int32Array): Steps<Float32Array> {
  const { wide, deep } = LAND;
  const runs = new Float32Array(height.length).fill(1);
  for (let n = order.length - 1; n >= 0; n--) {
    if (n % BREATH === 0) yield;
    const i = order[n] as number;
    const [x, z] = [i % wide, Math.floor(i / wide)];
    if (x === 0 || z === 0 || x === wide - 1 || z === deep - 1) continue;
    let [steepest, to] = [0, -1];
    for (let k = 0; k < 8; k++) {
      const next = i + (AROUND[k * 2] as number) + (AROUND[k * 2 + 1] as number) * wide;
      const drop = ((height[i] as number) - (height[next] as number)) / (k < 4 ? 1 : Math.SQRT2);
      if (drop > steepest) [steepest, to] = [drop, next];
    }
    if (to >= 0) runs[to] = (runs[to] as number) + (runs[i] as number);
  }
  return runs.map((value) => smooth(2.2, 5.4, Math.log(value)));
}

const land = keep(function* (): Steps<Land> {
  const { left, near, cell, wide, deep } = LAND;
  const count = wide * deep;
  const height = new Float32Array(count);
  const shore = new Float32Array(count);
  const flow = new Float32Array(count);
  const warm = new Float32Array(count);
  const heat = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    if (i % BREATH === 0) yield;
    const x = left + (i % wide) * cell;
    const z = near + Math.floor(i / wide) * cell;
    const past = shoreAt(x, z);
    shore[i] = past;
    // Away from the brim the ground forgets its scallops, or each would leave a crease.
    const plain = Math.max(0.01, shoreAt(x, z, false));
    height[i] = past < 0 ? 0.02 : lie(x, z, past + (plain - past) * smooth(0.5, 9, past));
  }
  // Water runs, cuts a little where it gathers, and runs again: that is what makes
  // it gather into streams.
  let order: Int32Array = new Int32Array(0);
  for (let round = 0; round < ROUNDS; round++) {
    order = yield* drain(height, wide, deep);
    flow.fill(0);
    warm.fill(0);
    for (let n = count - 1; n >= 0; n--) {
      if (n % BREATH === 0) yield;
      const i = order[n] as number;
      const past = shore[i] as number;
      const [x, z] = [i % wide, Math.floor(i / wide)];
      if (past >= 0 && past < 1.1) {
        // The brim isn't quite level, so more spills in some places than in others.
        const way = Math.atan2(z * cell + near - POOL.z, x * cell + left - POOL.x);
        const spill =
          0.5 +
          7 * smooth(0.5, 0.86, noise((way / TURN + 0.5) * 19, 0.5, 19, 87)) +
          5 * Math.exp(-(((way + 2.2) / 0.55) ** 2));
        flow[i] = (flow[i] as number) + spill;
        warm[i] = (warm[i] as number) + spill * HOT;
      }
      const runs = flow[i] as number;
      if (runs < 1e-4 || past < 0) {
        heat[i] = past < 0 ? HOT : AIR;
        continue;
      }
      const came = (warm[i] as number) / runs;
      // A thin sheet cools at once, a deep stream slowly.
      const leaves = AIR + (came - AIR) * Math.exp(-0.06 / runs);
      heat[i] = leaves;
      const own = height[i] as number;
      // Near the brim it is a sheet over a smooth shelf; farther down it keeps to its beds.
      const parts = 0.8 + 1.0 * smooth(3, 20, past);
      let total = 0;
      for (let k = 0; k < 8; k++) {
        const [nx, nz] = [x + (AROUND[k * 2] as number), z + (AROUND[k * 2 + 1] as number)];
        if (nx < 0 || nz < 0 || nx >= wide || nz >= deep) continue;
        const drop = (own - (height[nz * wide + nx] as number)) / (k < 4 ? 1 : Math.SQRT2);
        if (drop > 0) total += drop ** parts;
      }
      if (total === 0) continue;
      for (let k = 0; k < 8; k++) {
        const [nx, nz] = [x + (AROUND[k * 2] as number), z + (AROUND[k * 2 + 1] as number)];
        if (nx < 0 || nz < 0 || nx >= wide || nz >= deep) continue;
        const next = nz * wide + nx;
        const drop = (own - (height[next] as number)) / (k < 4 ? 1 : Math.SQRT2);
        if (drop <= 0) continue;
        const share = (runs * drop ** parts) / total;
        flow[next] = (flow[next] as number) + share;
        warm[next] = (warm[next] as number) + share * leaves;
      }
    }
    if (round < ROUNDS - 1)
      for (let i = 0; i < count; i++)
        height[i] =
          (height[i] as number) -
          0.05 * Math.min(2, Math.sqrt(flow[i] as number)) * smooth(6, 40, shore[i] as number);
  }
  yield;
  // A stream wets and feeds more than its own bed, and is coolest at its sides.
  const damp = spread(
    flow.map((value) => Math.min(1, value * 2)),
    [6, 4],
  );
  yield;
  const carried = flow.map((value) => Math.min(6, value));
  const kept = spread(
    carried.map((value, i) => value * (heat[i] as number)),
    [1, 1],
  );
  yield;
  const broad = spread(carried, [1, 1]);
  for (let i = 0; i < count; i++) {
    const runs = broad[i] as number;
    if ((shore[i] as number) >= 0 && runs > 1e-3)
      heat[i] = (kept[i] as number) / runs - 14 * smooth(1, 0.06, runs);
  }
  yield;
  return { height, shore, flow: broad, heat, damp, rills: yield* rillsOf(height, order) };
});

export const landOf = land.get;
export const landInSteps = land.steps;

/** The ground's height where a tree stands. */
export function heightAt(x: number, z: number): number {
  const { left, near, cell, wide, deep } = LAND;
  const gx = Math.max(0, Math.min(wide - 1, Math.round((x - left) / cell)));
  const gz = Math.max(0, Math.min(deep - 1, Math.round((z - near) / cell)));
  return landOf().height[gz * wide + gx] as number;
}
