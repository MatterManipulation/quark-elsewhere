import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { type Light, lightAt, type Mood } from "./farshore-light.ts";
import { makeRingedPlanet, type RingedPlanet } from "./farshore-planet.ts";
import { layered, smooth, sweep } from "./noise.ts";
import { quietLight } from "./quiet.ts";
import type { Scene } from "./SceneStage.tsx";
import { spectrum } from "./spectrum.ts";

const { hash, mix, pack, rgb, seeded, threshold, tinter } = pixelArt;
type Rgb = pixelArt.Rgb;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;
const between = (a: Rgb, b: Rgb, by: number): Rgb => [
  lerp(a[0], b[0], by),
  lerp(a[1], b[1], by),
  lerp(a[2], b[2], by),
];
const TURN = Math.PI * 2;

/** Where things stand, as shares of the stage: the planet over a low horizon,
 * the lake below it, and the near bank at the foot. */
const PLACE = { size: 0.31, narrow: 0.46, x: 0.62, y: 0.345 } as const;
const HORIZON = 0.7;
const WATER = 0.735;
/** The sun's radius, as a share of the stage's height. */
const SUN = 0.026;
/** How often the light is set anew, in hours: every four minutes. */
const STEP = 1 / 15;
const STEPS = 24 / STEP;
/** How wide the eye sees: the stage's width is this many lengths of it, over. */
const EYE = 0.42;

/** The far peaks, from the left: where, how high over the horizon, how wide, and how sharp. */
const PEAKS = [
  [0.01, 0.17, 0.07, 1.4],
  [0.075, 0.1, 0.06, 1.1],
  [0.125, 0.145, 0.04, 1.7],
  [0.27, 0.05, 0.06, 1.1],
  [0.335, 0.105, 0.03, 1.7],
  [0.38, 0.055, 0.06, 1.1],
  [0.48, 0.04, 0.07, 1.1],
  [0.555, 0.08, 0.026, 1.8],
  [0.6, 0.048, 0.06, 1.1],
  [0.7, 0.04, 0.07, 1.1],
  [0.985, 0.12, 0.07, 1.4],
] as const;

/** The islands that hang over the lake: where, how wide and deep, in heights of the stage. */
const ISLANDS = [
  { x: 0.155, y: 0.3, wide: 0.115, deep: 0.16, seed: 3, falls: 0.55, tower: true },
  { x: 0.3, y: 0.165, wide: 0.055, deep: 0.085, seed: 8, falls: -0.4, tower: false },
  { x: 0.045, y: 0.175, wide: 0.036, deep: 0.055, seed: 14, falls: 0, tower: false },
] as const;

/** The traveller and a cat: `#` cloak, `/` its lit edge, `h` hair, `|` the staff
 * with its lamp `o`, `*` the cat, `+` its lit fur. */
const TRAVELLERS = [
  "....hh..o............",
  "...hhhh.o............",
  "...hhhh.|............",
  "....hh..|............",
  "..//##..|............",
  "..//###.|............",
  ".///####|............",
  ".///###.|......+...+.",
  ".///###.|......+*.+*.",
  ".//####.|......+****.",
  ".//####.|......+****.",
  "///####.|..+*..+****.",
  "///#####|.+*....+***.",
  "///#####|.+*...+****.",
  "///#####|.+**.+*****.",
  "////####|..+********.",
  "////####|...+*******.",
  "////####|...+*.+*+**.",
] as const;

/** What things are made of; a pixel of a layer names one by its place here, and 0 is nothing. */
const STUFFS = [
  "none",
  "rock",
  "marble",
  "grass",
  "bark",
  "cloth",
  "fur",
  "rose",
  "gold",
  "white",
  "window",
  "heart",
] as const;
type Stuff = Exclude<(typeof STUFFS)[number], "none">;
const PETALS = ["rose", "gold", "white"] as const;

/** A part of the picture as what it is made of and how light falls on it, not
 * its colours, so any hour's light can be laid on it. */
interface Layer {
  width: number;
  height: number;
  /** Where its left edge stands on the stage. */
  left: number;
  stuff: Uint8Array;
  /** Its light from above and its own shape, −0.5 to 1.5 as 0–255. */
  base: Uint8Array;
  /** The light it gains when lit from the left, and loses from the right. */
  side: Int8Array;
  /** How near it is, 0–255: far things take the sky's colour. */
  near: Uint8Array;
  /** The mist that stands before it. */
  mist: Uint8Array;
  words: Uint32Array;
}
const layerOf = (width: number, height: number, left = 0): Layer => ({
  width,
  height,
  left,
  stuff: new Uint8Array(width * height),
  base: new Uint8Array(width * height),
  side: new Int8Array(width * height),
  near: new Uint8Array(width * height),
  mist: new Uint8Array(width * height),
  words: new Uint32Array(width * height),
});
const put = (
  layer: Layer,
  x: number,
  y: number,
  stuff: Stuff,
  light: number,
  side: number,
  near: number,
  mist = 0,
) => {
  if (x < 0 || y < 0 || x >= layer.width || y >= layer.height) return;
  const i = y * layer.width + x;
  layer.stuff[i] = STUFFS.indexOf(stuff);
  layer.base[i] = Math.round(clamp((light + 0.5) / 2) * 255);
  layer.side[i] = Math.round(Math.max(-1, Math.min(1, side)) * 127);
  layer.near[i] = Math.round(near * 255);
  layer.mist[i] = Math.round(mist * 255);
};

/** A light that shows in the dark: where, how far it reaches, and its own slow beat. */
interface Glow {
  x: number;
  y: number;
  reach: number;
  tone: number;
  strong: number;
  beat: number;
}

/** A shore on one of the ringed planet's moons, through its day and night: the
 * planet over the hills and again in the lake, islands that hang in the air, a
 * white city by its gate, blossom, and two friends who have stopped to look. */
export function createFarShore(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Scene {
  const dark = palette.mode === "dark";
  const tint = tinter(palette);
  const hues = spectrum(palette);
  const count = width * height;
  const unit = Math.min(height / 360, width / 330);
  const horizon = Math.round(height * HORIZON);
  const water = Math.round(height * WATER);
  const at = (x: number, y: number) => y * width + x;
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;
  const pale = dark ? palette.bright_foreground : palette.background;

  // The day lies under windows whole, so its light is held to what their words need.
  const reads = quietLight(palette, [[hues(0.52), 0.96]]);
  const calm = small ? reads : lerp(1, reads, 0.3);
  const paint = (color: string, share: number): Rgb => tint(color, share * calm);

  /** `color` over a pixel already painted, by `share`. */
  const blend = (under: number, r: number, g: number, b: number, share: number) => {
    const keep = 1 - share;
    return (
      ((255 << 24) |
        ((((under >> 16) & 255) * keep + b * share) << 16) |
        ((((under >> 8) & 255) * keep + g * share) << 8) |
        ((under & 255) * keep + r * share)) >>>
      0
    );
  };
  /** The lights of the picture, one a hue, to lay over what is there. */
  const LIGHTS = 33;
  const lights = Array.from({ length: LIGHTS }, (_, tone) =>
    paint(mix(pale, hues(tone / (LIGHTS - 1)), dark ? 0.45 : 0.5), 0.96),
  );
  const lay = (under: number, tone: number, share: number) => {
    const [r, g, b] = lights[Math.round(clamp(tone) * (LIGHTS - 1))] as Rgb;
    return blend(under, r, g, b, clamp(share));
  };

  // ---- What there is, once for every hour.

  const rough = (x: number, scale: number, seed: number) =>
    sweep((x / unit) * scale, 0.5, 4, seed) - 0.5;
  const land = layerOf(width, height);
  const footMist = (y: number, foot: number, deep: number) => smooth(foot - deep, foot, y) * 0.75;
  const peakAt = (x: number) => {
    const u = x / width;
    let up = 0.01 + 0.02 * (rough(x, 0.03, 211) + 0.5);
    let own = -1;
    for (const [place, high, wide, sharp] of PEAKS) {
      const off = Math.abs(u - place + rough(x, 0.09, 217) * 0.014) / wide;
      if (off >= 1) continue;
      const here = high * (1 - off) ** sharp * (1 + rough(x, 0.35, 223) * 0.14);
      if (here > up) [up, own] = [here, place];
    }
    return { up, own };
  };
  for (let x = 0; x < width; x++) {
    const { up, own } = peakAt(x);
    const crest = horizon - up * height;
    for (let y = Math.max(0, Math.ceil(crest)); y < water; y++) {
      const [u, v] = [x / unit, y / unit];
      const bend = sweep(u * 0.06, v * 0.06, 3, 227) - 0.5;
      const face = (from: number) =>
        sweep((u + from) * 0.1 + bend * 3, v * 0.07 + bend * 2, 4, 229);
      const slope = (face(1.5) - face(-1.5)) * 2;
      // Each side of a peak is lit in its own half of the day.
      const flank = own < 0 ? 0 : x / width + bend * 0.02 < own ? 0.27 : -0.27;
      const snow = up > 0.09 && y - crest < (up - 0.075) * height * (0.34 + bend);
      put(
        land,
        x,
        y,
        snow ? "marble" : "rock",
        0.38 + (snow ? 0.4 : 0),
        slope + flank,
        0.3,
        footMist(y, water, 34 * unit),
      );
    }
  }

  // The city, slender and white, and its gate: a ring as big as a hill, with light standing in it.
  const film: { i: number; share: number; beat: number }[] = [];
  const lamps: Glow[] = [];
  {
    const [gx, gy, big] = [width * 0.836, horizon + 2 * unit, 50 * unit];
    for (let y = Math.floor(gy - big - 2); y < water; y++)
      for (let x = Math.floor(gx - big - 2); x <= gx + big + 2; x++) {
        if (!on(x, y)) continue;
        const [dx, dy] = [(x - gx) / big, (gy - y) / big];
        const out = Math.hypot(dx, dy);
        if (out > 1) continue;
        if (out < 0.89) {
          const share =
            0.1 +
            0.16 * smooth(0.45, 0.89, out) +
            0.12 * (sweep(dx * 3, dy * 3 + out * 2, 3, 239) - 0.5);
          if (land.stuff[at(x, y)] === 0) film.push({ i: at(x, y), share, beat: out });
          continue;
        }
        const seam = Math.abs(((Math.atan2(dy, dx) * 24) / Math.PI) % 1) < 0.07 ? -0.25 : 0;
        const lip = out > 0.975 || out < 0.905 ? 0.12 : 0;
        put(land, x, y, "marble", 0.62 + lip + seam, -dx * 0.4 * (out > 0.945 ? 1 : -1), 0.55);
      }
    const next = seeded(0xc17e);
    for (let tower = 0; tower < 17; tower++) {
      const tx = Math.round(width * (0.72 + 0.25 * next()));
      const tall = (9 + 30 * next() ** 2) * unit;
      const wide = Math.max(1, Math.round((0.8 + next() * 1.5) * unit));
      for (let up = 0; up < tall; up++) {
        const y = Math.round(water - 3 * unit - up);
        const top = up / tall;
        const half = top > 0.86 ? 0 : top > 0.72 && top < 0.8 ? wide + 1 : wide;
        for (let side = -half; side <= half; side++) {
          const lit = up % 3 === 1 && side === (up % 2 === 0 ? 0 : -1) && top < 0.72 && wide > 0;
          put(
            land,
            tx + side,
            y,
            lit ? "window" : "marble",
            0.6,
            -(side / (half + 0.5)) * 0.4,
            0.6,
            footMist(y, water, 9 * unit) * (lit ? 0.3 : 1),
          );
        }
      }
      if (tower % 3 === 0)
        lamps.push({
          x: tx,
          y: Math.round(water - 3 * unit - tall),
          reach: 5 * unit,
          tone: 0.62,
          strong: 0.6,
          beat: next(),
        });
    }
  }
  // Green hills along the far shore, with round-headed trees, singly and in woods.
  for (let x = 0; x < width; x++) {
    const u = x / width;
    const sides = smooth(0.42, 0.02, u) * 0.06 + smooth(0.8, 1, u) * 0.03;
    const rise =
      (0.012 + sides * (0.7 + rough(x, 0.022, 231) * 1.5) + rough(x, 0.09, 233) * 0.012) * height;
    let tree = 0;
    let across = 0;
    for (let from = -4; from <= 4; from++) {
      const cx = x + from;
      const wood = 0.2 * smooth(0.5, 0.7, sweep((cx / unit) * 0.03, 7.5, 2, 235));
      if (hash(cx, 21) < 0.93 - wood) continue;
      const r = (1.6 + 2.2 * hash(cx, 22)) * unit;
      const tall = Math.sqrt(Math.max(0, r * r - from * from)) + r * 0.7;
      if (Math.abs(from) < r && tall > tree) [tree, across] = [tall, from / r];
    }
    const crest = water - Math.max(1, rise) - tree;
    for (let y = Math.max(0, Math.ceil(crest)); y < water; y++) {
      const roll = sweep((x / unit) * 0.05, (y / unit) * 0.16, 3, 237) - 0.5;
      const wooded = y < crest + tree;
      const light = wooded
        ? 0.42 - ((y - crest) / Math.max(1, tree)) * 0.4
        : 0.5 + roll * 1.5 + (y - crest - tree < 1.4 ? 0.3 : 0);
      put(
        land,
        x,
        y,
        "grass",
        light,
        wooded ? across * 0.3 : 0,
        0.62,
        footMist(y, water, 7 * unit),
      );
    }
  }

  // The islands, each a layer of its own, as they rise and settle on the air. Upright
  // stages have no room beside the planet for the great one.
  const islands = ISLANDS.filter(({ tower }) => !tower || width > height).map((island) => {
    const half = Math.round(island.wide * 360 * unit);
    const deep = Math.round(island.deep * 360 * unit);
    const lift = Math.round(18 * unit);
    const left = Math.round(width * island.x) - half;
    const layer = layerOf(half * 2 + 1, Math.ceil(deep * 1.4) + lift + 1, left);
    const { width: w, height: h } = layer;
    const near = 0.72;
    const crown = (dx: number) =>
      lift + (rough(dx + island.seed * 90, 0.07, 241) * 8 + (dx / half) ** 2 * 4) * unit;
    for (let x = 0; x < w; x++) {
      const dx = x - half;
      const off = Math.abs(dx) / half;
      const top = crown(dx);
      // Roots of rock, longest under its middle.
      const roots = sweep((dx / unit) * 0.13 + island.seed * 7, 0.5, 3, 247);
      const root = (1 - off ** 1.3) * (0.3 + 1.1 * smooth(0.3, 0.85, roots));
      const foot = lift + 4 * unit + root * deep * (1 - 0.35 * off);
      for (let y = Math.max(0, Math.ceil(top)); y < Math.min(h, foot); y++) {
        const [u, v] = [dx / unit + island.seed * 40, y / unit];
        const face = (from: number) => sweep((u + from) * 0.15, v * 0.05, 3, 251);
        const slope = (face(1.5) - face(-1.5)) * 3;
        const hang = 3.4 * unit * (0.7 + sweep(u * 0.3, 0.5, 2, 253));
        if (y - top < hang) put(layer, x, y, "grass", 0.85 - (y - top) / hang / 2.2, 0, near);
        else
          put(
            layer,
            x,
            y,
            "rock",
            0.42 - smooth(lift, h, y) * 0.2,
            slope - (dx / half) * 0.16,
            near,
          );
      }
    }
    const next = seeded(island.seed * 977);
    for (let tree = Math.round((half / unit) * 0.42); tree > 0; tree--) {
      const x = Math.round(half * (0.14 + 1.72 * next()));
      const r = (1.6 + 2.4 * next()) * unit * (half > 25 * unit ? 1 : 0.8);
      const y = crown(x - half) - r * 1.1;
      const blossom = next() > 0.62;
      for (let dy = -Math.ceil(r); dy <= r * 1.5; dy++)
        for (let dx = -Math.ceil(r); dx <= r; dx++) {
          const trunk = dy > r * 0.5;
          if (trunk ? dx !== 0 : Math.hypot(dx, dy * 1.15) > r) continue;
          const [px, py] = [x + dx, Math.round(y + dy)];
          if (trunk) put(layer, px, py, "bark", 0.4, 0, near);
          else
            put(
              layer,
              px,
              py,
              blossom ? "rose" : "grass",
              0.62 - (dy * 0.32) / r + (hash(px, py) - 0.5) * 0.4,
              (-dx * 0.2) / r,
              near,
            );
        }
    }
    if (island.tower) {
      const x = half - Math.round(half * 0.26);
      const top = Math.ceil(crown(-half * 0.26));
      for (let up = 0; up < 17 * unit; up++) {
        const wide = up > 14 * unit ? 0 : up > 10 * unit && up < 12.4 * unit ? 2 : 1;
        for (let side = -wide; side <= wide; side++)
          put(
            layer,
            x + side,
            top - up,
            wide === 2 && side !== -2 && side !== 2 ? "window" : "marble",
            0.65,
            -side * 0.25,
            near,
          );
      }
    }
    return { ...island, half, lift, layer, top: Math.round(height * island.y) - lift };
  });

  // The near bank, and what grows on it: a layer of its own, too close to lie in the lake.
  const close = layerOf(width, height);
  const glows: Glow[] = [];
  const plant = (x: number, y: number, stuff: Stuff, light: number, side = 0) =>
    put(close, x, y, stuff, light, side, 1);
  const bank = (x: number) => {
    const u = x / width;
    const rise =
      0.105 * Math.exp(-(((u - 0.245) / 0.13) ** 2)) +
      0.05 * smooth(0.72, 1, u) +
      0.05 * smooth(0.12, 0, u);
    return height * (0.945 - rise) + rough(x, 0.05, 257) * 8 * unit;
  };
  for (let x = 0; x < width; x++) {
    const top = bank(x);
    for (let y = Math.max(0, Math.ceil(top)); y < height; y++) {
      const [u, v] = [x / unit, y / unit];
      const roll = sweep(u * 0.035, v * 0.08, 3, 261) - 0.5;
      const blade = sweep(u * 0.9 + v * 0.25, v * 0.22, 2, 263) - 0.5;
      const deep = smooth(0, 60 * unit, y - top);
      plant(
        x,
        y,
        "grass",
        0.6 - deep * 0.42 + roll * 0.9 + blade * 0.55 + (y - top < 1.4 ? 0.25 : 0),
      );
    }
    if (hash(x, 5) > 0.35) {
      const tall = (2 + 6 * hash(x, 6) ** 2) * unit;
      const lean = (hash(x, 7) - 0.35) * 0.8;
      for (let up = 0; up < tall; up++)
        plant(Math.round(x + lean * up), Math.ceil(top) - up, "grass", 0.4 + 0.55 * (up / tall));
    }
  }

  // Flowers, in drifts of one kind each.
  for (let x = 0; x < width; x++)
    for (let y = Math.ceil(bank(x)) + 1; y < height; y++) {
      const drift = sweep((x / unit) * 0.04, (y / unit) * 0.11, 2, 291);
      const depth = (y - bank(x)) / (height - bank(x));
      if (depth < 0.16 && Math.abs(x / width - 0.265) < 0.045) continue;
      if (hash(x + 9000, y) > (0.01 + 0.13 * smooth(0.5, 0.74, drift)) * (0.45 + depth)) continue;
      const which = Math.floor(sweep((x / unit) * 0.022, (y / unit) * 0.03 + 3, 2, 293) * 9.99) % 3;
      const kind = PETALS[which] as Stuff;
      plant(x, y, kind, 0.95);
      if (depth < 0.45 || hash(x, y + 5) < 0.5 || unit < 0.7) continue;
      plant(x - 1, y, kind, 0.7, 0.2);
      plant(x + 1, y, kind, 0.7, -0.2);
      plant(x, y - 1, kind, 1);
      plant(x, y + 1, kind, 0.35);
      plant(x, y, "heart", 0.9);
      if (hash(x, y + 13) > 0.86)
        glows.push({
          x,
          y,
          reach: 6 * unit,
          tone: which === 0 ? 0.99 : 0.55,
          strong: 0.45,
          beat: hash(y, x),
        });
    }

  type Point = readonly [number, number];
  /** A stem from `from` to `to`, bowed toward `by`, spreading where it meets the ground. */
  const stem = (from: Point, by: Point, to: Point, thick: number, thin: number, stuff: Stuff) => {
    const long = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) * 1.6);
    for (let step = 0; step <= long; step++) {
      const f = step / long;
      const [a, b, c] = [(1 - f) ** 2, 2 * f * (1 - f), f * f];
      const [cx, cy] = [a * from[0] + b * by[0] + c * to[0], a * from[1] + b * by[1] + c * to[1]];
      const r = lerp(thick, thin, f) * (1 + 0.7 * Math.exp(-f * 22));
      for (let y = Math.floor(cy - r); y <= cy + r; y++)
        for (let x = Math.floor(cx - r); x <= cx + r; x++) {
          if (Math.hypot(x - cx, y - cy) > r + 0.2) continue;
          const grain = r > 2 ? sweep(x * 0.6, y * 0.09, 2, 299) - 0.5 : 0;
          plant(x, y, stuff, 0.42 + grain, (-(x - cx) / (r + 0.5)) * 0.42);
        }
    }
  };
  /** A blossom tree: a bowed trunk under tiers of round, flowering crowns. */
  const tree = (
    foot: number,
    tall: number,
    bow: number,
    crown: number,
    kind: Stuff,
    seed: number,
  ) => {
    const base = bank(foot) + 3 * unit;
    const [x0, y0] = [foot + bow, base - tall];
    stem(
      [foot, base],
      [foot - bow * 0.5, base - tall * 0.55],
      [x0, y0],
      crown * 0.12,
      crown * 0.05,
      "bark",
    );
    const next = seeded(seed);
    const puffs = Array.from({ length: 11 }, (_, puff) => {
      const angle = puff * 2.39996 + next();
      const out = puff === 0 ? 0 : 0.35 + 0.65 * next();
      return {
        x: x0 + Math.cos(angle) * out * crown,
        y: y0 + Math.sin(angle) * out * crown * 0.5 + crown * 0.08,
        r: crown * (0.34 + 0.24 * next()) * (1.1 - out * 0.35),
      };
    }).sort((a, b) => a.y - b.y);
    for (const { x: px, y: py } of puffs)
      stem(
        [x0 - bow * 0.2, y0 + tall * 0.2],
        [(x0 + px) / 2, y0 + crown * 0.3],
        [px, py],
        crown * 0.045,
        0.6,
        "bark",
      );
    for (const { x: cx, y: cy, r } of puffs)
      for (let y = Math.floor(cy - r); y <= cy + r * 0.8; y++)
        for (let x = Math.floor(cx - r); x <= cx + r; x++) {
          const [dx, dy] = [(x - cx) / r, (y - cy) / (r * 0.8)];
          if (Math.hypot(dx, dy) + (hash(x, y + seed) - 0.5) * 0.24 > 1) continue;
          const tuft = sweep((x / unit) * 0.34, (y / unit) * 0.34, 2, seed & 63) - 0.5;
          plant(x, y, kind, 0.62 - dy * 0.42 + tuft * 1.25, -dx * 0.24);
        }
    // Boughs that hang, with blossom at their tips.
    for (let bough = 0; bough < 9; bough++) {
      const x = Math.round(x0 + (next() * 2 - 1) * crown * 0.95);
      const long = crown * (0.35 + 0.55 * next());
      const from = Math.round(y0 + crown * 0.42);
      for (let down = 0; down < long; down++) {
        const px = x + Math.round(Math.sin(down * 0.16 + bough) * 0.8);
        if (on(px, from + down) && close.stuff[at(px, from + down)] === 0)
          plant(
            px,
            from + down,
            hash(px, down) > 0.45 ? kind : "grass",
            0.45 + 0.4 * hash(down, bough),
          );
      }
    }
  };
  /** A fern still curled at its tip, round a heart that shines at night. */
  const fern = (foot: number, tall: number, curl: number, side: 1 | -1) => {
    const base = bank(foot) + 2;
    const [x0, y0] = [foot + side * tall * 0.12, base - tall];
    stem(
      [foot, base],
      [foot - side * tall * 0.16, base - tall * 0.6],
      [x0, y0],
      1.4 * unit,
      unit,
      "grass",
    );
    for (let step = 0; step < 220; step++) {
      const f = step / 220;
      const angle = f * TURN * 1.9;
      const r = curl * (1 - f) ** 0.8;
      const [px, py] = [x0 + side * (curl - Math.cos(angle) * r), y0 - Math.sin(angle) * r];
      const thick = lerp(1.1, 0.5, f) * unit;
      for (let y = Math.floor(py - thick); y <= py + thick; y++)
        for (let x = Math.floor(px - thick); x <= px + thick; x++)
          plant(x, y, f > 0.8 ? "heart" : "grass", 0.7 - (y - py) * 0.2);
    }
    glows.push({
      x: Math.round(x0 + side * curl),
      y: Math.round(y0),
      reach: Math.max(5, curl * 3.4),
      tone: 0.3,
      strong: 0.85,
      beat: hash(Math.round(foot), 3),
    });
  };
  const [w, s] = [width, unit];
  fern(w * 0.148, 34 * s, 7 * s, 1);
  fern(w * 0.35, 21 * s, 5 * s, -1);
  fern(w * 0.375, 14 * s, 3.4 * s, 1);
  fern(w * 0.865, 27 * s, 6 * s, -1);
  tree(w * 0.115, 62 * s, 8 * s, 19 * s, "white", 0x71);
  tree(w * 0.045, 132 * s, 14 * s, 42 * s, "rose", 0x35);
  tree(w * 0.932, 48 * s, -6 * s, 16 * s, "gold", 0x92);
  tree(w * 0.995, 92 * s, -8 * s, 29 * s, "rose", 0x57);

  {
    const size = Math.max(1, Math.round(unit));
    const [left, foot] = [Math.round(width * 0.243), Math.round(bank(width * 0.262)) + 2];
    const marks: Record<string, readonly [Stuff, number]> = {
      "#": ["cloth", 0.1],
      "/": ["cloth", 0.95],
      h: ["bark", 0.35],
      "|": ["bark", 0.9],
      o: ["window", 0.9],
      "*": ["fur", 0],
      "+": ["fur", 1],
    };
    TRAVELLERS.forEach((line, row) => {
      for (let column = 0; column < line.length; column++) {
        const mark = marks[line[column] as string];
        if (!mark) continue;
        for (let sy = 0; sy < size; sy++)
          for (let sx = 0; sx < size; sx++)
            plant(
              left + column * size + sx,
              foot - (TRAVELLERS.length - row) * size + sy,
              mark[0],
              mark[1],
            );
      }
    });
    glows.push({
      x: left + 8 * size,
      y: foot - TRAVELLERS.length * size,
      reach: 24 * unit,
      tone: 0.64,
      strong: 0.95,
      beat: 0.35,
    });
  }

  // Clouds: a long bank that drifts round. Each is heaped from round puffs on a
  // flat foot, the far ones small and low, with combed wisps high above.
  const LONG = 1024;
  const cloudShare = new Uint8Array(LONG * horizon);
  const cloudBase = new Uint8Array(LONG * horizon);
  const cloudSide = new Int8Array(LONG * horizon);
  const cloudTone = new Uint8Array(LONG * horizon);
  {
    const cells = Math.max(6, Math.round(LONG / (95 * unit)));
    for (let y = 0; y < horizon; y++)
      for (let x = 0; x < LONG; x++) {
        const comb = layered((x / LONG) * cells, y / (9 * unit), cells, 4, 321);
        const thin = smooth(0.56, 0.8, comb) * smooth(0.66, 0.2, y / horizon);
        cloudShare[y * LONG + x] = Math.round(thin * 90);
        cloudBase[y * LONG + x] = 235;
      }
    const next = seeded(0xc10d);
    const puff = (cx: number, cy: number, across: number, foot: number, size: number) => {
      const low = Math.min(horizon - 1, foot + size * 0.05, cy + across);
      for (let y = Math.max(0, Math.floor(cy - across)); y <= low; y++)
        for (let x = Math.floor(cx - across); x <= cx + across; x++) {
          const [dx, dy] = [(x - cx) / across, (y - cy) / across];
          const fray = (sweep(x / (7 * unit), y / (7 * unit), 3, 313) - 0.5) * 0.5;
          const out = Math.hypot(dx, dy) + fray;
          if (out > 1) continue;
          const i = y * LONG + (((x % LONG) + LONG) % LONG);
          const sink = smooth(foot - size * 0.34, foot, y);
          const share =
            smooth(1, 0.86, out) * (1 - 0.55 * smooth(foot - size * 0.1, foot + size * 0.05, y));
          if (share > 0.5 || (cloudShare[i] as number) < 100) {
            cloudBase[i] = Math.round(clamp(0.74 - dy * 0.3 - sink * 0.42 + fray * 0.3) * 255);
            cloudSide[i] = Math.round(-dx * 0.2 * 127);
          }
          cloudShare[i] = Math.max(cloudShare[i] as number, Math.round(share * 240));
        }
    };
    const many = Math.round(LONG / (62 * unit));
    const heaps = Array.from({ length: many }, (_, index) => {
      const near = next() ** 1.6;
      return {
        x: ((index + next() * 0.8) / many) * LONG,
        foot: horizon * (0.985 - near * 0.2),
        size: (17 + 34 * near) * unit,
      };
    }).sort((a, b) => a.size - b.size);
    for (const { x, foot, size } of heaps) {
      const puffs = Array.from({ length: 13 + Math.round(size / (4 * unit)) }, () => {
        const off = (next() + next() - 1) * 1.7;
        const high = Math.max(0, 1 - Math.abs(off) * 0.72);
        const r = (0.16 + 0.3 * high * (0.5 + 0.5 * next())) * size;
        return { off, up: next() * high * 0.85, r };
      }).sort((a, b) => b.up - a.up);
      for (const { off, up, r } of puffs)
        puff(x + off * size, foot - r * 0.55 - up * size, r, foot, size);
    }
    // A small chink shut in by puffs closes in shade, or a ring behind would glint through it.
    const open = (i: number) => (cloudShare[i] as number) < 100;
    const reached = new Uint8Array(cloudShare.length);
    for (let start = 0; start < cloudShare.length; start++) {
      if (reached[start] || !open(start)) continue;
      const chink = [start];
      reached[start] = 1;
      for (let n = 0; n < chink.length; n++) {
        const i = chink[n] as number;
        const x = i & (LONG - 1);
        const row = i - x;
        const beside = [row + ((x + 1) & (LONG - 1)), row + ((x - 1) & (LONG - 1))];
        for (const next of [...beside, i - LONG, i + LONG])
          if (next >= 0 && next < reached.length && !reached[next] && open(next)) {
            reached[next] = 1;
            chink.push(next);
          }
      }
      if (chink.length > 700 * unit * unit) continue;
      for (const i of chink.sort((a, b) => a - b)) {
        cloudBase[i] = Math.round(0.97 * (cloudBase[i - LONG] ?? 128));
        cloudShare[i] = 240;
      }
    }
  }

  // The sky's own unevenness, and the river of far stars that shows in it at night.
  const drifts = new Int8Array(width * water);
  const river = new Uint8Array(width * water);
  for (let y = 0; y < water; y++)
    for (let x = 0; x < width; x++) {
      const [u, v] = [x / height, y / height];
      drifts[at(x, y)] = Math.round((sweep(u * 1.4, v * 3, 3, 207) - 0.5) * 127);
      const across = (v - 0.62 + u * 0.42 + (sweep(u * 2, v * 2, 3, 331) - 0.5) * 0.24) / 0.15;
      const clots = smooth(0.3, 0.75, sweep(u * 6, v * 6, 4, 337));
      river[at(x, y)] = Math.round(255 * Math.exp(-across * across) * (0.35 + 0.65 * clots));
    }
  const next = seeded(0xfa25);
  const stars = Array.from({ length: Math.round((width * horizon) / 260) }, () => {
    const [x, y] = [Math.floor(next() * width), Math.floor(next() ** 1.25 * horizon)];
    return {
      x,
      y,
      share: (0.3 + 0.7 * next() ** 3) * (1 - 0.75 * (y / horizon) ** 2),
      bright: next() > 0.955,
      beat: next(),
    };
  });

  // ---- The light, set anew every couple of minutes.

  const SKIES = 40;
  const HEIGHTS = [0, 0.3, 0.55, 0.74, 0.88, 1] as const;
  const rose = mix(hues(0.98), hues(0.02), 0.55);
  /** Each mood's sky from overhead to the sun, and the tint it lays on the ground and how much. */
  const moods: Record<Mood, { sky: readonly Rgb[]; grade: Rgb; by: number; low: number }> = dark
    ? {
        night: {
          sky: [
            paint(hues(0.05), 0.2),
            paint(hues(0.07), 0.27),
            paint(hues(0.12), 0.36),
            paint(hues(0.22), 0.46),
            paint(hues(0.34), 0.56),
            paint(hues(0.5), 0.7),
          ],
          grade: paint(hues(0.07), 0.27),
          by: 0.6,
          low: 0.62,
        },
        dawn: {
          sky: [
            paint(hues(0.1), 0.56),
            paint(hues(0.21), 0.66),
            paint(hues(0.37), 0.76),
            paint(hues(0.52), 0.84),
            paint(hues(0.64), 0.9),
            paint(mix(hues(0.55), pale, 0.5), 0.97),
          ],
          grade: paint(hues(0.66), 0.8),
          by: 0.06,
          low: 0.6,
        },
        noon: {
          sky: [
            paint(hues(0.12), 0.74),
            paint(hues(0.18), 0.8),
            paint(hues(0.26), 0.86),
            paint(hues(0.36), 0.9),
            paint(hues(0.45), 0.94),
            paint(mix(hues(0.5), pale, 0.4), 0.98),
          ],
          grade: paint(mix(hues(0.4), pale, 0.4), 0.95),
          by: 0.1,
          low: 0.62,
        },
        dusk: {
          sky: [
            paint(hues(0.02), 0.46),
            paint(mix(hues(0.02), rose, 0.45), 0.56),
            paint(rose, 0.66),
            paint(hues(0.88), 0.76),
            paint(hues(0.72), 0.88),
            paint(mix(hues(0.58), pale, 0.6), 0.97),
          ],
          grade: paint(mix(rose, hues(0.85), 0.5), 0.6),
          by: 0.26,
          low: 0.66,
        },
      }
    : {
        night: {
          sky: [
            paint(hues(0.04), 0.62),
            paint(hues(0.06), 0.56),
            paint(hues(0.09), 0.5),
            paint(hues(0.14), 0.42),
            paint(hues(0.22), 0.34),
            paint(hues(0.4), 0.26),
          ],
          grade: paint(hues(0.05), 0.62),
          by: 0.45,
          low: 0.62,
        },
        dawn: {
          sky: [
            paint(hues(0.1), 0.6),
            paint(hues(0.21), 0.5),
            paint(hues(0.37), 0.4),
            paint(hues(0.52), 0.34),
            paint(hues(0.64), 0.46),
            paint(pale, 0.9),
          ],
          grade: paint(hues(0.66), 0.4),
          by: 0.06,
          low: 0.6,
        },
        noon: {
          sky: [
            paint(hues(0.12), 0.6),
            paint(hues(0.17), 0.5),
            paint(hues(0.23), 0.4),
            paint(hues(0.32), 0.3),
            paint(hues(0.42), 0.22),
            paint(pale, 0.9),
          ],
          grade: paint(pale, 0.9),
          by: 0.08,
          low: 0.62,
        },
        dusk: {
          sky: [
            paint(hues(0.02), 0.56),
            paint(mix(hues(0.02), rose, 0.5), 0.5),
            paint(rose, 0.44),
            paint(hues(0.86), 0.44),
            paint(hues(0.7), 0.5),
            paint(pale, 0.9),
          ],
          grade: paint(mix(rose, hues(0.85), 0.5), 0.5),
          by: 0.24,
          low: 0.66,
        },
      };
  const green = mix(palette.green, hues(0.3), 0.75);
  /** Each stuff in its own shade and in full sun, and how far it shines by itself at night. */
  const stuffs: Record<Stuff, readonly [shade: Rgb, sunlit: Rgb, shines: number]> = {
    rock: [
      paint(mix(hues(0.08), hues(0.97), 0.78), dark ? 0.56 : 0.6),
      paint(hues(0.52), dark ? 0.88 : 0.34),
      0,
    ],
    marble: [
      paint(mix(hues(0.1), hues(0.5), 0.5), dark ? 0.6 : 0.42),
      paint(mix(pale, hues(0.55), dark ? 0.5 : 1), dark ? 0.92 : 1),
      0.12,
    ],
    grass: [
      paint(mix(green, hues(0.14), 0.66), dark ? 0.5 : 0.78),
      paint(
        mix(mix(green, palette.yellow, 0.52), palette.bright_foreground, dark ? 0.86 : 1),
        dark ? 0.9 : 0.6,
      ),
      0,
    ],
    bark: [
      paint(mix(hues(0.04), hues(0.95), 0.5), dark ? 0.34 : 0.85),
      paint(hues(0.72), dark ? 0.66 : 0.6),
      0,
    ],
    cloth: [paint(hues(0.94), dark ? 0.62 : 0.85), paint(hues(0.74), 0.92), 0.3],
    fur: [paint(mix(hues(0.05), hues(0.12), 0.6), dark ? 0.4 : 0.95), paint(hues(0.44), 0.96), 0],
    rose: [
      paint(mix(palette.magenta, hues(0.98), 0.5), dark ? 0.5 : 0.8),
      paint(mix(pale, hues(0.99), 0.42), 0.92),
      0.34,
    ],
    gold: [paint(hues(0.86), dark ? 0.6 : 0.8), paint(hues(0.62), 0.94), 0.34],
    white: [
      paint(mix(hues(0.1), hues(0.5), 0.4), dark ? 0.6 : 0.5),
      paint(mix(pale, hues(0.5), dark ? 0.6 : 1), 0.96),
      0.32,
    ],
    // Dark panes by day, and lamplight behind them at night (`relight`).
    window: [paint(hues(0.08), dark ? 0.5 : 0.6), paint(hues(0.14), dark ? 0.6 : 0.5), 0],
    heart: [paint(hues(0.7), 0.8), paint(hues(0.6), 0.96), 0.85],
  };
  const lamplight = paint(mix(pale, hues(0.64), 0.35), 0.98);
  const CLOUDS = 12;
  const cloudStops: readonly [Rgb, Rgb, Rgb] = [
    paint(mix(hues(0.98), hues(0.2), 0.22), dark ? 0.72 : 0.36),
    paint(hues(0.55), dark ? 0.86 : 0.24),
    paint(mix(pale, hues(0.5), dark ? 0.6 : 1), dark ? 0.98 : 1),
  ];

  const sky = new Uint32Array(count);
  let light: Light = lightAt(hourAt(0));
  let skies: Rgb[] = [];
  let cloudInks: Rgb[] = [];
  let clearWater: Rgb = [0, 0, 0];
  let wings = 0;
  const sun = { x: 0, y: 0, size: height * SUN };
  /** The sky's place on its ramp at a point: brighter low down, and toward the sun. */
  const FALL = Float32Array.from({ length: water + 1 }, (_, y) =>
    Math.exp((-Math.max(0, horizon - y) / horizon) * 1.5),
  );
  const NEAR = Float32Array.from({ length: 512 }, (_, i) => Math.exp((-i / 128) * 3.6));
  let low = 0;
  let glare = 0;
  /** How far a low sun warms what it lights. */
  let ember = 0;
  const skyAt = (x: number, y: number) => {
    const far = Math.hypot(x - sun.x, y - sun.y) / height;
    const by = far < 3.99 ? (NEAR[Math.floor(far * 128)] as number) : 0;
    return 0.02 + low * (FALL[Math.min(water, Math.max(0, y))] as number) + glare * by;
  };
  const graded = (color: Rgb, spared = 0): Rgb => {
    let out = color;
    for (const mood of ["night", "dawn", "noon", "dusk"] as const) {
      const { grade, by } = moods[mood];
      const share = light.moods[mood] * by * (1 - spared);
      if (share > 0) out = between(out, grade, share);
    }
    return out;
  };
  const setLight = (hour: number) => {
    light = lightAt(hour);
    const { seen: at } = light;
    sun.x = width * (0.5 + EYE * (at?.x ?? 99));
    sun.y = horizon - width * EYE * (at?.up ?? 0);
    const names = ["night", "dawn", "noon", "dusk"] as const;
    low = names.reduce((sum, mood) => sum + light.moods[mood] * moods[mood].low, 0);
    // The glow round the sun outlives it by an hour or so.
    glare = at ? 0.46 * smooth(-0.62, 0.02, at.up) * smooth(3, 1.4, Math.abs(at.x)) : 0;
    ember = 0.16 * light.moods.dawn + 0.34 * light.moods.dusk;
    skies = Array.from({ length: SKIES }, (_, step) => {
      const f = step / (SKIES - 1);
      let index = 1;
      while (index < HEIGHTS.length - 1 && f > (HEIGHTS[index] as number)) index++;
      const [from, to] = [HEIGHTS[index - 1] as number, HEIGHTS[index] as number];
      const by = clamp((f - from) / (to - from));
      const color = [0, 0, 0] as [number, number, number];
      for (const mood of names) {
        const ramp = moods[mood].sky;
        const own = between(ramp[index - 1] as Rgb, ramp[index] as Rgb, by);
        for (const channel of [0, 1, 2] as const)
          color[channel] += own[channel] * light.moods[mood];
      }
      return color;
    });
    const inks = cloudStops.map((color) => graded(color, -0.3)) as [Rgb, Rgb, Rgb];
    cloudInks = Array.from({ length: CLOUDS }, (_, step) => {
      const f = step / (CLOUDS - 1);
      return f < 0.5 ? between(inks[0], inks[1], f * 2) : between(inks[1], inks[2], f * 2 - 1);
    });
    clearWater = graded(paint(hues(0.22), dark ? 0.7 : 0.5));
    wings = pack(graded(stuffs.marble[1], 0.4));
  };
  const paintSky = () => {
    const night = 1 - light.day;
    for (let y = 0; y < water; y++)
      for (let x = 0; x < width; x++) {
        const i = at(x, y);
        const disc = Math.hypot(x - sun.x, y - sun.y) < sun.size;
        const place = disc
          ? 1
          : skyAt(x, Math.min(y, horizon)) +
            ((drifts[i] as number) / 127) * 0.05 +
            ((river[i] as number) / 255) * 0.2 * night;
        const step = Math.floor(clamp(place) * (SKIES - 1) + threshold(x, y));
        sky[i] = pack(skies[Math.min(SKIES - 1, step)] as Rgb);
      }
  };
  const paintClouds = () => {
    for (let i = 0; i < cloudTone.length; i++)
      cloudTone[i] = Math.round(
        clamp((cloudBase[i] as number) / 255 - ((cloudSide[i] as number) / 127) * light.side) * 255,
      );
  };
  const LIT = 8;
  const relight = (layer: Layer) => {
    // Every stuff at every light, then the air before it by how far off it is.
    const night = 1 - light.day;
    const table = STUFFS.map((name) => {
      if (name === "none") return [];
      const [shade, sunlit, shines] = stuffs[name];
      const [a, b] = [graded(shade, shines), graded(sunlit, shines)];
      return Array.from({ length: LIT + 1 }, (_, lit) => {
        const own = between(a, b, lit / LIT);
        return name === "window" ? between(own, lamplight, night * 0.92) : own;
      });
    });
    const haze = Array.from({ length: layer.width }, (_, x) => {
      const place = clamp(skyAt(x + layer.left, horizon - 2));
      return [
        skies[Math.round(place * (SKIES - 1) * 0.94)] as Rgb,
        skies[Math.round(place * (SKIES - 1))] as Rgb,
      ] as const;
    });
    // From overhead at midday the ground takes more light, and at night less.
    const over = 0.09 * light.moods.noon - 0.12 * light.moods.night - 0.13 * light.behind;
    const contrast = 1 - 0.35 * light.moods.night;
    const { width: w, stuff, base, side, near, mist, words } = layer;
    for (let i = 0; i < stuff.length; i++) {
      const kind = stuff[i] as number;
      if (kind === 0) continue;
      const x = i % w;
      const y = (i - x) / w;
      const own = ((base[i] as number) / 255) * 2 - 0.5;
      const lit = clamp(own + over + ((side[i] as number) / 127) * (0.26 - light.side * contrast));
      const [r, g, b] = (table[kind] as Rgb[])[
        Math.min(LIT, Math.floor(lit * LIT + threshold(x, y)))
      ] as Rgb;
      const [air, fog] = haze[x] as readonly [Rgb, Rgb];
      const far = (1 - (near[i] as number) / 255) * 0.86;
      let word = blend(
        0,
        r + (air[0] - r) * far,
        g + (air[1] - g) * far,
        b + (air[2] - b) * far,
        1,
      );
      if (mist[i]) {
        const thick = Math.floor(((mist[i] as number) / 255) * 14 + threshold(x + 1, y + 2)) / 14;
        word = blend(word, fog[0], fog[1], fog[2], thick);
      }
      words[i] = word;
    }
  };

  // ---- The scene, put together tick by tick.

  let planet: RingedPlanet;
  let seen: Uint32Array;
  const show = (made: RingedPlanet) => {
    drifted = Number.NaN;
    planet = made;
    seen = new Uint32Array(made.pixels.data.buffer);
  };
  const scene = new Uint32Array(count);
  const bare = rgb(palette.darker_background);
  const bareLight = bare[0] + bare[1] + bare[2];
  const earthshine = lights[Math.round(0.42 * (LIGHTS - 1))] as Rgb;
  const emberInk = lights[Math.round(0.8 * (LIGHTS - 1))] as Rgb;
  const brightness = (word: number) =>
    2 * (word & 255) + 5 * ((word >> 8) & 255) + ((word >> 16) & 255);
  const mixed = (word: number, other: number, share: number) =>
    blend(word, other & 255, (other >> 8) & 255, (other >> 16) & 255, share);
  /** What of the planet is seen at a pixel, over `word`, the sky there. */
  const facing = (word: number, front: number, lit: number, y: number) => {
    const { day } = light;
    const [r, g, b] = [front & 255, (front >> 8) & 255, (front >> 16) & 255];
    const alpha = (front >>> 24) / 255;
    // The nearer the horizon, the more of the air lies over it.
    const through = clearness[y] as number;
    let seenAt: number;
    if (dark) {
      const gain = 1 + 0.14 * day;
      const over = blend(
        word,
        Math.min(255, r * gain),
        Math.min(255, g * gain),
        Math.min(255, b * gain),
        alpha * through,
      );
      // The air before it shines too, so its night can look no darker than the sky, as
      // our own moon's dark side by day; in its sunlit face the dark bands keep.
      seenAt =
        brightness(word) > brightness(over)
          ? mixed(over, word, 0.97 * (1 - (0.72 * lit) / 255))
          : over;
    } else {
      const moon = smooth(0.2, 0.45, Math.abs(r + g + b - bareLight) / 300);
      const sunlit = lit === 1 || alpha < 0.9 ? 0 : Math.max(lit / 255, lit === 0 ? moon : 0);
      seenAt = blend(word, r, g, b, (alpha * (1 - day) + sunlit * day) * through);
    }
    if (lit < 2) return seenAt;
    // The light of this moon falls back on its night and on the shadow over its rings:
    // faint, but enough to tell that both go all the way round.
    if (lit < 200) {
      const faint = (dark ? 0.12 + 0.16 * day : 0.17) * (1 - lit / 200);
      const [er, eg, eb] = earthshine;
      const gain = dark ? 1.9 : 1;
      seenAt = blend(
        seenAt,
        Math.min(255, 0.3 * er + r * gain),
        Math.min(255, 0.3 * eg + g * gain),
        Math.min(255, 0.3 * eb + b * gain),
        faint,
      );
    }
    // A low sun warms its lit side and its rings as it does everything, most near the horizon.
    const warm = ((ember * lit) / 255) * (0.4 + 0.6 * (y / horizon));
    return warm > 0.01 ? blend(seenAt, emberInk[0], emberInk[1], emberInk[2], warm) : seenAt;
  };
  const clearness = Float32Array.from(
    { length: water },
    (_, y) => 0.95 - 0.34 * smooth(0.4, 1, y / horizon) ** 1.3,
  );
  /** The sky as it stands between two steps of the clouds: all but the planet, its
   * rings and moons, whose pixels are painted over it each time. */
  const open = new Uint32Array(count);
  /** The cloud before each pixel of the sky, its colour and, in the top byte, how thick it is. */
  const veils = new Uint32Array(water * width);
  let standing = new Int32Array(0);
  let drifted = Number.NaN;
  const clouded = (word: number, veil: number) =>
    veil === 0
      ? word
      : blend(word, veil & 255, (veil >> 8) & 255, (veil >> 16) & 255, (veil >>> 24) / 250);
  const layOpen = (drift: number) => {
    drifted = drift;
    const night = 1 - light.day;
    const ahead = land.words;
    const { still, cover, daylight } = planet;
    const found: number[] = [];
    for (let y = 0; y < water; y++) {
      const clouds = Math.min(horizon - 1, y) * LONG;
      for (let x = 0, i = y * width; x < width; x++, i++) {
        const ground = ahead[i] as number;
        if (ground) {
          open[i] = ground;
          continue;
        }
        const cloud = clouds + ((x + drift) & (LONG - 1));
        const share = cloudShare[cloud] as number;
        let veil = 0;
        if (share > 6) {
          const sunward = Math.hypot(x - sun.x, y - sun.y) / sun.size;
          if (sunward > 1) {
            const lit = Math.floor(
              ((cloudTone[cloud] as number) / 255) * (CLOUDS - 1) + threshold(x, y),
            );
            // Wisps thin out in the dark; a thick cloud hides what is behind it at any hour.
            const own = share < 100 ? (share / 255) * (1 - 0.3 * night) : share / 230;
            const thick = Math.min(1, own) * smooth(0.8, 3, sunward);
            const step = Math.floor(thick * 10 + threshold(x + 2, y + 1));
            if (step > 0) {
              const ink = pack(cloudInks[Math.min(CLOUDS - 1, lit)] as Rgb);
              veil = ((ink & 0xffffff) | ((step * 25) << 24)) >>> 0;
            }
          }
        }
        veils[i] = veil;
        if (cover[i]) {
          found.push(i);
          continue;
        }
        const front = still[i] as number;
        const word = sky[i] as number;
        open[i] = clouded(front ? facing(word, front, daylight[i] as number, y) : word, veil);
      }
    }
    standing = Int32Array.from(found);
  };
  const compose = (tick: number) => {
    // It paints its face and its rings on alternate ticks; here each has every other turn.
    const moving = planet.draw(tick + ((tick >> 2) & 1));
    const night = 1 - light.day;
    const drift = Math.floor(tick / 26);
    const ahead = land.words;
    if (drift !== drifted) layOpen(drift);
    scene.set(open);
    const { daylight } = planet;
    for (let n = 0; n < standing.length; n++) {
      const i = standing[n] as number;
      const y = (i / width) | 0;
      const word = facing(sky[i] as number, seen[i] as number, daylight[i] as number, y);
      scene[i] = clouded(word, veils[i] as number);
    }
    for (const box of moving)
      for (let y = box.y; y < Math.min(water, box.y + box.height); y++)
        for (let x = box.x, i = y * width + x; x < box.x + box.width; x++, i++) {
          const front = seen[i] as number;
          if (ahead[i] || planet.cover[i] || !front) continue;
          scene[i] = clouded(
            facing(sky[i] as number, front, daylight[i] as number, y),
            veils[i] as number,
          );
        }
    if (night > 0.05)
      for (const { x, y, share, bright, beat } of stars) {
        const i = at(x, y);
        if (ahead[i] || (seen[i] as number) >>> 24 > 90) continue;
        const clear = 1 - ((veils[i] as number) >>> 24) / 250;
        // Each swells and settles in its own slow time, the bright ones most.
        const swell = Math.sin(tick / (14 + beat * 34) + beat * 80);
        const seenNow =
          share * night * clear * (bright ? 0.72 + 0.28 * swell : 0.86 + 0.14 * swell);
        scene[i] = lay(scene[i] as number, beat > 0.8 ? 0.68 : 0.4, seenNow);
        if (!bright) continue;
        const long = swell > 0.55 ? 2 : 1;
        for (let out = 1; out <= long; out++)
          for (const [dx, dy] of [
            [out, 0],
            [-out, 0],
            [0, out],
            [0, -out],
          ] as const)
            if (on(x + dx, y + dy) && !ahead[at(x + dx, y + dy)])
              scene[at(x + dx, y + dy)] = lay(
                scene[at(x + dx, y + dy)] as number,
                0.36,
                (seenNow * 0.5) / out,
              );
      }
    islands.forEach((island, index) => {
      const { layer } = island;
      const top = island.top + Math.round(Math.sin(tick / 130 + index * 2.1) * 1.6 * unit);
      for (let y = 0; y < layer.height; y++)
        for (let x = 0; x < layer.width; x++) {
          const word = layer.words[y * layer.width + x] as number;
          const [px, py] = [layer.left + x, top + y];
          if (word && on(px, py) && !ahead[at(px, py)]) scene[at(px, py)] = word;
        }
      if (island.falls === 0) return;
      // Water runs off its edge and is mist before it lands.
      const x0 = layer.left + island.half + Math.round(island.half * island.falls);
      const long = Math.round(92 * unit * Math.max(0.55, island.half / (41 * unit)));
      for (let down = 0; down < long; down++) {
        const f = down / long;
        const wide = 0.7 + f * 3.4 * unit;
        for (let off = -Math.ceil(wide); off <= wide; off++) {
          const [px, py] = [x0 + off, top + island.lift + 1 + down];
          if (!on(px, py) || ahead[at(px, py)]) continue;
          const run = sweep(off * 0.8 + 9, down * 0.15 - tick * 0.2, 2, 271);
          const share =
            (1 - f) ** 1.2 *
            (0.35 + 0.9 * run) *
            (1 - Math.abs(off) / (wide + 0.8)) *
            (1 - 0.45 * night);
          if (share > threshold(px, py) * 0.24)
            scene[at(px, py)] = lay(scene[at(px, py)] as number, lerp(0.3, 0.42, light.day), share);
        }
      }
    });
    if (night > 0.6) {
      // A shooting star, once in a while.
      const CHANCE = 260;
      const which = Math.floor(tick / CHANCE);
      const f = (tick - which * CHANCE) / 9;
      if (hash(which, 71) < 0.42 && f < 1.5) {
        const [x0, y0] = [
          width * (0.05 + 0.5 * hash(which, 72)),
          horizon * (0.05 + 0.3 * hash(which, 73)),
        ];
        for (let tail = 0; tail < 26 * unit; tail++) {
          const way = f * 70 * unit - tail;
          const [x, y] = [Math.round(x0 + way), Math.round(y0 + way * 0.42)];
          if (
            way < 0 ||
            way > 70 * unit ||
            !on(x, y) ||
            ahead[at(x, y)] ||
            (seen[at(x, y)] as number) >>> 24 > 90
          )
            continue;
          scene[at(x, y)] = lay(
            scene[at(x, y)] as number,
            0.45,
            (1 - tail / (26 * unit)) ** 1.5 * 0.9,
          );
        }
      }
    }
  };

  const data = new Uint8ClampedArray(count * 4);
  const shown = new Uint32Array(data.buffer);
  /** The scene whole, but for what moves every tick. */
  const base = new Uint32Array(count);
  /** Every light that shows in the dark as the pixels it reaches, the strength and dither of each. */
  const halos = [...lamps, ...glows].map(({ x, y, reach, tone, strong, beat }) => {
    const pixels: number[] = [];
    const strengths: number[] = [];
    const dithers: number[] = [];
    const wide = Math.ceil(reach);
    for (let py = Math.max(0, y - wide); py <= Math.min(height - 1, y + wide); py++)
      for (let px = Math.max(0, x - wide); px <= Math.min(width - 1, x + wide); px++) {
        const far = Math.hypot(px - x, py - y) / reach;
        const strength = strong * 0.6 * (1 - far) ** 2 * 40;
        if (far >= 1 || strength < 0.06) continue;
        pixels.push(at(px, py));
        strengths.push(strength);
        dithers.push(threshold(px, py));
      }
    return {
      tone,
      beat,
      pixels: Int32Array.from(pixels),
      strengths: Float32Array.from(strengths),
      dithers: Float32Array.from(dithers),
    };
  });
  const shine = (halo: (typeof halos)[number], tick: number, night: number) => {
    const lit = night * (0.78 + 0.22 * Math.sin(tick / 17 + halo.beat * TURN));
    for (let n = 0; n < halo.pixels.length; n++) {
      const step = Math.floor(lit * (halo.strengths[n] as number) + (halo.dithers[n] as number));
      if (step === 0) continue;
      const i = halo.pixels[n] as number;
      base[i] = lay(base[i] as number, halo.tone, step / 40);
    }
  };
  const swell = (x: number, y: number, tick: number) =>
    sweep((x / unit) * 0.045 + y * 0.31, (y / unit) * 0.5 - tick * 0.012, 2, 277) - 0.5;
  /** The pixels of the near bank's growth that stand before the sky. */
  const upright = Int32Array.from(close.stuff.subarray(0, water * width).keys()).filter(
    (i) => (close.stuff[i] as number) > 0,
  );
  const drawLake = (tick: number) => {
    base.set(scene.subarray(0, water * width));
    const near = close.words;
    // Whichever is up lays a path of sparks on the water: the sun, or at night the planet.
    const { day } = light;
    const lowSun = light.seen ? day * smooth(1.1, 0.3, Math.abs(light.seen.up)) : 0;
    const [pathX, path] = lowSun > 0.2 ? [sun.x, lowSun] : [width * PLACE.x, 0.45 * (1 - day)];
    const beat = (Math.floor(tick / 5) % 97) * 131;
    for (let y = water; y < height; y++) {
      const down = (y - water) / (height - water);
      const source = water - 1 - Math.round((y - water) * 1.55);
      // Ripples: long, slow and flat, broader toward the eye.
      const roll = Math.sin(y * 1.9 - tick / 9) * 0.5 + Math.sin(y * 0.83 + tick / 14) * 0.5;
      let [before, after, from] = [0, 0, 0];
      for (let x = 0, i = y * width; x < width; x++, i++) {
        if (near[i]) {
          base[i] = near[i] as number;
          from = x + 1;
          continue;
        }
        // The swell is broad, so it is worked out every few pixels and drawn straight between.
        const along = x & 7;
        if (along === 0 || x === from) {
          before = swell(x - along, y, tick);
          after = swell(x - along + 8, y, tick);
        }
        const chop = before + ((after - before) * along) / 8;
        const dx = Math.round((roll * 1.2 + chop * 9) * down * unit + chop * 1.5);
        const sx = Math.min(width - 1, Math.max(0, x + dx));
        const sy = Math.min(water - 1, Math.max(0, source + Math.round(chop * 11 * down * unit)));
        const own = 0.16 + 0.3 * down + (chop > 0.13 ? 0.14 : 0);
        const word = blend(
          scene[at(sx, sy)] as number,
          clearWater[0],
          clearWater[1],
          clearWater[2],
          own,
        );
        const under = path * Math.exp(-(((x - pathX) / (width * (0.03 + 0.07 * down))) ** 2));
        const spark = hash(x + beat, y) < 0.012 * (0.3 + 0.7 * day) + under * 0.16;
        base[i] = spark && chop < 0.05 ? lay(word, 0.56, 0.35 + 0.5 * under) : word;
      }
    }
    for (const i of upright) base[i] = near[i] as number;
    const night = 1 - day;
    const standingLight = 0.8 + 0.9 * night;
    for (const { i, share, beat } of film) {
      const x = i % width;
      const lit = share * standingLight * (0.8 + 0.2 * Math.sin(tick / 18 - beat * 11));
      base[i] = lay(
        base[i] as number,
        0.34,
        Math.floor(lit * 24 + threshold(x, (i - x) / width)) / 24,
      );
    }
    if (night > 0.05) for (const halo of halos) shine(halo, tick, night);
  };

  // Wide-winged things that cross the sky by day now and then, in no hurry.
  const FLOCK = [
    [0, 0, 9],
    [-19, 8, 7.6],
    [-16, -10, 7],
    [-37, 14, 6.4],
    [-35, -4, 6],
    [-53, 5, 5.4],
  ] as const;
  const CROSSING = 1500;
  const fly = (tick: number) => {
    const flight = Math.floor(tick / CROSSING);
    const way = (tick - flight * CROSSING) / CROSSING;
    const level = 0.18 + 0.2 * hash(flight, 11);
    const spot = (x: number, y: number) => {
      const [px, py] = [Math.round(x), Math.round(y)];
      if (on(px, py) && !land.stuff[at(px, py)] && !close.stuff[at(px, py)])
        shown[at(px, py)] = wings;
    };
    FLOCK.forEach(([back, aside, span], index) => {
      const x0 = way * 1.5 * width - 0.2 * width + back * unit;
      const glide = height * (level + 0.1 * Math.sin(way * 5 + 1) - way * 0.08);
      const y0 = glide + aside * unit + Math.sin(tick / 22 + index) * unit;
      // Long glides, then a few slow beats.
      const beat =
        Math.sin(tick / 5 + index * 1.7) * smooth(0.1, 0.7, Math.sin(tick / 41 + index * 0.6));
      const wide = span * unit;
      for (let dx = -wide; dx <= wide; dx += 0.4) {
        const f = Math.abs(dx) / wide;
        // Up from the shoulder, over at the wrist, and down to the tip.
        const lift = Math.sin(f * 2.4) * (0.4 + 0.3 * beat) - f * f * 0.12;
        const thick = f < 0.16 ? 1.9 * unit : f < 0.6 ? unit : 0;
        for (let dy = 0; dy <= thick; dy += 0.4)
          spot(x0 + dx - f * f * wide * 0.5, y0 - lift * wide + dy);
      }
      for (let tail = 0; tail < wide * 0.55; tail++)
        spot(x0 - tail, y0 + Math.sin(tail / 3 - tick / 8) * 0.8);
    });
  };
  // Petals on the wind by day, which at night are seeds of light.
  const motes = Array.from({ length: Math.round(46 * (width / 576)) + 8 }, () => ({
    x: next(),
    y: next(),
    tone: next() < 0.6 ? 0.99 : next() < 0.5 ? 0.6 : 0.42,
    beat: next(),
  }));

  /** The light the scene shows, by which step of the day it is, and what is still to be relit. */
  let shownStep = Number.NaN;
  let jobs: (() => void)[] = [];
  let making: Generator<void, RingedPlanet> | undefined;
  const everything = [
    paintSky,
    paintClouds,
    () => relight(land),
    () => relight(close),
    () => {
      for (const { layer } of islands) relight(layer);
      // What was laid in the old light is laid again.
      drifted = Number.NaN;
    },
  ];
  const planetFor = () => makeRingedPlanet(palette, width, height, small, PLACE, light.toward);

  return {
    pixels: { width, height, data },
    draw(now, still = false) {
      const step = Math.floor(hourAt(now) / STEP);
      const first = Number.isNaN(shownStep);
      // Behind by a step or more, as when the computer wakes, it catches up at once.
      const behind = Math.abs(step - shownStep);
      const whole = first || (step !== shownStep && (making || (behind > 1 && behind < STEPS - 1)));
      if (step !== shownStep) {
        shownStep = step;
        setLight(step * STEP);
        jobs = [...everything];
        making = planetFor();
      }
      const relighting = jobs.length > 0 || making !== undefined;
      // Otherwise a new light is laid a part at a time, so no tick has to do it all.
      do {
        jobs.shift()?.();
        const made = making?.next();
        if (made?.done) {
          show(made.value);
          making = undefined;
        }
      } while (whole && (jobs.length > 0 || making));
      if (still) {
        // Nothing moves, so there is something to paint only as a new light is done.
        if (!relighting || jobs.length > 0 || making) return false;
        compose(0);
        drawLake(0);
      } else {
        // A frame every other tick, in which the sky and the lake take turns.
        if (!first && now % 2 !== 0) return false;
        if (first || now % 4 === 0) compose(now);
        if (first || now % 4 !== 0) drawLake(now);
      }
      const tick = still ? 0 : now;
      shown.set(base);
      const night = 1 - light.day;
      if (light.day > 0.35) fly(tick);
      for (const { x, y, tone, beat } of motes) {
        const life = (y + tick / (700 + beat * 500)) % 1;
        const across = (x + life * 0.35 + 0.014 * Math.sin(tick / 17 + beat * 40)) % 1.05;
        const px = Math.round((across - 0.02) * width);
        const py = Math.round(height * (0.5 + life * 0.5 + 0.02 * Math.sin(tick / 29 + beat * 20)));
        const pulse = 1 - night * (0.5 - 0.5 * Math.sin(tick / 9 + beat * 60));
        const share = Math.sin(life * Math.PI) * 0.95 * pulse;
        if (!on(px, py)) continue;
        const own = night > 0.5 && tone < 0.9 ? 0.32 : tone;
        shown[at(px, py)] = lay(shown[at(px, py)] as number, own, share);
        if (unit > 0.7 && beat > 0.5 && on(px + 1, py))
          shown[at(px + 1, py)] = lay(shown[at(px + 1, py)] as number, own, share * 0.7);
      }
      return true;
    },
  };
}
