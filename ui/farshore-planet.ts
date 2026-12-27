import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import {
  cloudMap,
  MAP,
  MOONS,
  mistAt,
  monthOf,
  moonAt,
  ringProfile,
  roundAt,
  SPOKES,
  streakMap,
  TURN,
  VIEW,
} from "./farshore-model.ts";
import { smooth, sweep } from "./noise.ts";
import { quietLight } from "./quiet.ts";
import { spectrum } from "./spectrum.ts";

const { hash, mix, pack, seeded, threshold, tinter } = pixelArt;
type Pixels = pixelArt.Pixels;
type Vector = readonly [number, number, number];

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** One ramp of hues runs through the whole picture, clouds, rings and moons
 * alike: violet, blue, cyan, cream, gold, orange, red. Neighbours are always
 * close, and cool meets warm only through cream, so no dither goes muddy. */
const TONES = 33;
/** How brightly a hue is lit, night to full sun. */
const LEVELS = 20;

/** Every hue at every light, as packed pixels, `TONES` rows of `LEVELS`. */
function inks(palette: ThemePalette, small: boolean): Uint32Array {
  const { bright_foreground } = palette;
  const dark = palette.mode === "dark";
  const hues = spectrum(palette);
  const violet = hues(0);
  const tint = tinter(palette);
  const words = new Uint32Array(TONES * LEVELS);
  for (let tone = 0; tone < TONES; tone++) {
    const hue = hues(tone / (TONES - 1));
    const lit = (light: number) => {
      // Shadows lean violet and the brightest light pales, so a hue stays clear at both ends.
      const shaded = mix(hue, violet, clamp(0.3 + light * 1.3));
      const color = dark ? mix(bright_foreground, shaded, 0.45 * smooth(0.72, 1, light)) : shaded;
      const share = dark ? 0.04 + 0.88 * light ** 1.2 : 0.1 + 0.8 * light;
      return [color, share] as const;
    };
    // Windows lie over the planet, so each hue gives up light for their words to
    // read: cream the most, reds and blues little. A phone's glass has no blur
    // and needs it all; half does where the glass blurs what is behind it.
    const reads = quietLight(palette, [lit(1)]);
    const quiet = small ? reads : (1 + reads) / 2;
    for (let level = 0; level < LEVELS; level++) {
      const [color, share] = lit(level / (LEVELS - 1));
      words[tone * LEVELS + level] = pack(tint(color, share * quiet));
    }
  }
  return words;
}

/** The place in the inks of a hue and a light, each dithered on its own. */
const ink = (tone: number, light: number, toneDither: number, lightDither: number) => {
  const t = Math.floor(tone * (TONES - 1) + toneDither);
  const l = Math.floor(light * (LEVELS - 1) + lightDither);
  return (
    (t < 0 ? 0 : t >= TONES ? TONES - 1 : t) * LEVELS + (l < 0 ? 0 : l >= LEVELS ? LEVELS - 1 : l)
  );
};

/** A pixel between two. */
const halfway = (one: number, other: number) => {
  const channel = (shift: number) =>
    Math.round(((one >>> shift) & 255) * 0.42 + ((other >>> shift) & 255) * 0.58) << shift;
  return ((one & 0xff000000) | channel(16) | channel(8) | channel(0)) >>> 0;
};

const { axis, flat } = VIEW;
/** Two directions in the ring plane, square to each other and to the axis. */
const [EAST, NORTHWARD] = (() => {
  const length = Math.hypot(axis[2], axis[0]);
  const east: Vector = [axis[2] / length, 0, -axis[0] / length];
  const other: Vector = [
    axis[1] * east[2] - axis[2] * east[1],
    axis[2] * east[0] - axis[0] * east[2],
    axis[0] * east[1] - axis[1] * east[0],
  ];
  return [east, other] as const;
})();

/** Space squeezed so the flattened planet is a ball of radius 1. */
const STRETCH = 1 / flat - 1;
const rounded = (p: Vector): Vector => {
  const up = dot(p, axis) * STRETCH;
  return [p[0] + up * axis[0], p[1] + up * axis[1], p[2] + up * axis[2]];
};

const VIEW_ROUNDED = rounded([0, 0, 1]);

/** How much of the light from `sun`, squeezed the same way, reaches a point of the ring plane past the planet, 0–1. */
function sunPast(p: Vector, sun: Vector): number {
  const q = rounded(p);
  const along = dot(q, sun);
  if (along >= 0) return 1;
  const miss = dot(q, q) - (along * along) / dot(sun, sun);
  return smooth(0.97, 1.05, miss);
}

/** Where the planet stands on a stage, and its radius, as shares of its sides. */
export type Place = { readonly [side in "size" | "narrow" | "x" | "y"]: number };

/** What each pixel of the planet and rings keeps, whatever the theme and time. */
interface Geometry {
  width: number;
  height: number;
  cx: number;
  cy: number;
  radius: number;
  planet: {
    pixels: Int32Array;
    rows: Int32Array;
    columns: Int32Array;
    light: Float32Array;
    /** How far the hue leans cool, in the rings' shadow, or warm, at dusk. */
    cool: Float32Array;
    /** How low the sun stands, so how much the clouds' relief shows. */
    low: Float32Array;
  };
  rings: {
    pixels: Int32Array;
    rows: Int32Array;
    columns: Int32Array;
    light: Float32Array;
    tone: Float32Array;
    /** How much of the spokes shows: in the B ring only. */
    spokes: Float32Array;
  };
  /** The air past the planet's limb: a pixel, and its light. */
  air: { pixel: number; light: number }[];
  /** The mist of the outer ring over the sky: a pixel, and how thick it is. */
  mist: { pixel: number; thick: number }[];
  /** Night pixels lightning may light. */
  night: Int32Array;
  /** Where something hides what is behind it: 1 a ring, 2 the planet. */
  cover: Uint8Array;
  /** How much of the sun's light falls on the planet or a ring at each pixel, 0–255. */
  daylight: Uint8Array;
}

/** How much light the moon it is seen from throws back into the shadows on it and its rings. */
const FILL = 0.26;

/** Rows measured between one pause of `measure` and the next. */
const ROWS = 6;

/** Measures a stage lit from `sun`, pausing every few rows, so a scene already
 * showing can have its next light made ready a little each tick. */
function* measure(
  width: number,
  height: number,
  place: Place,
  sun: Vector,
): Generator<void, Geometry> {
  const radius = Math.min(height * place.size, width * place.narrow);
  const cx = Math.round(width * (width > height ? place.x : 0.5));
  const cy = Math.round(height * place.y);
  // The rings are always lit on the side that shows, though the sun may stand under them.
  const over = dot(sun, axis);
  const raise = Math.max(0, 0.14 - over) * 1.05;
  const [sx0, sy0, sz0] = sun;
  const raised: Vector = [sx0 + raise * axis[0], sy0 + raise * axis[1], sz0 + raise * axis[2]];
  const long = Math.hypot(...raised);
  const ringSun: Vector = raise > 0 ? [raised[0] / long, raised[1] / long, raised[2] / long] : sun;
  // A crescent is seen by an eye used to its light, so it is drawn no dimmer than a full face.
  const exposure = 1 + 0.95 * smooth(0.3, -0.75, sun[2]);
  const rings = ringProfile(ringSun);
  const dim = 0.09 + FILL;
  const sunRounded = rounded(ringSun);
  const planet = { pixels: [], rows: [], columns: [], light: [], cool: [], low: [] } as {
    [key: string]: number[];
  };
  const ring = { pixels: [], rows: [], columns: [], light: [], tone: [], spokes: [] } as {
    [key: string]: number[];
  };
  const air: Geometry["air"] = [];
  const mist: Geometry["mist"] = [];
  const night: number[] = [];
  const cover = new Uint8Array(width * height);
  const daylight = new Uint8Array(width * height);

  const a = dot(VIEW_ROUNDED, VIEW_ROUNDED);
  for (let y = 0; y < height; y++) {
    if (y % ROWS === 0) yield;
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x;
      const px = (x + 0.5 - cx) / radius;
      const py = -(y + 0.5 - cy) / radius;
      const pz = -(px * axis[0] + py * axis[1]) / axis[2];
      const reached = Math.hypot(px, py, pz);
      const thick = mistAt(reached);
      if (thick > 0.02) mist.push({ pixel, thick });
      if (Math.hypot(px, py) > rings.outer + 0.05) continue;
      const q0 = rounded([px, py, 0]);
      const b = dot(q0, VIEW_ROUNDED);
      const nearest = dot(q0, q0) - (b * b) / a;
      const front = nearest < 1 ? (-b + Math.sqrt(Math.max(0, (1 - nearest) * a))) / a : -Infinity;

      // The rings here: averaged over the pixel, as ringlets are finer than it.
      let [opacity, light, tone] = [0, 0, 0];
      const ringed = reached > 1.05 && reached < rings.outer + 0.08;
      for (let sy = 0; ringed && sy < 5; sy++)
        for (let sx = 0; sx < 3; sx++) {
          const rx = px + (sx - 1) / 3 / radius;
          const ry = py + (sy - 2) / 5 / radius;
          const r = Math.hypot(rx, ry, (rx * axis[0] + ry * axis[1]) / axis[2]);
          const at = rings.at(r);
          if (at < 0) continue;
          const seen = rings.opacity[at] as number;
          opacity += seen / 15;
          light += ((rings.light[at] as number) * seen) / 15;
          tone += ((rings.tone[at] as number) * seen) / 15;
        }
      // Over the sky a thin ring is a dim one; over the planet it only veils the clouds.
      const veil = pz > front ? opacity : 0;
      // The darker the clouds behind it, the thinner a ring that still outshines them.
      const point: Vector = [px, py, front];
      const normal = rounded(rounded(point));
      const noon = front === -Infinity ? 0 : dot(normal, sun) / Math.hypot(...normal);
      const bare = front === -Infinity ? 0 : smooth(-0.05, 0.5, noon);
      if (veil > 0.1 + 0.1 * threshold(x + 1, y + 2) + 0.42 * bare) {
        const p: Vector = [px, py, pz];
        const r = reached;
        const angle = Math.atan2(dot(p, NORTHWARD), dot(p, EAST));
        // Ice throws more light back toward the sun than on past it.
        const toward = dot(p, ringSun) / r;
        const thin = Math.min(1, opacity * 1.15) ** (0.7 * (1 - bare));
        const past = sunPast(p, sunRounded);
        const lit = (light / opacity) * thin * (0.96 + 0.14 * toward) * (dim + (1 - dim) * past);
        // Light that grazed the planet's air reddens the shadow's edge.
        const dusk = 0.34 * 4 * past * (1 - past);
        daylight[pixel] = Math.max(2, Math.round(255 * past * Math.min(1, opacity * 1.3)));
        ring.pixels?.push(pixel);
        ring.rows?.push(Math.max(0, rings.streak(r)) * MAP.columns);
        ring.columns?.push(Math.floor(((angle / Math.PI + 1) / 2) * MAP.columns) % MAP.columns);
        ring.light?.push(lit);
        ring.tone?.push(tone / opacity + dusk);
        ring.spokes?.push(smooth(1.56, 1.66, r) * (1 - smooth(1.86, 1.94, r)));
        cover[pixel] = 1;
        continue;
      }
      if (front === -Infinity) {
        // The air is lit a little past the edge of the day.
        const edge = Math.sqrt(nearest);
        const thin = 1 - ((edge - 1) * radius) / 2.6;
        const day = (px * sun[0] + py * sun[1]) / Math.hypot(px, py);
        // Round the night it is a hair's breadth of light bent past the planet.
        const bent = edge - 1 < 1.1 / radius ? 0.24 : 0;
        const glow = Math.max(bent, thin * smooth(-0.35, 0.8, day) * 0.66);
        if (glow > 0.08) {
          air.push({ pixel, light: glow });
          daylight[pixel] = 1;
        }
        continue;
      }
      const q = rounded(point);
      const facing = normal[2] / Math.hypot(...normal);
      const day = noon;
      const up = dot(point, axis);
      // Back along the sunlight to the ring plane: what the rings there let through.
      let through = 1;
      if (up < 0) {
        const t = -up / dot(ringSun, axis);
        const r = Math.hypot(px + t * ringSun[0], py + t * ringSun[1], front + t * ringSun[2]);
        const at = rings.at(r);
        if (at >= 0) through = rings.through[at] as number;
      }
      const shadow = 1 - through;
      const sunlight = Math.max(0, day + 0.03) ** 0.7 * (1 - 0.48 * shadow);
      // The night is lit by the rings' own light, where they stand over the horizon.
      const ringshine = 0.27 * (0.45 + 0.55 * smooth(-0.1, 0.4, up)) * facing ** 0.7;
      const latitude = Math.asin(Math.max(-1, Math.min(1, dot(q, axis))));
      const longitude = Math.atan2(dot(q, NORTHWARD), dot(q, EAST));
      daylight[pixel] = Math.max(
        2,
        Math.round(255 * smooth(-0.06, 0.26, day) * (1 - 0.8 * shadow)),
      );
      planet.pixels?.push(pixel);
      planet.rows?.push(
        Math.min(MAP.rows - 1, Math.floor((0.5 - latitude / Math.PI) * MAP.rows)) * MAP.columns,
      );
      planet.columns?.push(Math.floor(((longitude / Math.PI + 1) / 2) * MAP.columns) % MAP.columns);
      const clear =
        sunlight * exposure * (0.5 + 0.5 * facing ** 0.5) +
        ringshine * (1 - 0.7 * smooth(0, 0.3, day)) +
        FILL * 0.7 * facing ** 0.5 * (1 - smooth(-0.1, 0.3, day));
      planet.light?.push(clear * (1 - veil * 0.45));
      const dusk = 0.07 * Math.exp(-(((day - 0.05) / 0.12) ** 2));
      planet.cool?.push(shadow * 0.42 * smooth(0, 0.2, day) - veil * 0.2 - dusk);
      planet.low?.push(day <= 0 ? 0.12 : 0.35 + 0.65 * (1 - day));
      if (day < -0.08 && facing > 0.25) night.push(pixel);
      cover[pixel] = 2;
    }
  }
  const ints = (values: number[] = []) => Int32Array.from(values);
  const floats = (values: number[] = []) => Float32Array.from(values);
  return {
    width,
    height,
    cx,
    cy,
    radius,
    planet: {
      pixels: ints(planet.pixels),
      rows: ints(planet.rows),
      columns: ints(planet.columns),
      light: floats(planet.light),
      cool: floats(planet.cool),
      low: floats(planet.low),
    },
    rings: {
      pixels: ints(ring.pixels),
      rows: ints(ring.rows),
      columns: ints(ring.columns),
      light: floats(ring.light),
      tone: floats(ring.tone),
      spokes: floats(ring.spokes),
    },
    air,
    mist,
    night: ints(night),
    cover,
    daylight,
  };
}

/** A moon somewhere on its way round the planet. */
interface Pose {
  /** How far round it is, in radians. */
  round: number;
  /** Where that is, and its own radius, in planet radii. */
  at: Vector;
  size: number;
  /** `sun`, squeezed as `rounded` does. */
  sunRounded: Vector;
}

/** A pixel of a moon from its centre, with its place in the inks; `glow` is one of
 * lava in its night, by where it is in its pulse. */
interface Spot {
  x: number;
  y: number;
  ink: number;
  glow?: number;
}

/** A moon as it stands in the sunlight. As every large moon does, it keeps one face
 * to its planet, so it turns as it goes round. The planet lights its night, and where
 * the planet stands before the sun only the red light bent through its air is left. */
function moonSprite(moon: (typeof MOONS)[number], radius: number, sun: Vector, pose: Pose): Spot[] {
  const reach = Math.ceil(radius + 4);
  const next = seeded(moon.seed);
  const place = (within: number) => {
    const angle = next() * Math.PI * 2;
    const out = Math.sqrt(next()) * within;
    return { x: Math.cos(angle) * out, y: Math.sin(angle) * out };
  };
  const onGlobe = <T extends { x: number; y: number }>(mark: T, index: number) => ({
    ...mark,
    // Every other one is on the far side.
    z: Math.sqrt(1 - mark.x ** 2 - mark.y ** 2) * (index % 2 ? -1 : 1),
  });
  const craters = Array.from({ length: (moon.craters ?? 0) * 2 }, (_, index) =>
    // The first is the great one, as Mimas has.
    onGlobe(
      index === 0
        ? { x: -0.3, y: 0.16, size: 0.36 }
        : { ...place(0.88), size: 0.09 + 0.17 * next() ** 2 },
      index,
    ),
  );
  const lakes = Array.from({ length: (moon.lava ?? 0) * 2 }, (_, index) =>
    onGlobe({ ...place(0.8), size: 0.1 + 0.08 * next() }, index),
  );
  // The moon's own directions: the way it travels, its north, and out from the planet.
  const [cos, sin] = [Math.cos(pose.round), Math.sin(pose.round)];
  const ownWay = (v: Vector): Vector => {
    const [east, north] = [dot(v, EAST), dot(v, NORTHWARD)];
    return [north * cos - east * sin, dot(v, axis), east * cos + north * sin];
  };
  const ownSun = ownWay(sun);
  const far = Math.hypot(...pose.at);
  // How much of the planet's day faces this moon, so how brightly it lights its night.
  const planetFull = (1 + dot(pose.at, sun) / far) / 2;
  const sprite: Spot[] = [];
  for (let y = -reach; y <= reach; y++)
    for (let x = -reach; x <= reach; x++) {
      const [nx, ny] = [x / radius, -y / radius];
      const out = Math.hypot(nx, ny);
      const across = nx * sun[0] + ny * sun[1];
      if (out > 1) {
        if (!moon.smog) continue;
        // Two skins of haze, a dark gap between them, thinning round to the night.
        const above = (out - 1) * radius;
        const skin = above < 1.1 ? 0.62 : above > 1.9 && above < 3 ? 0.3 : 0;
        const light = skin * smooth(-0.75, 0.6, across / out);
        if (light > 0.06 + threshold(x, y) * 0.08)
          sprite.push({ x, y, ink: ink(0.17, light, 0.5, threshold(x, y)) });
        continue;
      }
      const nz = Math.sqrt(1 - out * out);
      let day = across + nz * sun[2];
      let tone = moon.tone;
      let bright = moon.bright;
      const [bx, by, bz] = ownWay([nx, ny, nz]);
      // Its ground, spread over the ball so it foreshortens at the limb.
      const round = Math.atan2(bx, bz);
      const [gx, gy] = [round * 1.5 + moon.seed, Math.asin(by) * 1.5];
      // Where the ground meets itself, on the planet's side, one end fades into the other.
      const seam = smooth(Math.PI - 0.8, Math.PI, round);
      const spread = (scale: number, octaves: number, seed: number) => {
        const here = sweep(gx * scale, gy * scale, octaves, seed) - 0.5;
        if (seam === 0) return here;
        const there = sweep((gx - Math.PI * 3) * scale, gy * scale, octaves, seed) - 0.5;
        return here + (there - here) * seam;
      };
      const ground = spread(2.1, 3, moon.seed);
      const fine = spread(5, 2, moon.seed + 3);
      if (moon.far !== undefined && bx * 0.8 - by * 0.5 + ground * 0.5 > 0.04) {
        tone = moon.far;
        bright *= 0.8;
      }
      tone += ground * (moon.mottled ?? 0);
      for (const crater of craters) {
        const [dx, dy] = [bx - crater.x, by - crater.y];
        const dz = bz - crater.z;
        const d = Math.hypot(dx, dy, dz) / crater.size;
        // A bowl's far wall catches the light and its near wall loses it; its
        // rim stands proud, and a great one has a peak in the middle.
        const slope = (dx * ownSun[0] + dy * ownSun[1] + dz * ownSun[2]) / crater.size;
        if (d < 0.24 && crater.size > 0.3) day += 0.25;
        else if (d < 0.9) day -= slope * 0.75 + 0.07;
        else if (d < 1.2) day += slope * 0.3 + 0.05;
      }
      if (moon.geysers) {
        // Blue cracks, the four at its south the ones that vent.
        const crack = 1 - Math.abs(2 * sweep(gx * 1.7 + gy, gy * 2.6, 2, moon.seed + 9) - 1);
        const stripes = by < -0.45 && Math.abs(Math.sin(bx * 9 + by * 3)) > 0.8 ? 1 : 0;
        const cut = Math.max(smooth(0.86, 0.97, crack), stripes);
        tone -= cut * 0.2;
        bright *= 1 - cut * 0.28;
      }
      if (moon.smog) {
        const band = Math.sin(by * 7 + ground * 2.4);
        // A darker hood over its north, bands beneath, and a cooler limb.
        tone += band * 0.045 + 0.12 * smooth(0.45, 0.8, by) - 0.12 * smooth(0.86, 1, out);
        bright *= 1 + band * 0.1 - 0.2 * smooth(0.45, 0.8, by);
      } else bright *= 1 + ground * 0.5 + fine * 0.35;
      let glow: number | undefined;
      // How much of the sun this spot sees past the planet.
      const sunlit = sunPast(
        [pose.at[0] + nx * pose.size, pose.at[1] + ny * pose.size, pose.at[2] + nz * pose.size],
        pose.sunRounded,
      );
      for (const lake of lakes) {
        const d = Math.hypot(bx - lake.x, by - lake.y, bz - lake.z) / lake.size;
        if (d < 1 && (day < 0.12 || sunlit < 0.2)) glow = lake.x * 7 + lake.y * 3;
        else if (d < 1.5) {
          tone = 0.95;
          bright *= 0.7;
        }
      }
      const shine = Math.max(0, -dot([nx, ny, nz], pose.at) / far) * planetFull * 0.2 * bright;
      const own = day <= 0 ? 0.04 : 0.05 + day ** 0.7 * bright;
      const red = day <= 0 ? 0 : (1 - sunlit) * day ** 0.7;
      const light = 0.05 + shine + own * sunlit + 0.2 * red;
      tone += (0.88 - tone) * red;
      const at = ink(tone, light, 0.3 + 0.4 * threshold(x + 2, y + 1), threshold(x, y));
      sprite.push(glow === undefined ? { x, y, ink: at } : { x, y, ink: at, glow });
    }
  return sprite;
}

/** The geysers: which way each leans from straight down, and its strength. */
const JETS = [
  { lean: -0.42, strong: 0.7 },
  { lean: -0.13, strong: 1 },
  { lean: 0.1, strong: 0.85 },
  { lean: 0.38, strong: 0.6 },
] as const;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RingedPlanet {
  pixels: Pixels;
  /** How sunlit the planet and rings are at each pixel: 0 where neither stands, 1 their
   * thin air, and 2, their night, to 255. */
  daylight: Uint8Array;
  /** The scene without its moons, and where the planet (2) or a ring (1) stands in it. */
  still: Uint32Array;
  cover: Uint8Array;
  /** Paints the scene at a tick, any integer, and says where its moons are and were. */
  draw(tick: number): Box[];
}

/** The planet, its rings and its moons on a stage `width` × `height`, standing at
 * `place` and lit from `sun`, clear where the sky shows, and made a little at each
 * step. The planet and the rings are repainted on alternate ticks, which is as often
 * as either moves a pixel. */
export function* makeRingedPlanet(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  place: Place,
  sun: Vector,
): Generator<void, RingedPlanet> {
  const geometry = yield* measure(width, height, place, sun);
  const { planet, rings, air, mist, night, cover, cx, cy, radius } = geometry;
  const words = inks(palette, small);
  const clouds = cloudMap();
  const streaks = streakMap();
  const scene = new Uint32Array(width * height);
  const data = new Uint8ClampedArray(width * height * 4);
  const shown = new Uint32Array(data.buffer);
  // The outer ring's mist is the sky's own light through a veil, so it is laid
  // over the sky by its share, in steps, rather than dotted across it.
  const mistInk = words[ink(palette.mode === "dark" ? 0.2 : 0.1, 0.72, 0.5, 0.5)] as number;
  for (const { pixel, thick } of mist) {
    if (cover[pixel]) continue;
    const step = Math.floor(thick * 7 + threshold(pixel % width, Math.floor(pixel / width)));
    scene[pixel] = ((mistInk & 0xffffff) | ((step * 8) << 24)) >>> 0;
  }
  for (const { pixel, light } of air) {
    const [x, y] = [pixel % width, Math.floor(pixel / width)];
    if (light > threshold(x, y) * 0.3)
      scene[pixel] = words[ink(0.27, light, 0.5, threshold(x, y))] as number;
  }
  const dithers = (pixels: Int32Array) => ({
    // The hue's is the gentler, so its steps soften without speckling.
    tone: Float32Array.from(
      pixels,
      (p) => 0.5 + 0.7 * (threshold((p % width) + 2, Math.floor(p / width) + 1) - 0.5),
    ),
    light: Float32Array.from(pixels, (p) => threshold(p % width, Math.floor(p / width))),
  });
  const planetDither = dithers(planet.pixels);
  const ringDither = dithers(rings.pixels);
  const wrap = (column: number) => column & (MAP.columns - 1);

  const drawPlanet = (tick: number) => {
    const turned = Math.floor((-tick / TURN.planet) * MAP.columns);
    // The high haze slides past the cloud decks beneath it.
    const slid = Math.floor((-tick / TURN.haze) * MAP.columns);
    for (let i = 0; i < planet.pixels.length; i++) {
      const row = planet.rows[i] as number;
      const column = planet.columns[i] as number;
      const at = row + wrap(column + turned);
      const wisp = (clouds.wisps[row + wrap(column + slid)] as number) / 255 - 0.5;
      const lift = (clouds.light[at] as number) / 255;
      const lean = (clouds.relief[at] as number) / 255 - 0.5;
      scene[planet.pixels[i] as number] = words[
        ink(
          (clouds.tone[at] as number) / 255 - (planet.cool[i] as number) + wisp * 0.07,
          (planet.light[i] as number) *
            (0.66 + 0.52 * lift + wisp * 0.1 + lean * 1.5 * (planet.low[i] as number)),
          planetDither.tone[i] as number,
          planetDither.light[i] as number,
        )
      ] as number;
    }
  };
  const drawRings = (tick: number) => {
    const spokesTurned = Math.floor((-tick / TURN.planet) * MAP.columns);
    const turned = streaks.periods.map((period) => Math.floor((-tick / period) * MAP.columns));
    for (let i = 0; i < rings.pixels.length; i++) {
      const row = rings.rows[i] as number;
      const column = rings.columns[i] as number;
      const by = turned[row / MAP.columns] as number;
      const grain = (streaks.light[row + wrap(column + by)] as number) / 255;
      const spoke =
        (rings.spokes[i] as number) * (SPOKES[wrap(column + spokesTurned)] as number) * 0.36;
      scene[rings.pixels[i] as number] = words[
        ink(
          rings.tone[i] as number,
          (rings.light[i] as number) * (0.86 + 0.28 * grain) * (1 - spoke),
          ringDither.tone[i] as number,
          ringDither.light[i] as number,
        )
      ] as number;
    }
  };

  const scale = radius / VIEW.drawnAt;
  const sunRounded = rounded(sun);
  const moons = MOONS.map((moon) => ({
    moon,
    radius: Math.max(0.6, moon.radius * scale),
    sprite: [] as Spot[],
    turned: Number.NaN,
  }));
  /** Turns a moon as it goes round, by about a pixel at a time, and oftener while
   * the planet's shadow passes over it. */
  const turn = (one: (typeof moons)[number], at: Vector, tick: number) => {
    const size = one.radius / radius;
    const q = rounded(at);
    const along = dot(q, sunRounded);
    const miss = Math.sqrt(Math.max(0, dot(q, q) - (along * along) / dot(sunRounded, sunRounded)));
    const edge = along < 0 && Math.abs(miss - 1) < size * 1.2 + 0.05;
    const every = Math.max(8, monthOf(one.moon.out) / (Math.PI * 2 * one.radius));
    const turned = edge ? Math.floor(tick / 8) + 0.5 : Math.floor(tick / every);
    if (turned === one.turned) return;
    one.turned = turned;
    const pose = { round: roundAt(one.moon, tick), at, size, sunRounded };
    one.sprite = moonSprite(one.moon, one.radius, sun, pose);
  };
  const dusky = words[ink(0.12, 0.1, 0.5, 0.5)] as number;
  /** The shadow a moon throws on the planet, when it passes before the sun there. */
  const shade = (at: Vector, own: number) => {
    const q = rounded(at);
    const a = dot(sunRounded, sunRounded);
    const b = dot(q, sunRounded);
    const inside = b * b - a * (dot(q, q) - 1);
    if (b <= 0 || inside <= 0) return;
    const long = (b - Math.sqrt(inside)) / a;
    const spot = [0, 1, 2].map((i) => (at[i] as number) - long * (sun[i] as number));
    const [hx, hy] = [cx + (spot[0] as number) * radius, cy - (spot[1] as number) * radius];
    if (rounded(rounded(spot as unknown as Vector))[2] <= 0) return;
    // As wide as the moon, and drawn out where the globe turns away from the sun.
    const reach = Math.ceil(own * 2.8 + 1);
    const across = dot(VIEW_ROUNDED, VIEW_ROUNDED);
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const [x, y] = [Math.round(hx) + dx, Math.round(hy) + dy];
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const pixel = y * width + x;
        if (cover[pixel] !== 2) continue;
        // From the ground at this pixel, how far off the moon's middle the sun is.
        const [px, py] = [(x + 0.5 - cx) / radius, (cy - y - 0.5) / radius];
        const flatAt = rounded([px, py, 0]);
        const half = dot(flatAt, VIEW_ROUNDED);
        const root = half * half - across * (dot(flatAt, flatAt) - 1);
        const front = (-half + Math.sqrt(Math.max(0, root))) / across;
        const [ex, ey, ez] = [at[0] - px, at[1] - py, at[2] - front];
        const toward = ex * sun[0] + ey * sun[1] + ez * sun[2];
        const off = Math.sqrt(Math.max(0, ex * ex + ey * ey + ez * ez - toward * toward)) * radius;
        if (off < own + (threshold(x, y) - 0.5) * 1.6)
          shown[pixel] = halfway(shown[pixel] as number, dusky);
      }
  };
  /** The geysers' ink: ice in full sun. */
  const vapour = ink(0.24, 0.8, 0.5, 0.5);
  const spot = (x: number, y: number, behind: boolean, place: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const pixel = y * width + x;
    if (behind && cover[pixel]) return;
    shown[pixel] = words[place] as number;
  };

  const wisp = (x: number, y: number, behind: boolean, share: number, dense: boolean) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const pixel = y * width + x;
    if (cover[pixel]) {
      if (dense) spot(x, y, behind, vapour);
    } else shown[pixel] = (((words[vapour] as number) & 0xffffff) | (share << 24)) >>> 0;
  };

  let before: Box[] = [];
  let first = true;

  return {
    pixels: { width, height, data },
    daylight: geometry.daylight,
    still: scene,
    cover,
    draw(tick) {
      if (first || tick % 2 === 0) drawPlanet(tick);
      if (first || tick % 2 !== 0) drawRings(tick);
      first = false;
      shown.set(scene);
      const now: Box[] = [];
      for (const one of moons) {
        const { moon, radius: own } = one;
        const at = moonAt(moon, tick, EAST, NORTHWARD);
        turn(one, at, tick);
        shade(at, own);
        const reach = Math.ceil(own + 4) + (moon.geysers ? Math.ceil(own * 2.8) : 0);
        const [mx, my, mz] = at;
        const x = Math.round(cx + mx * radius);
        const y = Math.round(cy - my * radius);
        const behind = mz < 0;
        for (const { x: dx, y: dy, ink: at, glow } of one.sprite)
          spot(
            x + dx,
            y + dy,
            behind,
            glow === undefined ? at : ink(0.82, 0.62 + 0.2 * Math.sin(tick / 11 + glow), 0.5, 0.5),
          );
        if (moon.geysers) {
          // They fan out from its south, thinning as they rise, in slow pulses.
          const long = own * 2.8;
          for (let dy = 0; dy < own + long; dy++)
            for (let dx = -reach; dx <= reach; dx++) {
              const down = -dx * axis[0] + dy * axis[1];
              const side = dx * axis[1] + dy * axis[0];
              const rise = down - own * 0.96;
              if (rise < 0 || rise > long || Math.hypot(dx, dy) < own) continue;
              const far = rise / long;
              let thick = 0;
              for (const { lean, strong } of JETS) {
                const off = (side - lean * (own * 0.5 + rise)) / (0.6 + rise * 0.1);
                const pulse = 0.75 + 0.25 * Math.sin(tick / 7 - rise * 0.8 + lean * 20);
                thick += strong * pulse * Math.exp(-off * off);
              }
              const light = thick * (1 - far) ** 1.2 * 0.95;
              // Over the sky it is a mist, in steps like the outer ring's, and over the rings, specks.
              const step = Math.floor(Math.min(1, light) * 8 + threshold(x + dx, y + dy) - 0.3);
              if (step > 0) wisp(x + dx, y + dy, behind, step * 27, step > 3);
            }
        }
        const left = Math.max(0, x - reach);
        const top = Math.max(0, y - reach);
        const right = Math.min(width, x + reach + 1);
        const bottom = Math.min(height, y + reach + 1);
        if (right > left && bottom > top)
          now.push({ x: left, y: top, width: right - left, height: bottom - top });
      }
      // Lightning in the night's storms: two or three flickers, then dark for a while.
      const storm = Math.floor(tick / 40);
      const flicker = ((tick % 40) + 40) % 40;
      if (night.length > 0 && hash(storm, 5) < 0.5 && (flicker === 3 || flicker === 5)) {
        const pixel = night[Math.floor(hash(storm, 9) * night.length)] as number;
        const [x, y] = [pixel % width, Math.floor(pixel / width)];
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -3; dx <= 3; dx++) {
            const glow = 1 - Math.hypot(dx / 3.5, dy / 2.2);
            if (glow > 0.2 + threshold(x + dx, y + dy) * 0.4)
              spot(x + dx, y + dy, false, ink(0.3, glow * 0.8, 0.5, 0.5));
          }
      }
      const changed = [...before, ...now];
      before = now;
      return changed;
    },
  };
}
