import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { SWAY } from "./cloudsea-canyon.ts";
import { type Bank, FOCAL, KINDS } from "./cloudsea-clouds.ts";
import { seaColors } from "./cloudsea-colors.ts";
import {
  balloonSprite,
  floaterSprite,
  litAt,
  MILL,
  type Sprite,
  STUFFS,
  townSprite,
} from "./cloudsea-life.ts";
import { moonOver, onStage, type SeaLight, seaLightAt, sunPast } from "./cloudsea-light.ts";
import { type Air, BOTTOM, EMBER, HAZES, LEVELS, LONG, placeOf } from "./cloudsea-place.ts";
import { lightRows, quellSpecks, settleLight } from "./cloudsea-shade.ts";
import type { Mood } from "./farshore-light.ts";
import { smooth, sweep } from "./noise.ts";
import type { Scene } from "./SceneStage.tsx";

const { hash, mix, pack, seeded, threshold } = pixelArt;
type Rgb = pixelArt.Rgb;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;
const between = (a: Rgb, b: Rgb, by: number): Rgb => [
  lerp(a[0], b[0], by),
  lerp(a[1], b[1], by),
  lerp(a[2], b[2], by),
];
/** `r`, `g`, `b` over a pixel already painted, by `share`. */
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
const over = (under: number, word: number, share: number) =>
  blend(under, word & 255, (word >> 8) & 255, (word >> 16) & 255, share);

/** How often the light is set anew, in hours: every four minutes. */
const STEP = 1 / 15;
/** How many of those there are from midnight to midnight. */
const DAY = 24 / STEP;
const MOODS = ["night", "dawn", "noon", "dusk"] as const;

const SKIES = 40;
const HEIGHTS = [0, 0.3, 0.55, 0.74, 0.88, 1] as const;
const TONES = 22;

/** Everything one step of the light decides. */
interface Look {
  light: SeaLight;
  sun: { x: number; y: number; size: number };
  skies: readonly Rgb[];
  low: number;
  glare: number;
  /** The air of the gulf, level by level down. */
  gulf: readonly Rgb[];
  /** Every kind of cloud at every light. */
  clouds: readonly (readonly Rgb[])[];
  /** Every stuff at every light. */
  stuffs: readonly (readonly Rgb[])[];
  /** How strongly the gulf's glow falls on the clouds over it. */
  ember: number;
  /** What the shade gets from the decks below and from the sky overhead. */
  bounce: Rgb;
  warmth: number;
  zenith: Rgb;
  veil: Rgb;
  mist: Rgb;
}

/** A canyon of cloud in the ringed planet's own sky, through its day and night: decks
 * under decks, surf where the winds shear, the rings from one side of the sky to the
 * other, and those who live here and never touch ground. */
export function createCloudSea(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Scene {
  const colors = seaColors(palette, small);
  const { paint, hues, pale } = colors;
  const rosy = mix(hues(0.98), hues(0.02), 0.6);
  const dark = palette.mode === "dark";
  const count = width * height;
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;

  // ---- What there is, once for every hour.

  const place = placeOf(width, height, small);
  const { unit, horizon, lens, margin, wide, banks, airs, screen, arch, ringed } = place;
  const { cirrus, well, mists, hidden } = place;
  const direct = new Uint8Array(wide * height);

  const next = seeded(0xc10d);
  const stars = Array.from({ length: Math.round((width * horizon) / 150) }, () => {
    const [x, y] = [Math.floor(next() * width), Math.floor(next() ** 1.2 * horizon)];
    const share = (0.2 + 0.75 * next() ** 3) * (1 - 0.7 * (y / horizon) ** 2);
    return { i: y * width + x, share, beat: next() };
  }).filter(({ i }) => (ringed[i] as number) < 0.3);

  // ---- The light, a step of the day at a time.

  const mixed = (moods: SeaLight["moods"], of: (mood: Mood) => Rgb): Rgb => {
    const color = [0, 0, 0] as [number, number, number];
    for (const mood of MOODS) {
      const share = moods[mood];
      if (share === 0) continue;
      const own = of(mood);
      for (const channel of [0, 1, 2] as const) color[channel] += own[channel] * share;
    }
    return color;
  };
  const lookAt = (hour: number): Look => {
    const light = seaLightAt(hour);
    const { moods } = light;
    const ramp = (stops: Record<Mood, readonly Rgb[]>, at: number) => {
      const from = Math.min(stops.noon.length - 2, Math.floor(at));
      return mixed(moods, (mood) =>
        between(stops[mood][from] as Rgb, stops[mood][from + 1] as Rgb, at - from),
      );
    };
    const clouds = KINDS.map((name) =>
      name === "none"
        ? []
        : Array.from({ length: TONES }, (_, tone) =>
            ramp(colors.clouds[name], (tone / (TONES - 1)) * 4),
          ),
    );
    const gulf = Array.from({ length: LEVELS }, (_, level) => {
      const at = (level / (LEVELS - 1)) * 3;
      const from = Math.min(2, Math.floor(at));
      return mixed(moods, (mood) => {
        const { gulf } = colors.moods[mood];
        return between(gulf[from] as Rgb, gulf[from + 1] as Rgb, at - from);
      });
    });
    const shade = mixed(moods, (mood) => colors.clouds.ice[mood][1] as Rgb);
    const glow = mixed(moods, (mood) => colors.clouds.ice[mood][4] as Rgb);
    // What lives here takes the colour of the hour, less than the clouds do.
    const stuffs = STUFFS.map((name) => {
      if (name === "none") return [];
      const [own, sunlit] = colors.stuffs[name];
      const [a, b] = [
        between(own, shade, 0.2 + 0.3 * (1 - light.day)),
        between(between(sunlit, glow, 0.12), shade, 0.5 * (1 - light.day)),
      ];
      return Array.from({ length: 9 }, (_, lit) => between(a, b, lit / 8));
    });
    const veil = between(clouds[1]?.[Math.round(TONES * 0.8)] as Rgb, glow, 0.4);
    const mist = between(
      clouds[1]?.[Math.round(TONES * (0.52 + 0.1 * light.day))] as Rgb,
      gulf[4] as Rgb,
      0.25,
    );
    return {
      light,
      sun: { ...onStage(lens, light.sun), size: height * 0.021 },
      skies: Array.from({ length: SKIES }, (_, step) => {
        const f = step / (SKIES - 1);
        let index = 1;
        while (index < HEIGHTS.length - 1 && f > (HEIGHTS[index] as number)) index++;
        const [from, to] = [HEIGHTS[index - 1] as number, HEIGHTS[index] as number];
        const by = clamp((f - from) / (to - from));
        return mixed(moods, (mood) =>
          between(
            colors.moods[mood].sky[index - 1] as Rgb,
            colors.moods[mood].sky[index] as Rgb,
            by,
          ),
        );
      }),
      low: MOODS.reduce((sum, mood) => sum + moods[mood] * colors.moods[mood].low, 0),
      glare: 0.46 * smooth(-22, 1, light.sun.up),
      gulf,
      clouds,
      stuffs,
      ember: moods.night + 0.85 * moods.dusk + 0.5 * moods.dawn + 0.12 * moods.noon,
      bounce: mixed(moods, (mood) => colors.clouds.rose[mood][2] as Rgb),
      // Under a high sun what the decks give back is nearly white, and would only muddy.
      warmth: moods.dawn + moods.dusk + 0.3 * moods.noon + 0.6 * moods.night,
      zenith: mixed(moods, (mood) => colors.moods[mood].sky[1] as Rgb),
      veil,
      mist,
    };
  };
  /** How bright the sky is at each pixel down to the horizon, in the light being laid. */
  const airy = new Float32Array(width * (horizon + 1));
  const skyAt = ({ sun, low, glare }: Look, x: number, y: number) => {
    const far = Math.hypot(x - sun.x, y - sun.y) / height;
    const up = (horizon - y) / horizon;
    return clamp(0.02 + low * Math.exp(-up * 1.7) + glare * Math.exp(-far * 3.4)) * (SKIES - 1);
  };
  /** The sky's own air before a pixel, which under the horizon is as it is level with the eye. */
  const airAt = ({ skies }: Look, x: number, y: number) => {
    const at = Math.min(horizon, y) * width + Math.max(0, Math.min(width - 1, x));
    const step = Math.floor((airy[at] as number) + threshold(x + 3, y + 1));
    return skies[Math.min(SKIES - 1, step)] as Rgb;
  };

  // Each light is painted here first, and shown once it is whole.
  let sky = new Uint32Array(count);
  let skyNext = new Uint32Array(count);
  let words = banks.map(() => new Uint32Array(wide * height));
  let wordsNext = banks.map(() => new Uint32Array(wide * height));

  const paintSky = (look: Look, from: number, to: number) => {
    const { sun, skies, gulf } = look;
    const top = SKIES - 1;
    const inks = Uint32Array.from(skies, pack);
    for (let y = from; y < Math.min(to, horizon + 1); y++)
      for (let x = 0, i = y * width; x < width; x++, i++) {
        const bright = skyAt(look, x, y);
        airy[i] = bright;
        const disc = Math.hypot(x - sun.x, y - sun.y) < sun.size;
        const step = disc ? top : Math.min(top, Math.floor(bright + threshold(x, y)));
        skyNext[i] = inks[step] as number;
      }
    for (let y = Math.max(from, horizon + 1); y < to; y++) {
      // As if it all lay a little over the bottom.
      const away = (BOTTOM * FOCAL * unit) / (y - horizon + 1);
      const down = (BOTTOM * (y - horizon)) / (y - horizon + 1);
      const share = Math.exp(-away / 1500) * (1 - Math.exp(-down / 45));
      const own = smooth(0.1, 0.5, (y - horizon) / (height - horizon));
      for (let x = 0, i = y * width; x < width; x++, i++) {
        if (hidden[y * wide + margin + x]) continue;
        const glow = well[i] as number;
        const level = (down / BOTTOM) * lerp(0.3, 1, glow) * (LEVELS - 1);
        const high = gulf[Math.min(LEVELS - 1, Math.floor(level + threshold(x + 2, y + 1)))];
        const step = Math.floor(share * HAZES + threshold(x + 2, y)) / HAZES;
        const near = between(airAt(look, x, y), high as Rgb, step);
        const deep = gulf[Math.min(LEVELS - 1, Math.floor(glow * (LEVELS - 1) + threshold(x, y)))];
        skyNext[i] = pack(between(near, deep as Rgb, own));
      }
    }
  };
  const ground = paint(pale, 0);
  /** The ice of the rings at each hue, in full light. */
  const ices = Array.from({ length: 64 }, (_, tone) => paint(mix(pale, hues(tone / 63), 0.42), 1));
  /** The arch, less what the planet's shadow hides of it. */
  const paintArch = ({ light }: Look, from: number, to: number) => {
    const night = 1 - light.day;
    for (let n = from; n < to; n++) {
      const i = arch.pixels[n] as number;
      const [x, y] = [i % width, Math.floor(i / width)];
      const past = sunPast(arch.x[n] as number, arch.y[n] as number, light.sunward);
      const air = smooth(0, 0.3, (horizon - y) / horizon);
      const bright = arch.light[n] as number;
      const tone = clamp(0.5 + 0.75 * ((arch.tone[n] as number) - 0.5));
      // Light that grazed the planet's air reddens the shadow's edge, and the lit
      // clouds of its day side show the rest, just.
      const dusk = 4 * past * (1 - past);
      const [r, g, b] = between(
        ground,
        ices[Math.round(clamp(tone + 0.3 * dusk) * 63)] as Rgb,
        (0.4 + 0.6 * bright) * 0.9,
      );
      const share =
        (arch.opacity[n] as number) *
        Math.max(past, 0.21) *
        lerp(0.86, 0.94, night) *
        (0.35 + 0.65 * air);
      const step = Math.floor(share * 36 + threshold(x + 1, y + 2)) / 36;
      skyNext[i] = blend(skyNext[i] as number, r, g, b, step);
    }
  };
  const paintMoon = ({ light }: Look) => {
    const night = 1 - light.day;
    const moon = moonOver(light.sunward);
    if (moon.up > 1 && night > 0.02) {
      const at = onStage(lens, moon);
      const r = 6.4 * unit;
      for (let dy = -Math.ceil(r); dy <= r; dy++)
        for (let dx = -Math.ceil(r); dx <= r; dx++) {
          const [px, py] = [Math.round(at.x) + dx, Math.round(at.y) + dy];
          if (Math.hypot(dx, dy) > r || !on(px, py)) continue;
          const [u, v] = [dx / r, dy / r];
          const lit = clamp(0.94 * Math.sqrt(Math.max(0, 1 - u * u - v * v)) - 0.45 * u + 0.1);
          const land = sweep(u * 1.1 + 5, v * 1.2, 2, 401);
          const swirl = sweep(u * 0.9, v * 2.6 + u * 0.7, 2, 407) > 0.6;
          const hue = swirl ? pale : land > 0.52 ? mix(palette.green, hues(0.4), 0.6) : hues(0.2);
          const [red, green, blue] = paint(hue, dark || hue === pale ? 0.95 : 0.5);
          const step = Math.floor(lit * 8 + threshold(px, py)) / 8;
          skyNext[py * width + px] = blend(
            skyNext[py * width + px] as number,
            red,
            green,
            blue,
            step * night,
          );
        }
    }
  };
  const paintBank = (look: Look, index: number, from: number, to: number) => {
    const bank = banks[index] as Bank;
    const into = wordsNext[index] as Uint32Array;
    const { kind, open, nx, ny, sx, sy, solid } = bank;
    const { haze, level, gulf, ember } = airs[index] as Air;
    const [lx] = look.light.toward;
    const embers = look.gulf[Math.round(LEVELS * 0.72)] as Rgb;
    const color = new Float64Array(3);
    for (let y = Math.max(bank.top, from); y < to; y++) {
      const low = lerp(0.3, 1, smooth(-60 * unit, 50 * unit, y - horizon));
      for (let x = 0, i = y * wide; x < wide; x++, i++) {
        const own = kind[i] as number;
        if (own === 0 || solid[i] === 0) continue;
        const up = (ny[i] as number) / 127;
        const aside = (nx[i] as number) / 127;
        const broad = (y >> 1) * sx.across + (x >> 1);
        const swell = (sy.values[broad] as number) / 127;
        const sunlit = (direct[i] as number) / 255;
        const airy = (open[i] as number) / 255;
        // Out of the sun, the great swells turn to the sky across from it.
        const turned = 0.62 * (swell - 0.2) - 0.42 * lx * ((sx.values[broad] as number) / 127);
        const shine =
          sunlit * 0.72 + airy * (0.23 + 0.2 * up - 0.17 * lx * aside + turned * (1 - sunlit));
        const tone = Math.floor(clamp(shine) * (TONES - 1) + threshold(x, y));
        const ink = (look.clouds[own] as readonly Rgb[])[Math.min(TONES - 1, tone)] as Rgb;
        // Shade is never one colour: the sky cools what faces up, and the decks below warm
        // what hangs over them.
        const facing = 0.45 * up + 0.8 * (swell - 0.12);
        const from = facing > 0 ? look.zenith : look.bounce;
        const fill =
          Math.min(0.5, Math.abs(facing) * (facing > 0 ? 0.4 * airy : 1.2 * low * look.warmth)) *
          (1 - sunlit);
        const filled = Math.floor(fill * 14 + threshold(x + 3, y)) / 14;
        // The gulf's own glow falls on it, and then the air is before it all.
        const lit = clamp((look.ember * (ember[i] as number)) / EMBER);
        const glow = Math.floor(lit * 10 + threshold(x, y + 2)) / 10;
        const thick = (haze[i] as number) / HAZES;
        const near = airAt(look, x - margin, y);
        const under = look.gulf[level[i] as number] as Rgb;
        const deep = (gulf[i] as number) / HAZES;
        for (let n = 0; n < 3; n++) {
          const shaded = lerp(ink[n] as number, from[n] as number, filled);
          const glowing = lerp(shaded, embers[n] as number, glow);
          const air = lerp(near[n] as number, under[n] as number, deep);
          color[n] = lerp(glowing, air, thick);
        }
        const hides = Math.floor(((solid[i] as number) / 255) * 12 + threshold(x + 2, y)) / 12;
        const ground = ((color[2] as number) << 16) | ((color[1] as number) << 8);
        into[i] = ((Math.round(hides * 255) << 24) | ground | (color[0] as number)) >>> 0;
      }
    }
  };

  // ---- Who lives here.

  /** A sprite at one depth: it is hidden by every bank from `behind` on. */
  interface Body {
    sprite: Sprite;
    words: Uint32Array;
    behind: number;
    /** How far the air takes its colour. */
    far: number;
  }
  const bodyOf = (sprite: Sprite, behind: number, far: number): Body => ({
    sprite,
    words: new Uint32Array(sprite.stuff.length),
    behind,
    far,
  });
  /** What is near is drawn larger on a small stage, or nobody could make it out. */
  const close = small ? Math.max(0.85, unit * 1.5) : unit;
  const town = townSprite(close);
  const townBody = bodyOf(town.sprite, 6, 0.08);
  const balloon = bodyOf(balloonSprite(close), 9, 0);
  /** The herd, from the nearest: its size, height, pace and place in the line. */
  const herd = [
    { r: 25, y: 0.22, x: 0.86, behind: 5, far: 0.1, seed: 3 },
    { r: 13, y: 0.34, x: 0.96, behind: 5, far: 0.2, seed: 5 },
    { r: 8, y: 0.27, x: 1.03, behind: 4, far: 0.32, seed: 8 },
    { r: 6, y: 0.36, x: 0.79, behind: 4, far: 0.42, seed: 13 },
    { r: 4, y: 0.42, x: 0.75, behind: 3, far: 0.52, seed: 21 },
    { r: 3.4, y: 0.39, x: 0.71, behind: 3, far: 0.56, seed: 34 },
  ].map((floater) => ({
    ...floater,
    r: floater.r * unit,
    body: bodyOf(floaterSprite(floater.r * unit, floater.seed), floater.behind, floater.far),
  }));
  const bodies = [townBody, balloon, ...herd.map(({ body }) => body)];
  const flame = paint(mix(pale, hues(0.74), 0.6), 0.96);
  /** Each stuff with a lamp behind it. */
  const sewn = STUFFS.map((name) =>
    name === "none" ? ([0, 0, 0] as Rgb) : between(colors.stuffs[name][1], flame, 0.35),
  );
  const lightBody = ({ sprite, words: into, far }: Body, look: Look) => {
    const night = 1 - look.light.day;
    const air = airAt(look, Math.floor(width / 2), Math.round(horizon * 0.8));
    /** What shines by itself at night, and how much of its own colour that hides. */
    const glows: Partial<Record<(typeof STUFFS)[number], readonly [Rgb, number]>> = {
      window: [paint(mix(pale, hues(0.64), 0.35), 0.98), 1],
      spot: [paint(mix(pale, hues(0.3), 0.6), 0.98), 1],
      rib: [paint(hues(0.36), 0.86), 0.5],
      skin: [paint(mix(rosy, hues(0.8), 0.4), 0.8), 0.42],
    };
    for (let i = 0; i < into.length; i++) {
      const stuff = sprite.stuff[i] as number;
      if (stuff === 0) continue;
      const [x, row] = [i % sprite.width, Math.floor(i / sprite.width)];
      const lit = Math.min(
        8,
        Math.floor(litAt(sprite, i, look.light.toward) * 8 + threshold(x, row)),
      );
      let color = (look.stuffs[stuff] as readonly Rgb[])[lit] as Rgb;
      const own = glows[STUFFS[stuff] as (typeof STUFFS)[number]];
      if (own) color = between(color, own[0], own[1] * night);
      const lamp = (sprite.lamp[i] as number) / 255;
      if (lamp > 0) color = between(color, sewn[stuff] as Rgb, night * lamp);
      into[i] = pack(between(color, air, far * (own ? 1 - 0.7 * night : 1)));
    }
  };

  // ---- Put together, tick by tick.

  let look = lookAt(hourAt(0));
  const base = new Uint32Array(count);
  /** Which bank shows at each pixel, from 1; 0 is the open sky or the deep. */
  const front = new Uint8Array(count);
  const data = new Uint8ClampedArray(count * 4);
  const shown = new Uint32Array(data.buffer);

  /** We drift: each bank slides behind the nearer ones, a pixel every few seconds. */
  const swayAt = (tick: number, by: number) =>
    by * unit * (0.66 * Math.sin(tick / 930) + 0.34 * Math.sin(tick / 541 + 1.3));
  /** How far each row of each bank has slid: lower ones, which are nearer, the farthest. */
  const slid = banks.map(() => new Int8Array(height));
  let combed = Number.NaN;
  const streamed = mists.map(() => 0);
  const slide = (now: number) => {
    // Once a second is often enough for things this slow.
    const tick = now - (now % 8);
    let moved = false;
    const drift = Math.floor(tick / 34);
    if (drift !== combed) [combed, moved] = [drift, true];
    for (const [index, { pace }] of mists.entries()) {
      const to = Math.floor(tick / pace) & (LONG - 1);
      if (streamed[index] !== to) [streamed[index], moved] = [to, true];
    }
    for (const [index, rows] of slid.entries()) {
      const own = swayAt(tick, SWAY[index] as number);
      for (let y = 0; y < height; y++) {
        const near = 0.4 + 0.6 * (Math.max(0, y - horizon) / (height - horizon));
        const to = Math.round(index > 4 ? own : own * near);
        if (rows[y] !== to) [rows[y], moved] = [to, true];
      }
    }
    return moved;
  };
  const stream = ({ top, rows, share }: (typeof mists)[number], along: number) => {
    const [r, g, b] = look.mist;
    for (let y = 0; y < rows; y++)
      for (let x = 0, i = (top + y) * width; x < width; x++, i++) {
        const own = share[y * LONG + ((x + along) & (LONG - 1))] as number;
        if (own < 10) continue;
        const step = Math.floor((own / 255) * 14 + threshold(x + along, y)) / 14;
        if (step > 0) base[i] = blend(base[i] as number, r, g, b, step);
      }
  };
  const compose = (tick: number) => {
    const [vr, vg, vb] = look.veil;
    const strong = dark ? 0.55 + 0.25 * look.light.day : 0.9;
    front.fill(0);
    base.set(sky);
    for (let y = 0; y < horizon; y++)
      for (let x = 0, i = y * width; x < width; x++, i++) {
        const share = cirrus[y * LONG + ((x + combed) & (LONG - 1))] as number;
        if (share < 10) continue;
        const step = Math.floor((share / 255) * strong * 12 + threshold(x + combed, y)) / 12;
        if (step > 0) base[i] = blend(base[i] as number, vr, vg, vb, step);
      }
    for (const [index, rows] of slid.entries()) {
      for (const [n, mist] of mists.entries())
        if (mist.before === index) stream(mist, streamed[n] as number);
      const own = words[index] as Uint32Array;
      for (let y = 0; y < height; y++) {
        const j = y * wide + margin + (rows[y] as number);
        for (let i = y * width, n = 0; n < width; n++, i++) {
          const word = own[j + n] as number;
          const hides = word >>> 24;
          if (hides === 0) continue;
          base[i] = hides === 255 ? word : over(base[i] as number, word, hides / 255);
          if (hides > 127) front[i] = index + 1;
        }
      }
    }
    const night = 1 - look.light.day;
    if (night > 0.3) curtains(tick, smooth(0.3, 1, night));
  };
  const stamp = ({ sprite, words: own, behind }: Body, x: number, y: number) => {
    const [left, top] = [Math.round(x) - sprite.x, Math.round(y) - sprite.y];
    for (let row = 0; row < sprite.height; row++)
      for (let column = 0; column < sprite.width; column++) {
        const word = own[row * sprite.width + column] as number;
        const [px, py] = [left + column, top + row];
        if (word === 0 || !on(px, py) || (front[py * width + px] as number) > behind) continue;
        shown[py * width + px] = word;
      }
  };
  const dot = (x: number, y: number, word: number, share: number, behind: number) => {
    const [px, py] = [Math.round(x), Math.round(y)];
    if (!on(px, py) || (front[py * width + px] as number) > behind) return;
    const i = py * width + px;
    shown[i] = over(shown[i] as number, word, share);
  };
  /** A soft round light, in dithered steps. */
  const shine = (x: number, y: number, reach: number, word: number, strong: number, behind = 9) => {
    for (let py = Math.floor(y - reach); py <= y + reach; py++)
      for (let px = Math.floor(x - reach); px <= x + reach; px++) {
        const far = Math.hypot(px - x, py - y) / reach;
        if (far >= 1) continue;
        const step = Math.floor(strong * (1 - far) ** 2 * 14 + threshold(px, py)) / 14;
        if (step > 0) dot(px, py, word, step, behind);
      }
  };

  const warm = pack(paint(mix(pale, hues(0.66), 0.45), 0.95));
  const cool = pack(paint(mix(pale, hues(0.28), 0.6), 0.92));
  const starlight = pack(paint(pale, 0.95));
  const bolt = pack(paint(mix(pale, hues(0.06), 0.5), 0.95));
  const aurora = [
    mix(rosy, pale, 0.7),
    mix(hues(0.4), pale, 0.7),
    hues(0.36),
    hues(0.32),
    hues(0.24),
    hues(0.14),
    hues(0.04),
    hues(0.01),
  ].map((color) => pack(paint(color, dark ? 0.85 : 0.6)));

  /** Where storms flicker, deep down: which bank they light from inside. */
  const STORMS = [
    { x: 0.29, y: 0.5, bank: 5, reach: 74 },
    { x: 0.55, y: 0.56, bank: 3, reach: 34 },
    { x: 0.7, y: 0.84, bank: 2, reach: 52 },
    { x: 0.94, y: 0.56, bank: 4, reach: 46 },
    { x: 0.2, y: 0.88, bank: 5, reach: 50 },
    { x: 0.78, y: 0.68, bank: 4, reach: 44 },
  ].map(({ x, y, bank, reach }) => {
    const [cx, cy, r] = [Math.round(x * width) + margin, Math.round(y * height), reach * unit];
    const pixels: { at: number; strong: number }[] = [];
    const { kind, open } = banks[bank] as Bank;
    for (let py = Math.max(0, Math.floor(cy - r)); py < Math.min(height, cy + r); py++)
      for (let px = Math.max(0, Math.floor(cx - r)); px < Math.min(wide, cx + r); px++) {
        const at = py * wide + px;
        const far = Math.hypot(px - cx, (py - cy) * 1.3) / r;
        if (far >= 1 || kind[at] === 0) continue;
        // It shows most where the cloud is thin or folded in.
        pixels.push({ at, strong: (1 - far) ** 1.2 * (1.3 - (open[at] as number) / 255) });
      }
    return { bank, pixels };
  });
  const flicker = (tick: number, night: number) => {
    // One storm at a time, seldom: its light swells and dies away inside its cloud.
    const TURN = 150;
    const which = Math.floor(tick / TURN);
    if (hash(which % 65521, 91) > 0.62) return;
    const since = tick - which * TURN - 20 * hash(which % 65521, 92);
    const glow = (from: number, long: number) => {
      const f = (since - from) / long;
      return f <= 0 || f >= 1 ? 0 : Math.sin(Math.PI * f ** 0.55) ** 1.5;
    };
    const strong = (glow(0, 17) + 0.6 * glow(13, 20) + 0.35 * glow(30, 24)) * night;
    if (strong < 0.03) return;
    const storm = STORMS[Math.floor(hash(which % 65521, 93) * STORMS.length)];
    if (!storm) return;
    const rows = slid[storm.bank] as Int8Array;
    for (const { at, strong: own } of storm.pixels) {
      const y = Math.floor(at / wide);
      const x = at - y * wide - margin - (rows[y] as number);
      if (x < 0 || x >= width || front[y * width + x] !== storm.bank + 1) continue;
      const step = Math.floor(own * strong * 14 + threshold(x, y)) / 14;
      if (step > 0) shown[y * width + x] = over(shown[y * width + x] as number, bolt, step);
    }
  };
  /** Where the northern and southern lights hang, as shares of the width: from the side
   * of the stage in to where they are lost, and how strong they are. */
  const CURTAINS = [
    { side: 1, inner: 0.66, strong: 0.85, seed: 0 },
    { side: 0, inner: 0.2, strong: 0.5, seed: 9 },
  ] as const;
  const curtains = (tick: number, night: number) => {
    // Rose low down, then green-blue, then violet, as the air thins, in folds that wander.
    const [top, foot] = [-horizon * 0.1, horizon * 0.98];
    for (const { side, inner, strong: most, seed } of CURTAINS)
      for (let n = 0; n < Math.abs(side - inner) * width; n++) {
        const x = side ? width - 1 - n : n;
        const u = n / unit + seed * 200;
        const sway = sweep(u * 0.014 + 3, (tick / 900) % 4096, 2, 411) - 0.5;
        const fold = sweep(u * 0.05 + sway * 6, (tick / 400) % 4096, 2, 417);
        const inward = 1 - n / (Math.abs(side - inner) * width);
        const ray =
          0.55 + 0.9 * smooth(0.25, 0.75, sweep(u * 0.3 + sway * 30, (tick / 700) % 4096, 2, 421));
        const strong =
          (0.12 + 0.88 * smooth(0.34, 0.68, fold)) * ray * smooth(0, 0.6, inward) * night * most;
        if (strong < 0.03) continue;
        const lift = (sway * 70 + (fold - 0.5) * 24) * unit;
        for (let y = 0; y < foot; y++) {
          const i = y * width + x;
          if (front[i] !== 0) continue;
          const f = (y + lift - top) / (foot - top);
          if (f <= 0) continue;
          const step =
            Math.floor(
              strong *
                (1 - 0.8 * (ringed[i] as number)) *
                smooth(0, 0.8, f) ** 1.4 *
                smooth(1.02, 0.86, f) *
                16 +
                threshold(x, y),
            ) / 16;
          if (step === 0) continue;
          const tone = Math.floor((1 - clamp(f)) * 8 + threshold(x + 1, y) - 0.5);
          base[i] = over(base[i] as number, aurora[Math.max(0, Math.min(7, tone))] as number, step);
        }
      }
  };

  /** A floater's arms, combing the air for what falls: thin ones from its hem, and
   * ruffled ones from its middle. */
  const arms = (
    x: number,
    y: number,
    r: number,
    seed: number,
    tick: number,
    behind: number,
    far: number,
  ) => {
    const night = 1 - look.light.day;
    const [big, some] = [r > 11 * unit, r > 6 * unit];
    const many = big ? 11 : some ? 7 : 3;
    const inks = (look.stuffs[STUFFS.indexOf("rib")] as readonly Rgb[]).map((ink) =>
      pack(between(ink, look.skies[22] as Rgb, far)),
    );
    for (let n = 0; n < many; n++) {
      const at = n / (many - 1) - 0.5;
      const inner = some && Math.abs(at) < 0.2;
      const long = r * (inner ? 1.5 : 1.7 + 1.5 * hash(seed, n));
      for (let down = 0; down < long; down++) {
        const f = down / long;
        const wave =
          (Math.sin(tick / 38 - down / (7 * unit) + n * 1.3 + seed) * f * 2.6 +
            Math.sin(tick / 190 + seed) * f * f * 5) *
          unit;
        const px = x + at * r * 1.45 * (1 - f * 0.35) + wave;
        const py = y + r * 0.4 + down;
        dot(px, py, inks[inner ? 6 : 3] as number, (1 - f * 0.8) * (some ? 0.9 : 0.7), behind);
        if (inner && (down + n) % 3 !== 0)
          dot(px + (down % 4 < 2 ? 1 : -1), py, inks[4] as number, 0.8 - 0.6 * f, behind);
        // By night, beads of its own light run down them.
        if (night > 0.3 && some && !inner && (down + n * 2) % Math.round(5 * unit + 2) === 3)
          dot(px, py, cool, night * (0.5 + 0.4 * Math.sin(tick / 27 - f * 5 + n)), behind);
      }
    }
  };
  /** A winged grazer going round on rising air: a gull's line with a deep body,
   * which banks into its circle and now and then beats its wings. */
  const wings = (
    x: number,
    y: number,
    size: number,
    bank: number,
    beat: number,
    [far, near]: readonly [number, number],
    behind: number,
  ) => {
    for (let dx = -Math.round(size); dx <= size; dx++) {
      const f = Math.abs(dx) / size;
      const arch = Math.sin(Math.min(1, f * 1.5) * Math.PI * 0.75) * (0.34 + 0.4 * beat);
      const wy = y + (dx * bank - (arch - f * f * 0.2) * size);
      dot(x + dx, wy, dx * bank < 0 ? near : far, 1, behind);
      if (f < 0.55) dot(x + dx, wy + 1, far, 1, behind);
    }
  };
  /** The sails of the town's mill, `turn` of the way round. */
  const sails = (x: number, y: number, turn: number) => {
    const inks = look.stuffs[STUFFS.indexOf("cream")] as readonly Rgb[];
    for (let n = 0; n < 4; n++) {
      const [sin, cos] = [Math.sin(turn + (n * Math.PI) / 2), Math.cos(turn + (n * Math.PI) / 2)];
      for (let out = 1; out < MILL.long * close; out++)
        for (const aside of out > 2 * close ? [0, 1] : [0])
          dot(
            x + cos * out - sin * aside,
            y + sin * out + cos * aside,
            pack(inks[aside ? 7 : 3] as Rgb),
            1,
            6,
          );
    }
  };
  const flock = Array.from({ length: 7 }, (_, n) => ({
    around: n * 0.62 + next() * 0.3,
    lift: next(),
    size: (4.4 + 2.8 * next()) * unit,
    beat: next() * 40,
  }));
  const motes = Array.from({ length: Math.round(34 * (width / 576)) + 6 }, () => ({
    x: next(),
    y: next(),
    beat: next(),
  }));

  const live = (tick: number) => {
    const { light } = look;
    const night = 1 - light.day;
    if (night > 0.02)
      for (const { i, share, beat } of stars) {
        if (front[i] !== 0) continue;
        const swell = 0.8 + 0.2 * Math.sin(tick / (16 + beat * 40) + beat * 80);
        shown[i] = over(shown[i] as number, starlight, share * night * swell);
      }
    if (night > 0.2) flicker(tick, night);

    // The herd goes by from right to left, one stage's width in three quarters of an hour.
    const span = width * 1.5;
    for (const { r, x, y, body, seed, behind, far } of herd) {
      const way =
        (x * width +
          span * 0.25 -
          (((tick / 24) * (0.4 + (0.6 * r) / (25 * unit))) % span) +
          span) %
        span;
      const px = way - span * 0.25 + swayAt(tick, 5);
      const py = y * height + Math.sin(tick / 190 + seed) * 3 * unit;
      arms(px, py, r, seed, tick, behind, far);
      stamp(body, px, py);
      if (night > 0.2 && r > 4 * unit)
        shine(
          px,
          py + r * 0.3,
          r * 1.25,
          cool,
          night * (0.24 + 0.08 * Math.sin(tick / 41 + seed)),
          behind,
        );
    }

    // Winged grazers ride the warm air that climbs beside the great tower.
    const wing = look.stuffs[STUFFS.indexOf("rib")] as readonly Rgb[];
    const inks = [pack(wing[5] as Rgb), pack(wing[8] as Rgb)] as const;
    for (const { around, lift, size, beat: own } of flock) {
      const turn = around - tick / 230;
      const [cx, cy] = [width * 0.44 + swayAt(tick, 9), horizon * (0.76 - 0.3 * lift)];
      const reach = (34 + 18 * lift) * unit;
      const depth = Math.sin(turn);
      // Long glides, then a few slow beats.
      const beat = Math.sin(tick / 6 + own) * smooth(0.7, 0.98, Math.sin(tick / 113 + own));
      wings(
        cx + Math.cos(turn) * reach,
        cy + depth * reach * 0.24,
        size * (0.82 + 0.18 * depth),
        0.34 * Math.cos(turn),
        beat,
        inks,
        depth > 0 ? 6 : 5,
      );
    }

    const tx = width * (small ? 0.27 : 0.13) + swayAt(tick, 13);
    const ty = height * (small ? 0.78 : 0.66) + Math.sin(tick / 150) * 1.5 * unit;
    stamp(townBody, tx, ty);
    if (night > 0.05) shine(tx, ty - 62 * close, 22 * close, warm, night * 0.3, 6);
    if (night > 0.05)
      for (const { x, y, reach, beat } of town.lanterns)
        shine(
          Math.round(tx) + x,
          Math.round(ty) + y,
          reach,
          warm,
          night * (0.62 + 0.12 * Math.sin(tick / 19 + beat * 40)),
          6,
        );

    sails(tx + MILL.x * close, ty + MILL.y * close, tick / 60);

    // The two of them, out over the gulf with the lamp lit.
    const bx = width * (small ? 0.68 : 0.555) + swayAt(tick, 15) + Math.sin(tick / 410) * 5 * unit;
    const by = height * (small ? 0.69 : 0.72) + Math.sin(tick / 131) * 2.4 * unit;
    if (night > 0.05) shine(bx, by + 25 * close, 15 * close, warm, night * 0.5);
    stamp(balloon, bx, by);
    if (night > 0.05)
      shine(bx, by + 8 * close, 13 * close, warm, night * (0.42 + 0.1 * Math.sin(tick / 31)));

    // What the herd grazes on: specks that sink, and shine a little in the dark.
    for (const { x, y, beat } of motes) {
      const life = (y + tick / (1500 + beat * 1300)) % 1;
      const px = ((x + 0.06 * Math.sin(tick / 140 + beat * 40) + life * 0.12) % 1) * width;
      const py = height * (0.3 + 0.7 * life);
      const pulse = lerp(1, 0.5 + 0.5 * Math.sin(tick / 15 + beat * 60), night);
      dot(px, py, night > 0.5 ? cool : warm, Math.sin(life * Math.PI) * 0.7 * pulse, 9);
    }
  };

  const ROWS = Math.ceil(height / 9);
  const jobsFor = (coming: Look): (() => void)[] => {
    const jobs: (() => void)[] = [];
    const rows = (each: (from: number, to: number) => void) => {
      for (let y = 0; y < height; y += ROWS) jobs.push(() => each(y, Math.min(height, y + ROWS)));
    };
    rows((from, to) => paintSky(coming, from, to));
    const part = Math.ceil(arch.pixels.length / 8);
    for (let n = 0; n < 8; n++)
      jobs.push(() => paintArch(coming, n * part, Math.min(arch.pixels.length, (n + 1) * part)));
    jobs.push(() => paintMoon(coming));
    for (const [index, bank] of banks.entries()) {
      rows((from, to) => lightRows(bank, screen, coming.light.toward, from, to, direct));
      jobs.push(() => settleLight(bank, direct));
      jobs.push(() =>
        quellSpecks(bank, direct, 11 * unit, smooth(0.35, -0.05, coming.light.toward[2])),
      );
      rows((from, to) => paintBank(coming, index, from, to));
    }
    jobs.push(() => {
      [sky, skyNext] = [skyNext, sky];
      [words, wordsNext] = [wordsNext, words];
      look = coming;
      for (const body of bodies) lightBody(body, look);
      combed = Number.NaN;
    });
    return jobs;
  };

  let shownStep = Number.NaN;
  let jobs: (() => void)[] = [];
  const scene = {
    pixels: { width, height, data },
    // Held here for as long as the scene is, so that the next theme finds it (`placeOf`).
    place,
    draw(now: number, still = false) {
      const step = Math.floor(hourAt(now) / STEP);
      const first = Number.isNaN(shownStep);
      // Behind by a step or more, as when the computer wakes, it catches up at once.
      const late = (step - shownStep + DAY) % DAY;
      const whole = first || (late > 0 && (jobs.length > 0 || late > 1));
      if (step !== shownStep) {
        shownStep = step;
        jobs = jobsFor(lookAt(step * STEP));
      }
      const relighting = jobs.length > 0;
      // Otherwise a new light is laid a part at a time, so no tick has to do it all.
      do jobs.shift()?.();
      while (whole && jobs.length > 0);
      if (still) {
        // Nothing moves, so there is something to paint only as a new light is done.
        if (!relighting || jobs.length > 0) return false;
      } else if (!first && !whole && now % 2 !== 0) return false;
      const tick = still ? 0 : now;
      if (slide(tick)) compose(tick);
      shown.set(base);
      live(tick);
      return true;
    },
  };
  return scene;
}
