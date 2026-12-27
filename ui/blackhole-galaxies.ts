import { pixelArt } from "@matter/ui";
import { layered, noise, smooth, sweep } from "./noise.ts";
import type { Steps } from "./steps.ts";

const { hash, seeded } = pixelArt;
const TURN = Math.PI * 2;
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** Light as bright as this is as bright as the sky's inks go. */
const MOST = 1.5;
/** Pixels of a plate to one of the art on a stage 360 high. The hole magnifies what is
 * behind it, so the sky is kept finer than the stage shows it. */
export const DETAIL = 2;

/** A patch of sky: its light, that light's hue (a place in the theme's spectrum), and how
 * much dust or nearer light hides what is behind it, each 0–255. */
export interface Plate {
  width: number;
  height: number;
  light: Uint8Array;
  hue: Uint8Array;
  dust: Uint8Array;
}

/** Light laid down bit by bit, whose hue is the mean of all that fell in one place. */
function exposure(width: number, height: number, wraps: boolean) {
  const light = new Float32Array(width * height);
  const warmth = new Float32Array(width * height);
  const dust = new Uint8Array(width * height);
  const at = (x: number, y: number) => {
    const [px, py] = [Math.floor(x), Math.floor(y)];
    if (wraps)
      return (((py % height) + height) % height) * width + (((px % width) + width) % width);
    return px < 0 || py < 0 || px >= width || py >= height ? -1 : py * width + px;
  };
  const add = (x: number, y: number, more: number, hue: number, dark = 0) => {
    const i = at(x, y);
    if (i < 0) return;
    light[i] = (light[i] as number) + more;
    warmth[i] = (warmth[i] as number) + more * hue;
    if (dark > 0) dust[i] = Math.max(dust[i] as number, Math.round(255 * clamp(dark)));
  };
  const developed = function* (): Steps<Plate> {
    const bright = new Uint8Array(light.length);
    const hue = new Uint8Array(light.length);
    for (let i = 0; i < light.length; i++) {
      if (i % 65536 === 0) yield;
      const own = light[i] as number;
      if (own <= 0) continue;
      bright[i] = Math.min(255, (own / MOST) * 255);
      hue[i] = ((warmth[i] as number) / own) * 255;
    }
    return { width, height, light: bright, hue, dust };
  };
  return { add, developed };
}

/** Hues of starlight: of old stars, young ones, and the gas they are being born in. */
const OLD = 0.64;
const YOUNG = 0.22;
const NEWBORN = 0.95;

type Place = readonly [x: number, y: number];
export type Kind =
  | "grand"
  | "barred"
  | "edge"
  | "wheel"
  | "halo"
  | "pair"
  | "gold"
  | "cluster"
  | "torn";
/** A galaxy set in its place, from the great spiral's heart, in pixels of a stage 360 high. */
export type Showpiece = readonly [kind: Kind, x: number, y: number, r: number];

/** The river of far stars that runs through the garden: how near its middle a place is,
 * 0–1, and which side of it. It climbs one tile's height over one tile's width, so it
 * meets itself where the tile repeats. */
const river = (x: number, y: number, wide: number, high: number) => {
  const bend = 26 * Math.sin((x / wide) * TURN + 1.1) + 12 * Math.sin((x / wide) * TURN * 3);
  const level = (x / wide) * high + y - 0.09 * high + bend;
  const off = level - high * Math.round(level / high);
  const across = (off * wide) / Math.hypot(wide, high);
  return { near: Math.exp(-((across / 62) ** 2)), across };
};

/** The garden of galaxies, near and far, on a tile that repeats. The great spiral stands
 * at 0, 0 before it, and `pieces` are the ones worth a look of their own. */
export function* makeField(upright: boolean, pieces: readonly Showpiece[]): Steps<Plate> {
  const [width, height] = upright ? [1280, 2048] : [2048, 1280];
  const [wide, high] = [width / DETAIL, height / DETAIL];
  const { add, developed } = exposure(width, height, true);
  const next = seeded(0x9a1a);

  const each = function* (
    x: number,
    y: number,
    reach: number,
    flat: number,
    roll: number,
    light: (
      a: number,
      b: number,
      q: number,
    ) => readonly [light: number, hue: number, dust?: number],
  ): Steps<void> {
    const r = reach * DETAIL;
    const span = Math.ceil(r * 1.5);
    const [c, s] = [Math.cos(roll), Math.sin(roll)];
    for (let j = -span; j <= span; j++) {
      if (j % 8 === 0) yield;
      for (let i = -span; i <= span; i++) {
        const [a, b] = [(i * c + j * s) / r, (j * c - i * s) / (r * flat)];
        const q = Math.hypot(a, b);
        if (q > 1.5) continue;
        const [more, hue, dust = 0] = light(a, b, q);
        if (more > 0.004 || dust > 0.02) add(x * DETAIL + i, y * DETAIL + j, more, hue, dust);
      }
    }
  };
  /** Old stars and nothing else: a bright heart in a soft round glow. */
  const elliptical = ([x, y]: Place, r: number, strong: number, hue: number) =>
    each(x, y, r, 0.6 + 0.4 * next(), next() * TURN, (_a, _b, q) => [
      strong * Math.exp(-4.4 * q ** 0.72) * smooth(1.5, 0.8, q),
      hue + 0.1 * smooth(0.1, 0.9, q),
    ]);
  const spiral = (
    [x, y]: Place,
    r: number,
    flat: number,
    strong: number,
    arms: number,
    bar: number,
  ) => {
    const wind = (2 + 1.4 * next()) * (next() < 0.5 ? 1 : -1);
    const young = YOUNG + 0.12 * (next() - 0.5);
    const seed = Math.floor(next() * 60);
    const fine = r > 11;
    return each(x, y, r, flat, next() * TURN, (a, b, q) => {
      const angle = Math.atan2(b, a);
      const wobble = fine ? (sweep(a * 3 + seed, b * 3, 2, seed) - 0.5) * 1.6 : 0;
      const phase = angle - wind * Math.log(Math.max(q, bar > 0 ? 0.36 : 0.06)) + wobble;
      const arm = 0.5 + 0.5 * Math.cos(arms * phase);
      const lane = 0.5 + 0.5 * Math.cos(arms * phase - Math.sign(wind) * 1.5);
      const clumps = r > 4 ? 0.35 + 1.3 * smooth(0.28, 0.75, sweep(a * 6, b * 6, 3, seed)) : 1;
      const core =
        Math.exp(-((q / 0.15) ** 1.1)) + bar * Math.exp(-((a / 0.36) ** 4) - (b / 0.085) ** 2);
      const disc = Math.exp(-1.7 * q) * smooth(1.25, 0.7, q);
      const armed = disc * arm ** 2.4 * clumps * smooth(0.06, 0.3, q);
      const dust = fine ? 0.6 * lane ** 6 * smooth(0.12, 0.3, q) * smooth(1, 0.6, q) : 0;
      const born =
        fine && arm > 0.72 && hash(Math.floor(a * r), Math.floor(b * r) + seed) > 0.9
          ? 0.5 * disc
          : 0;
      const total = (core + 0.2 * disc + 1.35 * armed) * (1 - 0.6 * dust) + born;
      const warm = clamp((core + 0.1 * disc) / total);
      return [strong * total, lerp(lerp(young, OLD, warm), NEWBORN, born / total), dust * 0.7];
    });
  };
  /** One seen from its edge: a blade of light with a lane of dust along it. */
  const edge = ([x, y]: Place, r: number, strong: number) =>
    each(x, y, r, 1, next() * TURN, (a, b) => {
      const warp = 0.03 * Math.sin(a * 5);
      const ragged = r > 11 ? 0.02 * (sweep(a * 14, 3, 3, 23) - 0.5) : 0;
      const off = b - warp;
      const disc = Math.exp(-((a / 0.56) ** 2)) * Math.exp(-Math.abs(off) / 0.055);
      const bulge = Math.exp(-(Math.hypot(a, off * 1.4) / 0.15));
      const lane = Math.exp(-(((off - ragged) / 0.026) ** 2)) * smooth(0.95, 0.5, Math.abs(a));
      const warm = clamp(bulge * 1.8);
      return [
        strong * (1.25 * disc + 1.15 * bulge) * (1 - 0.85 * lane),
        lerp(0.36, 0.7, warm),
        0.7 * lane,
      ];
    });
  /** One that another has fallen through: a wheel of new stars round an old heart. */
  const wheel = ([x, y]: Place, r: number, strong: number) =>
    each(x, y, r, 0.72 + 0.2 * next(), next() * TURN, (a, b, q) => {
      const heart = Math.exp(-((Math.hypot(a - 0.1, b) / 0.15) ** 1.2));
      const spokes =
        0.34 *
        smooth(0.5, 0.75, noise((Math.atan2(b, a) / TURN + 0.5) * 13 + q * 1.4, 0.5, 13, 17));
      const clumps = smooth(0.26, 0.72, sweep(a * 5 + r, b * 5, 3, 17));
      const rim = 1.7 * clumps * Math.exp(-(((q - 0.78 - 0.08 * a) / 0.1) ** 2));
      const inner = spokes * smooth(0.16, 0.3, q) * smooth(0.8, 0.6, q);
      const total = heart + rim + inner + 0.08 * smooth(1, 0.6, q);
      const born = smooth(0.62, 0.8, sweep(a * 11, b * 11 + r, 2, 19));
      return [
        strong * total,
        lerp(lerp(YOUNG, OLD, clamp((heart + 0.3 * inner) / total)), NEWBORN, born * clamp(rim)),
      ];
    });
  /** After Hoag's Object: a golden heart, a gap, and a perfect ring of young blue stars. */
  const halo = ([x, y]: Place, r: number, strong: number) =>
    each(x, y, r, 0.96, 0.4, (a, b, q) => {
      const heart = 1.5 * Math.exp(-((q / 0.2) ** 1.15));
      const wisps = 0.55 + 0.9 * smooth(0.3, 0.7, sweep(a * 5 + b * 3, b * 5 - a * 3, 3, 29));
      const ring = 1.15 * wisps * Math.exp(-(((q - 0.8) / (q < 0.8 ? 0.13 : 0.2)) ** 2));
      return [
        strong * (heart + ring),
        lerp(YOUNG, OLD + 0.04, clamp(heart / (heart + ring + 0.01))),
      ];
    });
  /** Two falling round each other, drawing out tails of stars. */
  const pair = function* ([x, y]: Place, r: number): Steps<void> {
    const roll = next() * TURN;
    const [dx, dy] = [Math.cos(roll) * r * 0.62, Math.sin(roll) * r * 0.62];
    yield* spiral([x - dx, y - dy], r * 0.8, 0.75, 1, 2, 0);
    yield* spiral([x + dx, y + dy], r * 0.62, 0.6, 1.05, 2, 0.4);
    for (const side of [1, -1])
      for (let step = 0; step < r * 90; step++) {
        const f = step / (r * 90);
        const angle = roll + side * (0.3 + f * 2.1) + (side < 0 ? Math.PI : 0);
        const out = r * (0.8 + 1.5 * f);
        const drift = (next() + next() + next() - 1.5) * r * (0.08 + 0.16 * f);
        const born = next() < 0.06;
        add(
          (x + Math.cos(angle) * (out + drift)) * DETAIL,
          (y + Math.sin(angle) * (out + drift) * 0.8) * DETAIL,
          (born ? 0.7 : 0.26) * (1 - f) ** 0.7,
          born ? NEWBORN : 0.26 + 0.1 * next(),
        );
      }
  };
  /** A small one coming apart: a crooked bar of young stars with bright nurseries. */
  const torn = ([x, y]: Place, r: number, strong: number) => {
    const seed = Math.floor(next() * 60);
    return each(x, y, r, 0.62, next() * TURN, (a, b, q) => {
      const cloud =
        smooth(0.38, 0.8, sweep(a * 2.6 + seed, b * 2.6, 4, seed)) * Math.exp(-1.5 * q * q);
      const born = smooth(0.66, 0.78, sweep(a * 6 + seed, b * 6, 2, seed + 7)) * cloud;
      return [strong * (1.1 * cloud + 0.9 * born), lerp(YOUNG, NEWBORN, clamp(born * 1.4))];
    });
  };
  /** A crowd of old ones, heavy enough to bend what lies behind it into arcs of its own. */
  const cluster = function* ([x, y]: Place, r: number): Steps<void> {
    yield* elliptical([x, y], r * 0.62, 1.6, OLD);
    yield* elliptical([x + r * 0.36, y + r * 0.2], r * 0.36, 1.3, OLD + 0.04);
    for (let n = 0; n < 34; n++) {
      const [angle, out] = [next() * TURN, r * (0.2 + 1.5 * next() ** 1.4)];
      const size = r * (0.06 + 0.13 * next() ** 2);
      yield* elliptical(
        [x + Math.cos(angle) * out, y + Math.sin(angle) * out * 0.75],
        size,
        1 + 0.5 * next(),
        OLD + 0.1 * next(),
      );
    }
    for (let arc = 0; arc < 6; arc++) {
      const [from, long, out] = [next() * TURN, 0.3 + 0.7 * next(), r * (0.62 + 0.42 * next())];
      const steps = long * out * DETAIL * 1.6;
      for (let step = 0; step <= steps; step++) {
        const angle = from + (step / steps) * long;
        const strong = Math.sin((step / steps) * Math.PI) * (0.4 + 0.6 * hash(step >> 3, arc));
        for (let thick = -1; thick <= 1; thick++) {
          const off = out * DETAIL + thick;
          add(
            x * DETAIL + Math.cos(angle) * off,
            y * DETAIL + Math.sin(angle) * off * 0.88,
            strong * (thick ? 0.35 : 0.8),
            0.24,
          );
        }
      }
    }
  };

  // They stand along the threads of a web, with emptier rooms between, and crowd the river.
  const crowd = (x: number, y: number) => {
    const thread = 1 - Math.abs(2 * noise(x / 64, y / 64, wide / 64, 71) - 1);
    return 0.08 + 0.5 * smooth(0.55, 0.95, thread) + 0.42 * river(x, y, wide, high).near;
  };
  const somewhere = (): Place => {
    for (;;) {
      const [x, y] = [next() * wide, next() * high];
      if (next() < crowd(x, y)) return [x, y];
    }
  };
  // The farthest: specks, the reddest of all, for their light has been stretched the longest.
  for (let n = 0; n < 5200; n++) {
    if (n % 64 === 0) yield;
    const [x, y] = somewhere();
    const strong = 0.2 + 0.7 * next() ** 3;
    const hue = next() < 0.5 ? 0.6 + 0.3 * next() : 0.2 + 0.25 * next();
    const size = next() < 0.2 ? 2 : 1;
    for (let j = 0; j <= size; j++)
      for (let i = 0; i <= size; i++) add(x * DETAIL + i, y * DETAIL + j, strong, hue);
  }
  for (let n = 0; n < 820; n++) {
    const place = somewhere();
    const r = 1.6 + 3 * next() ** 2;
    const strong = 0.6 + 0.5 * next();
    if (next() < 0.45) yield* elliptical(place, r, strong * 1.25, 0.56 + 0.26 * next());
    else yield* spiral(place, r * 1.35, 0.3 + 0.7 * next(), strong, 2, 0);
  }
  for (let n = 0; n < 150; n++) {
    const place = somewhere();
    const r = 5 + 7 * next() ** 1.5;
    const kind = next();
    if (kind < 0.5)
      yield* spiral(
        place,
        r,
        0.35 + 0.63 * next(),
        1.05,
        next() < 0.75 ? 2 : 3,
        next() < 0.35 ? 0.8 : 0,
      );
    else if (kind < 0.65) yield* edge(place, r * 1.3, 1.2);
    else if (kind < 0.8) yield* elliptical(place, r, 1.4, OLD + 0.06 * next());
    else if (kind < 0.9) yield* torn(place, r, 1.1);
    else yield* wheel(place, r * 0.9, 1);
  }
  const draw: Record<Kind, (place: Place, r: number) => Steps<void>> = {
    grand: (place, r) => spiral(place, r, 0.62 + 0.3 * next(), 1.1, 2, 0),
    barred: (place, r) => spiral(place, r, 0.86, 1.1, 2, 0.9),
    edge: (place, r) => edge(place, r, 1.25),
    wheel: (place, r) => wheel(place, r, 1.05),
    halo: (place, r) => halo(place, r, 1.1),
    pair,
    gold: (place, r) => elliptical(place, r, 1.7, OLD),
    cluster,
    torn: (place, r) => torn(place, r, 1.2),
  };
  for (const [kind, x, y, r] of pieces) yield* draw[kind]([x, y], r);
  return yield* developed();
}

/** Thin starlight between the galaxies, worked out coarsely and drawn smooth, at a quarter
 * of a plate's size: how bright it is, its hue, and the dust before it, each 0–255. */
export function* makeMist(upright: boolean): Steps<Plate> {
  const [width, height] = upright ? [320, 512] : [512, 320];
  const cell = 4;
  const [w, h] = [width / cell, height / cell];
  const share = 4 / DETAIL;
  const coarse = function* (own: (x: number, y: number) => number): Steps<Uint8Array> {
    const values = new Float32Array(w * h);
    for (let i = 0; i < values.length; i++) {
      if (i % w === 0) yield;
      values[i] = 255 * clamp(own((i % w) + 0.5, Math.floor(i / w) + 0.5));
    }
    const all = new Uint8Array(width * height);
    for (let i = 0; i < all.length; i++) {
      if (i % (width * 8) === 0) yield;
      const [x, y] = [(i % width) / cell, Math.floor(i / width) / cell];
      const [x0, y0] = [Math.floor(x), Math.floor(y)];
      const [x1, y1] = [(x0 + 1) % w, (y0 + 1) % h];
      const top = lerp(values[y0 * w + x0] as number, values[y0 * w + x1] as number, x - x0);
      const bottom = lerp(values[y1 * w + x0] as number, values[y1 * w + x1] as number, x - x0);
      all[i] = lerp(top, bottom, y - y0);
    }
    return all;
  };
  // Noise repeats across but not down, so it is taken round a cylinder's height and back.
  const cloud = (x: number, y: number, fine: number, octaves: number, seed: number) => {
    const by = smooth(h * 0.8, h, y);
    const here = layered((x / w) * fine, (y / w) * fine, fine, octaves, seed);
    return by > 0
      ? lerp(here, layered((x / w) * fine, ((y - h) / w) * fine, fine, octaves, seed), by)
      : here;
  };
  const stream = (x: number, y: number) =>
    river(x * cell * share, y * cell * share, width * share, height * share);
  return {
    width,
    height,
    light: yield* coarse((x, y) => {
      const billows = cloud(x, y, 12, 4, 101);
      return (
        stream(x, y).near * (0.35 + 1.1 * smooth(0.3, 0.75, billows)) +
        0.35 * smooth(0.5, 0.8, billows)
      );
    }),
    hue: yield* coarse((x, y) => smooth(0.25, 0.75, cloud(x, y, 6, 3, 141))),
    dust: yield* coarse((x, y) => {
      const { near, across } = stream(x, y);
      const rift = Math.exp(-(((across - 60 * (cloud(x, y, 10, 4, 131) - 0.5)) / 15) ** 2));
      return near * clamp(rift * smooth(0.3, 0.62, cloud(x, y, 22, 4, 151)) * 1.3);
    }),
  };
}

/** How tightly the great spiral's arms wind: a pitch of about 20 degrees. */
const SWIRL = 2.7;

/** Dust along the inner edge of an arm, `ridge` arm's widths past its crest: no line but a
 * drift of clouds, that swells, thins and breaks off, and throws feathers out across the arm. */
function laneAt(turned: number, q: number, ridge: number, bend: number, grain: number): number {
  const seen = smooth(0.05, 0.14, q) * smooth(0.98, 0.5, q) * smooth(-2.9, -2, ridge);
  if (seen === 0 || ridge > 1.7) return 0;
  const deep = Math.log(q + 0.05);
  const swirl = turned / TURN + (SWIRL / TURN) * Math.log(q + 0.03);
  // How the drift fares along the arm: how wide it is here, and whether it is here at all.
  const fares = layered(swirl * 2 + 5, deep * 3.4, 2, 3, 61);
  const clumps = layered(swirl * 14 + bend, deep * 12, 14, 4, 67);
  const swell = 0.16 + 0.95 * smooth(0.34, 0.72, fares);
  const off = ridge + 0.8 + 1.9 * (clumps - 0.5) + 0.7 * (fares - 0.5);
  // Close against the bright arm, and fraying away on the side toward the heart.
  const drift = Math.exp(-((off / (off > 0 ? 0.6 * swell : swell)) ** 2));
  const body = drift * smooth(0.42, 0.56, 0.6 * clumps + 0.4 * grain) * smooth(0.3, 0.46, fares);
  // Feathers leave it more steeply than the arm winds, each its own length and strength.
  const lean = turned / TURN + (1.1 / TURN) * Math.log(q + 0.03);
  const plume = layered(lean * 26 + bend * 0.8, deep * 2.6 + 17, 26, 4, 71);
  const reach = smooth(-1.1, -0.6, ridge) * smooth(0.95 + 3 * (plume - 0.4), 0.1, ridge);
  const feather = smooth(0.52, 0.6, plume) * reach * smooth(0.26, 0.42, grain);
  // A wide drift is thin in places, and starlight shows through.
  const wisps = 1 - 0.62 * smooth(0.3, 0.9, swell) * smooth(0.54, 0.4, plume);
  return seen * Math.max(body * wisps, 0.85 * feather);
}

/** The great spiral seen flat on, `radius` pixels of the plate across its disc, after the
 * Whirlpool: two grand arms with dust along their inner edges and spurs across them, knots
 * of new stars, and an old warm heart. */
export function* makeSpiral(radius: number): Steps<Plate> {
  const size = Math.ceil(radius * 1.3) * 2;
  const { add, developed } = exposure(size, size, false);
  const middle = size / 2;
  const bendAt = (a: number, b: number) => (sweep(a * 2.6, b * 2.6, 3, 81) - 0.5) * 1.9;
  /** How far a place is past the ridge of the nearer arm, in radians of the arms' turn. */
  const past = (turned: number, q: number) => {
    const phase = 2 * (turned + SWIRL * Math.log(q + 0.03)) + 0.6;
    return phase - TURN * Math.round(phase / TURN);
  };
  for (let y = 0; y < size; y++) {
    yield;
    for (let x = 0; x < size; x++) {
      const [a, b] = [(x - middle) / radius, (y - middle) / radius];
      const q = Math.hypot(a, b);
      if (q > 1.28) continue;
      const turned = Math.atan2(b, a);
      const bend = bendAt(a, b);
      const ridge = past(turned, q) + bend;
      // Everything in the disc is drawn out along the way it turns: gas, and the spurs of
      // dust that branch off the lanes and cross the arms.
      const swirl = turned / TURN + (SWIRL / TURN) * Math.log(q + 0.03);
      const deep = Math.log(q + 0.05);
      const spun = layered(swirl * 14 + bend * 0.6, deep * 1.8 + bend + 9, 14, 4, 87);
      const threads = layered(swirl * 26 + bend * 2, deep * 7 + 30, 26, 4, 93);
      const grain = sweep(a * 15 + bend, b * 15, 4, 83);
      const wide = 0.62 + 0.5 * q;
      // Sharp along its inner edge, where the gas piles up, and thinning away behind.
      const arm =
        ridge < 0
          ? Math.exp(-((ridge / (0.6 * wide)) ** 2))
          : Math.exp(-((ridge / (1.35 * wide)) ** 1.5));
      // Fainter arms between the two, in pieces.
      const lesser =
        Math.exp(-((Math.sin(ridge * 1.5 + 1.2 + spun * 3) / 0.5) ** 2)) * smooth(0.42, 0.62, spun);
      const fade = smooth(1.2, 0.72, q);
      const start = smooth(0.07, 0.2, q);
      const inner = smooth(0.02, 0.07, q);
      const heart =
        1.05 * Math.exp(-((q / 0.024) ** 1.1)) +
        0.84 * Math.exp(-((q / 0.09) ** 1.05)) * (0.5 + 0.95 * smooth(0.25, 0.75, spun));
      const disc = Math.exp(-2.4 * q) * smooth(1.28, 0.7, q) * (0.62 + 0.7 * spun);
      const clouds = 0.12 + 1.35 * smooth(0.36, 0.7, 0.62 * grain + 0.38 * spun);
      const young = 1.05 * arm * fade * start * clouds * Math.exp(-0.5 * q);
      const flecks =
        (0.42 * lesser + 0.3 * smooth(0.5, 0.74, grain)) * start * fade * Math.exp(-0.7 * q);
      const strand = 1 - smooth(0, 0.015 + 0.09 * smooth(0.4, 0.7, spun), Math.abs(threads - 0.5));
      const spur = strand * inner * smooth(1.05, 0.7, q) * smooth(0.36, 0.6, spun);
      const dust = clamp(laneAt(turned, q, ridge / wide, bend, grain) + 0.55 * spur);
      const old = heart + 0.46 * disc;
      const total = (old + young + flecks) * (1 - 0.88 * dust);
      // Palest at the very middle, then gold, and by way of cream to the blue of the arms.
      const aged = lerp(0.54, 0.74, smooth(0.01, 0.1, q)) - 0.42 * smooth(0.13, 0.44, q);
      const warm = clamp((heart + 0.46 * disc) / (old + young + flecks + 0.001));
      const cover = clamp(Math.max(total * 1.4, dust * 0.85) * smooth(1.26, 0.9, q));
      add(
        x,
        y,
        total,
        lerp(lerp(YOUNG, aged, warm), 0.8, dust * 0.4 * smooth(0.36, 0.1, q)),
        cover,
      );
    }
  }
  const next = seeded(0x51c3);
  const blob = (x: number, y: number, r: number, strong: number, hue: number) => {
    for (let j = -Math.ceil(r); j <= r; j++)
      for (let i = -Math.ceil(r); i <= r; i++) {
        const near = 1 - Math.hypot(i, j) / (r + 0.5);
        if (near > 0) add(x + i, y + j, strong * near, hue);
      }
  };
  // Nurseries bead the arms, rose where the stars are newest and blue where they have cleared.
  for (let n = 0; n < 26000; n++) {
    if (n % 512 === 0) yield;
    const [a, b] = [next() * 2.2 - 1.1, next() * 2.2 - 1.1];
    const q = Math.hypot(a, b);
    if (q < 0.17 || q > 1.1) continue;
    const ridge = past(Math.atan2(b, a), q) + bendAt(a, b);
    const newborn = next() < 0.42;
    const strung = Math.exp(-(((ridge + (newborn ? 0.12 : -0.3)) / (newborn ? 0.3 : 0.6)) ** 2));
    if (next() > (0.05 + strung) * smooth(0.4, 0.62, sweep(a * 7, b * 7, 2, 89))) continue;
    const r = (0.6 + 2.6 * next() ** 6) * (radius / 260) * (newborn ? 1.3 : 1);
    blob(middle + a * radius, middle + b * radius, r, 0.4 + 0.7 * next(), newborn ? NEWBORN : 0.16);
  }
  return yield* developed();
}

/** The small companion the great spiral's arm reaches for: old, gold and ragged with dust. */
export function* makeCompanion(radius: number): Steps<Plate> {
  const size = Math.ceil(radius * 1.5) * 2;
  const { add, developed } = exposure(size, size, false);
  for (let y = 0; y < size; y++) {
    if (y % 8 === 0) yield;
    for (let x = 0; x < size; x++) {
      const [a, b] = [(x - size / 2) / radius, (y - size / 2) / radius];
      const q = Math.hypot(a, b * 1.15);
      const threads = Math.abs(sweep(a * 4 + 9, b * 4 + a * 2, 4, 91) - 0.5);
      const dust =
        0.6 *
        smooth(0.07, 0, threads) *
        smooth(-0.3, 0.4, a + b * 0.5) *
        smooth(0.1, 0.26, q) *
        smooth(1.1, 0.4, q);
      const light = 1.5 * Math.exp(-3.1 * q ** 0.8) * (1 - dust) * smooth(1.5, 0.9, q);
      add(
        x,
        y,
        light,
        lerp(0.56, 0.74, smooth(0, 0.35, q)),
        clamp(Math.max(light * 1.5, dust * 0.6) * smooth(1.4, 0.6, q)),
      );
    }
  }
  return yield* developed();
}
