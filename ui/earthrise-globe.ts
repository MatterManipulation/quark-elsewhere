import { pixelArt } from "@matter/ui";
import type { Inks } from "./earthrise-inks.ts";
import {
  cross,
  DISC,
  daysAt,
  dot,
  type Frame,
  SUN_SIZE,
  season,
  sum,
  unit,
  type Vector,
} from "./earthrise-sky.ts";
import { CITIES, COASTS, LANDS, worth } from "./earthrise-tables.ts";
import { type Apart, type Moment, TALL, THICKEST, WIDE, weatherRow } from "./earthrise-weather.ts";
import { noise, smooth } from "./noise.ts";
import { keep, type Steps } from "./steps.ts";

const { threshold } = pixelArt;
type Rgb = pixelArt.Rgb;

/** What the ground is, for each place of the clouds' map: how light it is times six and its
 * hue, as in the table, or the sea. */
const SEA = 255;
const HUES = 6;
const SNOW = 5;

/** Runs `each` over a table of letters laid out a square degree at a time. */
function unrolled(text: string, each: (row: number, column: number, value: number) => void) {
  let cell = 0;
  for (let i = 0; i < text.length; i++) {
    const value = worth(text, i);
    if (value >= 48) cell += 2 ** (value - 48);
    else each(Math.floor(cell / 360), cell++ % 360, value);
  }
}

/** Fills the coasts' rings, lakes left out, half a degree a place. */
function coastlines(): Uint8Array {
  const land = new Uint8Array(WIDE * TALL);
  const crossings: number[][] = Array.from({ length: TALL }, () => []);
  for (const ring of COASTS.split(" ")) {
    const corners: (readonly [number, number])[] = [];
    let [x, y, i] = [0, 0, 0];
    const step = () => {
      let [value, shift] = [0, 0];
      for (;;) {
        const letter = worth(ring, i++);
        value |= (letter & 31) << shift;
        shift += 5;
        if (letter < 32) return value & 1 ? -((value + 1) >> 1) : value >> 1;
      }
    };
    while (i < ring.length) {
      x += step();
      y += step();
      corners.push([(x / 4 + 180) * 2, (90 - y / 4) * 2]);
    }
    for (const [k, [ax, ay]] of corners.entries()) {
      const [bx, by] = corners[(k + 1) % corners.length] as (typeof corners)[number];
      const [top, foot] = [Math.min(ay, by), Math.max(ay, by)];
      for (let row = Math.max(0, Math.ceil(top - 0.5)); row + 0.5 < foot && row < TALL; row++)
        crossings[row]?.push(ax + ((row + 0.5 - ay) / (by - ay)) * (bx - ax));
    }
  }
  for (const [row, at] of crossings.entries()) {
    at.sort((a, b) => a - b);
    for (let k = 0; k + 1 < at.length; k += 2)
      land.fill(
        1,
        row * WIDE + Math.round(at[k] as number),
        row * WIDE + Math.round(at[k + 1] as number),
      );
  }
  return land;
}

const mapped = keep(function* () {
  const land = coastlines();
  yield;
  const colors = new Uint8Array(360 * 180).fill(SEA);
  unrolled(LANDS, (row, column, value) => {
    colors[row * 360 + column] = value;
  });
  yield;
  const ground = new Uint8Array(WIDE * TALL).fill(SEA);
  const cities = new Uint8Array(WIDE * TALL);
  for (let i = 0; i < land.length; i++) {
    if (i % MANY === 0) yield;
    if (land[i] === 0) continue;
    const [row, column] = [Math.floor(i / WIDE) >> 1, (i % WIDE) >> 1];
    if (row >= 150) {
      ground[i] = 7 * HUES + SNOW;
      continue;
    }
    // A coast's own square may be named for the sea: its neighbour knows.
    let color = SEA;
    for (const [dx, dy] of NEARBY)
      if (color === SEA)
        color = colors[Math.max(0, row + dy) * 360 + ((column + dx + 360) % 360)] as number;
    ground[i] = color === SEA ? 2 * HUES + 1 : color;
  }
  // A city is brightest in one corner of its square degree.
  unrolled(CITIES, (row, column, value) => {
    const corner = (row * 7 + column * 13) & 3;
    cities[(row * 2 + (corner >> 1)) * WIDE + column * 2 + (corner & 1)] = value;
  });
  return { ground, cities };
});
/** How many places are done at a step. */
const MANY = 8_192;
const NEARBY = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [2, 0],
  [-2, 0],
] as const;

/** How dry the ground keeps the air: deserts, and nothing else. */
function dryness(row: number, column: number) {
  const { ground } = mapped.get();
  const color = ground[row * WIDE + column] as number;
  const hue = color % HUES;
  return color === SEA || hue === SNOW
    ? 0
    : hue >= 2
      ? Math.min(1, Math.floor(color / HUES) / 4)
      : 0;
}

/** The world's clouds at an hour: a whole map, never changed once it shows. */
interface Clouds {
  map: Uint8Array;
  hour: number;
  /** How far apart its places were worked out: farther than 1 it is rough, to be there soon. */
  apart: Apart;
}
/** The clouds last shown, for as long as a scene holds them. */
let latest: WeakRef<Clouds> | undefined;
/** How many hours old the clouds may grow: they go less than a pixel meanwhile. */
const STALE = 0.04;
/** Clouds older than this are made roughly first, while the day is played. */
const LATE = 0.3;
/** How many rows of the map are made in a tick, and while what shows is rough. */
const ROWS = 2;
const HURRIED = 8;

const hoursApart = (a: number, b: number) => {
  const apart = Math.abs(a - b) % 24;
  return Math.min(apart, 24 - apart);
};

/** The world's weather, made anew as it grows old: a few rows a tick, and shown when all of it
 * is there. The Earth is painted a few places at a time, and two hours' clouds would mix in it. */
export function createWeather() {
  // Another theme asks for the weather there already is.
  let shown = latest?.deref();
  let begun = false;
  let making: (Clouds & { moment: Moment; row: number }) | undefined;
  const begin = (hour: number, tick: number, apart: Apart) => ({
    map: new Uint8Array(WIDE * TALL),
    hour,
    apart,
    moment: { day: hour / 24, date: daysAt(tick), summer: Math.sin(season(tick)) },
    row: 0,
  });
  /** Makes `rows` more, and shows the map once it is whole. */
  const make = (rows: number): boolean => {
    if (!making) return false;
    const { map, moment, apart } = making;
    // A rough row covers as many as its places are apart, for that much less work.
    const until = Math.min(TALL, making.row + rows * apart * apart);
    for (; making.row < until; making.row += apart)
      weatherRow(map, making.row, moment, dryness, apart);
    if (making.row < TALL) return false;
    shown = making;
    latest = new WeakRef(shown);
    making = undefined;
    return true;
  };
  /** Brings the clouds toward the hour a little. Tells whether others show now, so far from the
   * last that the whole Earth wants painting. */
  const follow = (hour: number, tick: number): boolean => {
    const before = shown;
    if (!before) return false;
    const old = hoursApart(before.hour, hour);
    // What was being made is of an hour long gone.
    if (making?.apart === 1 && hoursApart(making.hour, hour) > LATE) making = undefined;
    const rough = before.apart > 1;
    if (!making && old <= STALE && !rough) return false;
    // The roughest are there for a moment only: less rough ones come first, then fine ones.
    making ??= begin(hour, tick, old > LATE || before.apart > 2 ? 2 : 1);
    const { hour: next } = making;
    return make(rough ? HURRIED : ROWS) && (rough || hoursApart(before.hour, next) > 2 * STALE);
  };
  return {
    clouds: () => shown?.map ?? new Uint8Array(WIDE * TALL),
    follow,
    /** Brings the clouds to an hour it jumped to. Held `still`, they show for long. */
    *jump(hour: number, tick: number, still: boolean): Steps<void> {
      const old = shown ? hoursApart(shown.hour, hour) : 24;
      // Held still, a scene may never draw again soon: its first clouds are always fine ones.
      const first = !begun;
      begun = true;
      if (old <= STALE && !(first && shown && shown.apart > 1)) {
        follow(hour, tick);
        return;
      }
      making = begin(hour, tick, first ? 1 : still ? 2 : 4);
      while (!make(1)) yield;
    },
  };
}

/** Where the Sun stands to the Earth's disc: in the disc's own directions, and how far its
 * middle is from the disc's, in radii of the Earth. */
export interface SunOnEarth {
  toward: Vector;
  x: number;
  y: number;
}

const curve = (of: (share: number) => number) =>
  Float32Array.from({ length: 256 }, (_, k) => of(k / 255));
/** How much of what is under it so thick a cloud hides, and how white it is: thin cloud is a
 * veil, and only the tops of the thickest are as white as snow. */
const HIDES = curve((thick) => 1 - Math.exp(-2.3 * (thick * THICKEST) ** 1.35));
const WHITENS = curve((thick) => 0.3 + 0.85 * smooth(0.1, 1.7, thick * THICKEST));
/** How brightly cloud and soil are lit by a Sun so high. */
const BRIGHT = curve((high) => 0.16 + 0.98 * high ** 0.6);
const SOIL = curve((high) => 1.5 * high ** 0.75);
/** How red its light is, so low. */
const LOW = curve((high) => Math.exp(-high / 0.1));

/** How far the Earth's air shows past its edge, in art pixels. */
export const AIR = 2.6;

/** The Earth of a moment: how it is turned, where the Sun is, and how well an eye sees its
 * night side. */
export interface Facing {
  globe: Frame;
  sun: SunOnEarth;
  tick: number;
  dark: number;
  /** The clouds, and toward the Sun by the globe's own axes. */
  clouds: Uint8Array;
  noon: Vector;
  /** Halfway between the Sun and us: where a mirror would show it. */
  halfway: Vector;
}

/** How a globe turned so meets the Sun. */
export function facingOf(
  globe: Frame,
  sun: SunOnEarth,
  clouds: Uint8Array,
  rest: { tick: number; dark: number },
): Facing {
  const { toward } = sun;
  const out = sum(sum(DISC[0], toward[0], DISC[1], toward[1]), 1, DISC[2], toward[2]);
  const noon: Vector = [dot(out, globe[0]), dot(out, globe[1]), dot(out, globe[2])];
  const halfway = unit([toward[0], toward[1], Math.max(-0.999, toward[2]) + 1]);
  return { globe, sun, clouds, noon, halfway, ...rest };
}

/** A painter of the Earth about `middle`, for the `pixels` of a stage `width` across. */
export function* createGlobe(
  middle: { x: number; y: number; radius: number },
  width: number,
  pixels: Uint32Array,
  inks: Inks,
) {
  const { radius } = middle;
  const { lights } = inks;
  const { ground, cities } = yield* mapped.steps();
  const hues: readonly Rgb[] = [
    lights.moss,
    between(lights.moss, lights.sand, 0.4),
    between(lights.moss, lights.sand, 0.75),
    lights.sand,
    lights.rust,
    lights.white,
  ];
  const soils = Array.from({ length: 8 * HUES }, (_, code) => {
    const light = 0.05 + 0.5 * (0.28 + (0.67 * Math.floor(code / HUES)) / 7) ** 2;
    const hue = hues[code % HUES] as Rgb;
    return [hue[0] * light, hue[1] * light, hue[2] * light] as Rgb;
  });
  const { white, gold, amber, ember, sea, air, aurora, dusk } = lights;
  const silver = between(white, gold, 0.55);

  // Where each pixel is on the disc, and which way that is among the stars.
  const count = pixels.length;
  const outs = new Float32Array(count);
  const spots = new Float32Array(count * 3);
  const places = new Float32Array(count * 3);
  /** How much air the eye looks through. */
  const paths = new Float32Array(count);
  const [right, up, near] = DISC;
  for (let k = 0; k < count; k++) {
    if (k % MANY === 0) yield;
    const i = pixels[k] as number;
    const x = ((i % width) + 0.5 - middle.x) / radius;
    const y = (middle.y - Math.floor(i / width) - 0.5) / radius;
    const out = Math.hypot(x, y);
    const within = Math.max(out, 1);
    const [ex, ey] = [x / within, y / within];
    const ez = Math.sqrt(Math.max(0, 1 - ex * ex - ey * ey));
    outs[k] = out;
    paths[k] = 1 - Math.exp(-0.075 / (ez + 0.05));
    spots.set([ex, ey, ez], k * 3);
    places.set(sum(sum(right, ex, up, ey), 1, near, ez), k * 3);
  }

  /** Whether a pixel is in the night under a thunderstorm of the tropics. */
  const storms = (k: number, { globe, sun, clouds }: Facing) => {
    const at = placeOf(k);
    if ((outs[k] as number) > 0.97 || lightOn(k, sun) > -0.1) return false;
    const north = Math.asin(dot(at, globe[2]));
    if (Math.abs(north) > 0.45) return false;
    const east = Math.atan2(dot(at, globe[1]), dot(at, globe[0]));
    const row = Math.floor((0.5 - north / Math.PI) * TALL);
    const column = Math.floor((east / Math.PI + 1) * (WIDE / 2)) % WIDE;
    return (clouds[row * WIDE + column] as number) > STORM;
  };
  const placeOf = (k: number): Vector => [
    places[k * 3] as number,
    places[k * 3 + 1] as number,
    places[k * 3 + 2] as number,
  ];
  const lightOn = (k: number, { toward }: SunOnEarth) =>
    (spots[k * 3] as number) * toward[0] +
    (spots[k * 3 + 1] as number) * toward[1] +
    (spots[k * 3 + 2] as number) * toward[2];

  /** How thick the cloud is, 0 to 1, read between the map's places so that it glides. */
  const cloudAt = (clouds: Uint8Array, across: number, down: number) => {
    const cx = across - 0.5 + WIDE;
    const cy = Math.max(0, Math.min(TALL - 1.001, down - 0.5));
    const c0 = Math.floor(cx) % WIDE;
    const upper = Math.floor(cy) * WIDE;
    const lower = upper + WIDE;
    const c1 = c0 + 1 === WIDE ? 0 : c0 + 1;
    const fx = cx % 1;
    const fy = cy % 1;
    return (
      (((clouds[upper + c0] as number) * (1 - fx) + (clouds[upper + c1] as number) * fx) *
        (1 - fy) +
        ((clouds[lower + c0] as number) * (1 - fx) + (clouds[lower + c1] as number) * fx) * fy) /
      255
    );
  };

  /** The light of the `k`th pixel as ink. */
  const ink = (k: number, { globe, sun, tick, dark, clouds, noon, halfway }: Facing): number => {
    const i = pixels[k] as number;
    const px = i % width;
    const py = Math.floor(i / width);
    const out = outs[k] as number;
    const ex = spots[k * 3] as number;
    const ey = spots[k * 3 + 1] as number;
    const ez = spots[k * 3 + 2] as number;
    const lit = lightOn(k, sun);
    let r = 0;
    let g = 0;
    let b = 0;
    const add = (color: Rgb, share: number) => {
      r += color[0] * share;
      g += color[1] * share;
      b += color[2] * share;
    };
    const day = smooth(-0.03, 0.09, lit);
    const past = (out - 1) * radius;
    if (past > 0.5) {
      // The Sun itself outshines the air before it.
      if (Math.hypot(ex * out - sun.x, ey * out - sun.y) < SUN_SIZE) return 0;
      // The air alone, lit from beside: the thin blue line everyone who left has spoken of.
      const thin = Math.exp(-(past - 0.5) / 0.75);
      if (day > 0) add(air, day * thin * (0.1 + 0.32 * Math.max(0, lit) ** 0.5));
      if (sun.toward[2] < RINGED) ring(k, sun, 0, 0.5, add);
      // Too faint to outshine what is behind it.
      return r + g + b < (sun.toward[2] < RINGED ? 0.3 : 0.09)
        ? 0
        : inks.ink(r * SHINE, g * SHINE, b * SHINE, threshold(px, py));
    }
    const at = placeOf(k);
    const bx = dot(at, globe[0]);
    const by = dot(at, globe[1]);
    const bz = dot(at, globe[2]);
    const north = Math.asin(Math.max(-1, Math.min(1, bz)));
    const across = (Math.atan2(by, bx) / Math.PI + 1) * (WIDE / 2);
    const down = (0.5 - north / Math.PI) * TALL;
    const column = Math.min(WIDE - 1, Math.floor(across));
    const row = Math.min(TALL - 1, Math.floor(down));
    const place = row * WIDE + column;
    const thick = cloudAt(clouds, across, down);
    const cloud = HIDES[(thick * 255) | 0] as number;

    if (day > 0) {
      const high = Math.max(0, lit);
      const color = ground[place] as number;
      const clear = 1 - cloud;
      // Low sun has come a long way through the air, and lost its blue.
      const sunny = (high * 255) | 0;
      const low = LOW[sunny] as number;
      if (color === SEA) add(sea, clear * day * (0.042 + 0.15 * high));
      else {
        // The ice sheet is blown into long low drifts.
        const drifts =
          color % HUES === SNOW ? 0.62 + 0.55 * noise(bx * 21 + 60, by * 34 + 60, 256, 79) : 1;
        add(soils[color] as Rgb, clear * day * (SOIL[sunny] as number) * drifts);
      }
      if (cloud > 0.01) {
        // Clouds stand up into the light: a side turned to the Sun is bright, one turned from it
        // is lit by the sky alone, and the lower the Sun the longer a tower's shadow on the rest.
        const level = Math.max(0.12, 1 - bz * bz);
        const east = (bx * noon[1] - by * noon[0]) / level;
        const up = -(noon[2] - bz * lit) / Math.sqrt(level);
        const beside = cloudAt(clouds, across + 1.3 * east, down + 1.3 * up);
        const steep = (thick - beside) * (3.4 - 1.9 * high);
        const over = cloudAt(clouds, across + 3.6 * east, down + 3.6 * up) - thick - 0.42 * high;
        const shade = Math.min(1, Math.max(0, -steep) + 1.5 * Math.max(0, over));
        const lift = Math.min(0.6, Math.max(0, steep));
        const shines = cloud * day * (BRIGHT[sunny] as number);
        add(
          white,
          shines * (WHITENS[(thick * 255) | 0] as number) * (1 + lift) * (1 - 0.72 * shade),
        );
        add(air, shines * 0.16 * shade);
      }
      const path = paths[k] as number;
      r *= 1 - 0.5 * path;
      g *= 1 - 0.42 * path;
      b *= 1 - 0.3 * path;
      add(air, path * day * (0.3 + 0.7 * Math.sqrt(high)) * 0.95);
      const isle = ground[place - 2] === SEA && ground[place + 2] === SEA;
      if (color === SEA || isle) {
        // The sea throws the Sun back about where it stands halfway between it and us. Waves
        // lean every way, the more the harder it blows: a calm is a mirror, bright near the
        // middle and dark beyond, and rough water a wide faint sheen.
        const half = ex * halfway[0] + ey * halfway[1] + ez * halfway[2];
        if (half > 0.8) {
          const lean = 1 / (half * half) - 1;
          const wind =
            0.62 * noise(across * 0.07 + 5, down * 0.11 + 9, 256, 71) +
            0.38 * noise(across * 0.22 + 0.2 * down, down * 0.5 + 9, 256, 73);
          const rough = 0.016 + 0.17 * smooth(0.28, 0.72, wind);
          const sheen =
            (Math.exp(-lean / rough) / rough ** 0.62) * GLINT * (1.5 - 0.7 * sun.toward[2]);
          const shows =
            (sheen * clear * clear * day * (0.55 + 0.45 * (1 - ez))) / (0.35 + 0.65 * ez);
          add(low > 0.4 ? amber : silver, shows);
        }
      }
      const kept = 1 - 0.75 * low;
      const warmth = (r + g + b) / 3;
      r = r * kept + warmth * low * amber[0] * 1.15;
      g = g * kept + warmth * low * amber[1] * 1.15;
      b = b * kept + warmth * low * amber[2] * 1.15;
    }
    const night = dark * (1 - smooth(-0.12, 0.02, lit));
    if (night > 0) {
      // The Moon under our feet is full in their sky when the Earth is dark in ours.
      const moonlit = 0.5 - 0.5 * sun.toward[2];
      add(dusk, night * (0.022 + moonlit * (0.02 + 0.09 * cloud) * (0.3 + 0.7 * ez)));
      if (ground[place] !== SEA) add(dusk, night * 0.02 * moonlit);
      // A thread of the air's own light all round.
      add(air, 0.03 * night ** 3 * smooth(0.965, 1, out));
      const city = cities[place] as number;
      if (city > 0) {
        // Towns are points and strings of light, not squares of it.
        const town = noise(across * 5.3, down * 5.3, 256, 101);
        add(
          gold,
          night * (0.05 + 0.24 * city * town ** 1.6) * (1 - 0.8 * cloud) * (0.4 + 0.6 * ez),
        );
      }
      // The oval of light about the magnetic pole.
      const pole = Math.abs(north) > 0.8 ? magnetic(bx, by, bz) : 0;
      // Widest and brightest about midnight, the side away from the Sun.
      const late = pole > 0 ? smooth(0.35, -0.7, lit) : 0;
      if (late > 0)
        add(aurora, night * late * curtains(bx, by, bz, pole, late, tick) * (0.7 + 0.5 * (1 - ez)));
    }
    if (sun.toward[2] < RINGED && out > 0.9) {
      const beads = noise(bx * 8 + by * 5 + 50, by * 8 + bz * 13 + 50, 256, 97);
      ring(k, sun, cloud, beads, add);
    }
    return inks.ink(r * SHINE, g * SHINE, b * SHINE, threshold(px, py));
  };

  /** Every sunrise and every sunset at once: the air bends the hidden Sun's light round to us,
   * reddest where it comes deepest, and clouds along the edge take some of it. */
  const ring = (
    k: number,
    sun: SunOnEarth,
    cloud: number,
    beads: number,
    add: (color: Rgb, share: number) => void,
  ) => {
    const out = outs[k] as number;
    const [ex, ey] = [spots[k * 3] as number, spots[k * 3 + 1] as number];
    const gap = Math.max(0, Math.hypot(ex - sun.x, ey - sun.y) - SUN_SIZE);
    const bent = 1.25 * Math.exp(-gap / 0.8) + 1.8 * Math.exp(-gap / 0.09);
    const ragged = (1.2 - 0.75 * cloud) * (0.45 + 1.15 * beads);
    // Where the air is clear the light comes from deeper in, and the ring is wider.
    const inner = smooth(1 - (1.7 + 1.9 * ragged) / radius, 1 - 0.3 / radius, out);
    const outer = 1 - smooth(0.4, 1.5, (out - 1) * radius);
    const near = 1 - smooth(RINGED - 0.03, RINGED, sun.toward[2]);
    const strong = bent * ragged * inner * outer * near;
    add(ember, strong * 1.1);
    add(amber, strong * (0.4 + 1.1 * Math.exp(-gap / 0.14)));
    // Highest, where the air is thin, the light comes through all but white.
    const hot = Math.exp(-((((out - 1) * radius + 0.2) / 0.6) ** 2));
    add(gold, bent * hot * outer * (0.9 + 1.4 * beads) * near);
    // Its topmost edge is what the high thin air scatters, blue.
    const edge = smooth(1 - 0.6 / radius, 1 + 0.6 / radius, out);
    add(air, bent * near * 0.16 * edge * outer);
  };
  return { ink, storms };
}
/** How bright the Earth is beside the Moon's ground, which is as dark as asphalt. */
const SHINE = 2.7;
/** How nearly behind the Earth the Sun must be for its air to light up all round. */
const RINGED = -0.9;
const between = (a: Rgb, b: Rgb, by: number): Rgb => [
  a[0] + (b[0] - a[0]) * by,
  a[1] + (b[1] - a[1]) * by,
  a[2] + (b[2] - a[2]) * by,
];
/** How strong the sheen of the sea is, and how thick a cloud with lightning in it. */
const GLINT = 0.075;
const STORM = 80;
/** How far a place on the globe is from the nearer of the Earth's magnetic poles, in radians. */
const magnetic = (x: number, y: number, z: number) =>
  Math.acos(Math.min(1, Math.abs(x * MAGNETIC[0] + y * MAGNETIC[1] + z * MAGNETIC[2])));
const MAGNETIC: Vector = [
  Math.cos(1.408) * Math.cos(-1.269),
  Math.cos(1.408) * Math.sin(-1.269),
  Math.sin(1.408),
];
/** Two directions square to the magnetic pole and each other. */
const ABOUT = unit(cross([0, 0, 1], MAGNETIC));
const ASIDE = cross(MAGNETIC, ABOUT);
/** How bright the aurora is at a place `pole` from the magnetic pole: curtains of light that
 * hang along the oval, crisp on the side toward the equator and fading toward the pole. They
 * wander in and out in folds, large and small, and die away slowly along their length. */
function curtains(x: number, y: number, z: number, pole: number, late: number, tick: number) {
  const at: Vector = [x, y, z];
  const [a, b] = [dot(at, ABOUT), dot(at, ASIDE)];
  const long = Math.hypot(a, b);
  const [c, s] = [a / long, b / long];
  const slow = (tick / 2_400) % 256;
  const round = (by: number, seed: number) =>
    noise(c * by + 40 + slow, s * by + 40, 256, seed) - 0.5;
  // The folds flow into one another, and are deep in some places and nearly straight in others.
  const turn = Math.atan2(s, c);
  const deep = 0.5 + round(1.8, 85);
  const folds =
    0.026 * Math.sin(5 * turn + 5 * round(1.2, 87)) + 0.013 * Math.sin(11 * turn + slow);
  const bend = 0.13 * round(1.5, 83) + deep * folds;
  const from = pole - 0.33 - 0.05 * late - bend;
  if (from > 0.05 || from < -0.3) return 0;
  const hangs = (d: number, soft: number) =>
    d > 0 ? Math.exp(-((d / 0.012) ** 2)) : 0.65 * Math.exp(d / 0.014) + 0.35 * Math.exp(d / soft);
  const rays = 0.7 + 0.6 * noise(c * 34 + 90 + slow * 3, s * 34 + 90, 256, 89);
  const first = hangs(from, 0.06) * (0.04 + 0.96 * smooth(-0.3, 0.32, round(1.4, 91)));
  // A fainter one hangs behind it for part of the way. They never meet, which would close a loop.
  const apart = 0.085 + 0.03 * round(3, 95);
  const second = hangs(from + apart, 0.03) * smooth(-0.05, 0.4, round(1.7, 93));
  return 0.46 * rays * (first + 0.45 * second);
}
