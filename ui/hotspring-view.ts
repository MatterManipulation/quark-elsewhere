import { pixelArt } from "@matter/ui";
import { LAND, landInSteps, landOf, POOL } from "./hotspring-land.ts";
import { dropBranch, growPine, type Pine } from "./hotspring-pines.ts";
import { closeness, ripplesAt, sinterAt, threadsAt } from "./hotspring-sinter.ts";
import { layered, noise, smooth } from "./noise.ts";
import type { Steps } from "./steps.ts";

const { hash, seeded } = pixelArt;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** What a pixel shows, when it isn't one of the near pines. */
export const [SKY, PEAK, WOOD, GROUND, POOLS] = [0, 1, 2, 3, 4] as const;

/** Where the eye is and how it looks: metres over the brim, art pixels to a length
 * of the eye, and the horizon's row. */
export interface Eye {
  up: number;
  middle: number;
  length: number;
  horizon: number;
}

/** What is seen at each pixel, before any light falls on it. */
export interface View {
  width: number;
  height: number;
  eye: Eye;
  kind: Uint8Array;
  /** Metres away. */
  far: Float32Array;
  /** The way the surface faces: right, up and away. */
  nx: Float32Array;
  ny: Float32Array;
  nz: Float32Array;
  /** How much of the sky it sees, 0–1. */
  open: Float32Array;
  /** Ground: how warm its water is in °C, how much life there is in it, how wet it
   * shines, and how white its silica. A pool: its depth in metres in `heat`. */
  heat: Float32Array;
  mat: Float32Array;
  wet: Float32Array;
  tone: Float32Array;
  /** How deep winter has to be, 0–1, for snow to lie here; over 1 it never does. */
  snow: Float32Array;
  /** The pines that stand out on the basin, where their shadows are seen. */
  pines: readonly Pine[];
}

/** The eye for a stage. A phone's stands higher, or its narrow view would hold only
 * a strip of the pool. */
function eyeOf(width: number, height: number, small: boolean): Eye {
  return small
    ? { up: 74, middle: width * 0.26, length: height * 0.62, horizon: height * 0.2 }
    : {
        up: 45,
        middle: width * 0.5,
        length: Math.max(width * 0.6, height * 0.96),
        horizon: height * 0.25,
      };
}

/** Other springs of the basin: the middle of each, and how far it reaches. */
const SPRINGS = [
  { x: -96, z: 262, long: 36, short: 19, deep: 7 },
  { x: 116, z: 246, long: 8, short: 5, deep: 5 },
  { x: -44, z: 214, long: 5.5, short: 3.4, deep: 4 },
  { x: -23, z: 87, long: 3.4, short: 2.3, deep: 8 },
] as const;

function springAt(x: number, z: number): { past: number; deep: number } {
  let [past, deep] = [1e9, 0];
  for (const spring of SPRINGS) {
    const [a, b] = [(x - spring.x) / spring.long, (z - spring.z) / spring.short];
    if (a * a + b * b > 9) continue;
    const way = Math.atan2(b, a) / 6.2832 + 0.5;
    const own = (Math.hypot(a, b) - 0.82 - 0.36 * noise(way * 9, spring.x, 9, 5)) * spring.short;
    if (own < past) [past, deep] = [own, spring.deep];
  }
  return { past, deep };
}

/** A value of the land between its cells. */
function between(values: Float32Array, x: number, z: number): number {
  const { left, near, cell, wide, deep } = LAND;
  const gx = Math.max(0, Math.min(wide - 1.001, (x - left) / cell));
  const gz = Math.max(0, Math.min(deep - 1.001, (z - near) / cell));
  const [ix, iz] = [Math.floor(gx), Math.floor(gz)];
  const [fx, fz] = [gx - ix, gz - iz];
  const i = iz * wide + ix;
  const top = lerp(values[i] as number, values[i + 1] as number, fx);
  return lerp(top, lerp(values[i + wide] as number, values[i + wide + 1] as number, fx), fz);
}

/** How deep the great pool is: a shelf by the brim, a slope whose folds follow it, and
 * a vent off its middle that no longer does. */
function depthAt(x: number, z: number, inside: number): number {
  const [a, b] = [(x - POOL.x - 7) / 48, (z - POOL.z - 3) / 30];
  const vent = Math.max(
    0,
    1 - Math.sqrt(a * a + b * b) + 0.3 * (layered(x / 15 + 30, z / 11 + 30, 256, 3, 68) - 0.5),
  );
  return (
    0.06 + 0.16 * inside + 0.0095 * Math.min(14, Math.max(0, inside - 2)) ** 2 + 17 * vent ** 1.7
  );
}

const EDGE = LAND.near + LAND.deep * LAND.cell - 4;
/** Where the basin ends and the wood begins, in metres away. */
const woodFrom = (x: number) =>
  318 +
  60 * (noise(x / 70 + 20, 0.5, 256, 11) - 0.5) +
  26 * (noise(x / 19 + 20, 0.5, 256, 12) - 0.5) -
  0.0009 * x * x * (x > 0 ? 1 : 0.4);

/** The hills behind the basin: rolling plateaus, and one nearer on the right. */
function hillAt(x: number, z: number): number {
  const back = smooth(330, 2600, z);
  const rolling = layered(x / 900 + 3, z / 700 + 8, 256, 3, 31);
  const beside = smooth(0.38, 0.95, x / z) * smooth(260, 620, z) * (1 - smooth(900, 1700, z));
  return (
    back * (6 + 170 * rolling) + 74 * beside * (0.75 + 0.5 * noise(x / 90, z / 120 + 7, 256, 35))
  );
}

/** Snowy mountains on the skyline, in metres: ridges with ridges on them. */
function peakAt(x: number, z: number): number {
  let sum = 0;
  let size = 1;
  let by = 1 / 5200;
  let keep = 1;
  for (let octave = 0; octave < 6; octave++) {
    const ridge = 1 - Math.abs(noise(x * by + 31, z * by + 17, 256, 90 + octave) * 2 - 1);
    const own = ridge * ridge * keep;
    sum += own * size;
    keep = Math.min(1, own * 1.7);
    size *= 0.5;
    by *= 2.1;
  }
  const range = smooth(9000, 13500, z) * (1 - smooth(16500, 19000, z));
  // The range stands highest left of the middle and runs out to the right.
  const along = x / z;
  const tall =
    0.42 +
    0.75 * Math.exp(-(((along + 0.34) / 0.3) ** 2)) +
    0.3 * Math.exp(-(((along - 0.38) / 0.2) ** 2));
  return range * tall * (200 + 1180 * sum);
}

/** Ground that steps down in terraces: silica settles where water thins over an edge,
 * so every edge builds itself up and out in scallops. Gives the height, how near the
 * lip a place is, and how much it is a riser. */
const stepped = { height: 0, lip: 0, riser: 0 };
function stepDown(x: number, z: number, height: number, past: number, damp: number) {
  const strong =
    smooth(5, 24, past) *
    (0.25 + 0.75 * smooth(0.34, 0.62, noise(x / 15 + 60, z / 8 + 60, 256, 50))) *
    smooth(0.0, 0.1, damp + 0.05 * smooth(-1.2, -4, height));
  if (strong <= 0) {
    stepped.height = height;
    stepped.lip = 0;
    stepped.riser = 0;
    return;
  }
  const tall = 0.32 + 0.3 * smooth(-2, -7, height);
  const wave =
    0.42 * noise(x / 4.6 + 60, z / 3.8 + 60, 256, 51) +
    0.24 * Math.abs(noise(x / 1.9 + 60, z / 1.6 + 60, 256, 52) - 0.5) +
    0.12 * noise(x / 0.7 + 60, z / 0.7 + 60, 256, 53);
  const level = height / tall + wave;
  const floor = Math.floor(level);
  const part = level - floor;
  const up = smooth(0.0, 0.2, part);
  stepped.height = lerp(height, (floor - 1 + up) * tall + 0.05 * tall * part, strong * 0.9);
  stepped.riser = strong * (part < 0.2 ? 1 : 0);
  stepped.lip = strong * smooth(0.36, 0.2, part) * (part < 0.2 ? 0 : 1);
}

/** What stands at a place, as the walk over the land last met it: how high it comes, the
 * way it faces, how open it is to the sky, its tone, and how much winter it needs for snow. */
const met = { height: 0, what: GROUND as number, x: 0, y: 1, z: 0, open: 1, tone: 0, snow: 2 };

/** The basin's floor, with its terraces. */
function meetGround(x: number, z: number) {
  const land = landOf();
  const at = Math.min(z, EDGE);
  met.what = GROUND;
  met.height = between(land.height, x, at);
  const past = between(land.shore, x, at);
  if (z >= EDGE || past < 0.4) return;
  stepDown(x, z, met.height, past, between(land.damp, x, z));
  met.height = stepped.height;
}

/** The wood on the hills: one pine to a cell, each a cone, with clearings between stands. */
function meetWood(x: number, z: number) {
  meetGround(x, z);
  met.what = WOOD;
  met.height = lerp(met.height, 0, smooth(330, 600, z)) + hillAt(x, z);
  const cell = z < 900 ? 7 : z < 2000 ? 14 : 34;
  const [cx, cz] = [Math.floor(x / cell), Math.floor(z / cell)];
  const beside = smooth(0.4, 0.62, x / z) * (1 - smooth(900, 1500, z));
  const thick = noise(x / 120 + 50, z / 150 + 50, 256, 19) - 0.62 * beside;
  // Fires and storms have left gaps of every size.
  const gap = 0.55 * (1 - beside) * smooth(0.6, 0.74, noise(x / 46 + 70, z / 95 + 70, 256, 20));
  if (hash(cx + 9000, cz) >= 0.5 + 0.9 * thick - gap) {
    met.x = -0.3 * (noise(x / 60, z / 60, 256, 36) - 0.5);
    met.y = 1;
    met.z = 0;
    met.open = 1;
    met.tone = -1;
    met.snow = 0.16;
    return;
  }
  const ox = (cx + 0.5 + 0.5 * (hash(cx, cz + 77) - 0.5)) * cell;
  const oz = (cz + 0.5 + 0.5 * (hash(cx + 5, cz) - 0.5)) * cell;
  const reach = Math.hypot(x - ox, z - oz) / (cell * 0.55);
  met.x = 0;
  met.y = 1;
  met.z = 0;
  met.open = 0.4;
  met.tone = 0;
  if (reach < 1) {
    const stand = noise(x / 170 + 30, z / 240 + 30, 256, 18);
    const slope = (hillAt(x + 24, z) - hillAt(x - 24, z)) / 48;
    // Stands of one age, and here and there an old tree that stands out over them.
    const age = noise(x / 85 + 10, z / 130 + 10, 256, 21);
    const old = hash(cx + 77, cz + 5) < 0.09 ? 11 : 0;
    const tall = 5 + 17 * age + 7 * hash(cx, cz) + old;
    met.height += tall * (1 - reach);
    met.x = (x - ox) / cell - slope * 1.6;
    met.y = 0.45;
    met.z = (z - oz) / cell - 0.35;
    met.open = (0.3 + 0.7 * (1 - reach)) * (0.55 + 0.5 * stand + 0.4 * smooth(10, 28, tall));
    // One in fifty is dead.
    met.tone =
      hash(cx + 40, cz + 3) < 0.02
        ? 2
        : Math.min(1, 0.05 + 0.75 * hash(cz, cx) ** 2 + 0.8 * smooth(0.5, 0.72, stand));
  }
  met.snow = 0.3 + 1.1 * (1 - met.open);
}

function meetPeak(x: number, z: number) {
  const own = peakAt(x, z);
  met.what = PEAK;
  met.height = own;
  met.x = (own - peakAt(x + 70, z)) / 70;
  met.y = 0.75;
  met.z = (own - peakAt(x, z + 90)) / 90;
  met.open = 1;
  met.tone = noise(x / 260, own / 60, 256, 37);
  // Snow keeps off steep faces, and low down it goes in summer.
  const steep = Math.abs(met.x) + 0.5 * Math.max(0, -met.z);
  met.snow = 0.98 - own / 1150 + 0.62 * smooth(0.5, 1.15, steep) + 0.3 * (met.tone - 0.5);
}

/** How far to walk on from `z`: half a pixel on the basin, and past it what finds every tree. */
function stride(z: number, { length, up }: Eye): number {
  if (z < 330) return Math.max(0.05, (z * z) / (length * up) / 2);
  if (z < 900) return 2.2;
  return z < 5200 ? z / 300 : 90;
}

/** Everything seen from the eye, worked out once for a size of stage. */
export function* lookOut(width: number, height: number, small: boolean): Steps<View> {
  yield* landInSteps();
  const eye = eyeOf(width, height, small);
  const count = width * height;
  const plane = () => new Float32Array(count);
  const view: View = {
    width,
    height,
    eye,
    kind: new Uint8Array(count),
    far: plane().fill(1e6),
    nx: plane(),
    ny: plane().fill(1),
    nz: plane(),
    open: plane().fill(1),
    heat: plane(),
    mat: plane(),
    wet: plane(),
    tone: plane(),
    snow: plane().fill(2),
    pines: [],
  };
  const { kind, far, nx, ny, nz, open, tone, snow } = view;
  const { up, middle, length, horizon } = eye;
  const xs = plane();
  // Each column is walked away from the eye, and what rises over all before it is seen.
  for (let px = 0; px < width; px++) {
    yield;
    const aside = (px + 0.5 - middle) / length;
    let top = height;
    let z = (up / (height - horizon)) * length * 0.86;
    while (z < 19500 && top > 0) {
      const x = aside * z;
      if (z < 230 || (z < 330 && z < woodFrom(x))) meetGround(x, z);
      else if (z < 5200) meetWood(x, z);
      else meetPeak(x, z);
      const first = Math.max(0, Math.ceil(horizon + ((up - met.height) / z) * length - 0.5));
      const long = Math.hypot(met.x, met.y, met.z);
      for (let y = first; y < top; y++) {
        const i = y * width + px;
        kind[i] = met.what;
        far[i] = z;
        xs[i] = x;
        // The basin's floor is worked out finer in `settle`.
        if (met.what === GROUND) continue;
        nx[i] = met.x / long;
        ny[i] = met.y / long;
        nz[i] = met.z / long;
        tone[i] = met.tone;
        open[i] = met.open;
        snow[i] = met.snow + (met.what === WOOD && met.tone >= 0 ? 0.25 * hash(px, y) : 0);
      }
      top = Math.min(top, first);
      z += stride(z, eye);
    }
  }
  yield* settle(view, xs);
  return { ...view, pines: yield* plant(view, small) };
}

/** What the ground at each pixel is made of: water, life, wet silica and dry. */
function* settle(view: View, xs: Float32Array): Steps<void> {
  const { width, height, kind, far, nx, ny, nz, open, heat, mat, wet, tone, snow } = view;
  const land = landOf();
  for (let i = 0; i < width * height; i++) {
    if (i % width === 0) yield;
    if (kind[i] !== GROUND) continue;
    const [x, z] = [xs[i] as number, far[i] as number];
    const past = between(land.shore, x, Math.min(z, EDGE));
    const spring = springAt(x, z);
    const inside = Math.min(past, spring.past);
    const grain = layered(x * 1.1 + 200, z * 0.8 + 30, 256, 3, 61);
    if (inside < 0) {
      kind[i] = POOLS;
      // A shelf goes out under the brim, and then it falls away to the vent.
      const own =
        -inside + 2.2 * (layered(x / 7 + 90, z / 6 + 90, 256, 3, 63) - 0.5) * smooth(0, 5, -inside);
      heat[i] =
        past < 0
          ? depthAt(x, z, own) * (1 + 1.5 * (grain - 0.5) * smooth(9, 2, own))
          : spring.deep * smooth(0, Math.min(7, spring.deep * 0.4), own) ** 1.4;
      wet[i] = 1;
      // Hot water wells up in cells, and shows it in pale threads.
      const cell = Math.abs(layered(x / 9 + 40 + grain, z / 8 + 40, 256, 3, 74) - 0.5);
      tone[i] = smooth(0.17, 0, cell) * smooth(3, 14, own) * noise(x / 16 + 9, z / 13 + 9, 256, 76);
      open[i] = 1;
      continue;
    }
    // Every edge of the water is torn, finer than the land's own cells.
    const tear = Math.min(1, past / 5);
    const wx =
      x + tear * (5.5 * (layered(x / 5 + 11, z / 5 + 11, 256, 4, 57) - 0.5) + 1.2 * (grain - 0.5));
    const wz = z + tear * 5.5 * (layered(x / 5 + 71, z / 5 + 11, 256, 4, 58) - 0.5);
    const damp = between(land.damp, x, z);
    const flow = z < EDGE ? between(land.flow, wx, wz) : 0;
    const warm = between(land.heat, wx, wz);
    const near = z < 330 && past > 0.4;
    if (near) stepDown(x, z, between(land.height, x, z), past, damp);
    const [lip, riser] = near ? [stepped.lip, stepped.riser] : [0, 0];
    // Which way it faces, from the land at a cell's distance and its own small bumps.
    const reach = Math.max(0.35, z / 260);
    const from = heightOf(x, z);
    const bump = 0.05 * smooth(260, 60, z);
    const close = closeness(z);
    const relief = (rx: number, rz: number) =>
      bump * layered(rx * 2, rz * 2, 256, 2, 64) +
      (close > 0 ? 0.09 * close * ripplesAt(rx, rz) : 0);
    const right = heightOf(x + reach, z) + relief(x + reach, z);
    const away = heightOf(x, z + reach) + relief(x, z + reach);
    const here = from + relief(x, z);
    const steep = (by: number) => Math.max(-0.5, Math.min(0.5, by));
    const [gx, gz] = [steep((here - right) / reach), steep((here - away) / reach)];
    const long = Math.hypot(gx * 1.35, 1, gz * 1.35);
    nx[i] = (gx * 1.35) / long;
    ny[i] = 1 / long;
    nz[i] = (gz * 1.35) / long;

    // Life grows in streamers, combed the way the water runs: out from the pool.
    const [dx, dz] = [x - POOL.x, z - POOL.z];
    const way = Math.atan2(dz, dx) * 60;
    const out = Math.hypot(dx, dz);
    // In a stream the threads keep to its banks: how much runs is how far in one is.
    const bank = Math.min(1.6, flow);
    const comb =
      0.5 * layered(way / 1.6 + 400, out / 9, 256, 3, 65) +
      0.5 *
        layered(bank * 11 + 0.8 * noise(x / 3 + 40, z / 3 + 40, 256, 66) + 60, out / 5, 256, 3, 62);
    const life = smooth(0.12, 0.5, Math.min(1.1, flow * 1.6) * (0.1 + 1.8 * comb));
    // A little spring that never runs over feeds a ring of its own.
    const ring = smooth(0.5 + 1.1 * comb, 0.1, spring.past);
    // Where a stream thins out, life goes on as a skin that breaks up.
    const skin =
      0.62 *
      smooth(0.02, 0.4, flow * 1.3 + 0.75 * damp + 0.7 * (grain - 0.5) - 0.12) *
      smooth(260, 120, z);
    mat[i] = Math.max(life, skin, smooth(1.4 + 3.4 * comb, 0.6, past), ring);
    heat[i] =
      warm +
      (34 * (comb - 0.5) + 12 * (grain - 0.5)) * smooth(0, 7, past) -
      5 * lip -
      5 * smooth(5, 0, past) -
      9 * smooth(2, 12, past) * smooth(70, 30, past);
    if (close > 0 && (mat[i] as number) > 0.05)
      heat[i] = (heat[i] as number) + close * smooth(1, 9, past) * threadsAt(x, z, bank, out);
    if (ring > 0) heat[i] = 80 - 26 * Math.max(0, spring.past) - 10 * grain;
    const white = layered(x / 24 + 70, z / 15 + 70, 256, 5, 67) + 0.2 * (grain - 0.5);
    const rills = z < EDGE ? between(land.rills, wx, wz) : 0;
    // Dried silica cracks, in patches, and breaks up into grit.
    const dry = smooth(0.12, 0.02, damp);
    const crack = Math.abs(noise(x / 2.6 + 0.9 * grain + 30, z / 2.2 + 30, 256, 54) - 0.5);
    const cracked =
      dry *
      smooth(0.035, 0.004, crack) *
      smooth(0.46, 0.62, noise(x / 13 + 50, z / 10 + 50, 256, 59)) *
      smooth(210, 120, z);
    const grit = hash(Math.floor(x * 5), Math.floor(z * 4)) - 0.5;
    // From white through bare silica to dark ground where water has lately been.
    tone[i] = Math.max(
      -1,
      1.35 * smooth(0.4, 0.66, white) -
        1.5 * smooth(0.02, 0.42, damp) * (0.35 + 1.2 * comb) -
        0.95 * rills * (0.4 + grain) -
        0.55 * cracked +
        0.26 * grit * smooth(260, 60, z) +
        0.8 * lip * smooth(0.02, 0.14, damp) * smooth(0.42, 0.6, grain),
    );
    const fine = close > 0 && (mat[i] as number) < 0.9 ? sinterAt(x, z) : { tone: 0, pan: 0 };
    const pan = fine.pan * close * smooth(0.3, 0.05, mat[i] as number) * smooth(0.3, 0.1, damp);
    // A tone over 1 is that much of a pan's own water.
    if (close > 0)
      tone[i] =
        pan > 0.02
          ? 1 + pan
          : Math.max(-1, Math.min(1, Math.min(1, tone[i] as number) + close * fine.tone));
    // Grass comes as near as the ground stays cool: by the wood, and on our own hill.
    const cool = Math.max(
      smooth(34, 4, woodFrom(x) - z),
      smooth(12, 30, -x - 0.35 * z + 4) * smooth(96, 78, z),
    );
    const tufts = cool * dry - 1.02 + 0.9 * layered(x / 5 + 33, z / 3.4 + 33, 256, 5, 60);
    if (
      life < 0.1 &&
      tufts > -0.1 &&
      smooth(-0.12, 0.3, tufts) > layered(x * 1.7 + 30, z * 1.3 + 30, 256, 3, 49) * 1.6 - 0.3
    )
      tone[i] = -2 - hash(i, 9);
    wet[i] =
      Math.min(1, life * 0.55 + 0.5 * smooth(0.04, 0.5, damp) * (0.3 + 0.7 * comb)) * (1 - riser);
    // Still water is a better mirror than any that runs.
    if (pan > 0.02) wet[i] = Math.max(wet[i] as number, 3 * pan);
    open[i] = 1 - 0.2 * riser - 0.16 * rills;
    // Warm ground melts first; cold hollows hold snow the longest.
    const warmth =
      1.5 * smooth(0, 0.16, damp) + smooth(26, 2, past) * 0.75 + smooth(12, 1, spring.past) * 0.7;
    snow[i] =
      0.14 +
      0.5 * layered(x / 11 + 20, z / 8 + 20, 256, 4, 69) +
      warmth +
      0.55 * (grain - 0.5) +
      0.12 * grit +
      (life > 0.1 ? 1 : 0.6 * skin);
    // So far from the spring a pan freezes and is snowed over, and it opens first.
    if (pan > 0.02)
      snow[i] = Math.max(snow[i] as number, Math.min(0.92, (snow[i] as number) + 0.22 * pan));
  }
}

function heightOf(x: number, z: number): number {
  meetGround(x, z);
  return met.height;
}

/** The pines near enough to be seen one by one: the wood's edge, a few that stand out
 * on the basin, and the tall ones by the eye. */
function* plant(view: View, small: boolean): Steps<Pine[]> {
  const { eye, width } = view;
  const next = seeded(0x9172);
  const stand: Pine[] = [];
  const reach = (width / eye.length) * 0.56;
  for (let n = 0; n < 520; n++) {
    const z = 268 + 190 * next() ** 1.3;
    const x = (next() * 2 - 1) * reach * z;
    if (z < woodFrom(x) - 6 * next()) continue;
    stand.push({ x, z, tall: 9 + 13 * next(), bare: next() < 0.07 });
  }
  // Pines the hot water reached: dead, white-footed, still standing.
  for (let n = 0; n < 26; n++) {
    const z = 205 + 95 * next();
    const x = -reach * z + (n % 3 === 0 ? 1.9 : 0.62) * reach * z * next();
    if (springAt(x, z).past < 9) continue;
    stand.push({ x, z, tall: 6 + 9 * next(), bare: next() < 0.6 });
  }
  if (!small)
    for (const [x, z, tall] of [
      [-52, 66, 21],
      [-45, 60, 16],
      [-61, 78, 23],
      [-58, 62, 25],
      [-39.5, 57, 11],
    ] as const)
      stand.push({ x, z, tall, bare: false });
  stand.sort((a, b) => b.z - a.z);
  for (const [n, tree] of stand.entries()) {
    if (n % 16 === 0) yield;
    growPine(view, tree, n);
  }
  dropBranch(view);
  return stand.filter(({ x, z }) => z < woodFrom(x));
}
