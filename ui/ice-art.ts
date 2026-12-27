import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { castGlow, type Lamp } from "./ice-glow.ts";
import { GLOWS, makeInks, STUFFS, type Stuff } from "./ice-inks.ts";
import { leviathan } from "./ice-leviathan.ts";
import {
  BELL,
  bell,
  type Dot,
  FLESH,
  FLESH_AT,
  type Flesh,
  type Growth,
  grow,
  lantern,
  type Plant,
  shoal,
  walker,
} from "./ice-life.ts";
import { seaLightAt } from "./ice-light.ts";
import { FAR, type Mound, makeSea, type Shade, type View } from "./ice-sea.ts";
import { noise, smooth, sweep } from "./noise.ts";
import type { Scene } from "./SceneStage.tsx";

const { hash, seeded, threshold } = pixelArt;
type Rgb = pixelArt.Rgb;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;
const between = (a: Rgb, b: Rgb, by: number): Rgb => [
  lerp(a[0], b[0], by),
  lerp(a[1], b[1], by),
  lerp(a[2], b[2], by),
];
const NAMES = ["night", "dawn", "noon", "dusk"] as const;

/** How often the light is set anew, in hours: every four minutes. */
const STEP = 1 / 15;

/** The vents: where each stands across the stage, how far off, its mound, and its
 * chimneys as [how far aside, how tall, how thick], in pixels of a 360 high stage at
 * that distance. */
interface Vent {
  at: number;
  z: number;
  wide: number;
  high: number;
  tone: number;
  chimneys: readonly (readonly [aside: number, tall: number, thick: number])[];
}
const VENTS: readonly Vent[] = [
  {
    at: 0.09,
    z: 3.1,
    wide: 0.62,
    high: 0.42,
    tone: 0,
    chimneys: [
      [-10, 118, 15],
      [14, 84, 10],
      [-34, 74, 12],
      [34, 46, 8],
      [3, 60, 9],
    ],
  },
  {
    at: 0.9,
    z: 4,
    wide: 0.8,
    high: 0.42,
    tone: 1,
    chimneys: [
      [6, 92, 12],
      [-14, 62, 9],
      [28, 70, 10],
      [-34, 34, 7],
    ],
  },
  {
    at: 0.66,
    z: 6.8,
    wide: 0.8,
    high: 0.32,
    tone: 0,
    chimneys: [
      [0, 46, 6],
      [-10, 30, 4],
      [11, 26, 4],
    ],
  },
  {
    at: 0.36,
    z: 8.6,
    wide: 1.1,
    high: 0.36,
    tone: 1,
    chimneys: [
      [0, 40, 5],
      [9, 27, 4],
      [-12, 22, 3],
    ],
  },
  {
    at: 0.5,
    z: 11,
    wide: 1.2,
    high: 0.3,
    tone: 0,
    chimneys: [
      [0, 26, 3],
      [-8, 17, 2],
    ],
  },
  {
    at: 0.8,
    z: 10,
    wide: 1.3,
    high: 0.42,
    tone: 2,
    chimneys: [
      [0, 32, 4],
      [8, 20, 3],
    ],
  },
];

/** Ice that grew down where brine sank out of it: where, how far off, and how long. */
const BRINICLES = [
  { at: 0.8, z: 3.3, long: 74, seed: 3 },
  { at: 0.735, z: 3.7, long: 40, seed: 5 },
  { at: 0.87, z: 3.9, long: 46, seed: 8 },
  { at: 0.2, z: 4.4, long: 44, seed: 13 },
  { at: 0.27, z: 5.2, long: 30, seed: 21 },
  { at: 0.44, z: 7, long: 22, seed: 34 },
  { at: 0.62, z: 6.4, long: 24, seed: 55 },
] as const;

/** The jellies that are there by day too: where each hangs, how far off, how big and which colour. */
const JELLIES = [
  { at: 0.765, y: 0.4, z: 3.4, r: 9, kind: "rose" },
  { at: 0.82, y: 0.47, z: 3.9, r: 6, kind: "rose" },
  { at: 0.73, y: 0.5, z: 4.6, r: 4.6, kind: "gold" },
  { at: 0.7, y: 0.42, z: 5.6, r: 3.4, kind: "rose" },
  { at: 0.245, y: 0.42, z: 4.4, r: 6, kind: "cyan" },
  { at: 0.2, y: 0.5, z: 5.2, r: 4, kind: "cyan" },
  { at: 0.29, y: 0.52, z: 6, r: 3, kind: "gold" },
] as const;

/** The walkers: how far off each keeps (0 is just before the lake), whether it walks on the floor (1) or head down on
 * the ice (−1), its size, which way it goes and how far along it is at first. */
const WALKERS = [
  { z: 0, way: 1, size: 7.5, to: 1, from: 0.42 },
  { z: 3.6, way: -1, size: 5.5, to: -1, from: 0.3 },
  { z: 4.6, way: -1, size: 4, to: 1, from: 0.77 },
] as const;
/** How long one takes from side to side, in ticks: most of an hour. */
const WALK = 26000;

/** The leviathan's way across: how often it comes, how long it takes, in ticks, and how
 * far off it passes. */
const PASSAGE = { every: 14400, takes: 4800, z: 5.7, long: 500 } as const;

/** Which of the living lights each plant makes, round their ring, and how much of it. */
const SHINES: Record<Plant, readonly [hue: number, strong: number]> = {
  lamps: [0.02, 1.1],
  plates: [0.14, 0.8],
  worms: [0.27, 1],
  fan: [0.42, 0.9],
  tuft: [0.7, 0.4],
  ribbons: [0.86, 0.9],
  glass: [1, 1.1],
};

/** Where the bell hangs: across the stage, down it, and how far off. */
const BELL_AT = { share: 0.4, y: 0.575, z: 5.6 } as const;

/** How strong the living lights can be at a pixel, in steps. */
const LEVELS = 14;

/** The hidden ocean of an ice moon, through its day and night: the ice hanging
 * overhead like a land upside down, daylight falling through its cracks, and
 * gardens round the warm vents that light the sea themselves when it goes. */
export function createUnderIce(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Scene {
  const inks = makeInks(palette, small);
  const { moods, stuffs, flesh } = inks;
  const count = width * height;
  // An upright stage looks closer, or it would be mostly bare ice and bare floor.
  const upright = height > width;
  const unit = Math.max(Math.min(height / 360, width / 330), (height / 360) * (upright ? 0.76 : 0));
  const at = (x: number, y: number) => y * width + x;
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;
  const view: View = {
    width,
    height,
    x: width * 0.52,
    y: height * (upright ? 0.43 : 0.45),
    eye: 450 * unit,
  };
  const across = (share: number, z: number) => ((share * width - view.x) / view.eye) * z;
  const mounds: Mound[] = VENTS.map(({ at: share, z, wide, high }) => ({
    x: across(share, z),
    z,
    wide,
    high,
  }));
  const sea = makeSea(view, mounds);

  /** How clear the water lets a thing be seen at a distance. */
  const clears = (z: number) =>
    Math.exp(-((Math.max(0, z - 1.8) / 5.2) ** 1.25)) * smooth(FAR, 10.5, z);

  // ---- What there is, once for every hour.

  /** How far off what stands at each pixel is; open water goes on for ever. */
  const depth = new Float32Array(count).fill(99);
  const stuff = new Uint8Array(count);
  /** Its light from its own shape, −0.5 to 1.5 as 0–255, and what it gains when lit from the left. */
  const base = new Uint8Array(count);
  const side = new Int8Array(count);
  const put = (x: number, y: number, z: number, kind: Stuff, light: number, turn: number) => {
    if (!on(x, y)) return;
    const i = at(x, y);
    if ((depth[i] as number) < z) return;
    depth[i] = z;
    stuff[i] = STUFFS.indexOf(kind);
    base[i] = Math.round(clamp((light + 0.5) / 2) * 255);
    side[i] = Math.round(Math.max(-1, Math.min(1, turn)) * 127);
  };

  /** Which pan is seen at each pixel, counted from 1, the lake: its brine, or as a negative
   * its front; 0 where there is none. */
  const pans = new Int16Array(count);

  // The ice overhead and the floor below, each cast column by column from the eye outward.
  const fine = 1 / view.eye;
  const nearest = (0.8 * view.eye) / (height - view.y);
  // No ice hangs so low that any nearer than this is seen.
  const overhead = (0.5 * view.eye) / view.y;
  const icy = (x: number, y: number, wx: number, z: number) => {
    const step = 0.012 * z;
    const own = sea.hangs(wx, z);
    const slope = (sea.hangs(wx + step, z) - own) / step;
    const toEye = (sea.hangs(wx, z - step) - own) / step;
    const { plane, shine } = sea.holds(wx, z, fine * z);
    // Day soaks through where it is thin, and what hangs deep stands dark before it.
    const thin = 0.4 - own * 1.9;
    const form = thin + Math.max(-0.35, Math.min(0.4, toEye * 0.3)) + plane * 0.42;
    put(x, y, z, "ice", form + shine * 0.75, -slope * 0.5);
  };
  /** The front of a pan, `below` pixels under its rim: salt that has run down in folds. */
  const front = (x: number, y: number, wx: number, z: number, below: number) => {
    const folds = sweep(wx * 24, below * 0.09, 3, 53) - 0.5;
    put(x, y, z, "salt", Math.max(0.1, 0.85 - (below / unit) * 0.1) + folds * 0.7, folds * 0.8);
  };
  const grounded = (x: number, y: number, wx: number, z: number) => {
    const step = 0.012 * z;
    const brim = sea.brims(wx, z);
    const own = sea.stands(wx, z);
    if (brim && brim.up >= own) {
      pans[at(x, y)] = brim.pan + 1;
      return put(x, y, z, "pool", brim.deep * 2 - 0.5, 0);
    }
    const slope = (sea.stands(wx + step, z) - own) / step;
    const toEye = (own - sea.stands(wx, z - step)) / step;
    const grain = sweep(wx * 22, z * 14, 2, 63) - 0.5;
    // Mats of small life spread from the warm ground, and break up where it cools.
    let warm = 0;
    for (const { x: mx, z: mz, wide } of mounds)
      warm = Math.max(warm, 1 - Math.hypot(wx - mx, z - mz) / (wide * 2.1));
    const patch = sweep(wx * 3.4, z * 3.4, 3, 65);
    const salty = own - sea.pool.level < 0.018 + grain * 0.05 && sea.shores(wx, z) < 1.25;
    // The slow currents comb the silt into ripples.
    const combed = Math.sin(z * 34 + wx * 7 + (patch + grain * 0.4) * 9) * 0.17 * smooth(6, 3, z);
    put(
      x,
      y,
      z,
      salty ? "salt" : patch < 0.18 + warm * 0.62 + grain * 0.2 ? "mat" : "silt",
      0.63 - Math.max(-0.4, Math.min(0.4, toEye * 0.34)) + grain * 0.42 + combed,
      -slope * 0.5,
    );
  };
  for (let x = 0; x < width; x++) {
    const right = (x + 0.5 - view.x) / view.eye;
    for (const over of [true, false]) {
      let edge = over ? -1 : height;
      let [lastZ, lastY, lastUp, lastPan] = [0, over ? -99 : height + 99, -9, -1];
      // The pans near the eye are cut finer than anything else.
      for (let z = over ? overhead : nearest; z < FAR; z *= over || z > 4 ? 1.011 : 1.005) {
        const wx = right * z;
        const brim = over ? undefined : sea.brims(wx, z);
        const solid = over ? 1 - sea.hangs(wx, z) : sea.stands(wx, z);
        const wet = brim !== undefined && brim.up >= solid;
        const up = wet ? brim.up : solid;
        const pan = wet ? brim.pan : -1;
        const y = view.y - (view.eye * up) / z;
        // Seen from the front, a pan is a step up.
        const steps = wet && pan !== lastPan && up > lastUp + 0.008;
        const reached = over ? Math.min(height - 1, Math.floor(y)) : Math.max(0, Math.ceil(y));
        while (over ? edge < reached : edge > reached) {
          edge += over ? 1 : -1;
          if (edge < 0 || edge >= height) continue;
          if (steps) {
            front(x, edge, wx, z, edge - y);
            pans[at(x, edge)] = -pan - 1;
            continue;
          }
          const by = clamp((edge - lastY) / (y - lastY || 1));
          const far = lerp(lastZ, z, by);
          (over ? icy : grounded)(x, edge, right * far, far);
        }
        [lastZ, lastY, lastUp, lastPan] = [z, y, up, pan];
      }
    }
  }

  // Each pan holds its brine in by a thin lip, that runs unbroken wherever it ends.
  for (let y = Math.floor(view.y); y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = at(x, y);
      const own = pans[i] as number;
      const z = depth[i] as number;
      if (own <= 0 || z > sea.pool.z) continue;
      const ends = (px: number, py: number) => {
        if (!on(px, py)) return false;
        const next = pans[at(px, py)] as number;
        // Where it meets the front of a higher one the lip is that one's.
        if (next === own || (next < 0 && next !== -own)) return false;
        return next < 0 || next > own || (depth[at(px, py)] as number) > z - 0.04;
      };
      if (!ends(x, y + 1) && !ends(x - 1, y) && !ends(x + 1, y)) continue;
      stuff[i] = STUFFS.indexOf("salt");
      base[i] = 255;
    }

  const groundAt = (x: number, z: number) => view.y - (view.eye * sea.stands(x, z)) / z;

  /** A finger of stone or ice, round and tapering, from [x, y] at its foot. */
  const finger = (
    kind: Stuff,
    [x0, y0]: readonly [number, number],
    z: number,
    long: number,
    thick: number,
    bow: number,
    seed: number,
    light: number,
  ) => {
    const size = Math.abs(long);
    for (let along = 0; along <= size; along++) {
      const f = along / size;
      const knots = sweep(along / (5 * unit) + seed * 9, seed * 0.7, 3, 67) - 0.5;
      const half = thick * (0.16 + 0.84 * (1 - f) ** 0.75) * (1 + knots * 1.1);
      const lead = bow * f * f;
      for (let dx = -Math.round(half); dx <= half; dx++) {
        const q = dx / (half + 0.4);
        const drip = sweep(dx * 0.6 + seed * 3, along * 0.09, 3, 71) - 0.5;
        const pits = sweep(dx * 0.45 + seed, along * 0.45, 2, 73) - 0.5;
        put(
          Math.round(x0 + lead + dx),
          Math.round(y0 - Math.sign(long) * along),
          z - 0.02 * (1 - q * q),
          kind,
          light + f * 0.3 + drip * 0.8 + pits * 0.4 - q * q * 0.34,
          -q * 0.6,
        );
      }
    }
    return [x0 + bow, y0 - long] as const;
  };

  // Chimneys of pale stone, laid down by the water that comes out of them: each a stand
  // of fused fingers, with younger ones growing from its sides, like a dripping candle.
  const mouths: { x: number; y: number; z: number; wide: number }[] = [];
  for (const [which, vent] of VENTS.entries())
    for (const [index, [aside, tall, thick]] of vent.chimneys.entries()) {
      const z = vent.z + (index % 2 ? 0.14 : -0.06) * (index / 2);
      const x0 = vent.at * width + aside * unit;
      const foot = groundAt(((x0 - view.x) / view.eye) * z, z) + 6 * unit;
      const [high, body] = [tall * unit, thick * unit];
      const next = seeded(which * 1717 + index * 91 + 5);
      const bow = (next() - 0.5) * 0.12 * high;
      const [mx, my] = finger("chalk", [x0, foot], z, high, body, bow, which * 17 + index, 0.4);
      mouths.push({ x: Math.round(mx), y: Math.round(my), z, wide: Math.max(1, body * 0.3) });
      const young = Math.round(3 + (tall * unit) / 9);
      for (let n = 0; n < young; n++) {
        const f = 0.85 * next() ** 1.2;
        const to = next() > 0.5 ? 1 : -1;
        const out = body * (0.2 + 0.8 * (1 - f) ** 0.75) * (0.75 + 0.4 * next());
        const long = high * (0.1 + 0.3 * next()) * (1.1 - f);
        finger(
          "chalk",
          [x0 + bow * f * f + to * out, foot - high * f],
          z - 0.02 * next(),
          long,
          Math.max(0.7, body * (0.16 + 0.24 * next()) * (1.1 - f * 0.7)),
          to * long * 0.1 * next(),
          which * 31 + index * 7 + n,
          0.42,
        );
      }
      // Here and there the water wells out from a side and spreads a shelf under itself.
      for (let shelf = 0; shelf < (index === 0 && tall * unit > 44 ? 3 : 0); shelf++) {
        const f = 0.2 + 0.24 * shelf + 0.14 * next();
        const to = next() > 0.5 ? 1 : -1;
        const long = body * (0.6 + 0.45 * next());
        const root = x0 + bow * f * f + to * body * 0.5 * (1 - f) ** 0.75;
        for (let out = 0; out < long; out++) {
          const g = out / long;
          const hang = (1.5 + 8 * (1 - g) * (0.4 + hash(out + shelf * 77, which))) * unit;
          for (let down = 0; down < hang; down++)
            put(
              Math.round(root + to * out),
              Math.round(foot - high * f + g * g * 2 * unit + down),
              z - 0.03,
              "chalk",
              down < 1.2 ? 0.92 : 0.44 - (0.34 * down) / hang,
              0,
            );
        }
      }
    }

  // Brinicles: hollow ropes of ice that grew down round sinking brine, with younger ones
  // about them, like chandeliers.
  for (const { at: share, z, long, seed } of BRINICLES) {
    const next = seeded(seed * 7919);
    const middle = share * width;
    const strands = 5 + Math.floor(next() * 3);
    for (let strand = 0; strand < strands; strand++) {
      const off = strand === 0 ? 0 : (next() * 2 - 1) * long * 0.4 * unit;
      const x0 = middle + off;
      const wx = ((x0 - view.x) / view.eye) * z;
      const own = z + (next() - 0.5) * 0.3;
      const top = view.y - (view.eye * (1 - sea.hangs(wx, own))) / own - 3 * unit;
      const reach =
        (strand === 0 ? 1 : 0.25 + 0.5 * next()) *
        long *
        unit *
        (1 - Math.abs(off) / (long * unit));
      const thick = Math.max(0.7, (strand === 0 ? 0.075 : 0.05) * long * unit);
      for (let down = 0; down < reach; down++) {
        const f = down / reach;
        const knots = sweep(down / (4 * unit) + strand * 31, seed, 2, 79) - 0.5;
        const half = thick * ((1 - f) ** 0.7 * 0.8 + 0.12) * (1 + knots * 1.1);
        const flare = strand === 0 ? 2.2 * thick * Math.exp(-down / (3.5 * unit)) : 0;
        const bow = Math.sin(f * 3 + strand) * 1.6 * unit * f;
        for (let dx = -Math.round(half + flare); dx <= half + flare; dx++) {
          const q = dx / (half + flare + 0.5);
          put(
            Math.round(x0 + bow + dx),
            Math.round(top + down),
            own,
            "ice",
            0.62 + knots * 0.7 - q * q * 0.3 + f * 0.3,
            -q * 0.45,
          );
        }
      }
    }
  }

  // Air was caught in the ice as it froze, and rose in strings until it stopped.
  for (let string = 0; string < 420; string++) {
    const x = hash(string, 141) * width;
    let y = hash(string, 142) * view.y;
    if (sweep((x / unit) * 0.03, (y / unit) * 0.04, 2, 69) < 0.56) continue;
    for (let n = 1 + Math.floor(hash(string, 143) * 6); n > 0; n--) {
      const [px, py] = [Math.round(x + (hash(string, n) - 0.5) * 3 * unit), Math.round(y)];
      y -= (2 + 3 * hash(n, string)) * unit;
      if (!on(px, py) || !on(px, py + 1) || STUFFS[stuff[at(px, py)] as number] !== "ice") continue;
      if ((depth[at(px, py)] as number) > 5) continue;
      base[at(px, py)] = 170 + 70 * hash(n, string + 7);
      base[at(px, py + 1)] = Math.max(0, (base[at(px, py + 1)] as number) - 40);
    }
  }

  // The crack the bell was let down through: a jagged opening, and breaks that run on from it.
  const crack = (() => {
    const x = Math.round(width * BELL_AT.share);
    const up = 1 - sea.hangs(((x - view.x) / view.eye) * BELL_AT.z, BELL_AT.z);
    return { x, y: Math.round(view.y - (view.eye * up) / BELL_AT.z) };
  })();
  /** How much of the light over the ice comes through it at a pixel, 0 to 255. */
  const opening = new Uint8Array(count);
  {
    const jag = (x: number, seed: number) => {
      const n = Math.floor(x);
      return lerp(hash(n, seed), hash(n + 1, seed), x - n) - 0.5;
    };
    const reach = 25 * unit;
    for (let dx = Math.round(-2.3 * reach); dx <= 2.3 * reach; dx++) {
      const u = Math.abs(dx) / reach;
      const x = crack.x + dx;
      const step = dx / (5.5 * unit) + 50;
      const middle =
        crack.y + (jag(step, 171) - jag(50, 171)) * 6 * unit * Math.min(1, u * 3) - dx * 0.14;
      const open = u < 1 ? (1.2 + 4.2 * (1 - u) ** 0.8 * (1 + jag(step * 1.7, 173))) * unit : 0.5;
      const lip = Math.round(2.2 * unit * Math.max(0, 1 - u * 0.7));
      for (let y = Math.round(middle - open) - lip; y <= Math.round(middle + open) + lip; y++) {
        if (!on(x, y) || STUFFS[stuff[at(x, y)] as number] !== "ice") continue;
        const i = at(x, y);
        const from = y - Math.round(middle - open);
        const past = y - Math.round(middle + open);
        // The near lip hides the light and stands dark before it; the far one is lit by it.
        if (from < 0) base[i] = Math.round((base[i] as number) * 0.3);
        else if (past > 0) base[i] = Math.min(255, (base[i] as number) + 90 / past);
        else opening[i] = Math.round(255 * smooth(2.3, 1, u) * (0.75 + 0.25 * smooth(0, 3, from)));
      }
    }
  }

  // What grows: on the floor, crowded where it is warm, and head down from the ice along
  // the cracks, where there is daylight to live on.
  interface Rooted extends Growth {
    plant: Plant;
    x: number;
    y: number;
    z: number;
    /** 1 when it stands and −1 when it hangs. */
    way: 1 | -1;
    solid: number;
    beat: number;
    /** When the swell of light that runs through all of them comes by. */
    swell: number;
    place: number;
    /** The first of the inks of each of its pixels, in the light it stands in. */
    inks: Uint16Array;
  }
  /** Where the slow swell of light is in its round at a place: it starts at the vents. */
  const swellAt = (x: number, z: number) => {
    let near = 9;
    for (const { x: mx, z: mz } of mounds.slice(0, 2))
      near = Math.min(near, Math.hypot(x - mx, z - mz));
    return Math.round(near * 150);
  };

  const garden: Rooted[] = [];
  const root = (plant: Plant, x: number, z: number, tall: number, seed: number, way: 1 | -1) => {
    const place = ((x - view.x) / view.eye) * z;
    const up = way > 0 ? sea.stands(place, z) : 1 - sea.hangs(place, z);
    const y = Math.round(view.y - (view.eye * up) / z);
    const [left, own] = [Math.round(x), Math.round(tall * unit)];
    // Nothing takes root behind what stands before it.
    if (own < 2 || !on(left, y) || (depth[at(left, y)] as number) < z - 0.25) return;
    if (STUFFS[stuff[at(left, y)] as number] === "pool") return;
    const grown = grow(plant, own, seed);
    garden.push({
      ...grown,
      plant,
      inks: new Uint16Array(grown.kind.length),
      x: left,
      y: y + way,
      z,
      way,
      solid: Math.min(1, clears(z) * 1.08),
      beat: hash(seed, 3) * 7,
      swell: swellAt(place, z) & 255,
      place,
    });
  };
  {
    const next = seeded(0x9a7d);
    const around = (vent: Vent, many: number, size: number) => {
      const middle = across(vent.at, vent.z);
      for (let n = 0; n < many; n++) {
        const angle = next() * Math.PI * 2;
        const out = vent.wide * (0.22 + 1.75 * next() ** 1.1);
        const z = vent.z + Math.sin(angle) * out * 0.75 - 0.12;
        const x = view.x + ((middle + Math.cos(angle) * out) / z) * view.eye;
        if (z < 1.6) continue;
        const near = out / vent.wide;
        const pick = next();
        const plant: Plant =
          near < 0.75
            ? pick < 0.62
              ? "worms"
              : pick < 0.8
                ? "plates"
                : "tuft"
            : near < 1.3
              ? pick < 0.24
                ? "fan"
                : pick < 0.42
                  ? "glass"
                  : pick < 0.6
                    ? "worms"
                    : pick < 0.75
                      ? "plates"
                      : "lamps"
              : pick < 0.36
                ? "lamps"
                : pick < 0.5
                  ? "ribbons"
                  : pick < 0.62
                    ? "glass"
                    : "tuft";
        const tall = { worms: 26, fan: 25, glass: 20, lamps: 30, ribbons: 48, plates: 13, tuft: 6 };
        root(plant, x, z, (tall[plant] * size * (0.55 + 0.75 * next()) * 3) / z, n * 7 + 1, 1);
      }
    };
    around(VENTS[0] as Vent, 78, 1);
    around(VENTS[1] as Vent, 84, 1.05);
    around(VENTS[2] as Vent, 40, 1.05);
    around(VENTS[3] as Vent, 34, 1.1);
    // Along the foot of the picture, close by.
    for (let n = 0; n < (width / unit) * 0.7; n++) {
      const z = (upright ? 1.65 : 2.05) + 1.5 * next() ** 1.5;
      const x = next() * width;
      const crowd = sweep((x / unit) * 0.02, z * 1.4, 2, 87);
      // The middle is left open, for the lake and for whoever looks at it.
      const aside = Math.abs(x / width - 0.52);
      const open = smooth(0.3, 0.08, aside);
      if (crowd < 0.36 + 0.26 * next() + 0.1 * open) continue;
      const plant =
        next() < open
          ? "tuft"
          : ((["tuft", "tuft", "tuft", "lamps", "worms", "glass", "plates"] as const)[
              Math.floor(next() * 7)
            ] as Plant);
      root(plant, x, z, (plant === "tuft" ? 8 : 19) * (0.6 + 0.7 * next()), n * 11 + 3, 1);
    }
    for (let n = 0; n < 1500; n++) {
      const z = 2.6 + 5.4 * next() ** 1.2;
      const x = next() * width;
      const place = ((x - view.x) / view.eye) * z;
      const near = sea.nears(place, z);
      const crowd = sweep(place * 1.3, z * 1.3, 2, 89);
      if (near > 0.78 || near + (crowd - 0.5) * 1.6 < 0.5 + 0.3 * next()) continue;
      const plant = (["ribbons", "ribbons", "lamps", "tuft", "worms"] as const)[
        Math.floor(next() * 5)
      ] as Plant;
      const tall = { ribbons: 24, lamps: 15, tuft: 5, worms: 10 }[plant as "tuft"];
      root(plant, x, z, (tall * (0.5 + 0.8 * next()) * 3.2) / z, n * 13 + 5, -1);
    }
    // The great ones that frame it.
    const great = [
      ["ribbons", 0.018, 2.3, 170],
      ["ribbons", 0.045, 2.5, 128],
      ["fan", 0.2, 2.45, 50],
      ["lamps", 0.155, 2.3, 58],
      ["glass", 0.255, 2.5, 34],
      ["worms", 0.115, 2.25, 40],
      ["ribbons", 0.985, 2.4, 150],
      ["ribbons", 0.955, 2.6, 104],
      ["fan", 0.87, 2.4, 62],
      ["fan", 0.8, 2.55, 38],
      ["glass", 0.925, 2.35, 48],
      ["worms", 0.76, 2.4, 34],
      ["lamps", 0.71, 2.5, 40],
    ] as const;
    for (const [index, [plant, share, z, tall]] of great.entries())
      root(plant, share * width, z, tall, index * 101 + 9, 1);
    for (const [index, [plant, share, z, tall]] of (
      [
        ["ribbons", 0.965, 2.75, 96],
        ["ribbons", 0.925, 2.9, 60],
        ["lamps", 0.99, 3, 38],
        ["ribbons", 0.02, 2.8, 74],
        ["worms", 0.065, 2.9, 24],
      ] as const
    ).entries())
      root(plant, share * width, z, tall, index * 97 + 13, -1);
    garden.sort((a, b) => b.z - a.z);
  }

  const lamps: Lamp[] = garden.map(({ plant, x, y, z, way, tall }) => {
    const [hue, strong] = SHINES[plant];
    const size = (tall * z) / view.eye;
    return {
      x,
      y: y - way * tall * 0.7,
      z,
      strong: strong * Math.min(1.4, size * 5.5),
      hue,
      reach: 0.16 + size * 1.5,
    };
  });
  for (const { x, y, z } of mouths)
    lamps.push({ x, y: y - 2, z, strong: z < 5 ? 1 : 0.4, hue: 0, reach: 0.34 });
  const glow = castGlow(view, sea, lamps, swellAt, { depth, stuff, base });

  // ---- The light, set anew every few minutes.

  const SKIES = 40;
  const HEIGHTS = [0, 0.3, 0.55, 0.74, 0.88, 1] as const;
  const FLESH_LIT = 7;
  const FLESH_SHINE = 8;
  const fleshInks = new Uint32Array(FLESH.length * FLESH_LIT * FLESH_SHINE);

  /** The water at each of its lights, under each strength of each living light. */
  const table = new Uint32Array(GLOWS * LEVELS * SKIES);
  /** What each strength of each living light makes of what it falls on, and how much. */
  const gleams = new Uint32Array(GLOWS * LEVELS);
  const falls = new Float32Array(LEVELS);
  const waters = new Float32Array(SKIES * 3);
  const brine = STUFFS.indexOf("pool");
  const [ICE, SALT] = [STUFFS.indexOf("ice"), STUFFS.indexOf("salt")];
  const words = new Uint32Array(count);
  /** How much of each pixel's own colour the water before it leaves. */
  const clear = new Uint8Array(count);
  for (let i = 0; i < count; i++)
    if (stuff[i]) clear[i] = Math.round(255 * clears(depth[i] as number));
  /** How bright the water is by itself, by the light that is scattered all through it. */
  const ambient = new Uint8Array(count);
  let light = seaLightAt(hourAt(0));
  /** What the salt makes of the brine in the pans. */
  let milk = 0;

  const pack = (r: number, g: number, b: number) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  const blend = (under: number, over: number, share: number) => {
    const keep = 1 - share;
    return pack(
      (under & 255) * keep + (over & 255) * share,
      ((under >> 8) & 255) * keep + ((over >> 8) & 255) * share,
      ((under >> 16) & 255) * keep + ((over >> 16) & 255) * share,
    );
  };

  let drift = 0;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const rise = (view.y - y) / view.eye;
      const off = (x - width * 0.56) / width;
      // It changes too slowly to be worth asking for at every pixel.
      if (x % 4 === 0)
        drift = sweep((x / unit) * 0.012, ((y - (y % 2)) / unit) * 0.03, 3, 83) - 0.5;
      ambient[at(x, y)] = Math.round(
        255 *
          clamp(
            0.44 +
              rise * 0.5 +
              0.2 * Math.exp(-((off / 0.32) ** 2) - ((rise - 0.1) / 0.13) ** 2) +
              drift * 0.09,
          ),
      );
    }

  const LIT = 12;
  const graded = (color: Rgb): Rgb => {
    let out = color;
    for (const mood of NAMES) {
      const { grade, by } = moods[mood];
      const share = light.moods[mood] * by;
      if (share > 0) out = between(out, grade, share);
    }
    return out;
  };
  /** How much of what could shine does: all of it at night. */
  const wakes = () => 0.12 + 0.88 * (1 - light.day);
  const setLight = (hour: number) => {
    light = seaLightAt(hour);
    const { night } = light.moods;
    for (let step = 0; step < SKIES; step++) {
      const f = step / (SKIES - 1);
      let index = 1;
      while (index < HEIGHTS.length - 1 && f > (HEIGHTS[index] as number)) index++;
      const [from, to] = [HEIGHTS[index - 1] as number, HEIGHTS[index] as number];
      const by = clamp((f - from) / (to - from));
      const color = [0, 0, 0] as [number, number, number];
      let vivid = 0;
      // Night comes up out of the deep, and the light goes last: were all the water to turn
      // at once, it would be grey halfway.
      const dark = smooth(f * 0.6, f * 0.6 + 0.4, night);
      for (const mood of NAMES) {
        if (light.moods[mood] === 0) continue;
        const share = mood === "night" ? dark : (light.moods[mood] * (1 - dark)) / (1 - night);
        const { water } = moods[mood];
        const own = between(water[index - 1] as Rgb, water[index] as Rgb, by);
        for (const channel of [0, 1, 2] as const) color[channel] += own[channel] * share;
        vivid += (Math.max(...own) - Math.min(...own)) * share;
      }
      // Halfway from one mood to the next their colours would grey each other out.
      const grey = (color[0] + color[1] + color[2]) / 3;
      const kept = Math.min(1.3, vivid / Math.max(1, Math.max(...color) - Math.min(...color)));
      for (const channel of [0, 1, 2] as const)
        color[channel] = Math.min(255, Math.max(0, grey + (color[channel] - grey) * kept));
      waters.set(color, step * 3);
    }
    milk = pack(...graded(stuffs.salt[1] as Rgb));
    for (let hue = 0; hue < GLOWS; hue++)
      for (let level = 0; level < LEVELS; level++) {
        const f = level / (LEVELS - 1);
        const own = between(inks.glows[hue] as Rgb, inks.hearts[hue] as Rgb, f * f);
        gleams[hue * LEVELS + level] = pack(...own);
        falls[level] = f * 0.95;
        for (let step = 0; step < SKIES; step++) {
          const water = waters.subarray(step * 3, step * 3 + 3) as unknown as Rgb;
          table[(hue * LEVELS + level) * SKIES + step] = pack(...between(water, own, f * 0.72));
        }
      }
    for (const [index, name] of FLESH.entries()) {
      const [shade, lit, shining] = flesh[name];
      const [a, b] = [graded(shade), graded(lit)];
      for (let own = 0; own < FLESH_LIT; own++)
        for (let shine = 0; shine < FLESH_SHINE; shine++)
          fleshInks[(index * FLESH_LIT + own) * FLESH_SHINE + shine] = pack(
            ...between(between(a, b, own / (FLESH_LIT - 1)), shining, shine / (FLESH_SHINE - 1)),
          );
    }
  };
  /** Lays the light on what doesn't move, on every `every`th row from the `from`th. */
  const relight = (from: number, every: number) => {
    const open = lerp(0.62, 1.1, light.tide);
    const own = STUFFS.map((name) => {
      if (name === "water" || name === "pool") return [];
      const stops = stuffs[name].map(graded);
      return Array.from({ length: LIT + 1 }, (_, step) => {
        const at = (step / LIT) * (stops.length - 1);
        const from = Math.min(stops.length - 2, Math.floor(at));
        return pack(...between(stops[from] as Rgb, stops[from + 1] as Rgb, at - from));
      });
    });
    const { day, strong, lean } = light;
    const core = table[SKIES - 1] as number;
    for (let y = from; y < height; y += every)
      for (let x = 0; x < width; x++) {
        const i = at(x, y);
        const kind = stuff[i] as number;
        if (kind === 0 || kind === brine) continue;
        const z = depth[i] as number;
        const right = (x + 0.5 - view.x) / view.eye;
        const wx = right * z;
        const up = ((view.y - y) / view.eye) * z;
        const form = ((base[i] as number) / 255) * 2 - 0.5;
        const turn = ((side[i] as number) / 127) * lean;
        let value: number;
        let shines = 0;
        if (kind === ICE) {
          const near = sea.nears(wx, z);
          // The sun stands over the ice where its light comes from, and soaks through it there.
          const under = Math.exp(-(((right * 3 + lean * 1.5) / 1.5) ** 2));
          value =
            form * (0.5 + 0.2 * day) +
            near * (0.04 + 0.34 * strong) +
            turn * 0.4 -
            0.16 +
            day * (0.1 + 0.3 * under) * (0.4 + form);
          shines = day * under * clamp(form) * 0.4;
          if (up > 0.8)
            shines = Math.max(
              shines,
              smooth(0.12, 0.6, sea.opens(wx, z, open)) * Math.min(1, strong * 1.3),
            );
          shines = Math.max(shines, ((opening[i] as number) / 255) * (0.75 + 0.25 * strong));
        } else
          value =
            form * (kind === SALT ? 0.8 : 0.5 + 0.18 * day) -
            0.1 +
            sea.reaches(wx, up, z) * 0.75 +
            turn * 0.35;
        const step = Math.min(LIT, Math.floor(clamp(value) * LIT + threshold(x, y)));
        const word = (own[kind] as number[])[step] as number;
        words[i] =
          shines > 0.04 ? blend(word, core, Math.floor(shines * 8 + threshold(x, y)) / 8) : word;
      }
  };
  const tend = () => {
    for (const { place, x, y, z, aside, up, kind, lit, turn, inks } of garden) {
      const sun =
        sea.reaches(place, ((view.y - y) / view.eye) * z, z) * 0.6 - 0.14 + 0.1 * light.day;
      for (let n = 0; n < inks.length; n++) {
        const own = clamp((lit[n] as number) + sun + (turn[n] as number) * light.lean * 0.7);
        const grain = threshold(x + (aside[n] as number), y + (up[n] as number));
        const step = Math.min(FLESH_LIT - 1, Math.floor(own * (FLESH_LIT - 1) + grain));
        inks[n] = ((kind[n] as number) * FLESH_LIT + step) * FLESH_SHINE;
      }
    }
  };

  // ---- The picture, put together tick by tick.

  const data = new Uint8ClampedArray(count * 4);
  const shown = new Uint32Array(data.buffer);
  const still = new Uint32Array(count);
  const { before, all, columns, GRID } = sea;
  const lines = (map: Float32Array, g: number, along: number, down: number) =>
    ((map[g] as number) * (1 - along) + (map[g + 1] as number) * along) * (1 - down) +
    ((map[g + columns] as number) * (1 - along) + (map[g + columns + 1] as number) * along) * down;
  /** How strong the living lights are at each point of the swell's round, now. */
  const swell = new Float32Array(256);
  const swells = (time: number) => {
    const wake = wakes();
    for (let n = 0; n < 256; n++) {
      const crest =
        0.5 + 0.5 * Math.sin((n / 256) * Math.PI * 2 - (time % 370) * ((Math.PI * 2) / 370));
      swell[n] = wake * (0.55 + 0.45 * crest * crest);
    }
  };
  const { gleam, mist, hue, phase } = glow;
  const rays = Float32Array.from({ length: 1024 }, (_, n) => {
    // Each of the three comes round with the table.
    const own = (cells: number, seed: number) => noise((n / 1024) * cells, seed, cells, 111);
    const thin =
      0.6 * own(Math.min(256, Math.round(146 / unit)), 9) +
      0.4 * own(Math.min(256, Math.round(390 / unit)), 5);
    return 0.45 + 0.75 * smooth(0.25, 0.75, own(48, 3)) + 0.55 * (thin - 0.4);
  });
  /** Paints every `every`th row, from the `from`th, in the light the water holds now. */
  const compose = (time: number, from: number, every: number) => {
    const drift = 4096 + (Math.floor(time / 40) % 1024);
    for (let y = from; y < height; y += every) {
      const row = Math.floor(y / GRID) * columns;
      const down = (y % GRID) / GRID;
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const g = row + ((x / GRID) | 0);
        const along = (x % GRID) / GRID;
        const solid = stuff[i] as number;
        if (solid === brine) {
          // `mirrors` paints it, and may look for what it mirrors in rows not painted yet.
          if (every === 1) still[i] = table[8] as number;
          continue;
        }
        let sun = lines(all, g, along, down);
        if (solid) {
          const z = depth[i] as number;
          const near = lines(before, g, along, down);
          sun = z < 4.4 ? (near * z) / 4.4 : near + (sun - near) * Math.min(1, (z - 4.4) / 7);
          // The shafts begin under the ice, and little of them hangs before it.
          if (solid === ICE) sun *= 0.5;
        }
        // Each shaft is many: fine rays that all come down the same way.
        sun *= rays[(x - Math.round(light.lean * y) + drift) & 1023] as number;
        const place = (ambient[i] as number) / 255 + (1 - Math.exp(-sun * 1.5)) * 0.54;
        const grain = threshold(x, y);
        const step = Math.min(SKIES - 1, Math.floor(place * (SKIES - 1) + grain));
        const strong = ((swell[phase[i] as number] as number) * (LEVELS - 1)) / 255;
        const tone = (hue[i] as number) * LEVELS;
        const level = ((mist[i] as number) * strong + grain) | 0;
        const word = table[(tone + level) * SKIES + step] as number;
        if (!solid) {
          still[i] = word;
          continue;
        }
        const falling = ((gleam[i] as number) * strong + grain) | 0;
        const own = words[i] as number;
        still[i] = blend(
          word,
          falling ? blend(own, gleams[tone + falling] as number, falls[falling] as number) : own,
          (clear[i] as number) / 255,
        );
      }
    }
  };

  // ---- What moves, painted over it.

  /** How far off what is painted now is, and how much of it the water lets through. */
  let far = 0;
  let through = 1;
  let [kindShown, kindAt]: [Flesh, number] = ["tube", 0];
  const dot: Dot = (x, y, kind, lit, shine, solid = 1) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = y * width + x;
    if ((depth[i] as number) < far) return;
    const grain = threshold(x, y);
    const own = clamp(lit) * (FLESH_LIT - 1) + grain;
    const glows = clamp(shine) * shining * (FLESH_SHINE - 1) + grain;
    if (kind !== kindShown) [kindShown, kindAt] = [kind, FLESH_AT[kind]];
    const ink = fleshInks[
      (kindAt * FLESH_LIT + Math.min(FLESH_LIT - 1, own | 0)) * FLESH_SHINE +
        Math.min(FLESH_SHINE - 1, glows | 0)
    ] as number;
    // Light of its own carries further through the water than what falls on it.
    const share = solid * (through + (1 - through) * 0.55 * clamp(shine) * shining);
    shown[i] = blend(shown[i] as number, ink, share);
  };
  let shining = 0;
  const away = (z: number) => {
    far = z;
    through = clears(z);
  };
  const halo = (x: number, y: number, reach: number, tone: number, strong: number) => {
    const ink = pack(...(inks.glows[tone] as Rgb));
    const wide = Math.ceil(reach);
    for (let py = Math.max(0, y - wide); py <= Math.min(height - 1, y + wide); py++) {
      const across = Math.sqrt(Math.max(0, reach * reach - (py - y) ** 2));
      for (
        let px = Math.max(0, Math.ceil(x - across));
        px <= Math.min(width - 1, x + across);
        px++
      ) {
        const i = py * width + px;
        if ((depth[i] as number) < far) continue;
        const left = 1 - ((px - x) * (px - x) + (py - y) * (py - y)) / (reach * reach);
        const level = ((strong * left * left * left * 16 + threshold(px, py)) | 0) / 16;
        if (level > 0) shown[i] = blend(shown[i] as number, ink, level);
      }
    }
  };
  const plants = (time: number, from: number, to: number) => {
    for (const plant of garden) {
      if (plant.z >= from || plant.z < to) continue;
      const { x, y, way, aside, up, inks, shine, tall, solid, beat } = plant;
      const glows =
        Math.min(1, 0.45 * shining + (swell[plant.swell] as number) * 0.7) * (FLESH_SHINE - 1);
      const bends =
        (Math.sin(time * 0.02 + beat) + 0.6 * Math.sin(time * 0.033 + beat * 2)) * 0.035;
      const leans = bends / tall;
      for (let n = 0; n < aside.length; n++) {
        const rise = up[n] as number;
        const py = y - way * rise;
        const px = x + (aside[n] as number) + Math.round(leans * rise * rise);
        if (px < 0 || py < 0 || px >= width || py >= height) continue;
        const i = py * width + px;
        if ((depth[i] as number) < plant.z - 0.3) continue;
        const glowing = Math.min(
          FLESH_SHINE - 1,
          ((shine[n] as number) * glows + threshold(px, py)) | 0,
        );
        const ink = fleshInks[(inks[n] as number) + glowing] as number;
        shown[i] = solid > 0.98 ? ink : blend(shown[i] as number, ink, solid);
      }
    }
  };
  /** Where the leviathan is in its passage, when it is there. */
  const passing = (time: number) => {
    const which = Math.floor(time / PASSAGE.every);
    const way = (time - which * PASSAGE.every) / PASSAGE.takes;
    if (way >= 1) return;
    const to = hash(which, 5) > 0.5 ? 1 : -1;
    const long = Math.min(PASSAGE.long * unit, width * 1.3);
    const reach = width + long * 1.65;
    const x = width / 2 + to * (way - 0.5) * reach;
    const y =
      height * (0.435 + 0.02 * Math.sin(way * 5 + which)) + Math.sin(time * 0.008) * 2 * unit;
    return { x, y, to, long };
  };
  const swims = (time: number) => {
    const { z } = PASSAGE;
    const now = passing(time);
    if (now) {
      const { x, y, to, long } = now;
      away(z);
      through = Math.min(1, through * 1.65);
      const up = ((view.y - y) / view.eye) * z;
      const lit = (px: number) => sea.reaches(((px - view.x) / view.eye) * z, up, z);
      leviathan(dot, x, y, long, to, time, lit, width);
      leviathan(
        dot,
        x + to * long * (0.22 + 0.012 * Math.sin(time * 0.004)),
        y + long * 0.105 + Math.sin(time * 0.011) * 2 * unit,
        long * 0.27,
        to,
        time * 1.5 + 40,
        lit,
        width,
        true,
      );
    }
    away(5.2);
    shoal(dot, width * 0.6, height * 0.5, 17 * unit, small ? 70 : 150, time, 3);
    const night = 1 - light.day;
    for (const [index, { at: share, y, z: off, r, kind }] of JELLIES.entries()) {
      away(off);
      const beat = index * 1.7;
      const x =
        share * width +
        (Math.sin(time * 0.0021 + beat) * 14 + Math.sin(time * 0.007 + beat) * 3) * unit;
      const top = y * height + Math.sin(time * 0.0033 + beat * 2) * 12 * unit;
      const size = Math.max(2, r * unit);
      const tone = kind === "rose" ? 3 : kind === "gold" ? 0 : GLOWS - 1;
      if (night > 0.05)
        halo(Math.round(x), Math.round(top + size * 1.6), size * 4.6, tone, 0.34 * night);
      lantern(dot, kind, x, top, size, time, hash(index, 9));
    }
  };
  /** At dusk the lanterns climb out of the garden by the dozen, as the small life of every
   * sea comes up at night to feed, and at dawn they go down again. */
  const climbers = Array.from({ length: small ? 26 : 54 }, (_, n) => {
    // A few come close by; most are far.
    const z = n < 6 ? 3.3 + 0.25 * n : 4.6 + 7 * hash(n, 121);
    const own = hash(n, 122);
    return {
      z,
      share: 0.04 + 0.92 * ((n * 0.618 + 0.1 * hash(n, 123)) % 1),
      r: (n < 6 ? 0.075 : 0.032 + 0.03 * hash(n, 124) ** 2) * view.eye,
      kind: (own < 0.5 ? "gold" : own < 0.8 ? "rose" : "cyan") as "gold" | "rose" | "cyan",
      beat: hash(n, 125),
    };
  }).sort((a, b) => b.z - a.z);
  const CLIMB = 9600;
  const climbs = (time: number, hour: number) => {
    const out = smooth(18.4, 21.6, hour) + smooth(6.6, 4.2, hour);
    if (out === 0) return;
    for (const { z, share, r, kind, beat } of climbers) {
      const way = ((time % CLIMB) / CLIMB + beat) % 1;
      // It starts clear of the lake, arms and all.
      const from = sea.pool.level + 0.1 + (6 * r) / view.eye;
      const up = from + way * (0.86 - from) * out;
      const strong = smooth(0, 0.1, way) * smooth(1, 0.88, way) * smooth(0, 0.35, out);
      const size = r / z;
      const x = share * width + Math.sin(time * 0.0023 + beat * 40) * 9 * unit;
      const y = view.y - (view.eye * up) / z;
      away(z);
      through = Math.min(1, through * 1.5) * strong;
      const tone = kind === "rose" ? 3 : kind === "gold" ? 0 : GLOWS - 1;
      halo(
        Math.round(x),
        Math.round(y + size),
        Math.max(5, size * 4),
        tone,
        0.5 * strong * shining,
      );
      lantern(dot, kind, x, y, size, time, beat);
    }
  };
  /** The brine's pixels, each row's together, and for each how far under the far shore it
   * is seen and what shows of its bed: old rims of salt that go down into the dark. */
  const pool = Int32Array.from(stuff.keys()).filter((i) => stuff[i] === brine);
  const tops = new Float32Array(width).fill(height);
  for (const i of pool) tops[i % width] = Math.min(tops[i % width] as number, (i / width) | 0);
  const brinks = (() => {
    const known = [...tops].filter((y) => y < height).sort((a, b) => a - b);
    const far = known[Math.floor(known.length * 0.35)] ?? 0;
    return tops.map((y) => Math.min(far + 5 * unit, Math.max(far - 5 * unit, y)));
  })();
  const brink = Float32Array.from(pool, (i) => {
    const x = i % width;
    let [sum, many] = [0, 0];
    for (let px = Math.max(0, x - 24); px <= Math.min(width - 1, x + 24); px += 4) {
      sum += brinks[px] as number;
      many++;
    }
    return Math.min(sum / many, (tops[x] as number) - 1);
  });
  const bed = Float32Array.from(pool, (i) => {
    const deep = (base[i] as number) / 255;
    const x = i % width;
    const z = depth[i] as number;
    const wx = ((x + 0.5 - view.x) / view.eye) * z;
    const bent = deep + (sweep(wx * 5, z * 6, 2, 59) - 0.5) * 0.05;
    const step = (bent / 0.07) % 1;
    const near = smooth(6, 3.2, z);
    return (
      (smooth(0.3, 0.05, step) * 0.5 + 0.5 * (1 - step) * 0.5) * smooth(0.42, 0.02, deep) * near +
      // The pans are shallow, and milky with salt along their lips.
      ((pans[i] as number) > 1 ? 0.12 + 0.4 * smooth(0.45, 0, deep) : 0)
    );
  });
  /** Lays the water and the ice beyond the brine on it, upside down, a part of its rows. */
  const mirrors = (time: number, part: number, every: number) => {
    const deep = table[3] as number;
    const lit = table[(GLOWS - 1) * LEVELS * SKIES + SKIES - 12] as number;
    let [row, stretch, slide, lift, flat] = [-1, -1, 0, 0, 0];
    for (let n = 0; n < pool.length; n++) {
      const i = pool[n] as number;
      const y = (i / width) | 0;
      if (y % every !== part) continue;
      const x = i - y * width;
      const under = Math.max(0, y - (brink[n] as number));
      const near = under / unit;
      if (y !== row || x >> 3 !== stretch) {
        [row, stretch] = [y, x >> 3];
        // Slow flat swells lie on it, longer toward the eye.
        const roll =
          Math.sin(y * 0.9 - time * 0.02) + Math.sin(y * 0.37 + stretch * 0.14 + time * 0.013);
        slide = Math.round(roll * (0.5 + near * 0.012) * unit);
        lift = Math.sin(y * 0.5 + stretch * 0.24 - time * 0.011) * (0.4 + near * 0.02);
        flat = roll > 1.45 ? 0.1 : 0;
      }
      const from = Math.max(0, Math.round((brink[n] as number) - under * 1.36 + lift)) * width;
      const px = Math.min(width - 1, Math.max(0, x + slide));
      // Seen flat it gives back nearly all, and nearer by one looks into it.
      const own = Math.min(0.42, 0.08 + near * 0.004);
      const shown0 = blend(shown[from + px] as number, deep, own);
      const salt = Math.floor((bed[n] as number) * 8 + threshold(x, y)) / 8;
      still[i] = blend(
        shown0,
        (pans[i] as number) > 1 ? milk : lit,
        Math.min(1, salt * 0.75 + flat),
      );
      shown[i] = still[i] as number;
    }
  };
  /** The warm water that wells out of the chimneys: clear, and seen by how it bends what
   * is behind it and by the fine dust it carries. */
  const plumes = mouths.filter(({ z, wide }) => z < 7.5 && wide > 1.6 * unit);
  const CURL = 32;
  const curls = Float32Array.from({ length: CURL * 256 }, (_, n) =>
    noise(((n % CURL) / CURL) * 4.4 + 20, Math.floor(n / CURL) * 0.25, 256, 91),
  );
  const thick = curls.map((curl) => smooth(0.36, 0.8, curl) * 1.7);
  const wells = (time: number) => {
    const strong = (0.32 + 0.2 * (1 - light.day)) * (0.55 + 0.55 * light.tide);
    const ink = pack(...(inks.glows[1] as Rgb));
    const high = table[SKIES - 6] as number;
    for (const [index, { x, y, z, wide }] of plumes.entries()) {
      far = z - 0.1;
      const tall = Math.min(y, (330 * unit) / z);
      for (let rise = 0; rise < tall; rise++) {
        const f = rise / tall;
        const half = wide * 0.8 + rise * 0.1;
        const fades = strong * (1 - f) ** 1.6;
        const middle = x + Math.sin(rise * (0.05 / unit) - time * 0.02 + index) * f * 7 * unit;
        const py = y - rise;
        const turn = Math.floor((rise / unit) * 0.28 - time * 0.14) + index * 57;
        const row = (((turn % 256) + 256) % 256) * CURL;
        for (let px = Math.ceil(middle - half); px <= middle + half; px++) {
          if (px < 1 || px >= width - 2) continue;
          const i = py * width + px;
          if ((depth[i] as number) < far) continue;
          const q = (px - middle) / half;
          const n = row + (((q + 1) * 0.499 * CURL) | 0);
          const curl = curls[n] as number;
          const own = fades * (1 - q * q) * (thick[n] as number);
          const word = still[i + (curl > 0.62 ? 1 : curl < 0.36 ? -1 : 0)] as number;
          const share = Math.floor(own * 12 + threshold(px, py)) / 12;
          shown[i] =
            share > 0
              ? blend(
                  word,
                  f + threshold(px + 2, py) * 0.3 < 0.4 ? ink : high,
                  Math.min(0.8, share),
                )
              : word;
        }
      }
    }
  };
  // Small things live in the ice itself, in knots, and are its stars at night.
  const sparks: { i: number; beat: number; strong: number; tone: number }[] = [];
  for (let i = 0; i < count; i++) {
    const kind = STUFFS[stuff[i] as number];
    if (kind !== "ice") continue;
    const x = i % width;
    const y = (i - x) / width;
    const rare = hash(x, y + 311);
    if (rare > 0.0525) continue;
    const z = depth[i] as number;
    const place = ((x - view.x) / view.eye) * z;
    const knot = smooth(0.52, 0.72, sweep(place * 1.7, z * 1.7, 3, 107));
    if (rare > 0.0025 + 0.05 * knot) continue;
    const own = hash(x + 7, y);
    sparks.push({
      i,
      beat: own * 40,
      strong: (0.3 + 0.7 * own ** 2) * clears(z),
      tone: own > 0.8 ? 0 : GLOWS - 1,
    });
  }
  // Far over the floor there are more gardens than can be told apart: only their lights are.
  for (let n = 0; n < 5200 * (width / 576); n++) {
    const z = 7 + 7 * hash(n, 131);
    const x = Math.floor(hash(n, 132) * width);
    const place = ((x - view.x) / view.eye) * z;
    const town = smooth(0.5, 0.74, sweep(place * 0.8, z * 0.9, 3, 133));
    if (hash(n, 134) > 0.04 + town) continue;
    const y = Math.round(groundAt(place, z)) - (hash(n, 135) > 0.8 ? 1 : 0);
    if (!on(x, y) || (depth[at(x, y)] as number) < z - 0.4) continue;
    const own = hash(n, 136);
    sparks.push({
      i: at(x, y),
      beat: place + own,
      strong: (0.45 + 0.55 * own) * Math.min(1, clears(z) * 3.4),
      tone: Math.floor(((sweep(place * 0.5, z * 0.4, 2, 137) * 2.2 + own * 0.2) % 1) * GLOWS),
    });
  }
  const twinkle = (time: number) => {
    const night = 1 - light.day;
    if (night < 0.05) return;
    const hearts = inks.hearts.map((color) => pack(...between(color, inks.star, 0.5)));
    for (const { i, beat, strong, tone } of sparks) {
      const swell = 0.72 + 0.28 * Math.sin(time * 0.02 + beat);
      shown[i] = blend(shown[i] as number, hearts[tone] as number, night * strong * swell);
    }
  };
  const walks = (time: number) => {
    for (const { z: own, way, size, to, from } of WALKERS) {
      const z = own || sea.pool.z - sea.pool.long - 0.35;
      const along = (time / WALK + from) % 1;
      const x = Math.round(width * (0.5 + to * (along - 0.5) * 1.12));
      const place = ((x - view.x) / view.eye) * z;
      const up =
        way > 0
          ? Math.max(sea.brims(place, z)?.up ?? -9, sea.stands(place, z))
          : 1 - sea.hangs(place, z);
      away(z - 0.25);
      walker(dot, x, view.y - (view.eye * up) / z, size * unit, way, to, x, time);
    }
  };
  const snow = Array.from({ length: Math.round((width * height) / 1500) }, (_, n) => ({
    x: hash(n, 101),
    y: hash(n, 102),
    z: 1.6 + 5 * hash(n, 103),
    beat: hash(n, 104),
  }));
  const cable = pack(...inks.cable);
  const bellSize = Math.max(1, Math.round(unit * 0.8));
  const brineUnder = view.y - (view.eye * sea.pool.level) / BELL_AT.z;
  /** On a small stage it is drawn as large, and hangs higher to stay clear of the lake. */
  const hangs = Math.min(height * BELL_AT.y, brineUnder - (BELL + 8) * bellSize);
  const visits = (time: number) => {
    away(BELL_AT.z);
    through = 1;
    const x = Math.round(width * BELL_AT.share + Math.sin(time * 0.004) * 4 * unit);
    const y = Math.round(hangs + Math.sin(time * 0.013) * 2 * unit);
    const night = 1 - light.day;
    // It was let down through a crack overhead, on a thin cable that hangs a little slack.
    const low = y - (BELL + 6) * bellSize;
    for (let py = low; py > crack.y - 3 * unit; py--) {
      const f = (low - py) / (low - crack.y);
      const px = Math.round(lerp(x, crack.x, f) + Math.sin(f * Math.PI) * 1.5 * unit);
      const i = at(px, py);
      shown[i] = blend(shown[i] as number, cable, 0.72);
    }
    halo(x, y, BELL * bellSize * (1.7 + 0.9 * night), 0, 0.16 + 0.3 * night);
    const before = shining;
    shining = 1;
    bell(dot, x, y, bellSize, light.lean);
    // It hangs over the lake, and is seen in it as far under the brine as it is above.
    away(0);
    through = 1;
    const under = Math.round(2 * brineUnder - y);
    const high = (BELL + 8) * bellSize;
    /** How far each of its rows is drawn aside by the swells, or nothing where one hides it. */
    const wavers = Array.from({ length: high * 2 }, (_, n) =>
      Math.sin(n * 1.9 - time * 0.009) > 0.86
        ? undefined
        : Math.round((Math.sin(n * 0.9 - time * 0.02) + Math.sin(n * 0.37 + time * 0.013)) * unit),
    );
    bell(
      (px, py, kind, lit, shine) => {
        const aside = wavers[py - y + high];
        if (aside === undefined) return;
        const [qx, qy] = [px + aside, y + under - py];
        if (!on(qx, qy) || stuff[at(qx, qy)] !== brine) return;
        dot(qx, qy, kind, lit * 0.8, shine * 0.7, 0.62);
      },
      x,
      y,
      bellSize,
      light.lean,
    );
    shining = before;
  };
  /** The dust of the sea, that sinks for ever and shows where it crosses the light. */
  const sinks = (time: number) => {
    for (const { x, y, z, beat } of snow) {
      const way = (y + time * (0.00006 + 0.00005 * beat)) % 1;
      const px = Math.floor(((x + 0.012 * Math.sin(time * 0.004 + beat * 40)) % 1) * width);
      const py = Math.floor(way * height);
      if (!on(px, py)) continue;
      const i = at(px, py);
      if ((depth[i] as number) < z) continue;
      const light = sea.reaches(((px - view.x) / view.eye) * z, ((view.y - py) / view.eye) * z, z);
      shown[i] = blend(
        shown[i] as number,
        table[SKIES - 1] as number,
        Math.min(0.75, 0.1 + light * 0.9),
      );
    }
  };

  /** How many parts the still picture is painted in, a part each time. */
  const PARTS = 12;
  /** The same for the lake, which has what moves in it. */
  const LAKE_PARTS = 6;
  const shade = (time: number): Shade | undefined => {
    const now = passing(time);
    if (!now) return;
    const by = PASSAGE.z / view.eye;
    return {
      x: (now.x - view.x) * by,
      up: (view.y - now.y) * by,
      z: PASSAGE.z,
      half: (now.long / 2) * by,
    };
  };
  /** The light shown, by which step of the day it is. */
  let shownStep = Number.NaN;
  /** How many of them there are in a day. */
  const DAY = Math.round(24 / STEP);
  /** What is still to be done for a new light. */
  let jobs: (() => void)[] = [];
  /** The tick time is counted from, and how many there are in a day. */
  let start = Number.NaN;
  const DAY_TICKS = 8 * 60 * 60 * 24;
  /** With motion reduced it all stands as at this tick, when the leviathan is in the middle. */
  const HELD = 2500;
  return {
    pixels: { width, height, data },
    draw(now, held = false) {
      const step = Math.floor(hourAt(now) / STEP);
      // Sines of a number as big as the clock's are slow, so time starts with the day the scene is made in.
      if (Number.isNaN(start) || now < start) start = now - (now % DAY_TICKS);
      const time = held ? HELD : now - start;
      const apart = Math.abs(step - shownStep);
      const changed = apart !== 0;
      // A new light is laid a part at a time, at midnight too; behind by more than a
      // step, as when the computer wakes, it catches up at once.
      const next = apart === 1 || apart === DAY - 1;
      const whole = changed && (held || !next || jobs.length > 0);
      if (!changed && (held || now % 2 !== 0)) return false;
      if (changed) {
        shownStep = step;
        const open = () => lerp(0.62, 1.1, light.tide);
        jobs = [
          () => setLight(step * STEP),
          () => sea.letIn(light.lean, light.strong, open()),
          ...Array.from({ length: PARTS }, (_, part) => () => relight(part, PARTS)),
          () => tend(),
        ];
      }
      const frame = Math.floor(now / 2);
      const part = whole ? 0 : frame % PARTS;
      const every = whole ? 1 : PARTS;
      do jobs.shift()?.();
      while (whole && jobs.length > 0);
      if (whole) {
        sea.fill(0, 1, time, shade(time));
      } else {
        // The shafts waver more slowly still.
        sea.fill(frame % (PARTS * 2), PARTS * 2, time, shade(time));
      }
      swells(time);
      compose(time, part, every);
      shining = wakes();
      shown.set(still);
      twinkle(time);
      wells(time);
      swims(time);
      climbs(time, hourAt(now));
      plants(time, 99, sea.pool.z + 0.8);
      mirrors(time, whole ? 0 : frame % LAKE_PARTS, whole ? 1 : LAKE_PARTS);
      walks(time);
      plants(time, sea.pool.z + 0.8, 0);
      visits(time);
      sinks(time);
      return true;
    },
  };
}
