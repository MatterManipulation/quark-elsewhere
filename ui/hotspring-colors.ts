import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { smooth } from "./noise.ts";
import { quietLight } from "./quiet.ts";
import { spectrum } from "./spectrum.ts";

const { mix, rgb } = pixelArt;
export type Color = readonly [number, number, number];
export const blend = (from: Color, to: Color, by: number): Color => [
  from[0] + (to[0] - from[0]) * by,
  from[1] + (to[1] - from[1]) * by,
  from[2] + (to[2] - from[2]) * by,
];
export const times = ([r, g, b]: Color, by: number): Color => [r * by, g * by, b * by];

/** A colour that passes through `stops`, straight between them. */
export type Stops = readonly (readonly [at: number, color: Color])[];
export function along(stops: Stops, at: number): Color {
  let next = 1;
  while (next < stops.length - 1 && at >= (stops[next] as Stops[number])[0]) next++;
  const [from, a] = stops[next - 1] as Stops[number];
  const [to, b] = stops[next] as Stops[number];
  return blend(a, b, Math.min(1, Math.max(0, (at - from) / (to - from))));
}

/** A colour's hue in degrees, and how strong it is, 0–1. */
function hueOf(color: string): [hue: number, strength: number] {
  const [r, g, b] = rgb(color);
  const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)];
  const span = most - least;
  if (span === 0) return [0, 0];
  const turn = most === r ? (g - b) / span : most === g ? 2 + (b - r) / span : 4 + (r - g) / span;
  return [(turn * 60 + 360) % 360, span / most];
}

const strongHue = (color: string) => hueOf(color)[0];

/** What everything here is made of, in a theme's colours. */
export function stuffsOf(palette: ThemePalette) {
  const { red, blue, green, magenta, foreground } = palette;
  // And some themes' cyan is a rose, which no water is.
  const teal = strongHue(palette.cyan);
  const cyan = (teal > 140 && teal < 250) || teal === 0 ? palette.cyan : mix(blue, green, 0.5);
  // Some themes' yellow is a green: there the red, paled, is the nearest to gold.
  const yellow =
    strongHue(palette.yellow) > 75 && strongHue(red) < 40
      ? mix(red, foreground, 0.55)
      : palette.yellow;
  const dark = palette.mode === "dark";
  const pale = dark ? palette.bright_foreground : palette.background;
  const of = (color: string, share = 1): Color => {
    const [r, g, b] = rgb(color);
    return [(r / 255) * share, (g / 255) * share, (b / 255) * share];
  };
  const cream = dark ? mix(foreground, yellow, 0.6) : mix(yellow, palette.background, 0.36);
  // A pink red would turn the mats to flesh, so there they lean on the yellow.
  const pink = strongHue(red) > 335 ? 0.2 : 0;
  const orange = mix(yellow, red, strongHue(yellow) < 32 ? 0.9 : 0.52 + pink * 1.1);
  const rust = mix(red, yellow, (strongHue(yellow) < 32 ? 0.42 : 0.66) - pink * 1.3);
  // Where the theme's magenta is no pink at all, dawn takes its rose from the red.
  const blush = strongHue(magenta) > 265 ? mix(red, magenta, 0.56) : mix(red, cream, 0.6);
  // A theme whose yellow is nearly orange has its own yellow in its cream.
  const lemon = hueOf(yellow)[0] < 32 ? mix(cream, yellow, 0.8) : mix(yellow, cream, 0.72);
  // Some themes' green is a blue or a red; where it is, the pool passes from cyan to
  // gold through cream.
  const [hue, strong] = hueOf(green);
  const leafy = strong > 0.18 && hue > 65 && hue < 170;
  const leaf = leafy ? green : mix(cyan, cream, 0.7);
  // The dark's own hue: some themes have a night of their own under everything.
  const under = rgb(palette.lighter_background ?? palette.background);
  const deepest = Math.max(...under, 1);
  const dusk: Color = dark
    ? blend(
        [under[0] / deepest, under[1] / deepest, under[2] / deepest],
        of(mix(blue, magenta, 0.8)),
        0.4,
      )
    : of(mix(blue, magenta, 0.7));
  const abyss = hueOf(palette.lighter_background ?? palette.background);
  // The deep takes a night's blue, where the theme's night is blue.
  const depth = dark && abyss[1] > 0.15 && abyss[0] > 185 && abyss[0] < 265 ? 0.5 : 0;
  const deep = mix(blue, magenta, hueOf(blue)[0] < 200 ? 1 : 0.93);
  const mats: { summer: Stops; winter: Stops } = {
    summer: [
      [16, of(mix(red, blue, 0.7), 0.31)],
      [30, of(mix(red, blue, 0.82), 0.4)],
      [41, of(mix(rust, red, 0.6), 0.52)],
      [52, of(rust, 0.8)],
      [62, of(orange, 0.92)],
      [69, of(mix(yellow, red, 0.86), 0.96)],
      [74, of(mix(yellow, lemon, 0.6), 1.02)],
      [79, of(lemon, 1.2)],
      [85, of(cream, 1.24)],
    ],
    winter: [
      [16, of(mix(leaf, red, 0.62), 0.28)],
      [30, of(mix(leaf, red, 0.66), 0.36)],
      [41, of(mix(leaf, red, 0.72), 0.46)],
      [51, of(mix(leaf, yellow, 0.72), 0.68)],
      [60, of(mix(leaf, yellow, 0.62), 0.9)],
      [67, of(mix(leaf, yellow, 0.46), 1.04)],
      [73, of(mix(yellow, leaf, 0.72), 1.12)],
      [80, of(mix(yellow, cream, 0.4), 1.18)],
      [86, of(cream, 1.22)],
    ],
  };
  // Light goes down through the water and up again, and red is lost first, then green.
  const water: Stops = [
    [0, of(mix(cream, lemon, 0.4), 1.25)],
    [0.3, of(leafy ? mix(yellow, leaf, 0.76) : mix(cream, lemon, 0.6), 1.2)],
    [0.7, of(leafy ? mix(leaf, yellow, 0.66) : mix(leaf, cream, 0.6), 1.04)],
    [1.5, of(mix(leaf, cyan, 0.5), 1)],
    [2.8, of(mix(cyan, leaf, 0.86), 1)],
    [4.5, of(mix(cyan, blue, 0.66), 1)],
    [7.5, of(mix(blue, cyan, 0.68), 0.98)],
    [12, of(blue, 0.9)],
    [17, blend(of(deep, 0.85), times(dusk, 0.85), depth)],
    [26, blend(of(deep, 0.6), times(dusk, 0.62), depth * 1.4)],
  ];
  // Red is on a bow's outside.
  const hues = spectrum(palette);
  const bow = (tone: number) => hues(0.05 + 0.85 * tone);
  return {
    dark,
    mats,
    water,
    /** Dry silica, bare ground, and ground that hot water has lately left. */
    sinter: of(mix(pale, cream, 0.26), 1.08),
    clay: of(mix(mix(cream, red, 0.86), pale, 0.9), 0.62),
    char: of(mix(mix(blue, magenta, 0.5), red, 0.6), 0.2),
    needles: of(strong > 0.18 ? mix(green, blue, 0.72) : green, 0.34),
    sunny: of(strong > 0.18 ? mix(green, cream, 0.72) : green, 0.46),
    bark: of(mix(mix(cream, red, 0.82), blue, 0.66), 0.34),
    grass: of(
      leafy
        ? mix(mix(yellow, leaf, 0.6), cream, 0.8)
        : mix(strong > 0.18 ? green : cyan, cream, 0.5),
      0.5,
    ),
    rock: of(mix(mix(blue, magenta, 0.5), cream, 0.45), 0.5),
    snow: of(mix(pale, cyan, 0.93)),
    /** What shines up into the steam: the deep water, and the mats. */
    glow: of(mix(cyan, blue, 0.6)),
    ember: of(mix(orange, cream, 0.7)),
    bow: (tone: number) => of(bow(tone)),
    light: {
      /** The sun's own, from the skyline to high up. */
      ember: of(mix(red, yellow, 0.62)),
      gold: of(mix(yellow, pale, 0.62)),
      /** The first sun on the ground, as gold as the theme has it. */
      amber: of(mix(yellow, pale, strongHue(yellow) < 32 ? 0.6 : 0.88)),
      // Nearly without a hue: what it falls on is in the theme's colours already.
      noon: blend(of(mix(pale, cream, 0.4)), [1, 1, 1], 0.6),
      rose: of(mix(blush, pale, 0.74)),
      sky: of(mix(blue, cyan, 0.6)),
      high: of(mix(blue, magenta, 0.92)),
      haze: of(mix(mix(cyan, blue, 0.6), pale, 0.55)),
      night: dusk,
      violet: strongHue(magenta) > 265 ? blend(dusk, of(magenta), 0.4) : dusk,
      star: of(pale),
    },
  };
}
export type Stuffs = ReturnType<typeof stuffsOf>;

/** How finely light is cut, as `threshold` settles it. */
export const LEVELS = 40;
const DEPTH = 1024;
/** The most light the table below knows. */
const MOST = 4;

/** How light becomes a theme's ink: `level` of the strongest channel, by a table, and
 * the ground it is laid over. In a light theme darkness is a colour on paper. */
export function inkOf(palette: ThemePalette, small: boolean) {
  const dark = palette.mode === "dark";
  const ground = rgb(palette.darker_background);
  const pale = dark ? palette.bright_foreground : palette.background;
  const top = rgb(pale);
  const quiet = dark ? quietLight(palette, [[pale, 0.95]]) : 1;
  const calm = dark ? (small ? quiet : Math.min(1, 0.49 + 0.57 * quiet)) : 1;
  // On paper the dark is a tinted wash, light enough for dark words over it.
  const wash = rgb(
    mix(mix(palette.foreground, palette.blue, 0.72), palette.background, small ? 0.46 : 0.66),
  );
  const levels = Float32Array.from({ length: DEPTH + 1 }, (_, n) => {
    const light = (n / DEPTH) * MOST;
    return dark ? 1 - Math.exp(-light * 1.95) : 1 - Math.exp(-light * 1.7);
  });
  // A hue is made purer than its light, or mixes of two would go grey.
  const pure = Float32Array.from({ length: 257 }, (_, n) => (n / 256) ** (dark ? 1.32 : 1.25));
  const whites = Float32Array.from({ length: LEVELS + 1 }, (_, n) =>
    dark ? 0.62 * smooth(0.84, 1, n / LEVELS) : 0,
  );
  const low = dark ? ground : wash;
  return (r: number, g: number, b: number, dither: number): number => {
    const most = Math.max(r, g, b, 1e-4);
    const at = Math.min(DEPTH, (most / MOST) * DEPTH) | 0;
    const step = Math.min(LEVELS, ((levels[at] as number) * LEVELS + dither) | 0);
    const share = (step / LEVELS) * calm;
    const white = whites[step] as number;
    const by = 256 / most;
    const [x, y, z] = [
      pure[(r * by) | 0] as number,
      pure[(g * by) | 0] as number,
      pure[(b * by) | 0] as number,
    ];
    let red: number;
    let green: number;
    let blue: number;
    if (dark) {
      const hue = 255 * (1 - white);
      red = low[0] + (x * hue + top[0] * white - low[0]) * share;
      green = low[1] + (y * hue + top[1] * white - low[1]) * share;
      blue = low[2] + (z * hue + top[2] * white - low[2]) * share;
    } else {
      red = low[0] + (top[0] - low[0]) * x * share;
      green = low[1] + (top[1] - low[1]) * y * share;
      blue = low[2] + (top[2] - low[2]) * z * share;
    }
    return ((255 << 24) | (blue << 16) | (green << 8) | red) >>> 0;
  };
}
