import { pixelArt } from "@matter/ui";
import type { Inks } from "./earthrise-inks.ts";
import { EYE, makeLand } from "./earthrise-land.ts";
import { createGlows, type Layer } from "./earthrise-life.ts";
import type { Light } from "./earthrise-light.ts";
import { raise, rocksOf } from "./earthrise-rocks.ts";
import { EARTH, type Vector } from "./earthrise-sky.ts";
import type { Stage } from "./earthrise-stage.ts";
import { reaches, shaded, viewOf } from "./earthrise-view.ts";
import { noise, smooth } from "./noise.ts";
import { type Kept, keep, type Steps } from "./steps.ts";

const { hash, seeded, threshold } = pixelArt;
type Rgb = pixelArt.Rgb;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;
const between = (a: Rgb, b: Rgb, by: number): Rgb => [
  lerp(a[0], b[0], by),
  lerp(a[1], b[1], by),
  lerp(a[2], b[2], by),
];

/** How finely the ground's light is cut, and how its two lights are mixed. */
const TONES = 40;
const MIXES = 14;
/** The brightest the ground gets. */
const BRIGHTEST = 1.05;
/** How soft the edge of a shadow is, as a slope: the Sun's own width, the ring of light
 * round the Earth, and the Earth. */
const SHARP = 0.022;
const RING = 0.05;
const EARTHLY = 0.06;

/** How much of a light from `toward` the dust throws back to the eye: more evenly over a round
 * hill than chalk does, and far more straight back the way it came. */
function thrown(
  n: readonly [number, number, number],
  toward: Vector,
  eye: readonly [number, number, number],
  bare: boolean,
  far: number,
): number {
  const onto = n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2];
  if (onto <= 0) return 0;
  // Bare rock is no dust: it takes the light as its faces are turned to it.
  if (bare) return 1.12 * onto ** 0.85;
  const off = Math.max(0.03, n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2]);
  const back = eye[0] * toward[0] + eye[1] * toward[1] + eye[2] * toward[2];
  // How near the angle between them is to nothing, near enough for a glow.
  const surge = back > 0.5 ? Math.exp(-Math.sqrt(2 * Math.max(0, 1 - back)) / 0.2) : 0;
  // Far off, the slopes are told apart by their light alone, so it falls away faster there.
  const round = lerp(1.05 * onto, 1.02 * onto ** 1.7, far);
  const even = lerp(0.45, 0.27, far);
  return (round + (even * onto) / (onto + off)) * (0.88 + 0.2 * back + 0.75 * surge);
}

/** The Earth's light on the ground shifts as its clouds turn: the soft patches it lies in, in
 * art pixels, and how much of it comes and goes. That it lies in patches at all is licence. */
const PATCH = { wide: 84, high: 34, cell: 16 } as const;
const SHIFTS = 0.38;
/** In how many ticks all of the ground follows it, and how often the patches are laid anew. */
const SHIFT_TICKS = 64;
const PATCH_TICKS = 8;

/** One place in so many holds a grain of glass or a clean face of rock that may catch the light. */
const GRAINS = 56;
/** In about how many ticks each does so once, and for how many. */
const GRAIN_RESTS = 560;
const GRAIN_GLOWS = 16;

/** How many places are done at a step, where one takes little and where it takes much. */
const MANY = 8_192;
const FEW = 1_024;

/** The Moon's ground as it lies before the eye, the same in every theme. */
function* layGround(stage: Stage) {
  const { width, height } = stage;
  const land = yield* makeLand(stage);
  const level = (land.heights[Math.round(land.aside + stage.middle)] as number) + EYE;
  const rocks = rocksOf(land, stage);
  yield;
  raise(land, stage, rocks);
  yield;
  const { pixels, xs, ys, zs, normals, pale, tints, bare, stones } = yield* viewOf(
    land,
    stage,
    rocks,
  );
  const count = pixels.length;
  const covered = new Uint8Array(width * height);
  for (const pixel of pixels) covered[pixel] = 1;

  const order = Uint32Array.from({ length: count }, (_, i) => i);
  const next = seeded(0xd057);
  for (let i = count - 1; i > 0; i--) {
    if (i % MANY === 0) yield;
    const j = Math.floor(next() * (i + 1));
    const held = order[i] as number;
    order[i] = order[j] as number;
    order[j] = held;
  }

  const sights = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    if (i % MANY === 0) yield;
    const [x, y, z] = [xs[i] as number, ys[i] as number, zs[i] as number];
    const far = Math.hypot(x, y, z);
    sights.set([-x / far, -y / far, z / far], i * 3);
  }
  const eyes = (i: number) =>
    [sights[i * 3] as number, sights[i * 3 + 1] as number, sights[i * 3 + 2] as number] as const;
  const facing = (i: number) =>
    [normals[i * 3] as number, normals[i * 3 + 1] as number, normals[i * 3 + 2] as number] as const;
  const open = (i: number, toward: Vector, wide: number) => {
    const [x, y, z] = [xs[i] as number, ys[i] as number, zs[i] as number];
    return shaded(stones, stage, x, y, z, toward)
      ? 0
      : reaches(land, stage, level, x, y, z, toward, wide);
  };
  yield;
  const steep = zs.map((z) => smooth(3_400, 9_000, z));
  const back = (i: number, toward: Vector) =>
    thrown(facing(i), toward, eyes(i), bare[i] === 1, steep[i] as number);

  yield;
  const blur = zs.map((z) => 0.07 * smooth(600, 3_000, z) * (1 - smooth(4_500, 7_000, z)));

  // The Earth never moves, so neither do its shadows.
  const earthlit = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    if (i % FEW === 0) yield;
    const light = back(i, EARTH);
    if (light > 0) earthlit[i] = light * open(i, EARTH, EARTHLY) * (pale[i] as number);
  }

  // Glass lies thick where something struck not long ago, and thin elsewhere.
  const grains: number[] = [];
  for (let i = 0; i < count; i++) {
    if (i % MANY === 0) yield;
    const pixel = pixels[i] as number;
    const strewn = noise((pixel % width) / 46 + 9, Math.floor(pixel / width) / 21 + 9, 256, 227);
    const many = (0.25 + 1.8 * smooth(0.3, 0.85, strewn)) * (bare[i] === 1 ? 2.4 : 1);
    if (hash(i, 0x61a5) * GRAINS < many) grains.push(i);
  }

  return {
    count,
    pixels,
    covered,
    normals,
    pale,
    tints,
    blur,
    order,
    back,
    open,
    earthlit,
    grains,
    zs,
  };
}
export type Laid = ReturnType<typeof layGround> extends Steps<infer Ground> ? Ground : never;
/** The last ground laid, for as long as a scene holds it: a new theme finds it there. */
let last: { key: string; ground: WeakRef<Kept<Laid>> } | undefined;
export function groundOf(stage: Stage): Kept<Laid> {
  const key = `${stage.width}×${stage.height}${stage.small ? " small" : ""}`;
  const kept = last?.key === key ? last.ground.deref() : undefined;
  if (kept) return kept;
  const ground = keep(() => layGround(stage));
  last = { key, ground: new WeakRef(ground) };
  return ground;
}

/** The ground in a theme's inks, and its light. */
export function createGround({ width, height }: Stage, inks: Inks, ground: Laid) {
  const { count, pixels, normals, pale, tints, blur, order, back, open, earthlit, grains } = ground;
  const { lights } = inks;
  const table = new Uint32Array(MIXES * TONES);
  /** The Sun's light on each place, as it was last worked out. */
  const sunlit = new Float32Array(count);

  const { wide, high, cell } = PATCH;
  const across = Math.ceil(width / cell) + 2;
  const patches = new Float32Array(across * (Math.ceil(height / cell) + 2));
  /** Lays out the patches of the Earth's light at a tick. Two drifts cross in them, so they
   * change shape and never travel. */
  const shift = (tick: number) => {
    const [there, back, down] = [(tick / 210) % 256, (tick / 262) % 256, (tick / 700) % 256];
    for (let k = 0; k < patches.length; k++) {
      const [x, y] = [((k % across) * cell) / wide, (Math.floor(k / across) * cell) / high];
      const one = noise(x + there, y + 7, 256, 229);
      const other = noise(x * 1.3 - back + 256, y * 1.2 + down + 7, 256, 233);
      patches[k] = Math.max(-1, Math.min(1, 1.7 * (one + other - 1)));
    }
  };
  const patchAt = (pixel: number) => {
    const [x, y] = [(pixel % width) / cell, Math.floor(pixel / width) / cell];
    const [fx, fy] = [x % 1, y % 1];
    const k = Math.floor(y) * across + Math.floor(x);
    const upper = (patches[k] as number) * (1 - fx) + (patches[k + 1] as number) * fx;
    const lower =
      (patches[k + across] as number) * (1 - fx) + (patches[k + across + 1] as number) * fx;
    return upper * (1 - fy) + lower * fy;
  };

  /** The ink of a place under the Sun's light as it was last worked out. */
  const ink = (i: number, { earthlight, fill }: Light) => {
    const pixel = pixels[i] as number;
    const direct = sunlit[i] as number;
    const up = normals[i * 3 + 1] as number;
    // By day the shadows show it only if more of it comes and goes.
    const shifts = 1 + (SHIFTS / (0.4 + earthlight)) * patchAt(pixel);
    const cool =
      earthlight * shifts * (earthlit[i] as number) + fill * (pale[i] as number) * (0.5 + 0.5 * up);
    const bright = direct * 0.78 + cool;
    // The brightest places keep their shape.
    const all = bright < 0.55 ? bright : 0.55 + 0.45 * (1 - Math.exp((0.55 - bright) / 0.45));
    const dither = threshold(pixel % width, Math.floor(pixel / width));
    const tone = Math.min(TONES - 1, Math.floor((all / BRIGHTEST) * TONES + dither - 0.5));
    // Each light brings its colour, and the soil a little of its own.
    const share = bright > 0 ? cool / bright + inks.dust.cool - 0.42 * (tints[i] as number) : 1;
    const mix = Math.floor(Math.min(1, Math.max(0, share)) * (MIXES - 1) + dither);
    return table[Math.min(MIXES - 1, mix) * TONES + Math.max(0, tone)] as number;
  };
  const glows = createGlows(grains.length, GRAIN_RESTS, GRAIN_GLOWS);
  const covers = (pixel: number) => ground.covered[pixel] === 1;
  const strongest = (color: Rgb) => inks.ink(color[0] * 4, color[1] * 4, color[2] * 4, 0.5);
  const [sunny, cool] = [strongest(lights.white), strongest(lights.air)];
  return {
    count,
    covers,
    /** Mixes the inks of the hour. */
    light(light: Light) {
      const { sunlight, copper, gold } = light;
      const daylit = between(inks.dust.lit, between(lights.gold, lights.amber, 0.45), gold);
      const red = between(lights.ember, lights.amber, 0.3);
      const warm = between(daylit, red, copper / (copper + sunlight + 1e-3));
      const cool = between(lights.sea, lights.air, inks.dark ? 0.5 : 1);
      for (let mix = 0; mix < MIXES; mix++) {
        const color = between(warm, cool, mix / (MIXES - 1));
        for (let tone = 0; tone < TONES; tone++) {
          const strong = ((tone + 0.5) / TONES) * BRIGHTEST * inks.wide;
          table[mix * TONES + tone] = inks.ink(
            color[0] * strong,
            color[1] * strong,
            color[2] * strong,
            0.5,
          );
        }
      }
    },
    /** Lights the ground's places from `from` up to `to`. */
    paint(words: Uint32Array, light: Light, from: number, to: number) {
      const { sun, sunlight, copper } = light;
      const strong = sunlight + copper;
      const soft = lerp(SHARP, RING, copper / (strong + 1e-3));
      for (let k = from; k < to; k++) {
        const i = order[k] as number;
        let direct = 0;
        if (strong > 0) {
          direct = back(i, sun);
          // Far off a pixel holds more ground than a small shadow covers.
          if (direct > 0)
            direct *= strong * (pale[i] as number) * open(i, sun, soft + (blur[i] as number));
        }
        sunlit[i] = direct;
        words[pixels[i] as number] = ink(i, light);
      }
    },
    /** How strongly the Sun shines on a place. */
    sunOn: (i: number) => sunlit[i] as number,
    shift,
    /** Lets a share of the ground follow the Earth's light as it shifts. */
    follow(words: Uint32Array, light: Light, tick: number) {
      if (tick % PATCH_TICKS === 0) shift(tick);
      // Every so many places down each column, from another start each time: they lie together in
      // memory, and so little changes at once that no order shows.
      const from = (((tick * 27) % SHIFT_TICKS) + SHIFT_TICKS) % SHIFT_TICKS;
      for (let i = from; i < count; i += SHIFT_TICKS) words[pixels[i] as number] = ink(i, light);
    },
    /** Grains in the dust catch the light and lose it. */
    glimmer(layer: Layer, light: Light, tick: number) {
      for (let k = 0; k < grains.length; k++) {
        const glow = glows(k, tick);
        if (glow === 0) continue;
        const i = grains[k] as number;
        const direct = sunlit[i] as number;
        const earthly = light.earthlight * (earthlit[i] as number);
        const pixel = pixels[i] as number;
        if (direct > 0.1) layer.shine(pixel, sunny, glow * 0.95, covers);
        else layer.shine(pixel, cool, glow * Math.min(0.8, 1.6 * earthly), covers);
      }
    },
  };
}
