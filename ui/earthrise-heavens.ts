import { pixelArt } from "@matter/ui";
import type { Inks } from "./earthrise-inks.ts";
import { createGlows, type Layer } from "./earthrise-life.ts";
import type { Light } from "./earthrise-light.ts";
import { cross, dot, ECLIPSE, SUN_SIZE, starAt, sunAt, type Vector } from "./earthrise-sky.ts";
import type { Stage } from "./earthrise-stage.ts";
import { STARS, worth } from "./earthrise-tables.ts";
import { layered, noise, smooth } from "./noise.ts";
import { keep, type Steps } from "./steps.ts";

const { hash, seeded, threshold } = pixelArt;
type Rgb = pixelArt.Rgb;

interface Star {
  longitude: number;
  latitude: number;
  light: number;
  color: number;
}
/** The pole of our galaxy and its heart, as the stars' places are told. */
const GALAXY = { longitude: 3.1412, latitude: 0.5202 };
const HEART = { longitude: 4.6572, latitude: -0.0967 };

/** How bright the Milky Way is `along` it from its heart and `off` its middle, in radians, and
 * how gold: old stars crowd the heart, and dust lies before them in torn lanes. */
function milky(along: number, off: number): readonly [light: number, gold: number] {
  const heart = Math.exp(-((along / 0.42) ** 2));
  const bend = 0.05 * (noise(along * 3 + 60, 4.5, 256, 131) - 0.5);
  const b = off + bend;
  const band = Math.exp(-((b / (0.13 + 0.07 * heart)) ** 2)) * (0.34 + 0.5 * heart);
  const bulge = 0.75 * Math.exp(-((along / 0.24) ** 2) - (b / 0.15) ** 2);
  if (band + bulge < 0.03) return [0, 0];
  const clouds = layered(along * 11 + 90, b * 13 + 90, 256, 4, 133);
  const torn = layered(along * 8 + b * 6 + 30, b * 17 - along * 3 + 70, 256, 5, 139);
  const lane = Math.exp(-(((b - 0.012) / (0.035 + 0.05 * heart)) ** 2));
  const dust = smooth(0.44, 0.6, torn + 0.2 * lane - 0.07) * Math.exp(-((b / 0.13) ** 2));
  const light = (band + bulge) * (0.35 + 1.2 * smooth(0.25, 0.8, clouds)) * (1 - 0.9 * dust);
  return [light, Math.min(1, heart + 0.6 * dust)];
}
/** The Milky Way worked out once, half a degree a place, light and gold by turns: played, the
 * whole sky is looked up several times a second. */
const ALONG = 720;
const OFF = 112;
const WIDEST = (OFF / 2) * (Math.PI / 360);
const SIN_WIDEST = Math.sin(WIDEST);
const milkyWay = keep(function* () {
  const map = new Float32Array(ALONG * OFF * 2);
  for (let row = 0; row < OFF; row++) {
    yield;
    for (let column = 0; column < ALONG; column++)
      map.set(
        milky((column / ALONG - 0.5) * Math.PI * 2, ((row + 0.5) / OFF - 0.5) * 2 * WIDEST),
        (row * ALONG + column) * 2,
      );
  }
  return map;
});
/** What the map holds, 0 for light or 1 for gold, read between its places. */
function lookedUp(map: Float32Array, along: number, off: number, which: 0 | 1): number {
  const x = (along / (Math.PI * 2) + 0.5) * ALONG;
  const y = Math.max(0, Math.min(OFF - 1.001, (off / WIDEST / 2 + 0.5) * OFF - 0.5));
  const [column, row] = [Math.floor(x) % ALONG, Math.floor(y)];
  const beside = column + 1 === ALONG ? 0 : column + 1;
  const [fx, fy] = [x % 1, y % 1];
  const at = (c: number, r: number) => map[(r * ALONG + c) * 2 + which] as number;
  return (
    (at(column, row) * (1 - fx) + at(beside, row) * fx) * (1 - fy) +
    (at(column, row + 1) * (1 - fx) + at(beside, row + 1) * fx) * fy
  );
}

/** How many are done at a step: tries at a star, stars or pixels. */
const MANY = 2_048;

/** How many stars there are, the strewn ones with the true. */
const CROWD = 14_000;
/** How far along the Milky Way from its heart a place among the stars is. */
const alongOf = (() => {
  const place = (longitude: number, latitude: number): Vector => [
    Math.cos(latitude) * Math.cos(longitude),
    Math.cos(latitude) * Math.sin(longitude),
    Math.sin(latitude),
  ];
  const heart = place(HEART.longitude, HEART.latitude);
  const side = cross(place(GALAXY.longitude, GALAXY.latitude), heart);
  return (longitude: number, latitude: number) => {
    const at = place(longitude, latitude);
    return Math.atan2(dot(at, side), dot(at, heart));
  };
})();

/** Every star an eye could see, then the crowds along the Milky Way too faint to tell apart,
 * which are strewn. */
const starsOf = keep(function* () {
  const stars: Star[] = [];
  for (let i = 0; i < STARS.length; i += 5) {
    const read = (at: number) => worth(STARS, i + at) * 64 + worth(STARS, i + at + 1);
    const look = worth(STARS, i + 4);
    const magnitude = ((look >> 2) / 15) * 6.5 - 1.5;
    stars.push({
      longitude: (read(0) / 4096) * Math.PI * 2,
      latitude: (read(2) / 4095 - 0.5) * Math.PI,
      light: 0.2 + 1.25 * 10 ** (-0.2 * (magnitude + 0.5)),
      color: look & 3,
    });
  }
  const map = yield* milkyWay.steps();
  const next = seeded(0x3a12);
  const { longitude, latitude } = GALAXY;
  const [sin, cos] = [Math.sin(latitude), Math.cos(latitude)];
  for (let tried = 0; stars.length < CROWD; tried++) {
    if (tried % MANY === 0) yield;
    const [z, turn] = [next() * 2 - 1, next() * Math.PI * 2];
    const at = Math.asin(z);
    const north = Math.asin(z * sin + Math.cos(at) * cos * Math.cos(turn - longitude));
    // Most of them stand where the Milky Way is bright, which leaves its dust dark.
    const glow = Math.abs(north) < WIDEST ? lookedUp(map, alongOf(turn, at), north, 0) : 0;
    if (next() > 0.05 + 0.95 * glow) continue;
    stars.push({
      longitude: turn,
      latitude: at,
      light: 0.08 + 0.34 * next() ** 4,
      color: glow > 0.5 ? 2 : 1,
    });
  }
  return stars;
});

/** The way the Sun goes across the Earth's disc, right and up. */
const PLANE = (() => {
  const [a, b] = [sunAt(ECLIPSE), sunAt(ECLIPSE + 0.1)];
  const [x, y] = [a[0] / a[2] - b[0] / b[2], a[1] / a[2] - b[1] / b[2]];
  return [x / Math.hypot(x, y), y / Math.hypot(x, y)] as const;
})();
const galaxyAt = (hour: number) => {
  const pole = starAt(hour, GALAXY.longitude, GALAXY.latitude);
  const heart = starAt(hour, HEART.longitude, HEART.latitude);
  return { pole, heart, side: cross(pole, heart) };
};
/** In how many strengths a wash is laid. */
const WASHES = 14;
const FAINTEST = 0.022;
/** A share of the stars is moved at a time. */
const TURNS = 48;

/** So many of the stars, the true ones first, glow a little now and then, in the black sky of the
 * day too, which no camera would show: each once in about so many ticks, and for how many. */
const GLOWING = 6_600;
const STAR_RESTS = 210;
const STAR_GLOWS = 22;
/** How high over the hills the dust hangs that the ground sheds where the Sun comes and goes, in
 * art pixels, as Surveyor 7 saw it; and in how many ticks its glow is painted over. */
const LOFTED = 22;
const LOFT_TICKS = 24;

/** The black sky: the Sun, the stars, and the glow round them. */
export function* createHeavens(stage: Stage, inks: Inks) {
  const { width, height, middle, horizon, focal, earth } = stage;
  const { lights } = inks;
  const hues: readonly Rgb[] = [lights.air, lights.white, lights.gold, lights.amber];
  const stars = yield* starsOf.steps();
  const way = yield* milkyWay.steps();
  const count = width * height;
  const isSky = new Uint8Array(count);
  const starlight = new Float32Array(count);
  const starhue = new Uint8Array(count);
  const places = new Int32Array(stars.length).fill(-1);
  const sunRadius = earth.radius * SUN_SIZE;
  // Words lie over it on a phone.
  const blaze = stage.small ? 0.85 : 4;
  const changed: number[] = [];
  // On paper the wash is deepest about the Earth and behind the hills, and thins out upward and
  // away in soft blooms, with the sheet's own grain in it.
  const washes = new Float32Array(count);
  if (!inks.dark)
    for (let i = 0; i < count; i++) {
      if (i % MANY === 0) yield;
      const [px, py] = [i % width, Math.floor(i / width)];
      const up = Math.max(0, 1 - py / horizon);
      const from = Math.hypot(px - earth.x, py - earth.y) / earth.radius;
      const bloom = layered((px / height) * 3.4 + 20, (py / height) * 4.2 + 20, 256, 4, 211) - 0.5;
      const grain = noise(px / 1.6, py / 1.6, 256, 223) - 0.5;
      const thin =
        0.12 + 0.62 * up ** 1.1 + 0.36 * bloom - 0.34 * Math.exp(-Math.max(0, from - 1) / 0.5);
      const cut = Math.max(0, Math.min(0.8, thin + 0.16 * grain)) * WASHES;
      washes[i] = Math.floor(cut + threshold(px, py)) / WASHES;
    }
  /** How far over the hills a pixel of the sky is, where dust may hang, or 0. */
  const over = new Uint8Array(count);
  const low: number[] = [];
  let now = 0;
  const glows = createGlows(GLOWING, STAR_RESTS, STAR_GLOWS);
  const strongest = hues.map((hue) => inks.ink(hue[0] * 4, hue[1] * 4, hue[2] * 4, 0.5));

  /** Which way the galaxy lies in the sky of the hour. */
  let galaxy = galaxyAt(ECLIPSE);
  let shown = { x: Number.NaN, y: Number.NaN };

  /** The ink of the sky at a pixel. */
  const ink = (i: number, light: Light): number => {
    const [px, py] = [i % width, Math.floor(i / width)];
    let [r, g, b] = [0, 0, 0];
    const { seen, bare, copper } = light;
    if (light.stars > 0.05) {
      const [x, y] = [(px + 0.5 - middle) / focal, (horizon - py - 0.5) / focal];
      const toward: Vector = [x, y, -1];
      const sine = dot(toward, galaxy.pole) / Math.sqrt(x * x + y * y + 1);
      const off = Math.abs(sine) < SIN_WIDEST ? Math.asin(sine) : WIDEST;
      const along =
        off < WIDEST ? Math.atan2(dot(toward, galaxy.side), dot(toward, galaxy.heart)) : undefined;
      const glow = along === undefined ? 0 : lookedUp(way, along, off, 0);
      const old = along === undefined || glow === 0 ? 0 : lookedUp(way, along, off, 1);
      // Not cloud but stars past counting: it is grained, and the grain goes with the sky.
      const grain =
        along === undefined
          ? 0
          : hash(Math.floor(along * focal * 0.8), Math.floor(off * focal * 0.8));
      const crowd = 0.62 + 0.5 * grain + 1.1 * grain ** 14;
      const shows = Math.max(0, glow * crowd * 0.42 * Math.min(1, light.stars) - FAINTEST);
      for (const [hue, share] of [
        [lights.air, 1 - old],
        [lights.gold, old],
      ] as const) {
        r += hue[0] * shows * share;
        g += hue[1] * shows * share;
        b += hue[2] * shows * share;
      }
    }
    if (seen && bare > 0) {
      const from = Math.sqrt((px + 0.5 - seen.x) ** 2 + (py + 0.5 - seen.y) ** 2) - sunRadius;
      if (from < 0)
        return inks.ink(lights.sun[0] * blaze, lights.sun[1] * blaze, lights.sun[2] * blaze, 0.5);
      // Not the sky's, which has no air: the eye's own dazzle.
      const dazzle = Math.max(
        0,
        bare ** 0.5 *
          (0.5 * Math.exp(-from / (sunRadius * 0.22)) +
            0.16 * Math.exp(-from / (sunRadius * 1.5))) -
          FAINTEST,
      );
      r += lights.gold[0] * dazzle;
      g += lights.gold[1] * dazzle;
      b += lights.gold[2] * dazzle;
    }
    if (light.stars > 0 && seen) {
      // The Sun's own outer air, and the dust its planets move in, along the plane they keep to.
      const hidden = copper > 0;
      const [cx, cy] = hidden ? [earth.x, earth.y] : [seen.x, seen.y];
      const [dx, dy] = [px + 0.5 - cx, cy - py - 0.5];
      const from = Math.sqrt(dx * dx + dy * dy) + 1;
      const along = Math.abs(dx * PLANE[0] + dy * PLANE[1]) / from;
      const rays = 0.7 + 0.6 * noise(Math.atan2(dy, dx) * 5 + 40, 3.5, 256, 67);
      const reach = earth.radius * (0.2 + 0.55 * along ** 6) * rays;
      const near = (from - (hidden ? earth.radius : sunRadius)) / reach;
      const dust = 0.09 * along ** 5 * Math.exp(-from / (earth.radius * 2.4));
      // Too faint to be more than a screen of dots: leave it black.
      const glow = Math.max(0, light.stars * (0.32 * Math.exp(-near) + dust) - FAINTEST);
      r += lights.gold[0] * glow;
      g += lights.gold[1] * glow;
      b += lights.gold[2] * glow;
    }
    const hangs = over[i] as number;
    if (hangs > 0 && light.loft > 0.02) {
      // A thin low band, thicker here than there, and most of it toward the Sun.
      const [there, back] = [(now / 300) % 256, (now / 410) % 256];
      const thick =
        0.5 * noise(px / 88 + there, 5.5, 256, 239) +
        0.5 * noise(px / 37 - back + 256, 9.5, 256, 241);
      const aside = Math.abs(px - (seen ? seen.x : width * 1.1)) / width;
      const glow =
        light.loft *
        Math.exp(-hangs / (2.5 + 7 * thick)) *
        (0.1 + 1.1 * thick) *
        Math.exp(-1.6 * aside);
      const shows = Math.max(0, 0.6 * glow - FAINTEST);
      r += lights.gold[0] * shows;
      g += lights.gold[1] * shows;
      b += lights.gold[2] * shows;
    }
    const star = (starlight[i] as number) * light.stars;
    if (star > 0.03) {
      const hue = hues[starhue[i] as number] as Rgb;
      r += hue[0] * star;
      g += hue[1] * star;
      b += hue[2] * star;
    }
    const sheet = washes[i] as number;
    return r + g + b === 0 && sheet === 0
      ? inks.ground
      : inks.ink(r, g, b, threshold(px, py), sheet);
  };

  /** Moves a star to where it stands at an hour. */
  const move = (k: number, hour: number) => {
    const star = stars[k] as Star;
    const toward = starAt(hour, star.longitude, star.latitude);
    let place = -1;
    if (toward[2] < -0.1) {
      const x = Math.floor(middle - (toward[0] / toward[2]) * focal);
      const y = Math.floor(horizon + (toward[1] / toward[2]) * focal);
      if (x >= 0 && y >= 0 && x < width && y < height) place = y * width + x;
    }
    const before = places[k] as number;
    if (place === before) return;
    if (before >= 0) {
      starlight[before] = 0;
      changed.push(before);
    }
    places[k] = place;
    if (place >= 0 && isSky[place] === 1 && star.light > (starlight[place] as number)) {
      starlight[place] = star.light * (0.9 + 0.1 * hash(k, 3));
      starhue[place] = star.color;
      changed.push(place);
    }
  };
  /** Whether the Sun has gone far enough to be painted again. */
  const moved = ({ x, y }: { x: number; y: number }) =>
    !(Math.hypot(x - shown.x, y - shown.y) < 0.4);

  return {
    ink,
    /** Tells which pixels are open sky. */
    open(pixels: readonly number[]) {
      const foot = new Int16Array(width).fill(-1);
      for (const i of pixels) {
        isSky[i] = 1;
        foot[i % width] = Math.max(foot[i % width] as number, Math.floor(i / width));
      }
      for (const i of pixels) {
        const hangs = (foot[i % width] as number) - Math.floor(i / width) + 1;
        if (hangs > LOFTED) continue;
        over[i] = hangs;
        low.push(i);
      }
    },
    /** Turns the sky to an hour it jumped to. All of it must be painted then. */
    *jump(hour: number, { seen }: Light, tick: number): Steps<void> {
      galaxy = galaxyAt(hour);
      now = tick;
      starlight.fill(0);
      places.fill(-1);
      for (let k = 0; k < stars.length; k++) {
        if (k % MANY === 0) yield;
        move(k, hour);
      }
      changed.length = 0;
      if (seen && moved(seen)) shown = seen;
    },
    /** Turns the sky to the hour, the stars a few at a time. */
    turn(hour: number, light: Light, tick: number) {
      galaxy = galaxyAt(hour);
      now = tick;
      const many = light.stars > 0 ? stars.length : GLOWING;
      for (let k = ((tick % TURNS) + TURNS) % TURNS; k < many; k += TURNS) move(k, hour);
    },
    /** Paints what moved: stars, and the Sun. */
    paint(words: Uint32Array, light: Light) {
      for (const i of changed) if (isSky[i] === 1) words[i] = ink(i, light);
      changed.length = 0;
      if (light.loft > 0.02)
        for (
          let k = ((now % LOFT_TICKS) + LOFT_TICKS) % LOFT_TICKS;
          k < low.length;
          k += LOFT_TICKS
        )
          words[low[k] as number] = ink(low[k] as number, light);
      const { seen } = light;
      if (!seen || !moved(seen)) return;
      const reach = sunRadius + 4;
      for (const at of [shown, seen]) {
        if (Number.isNaN(at.x)) continue;
        const [left, right] = [
          Math.max(0, Math.floor(at.x - reach)),
          Math.min(width - 1, at.x + reach),
        ];
        const [top, foot] = [
          Math.max(0, Math.floor(at.y - reach)),
          Math.min(height - 1, at.y + reach),
        ];
        for (let y = top; y <= foot; y++)
          for (let x = left; x <= right; x++) {
            const i = y * width + x;
            // Round, as the Sun is: a square would show in the glow while the day is played.
            const inside = (x + 0.5 - at.x) ** 2 + (y + 0.5 - at.y) ** 2 < reach * reach;
            if (inside && isSky[i] === 1) words[i] = ink(i, light);
          }
      }
      shown = seen;
    },
    /** Stars swell a little, and fade. */
    glimmer(layer: Layer, tick: number) {
      for (let k = 0; k < GLOWING; k++) {
        const pixel = places[k] as number;
        if (pixel < 0 || isSky[pixel] === 0) continue;
        const glow = glows(k, tick);
        if (glow === 0) continue;
        const { light, color } = stars[k] as Star;
        const share = glow * (0.62 + 0.8 * light);
        layer.shine(pixel, strongest[color] as number, share, (i) => isSky[i] === 1);
      }
    },
  };
}
