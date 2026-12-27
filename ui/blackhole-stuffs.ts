import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import type { Stuff } from "./blackhole-parts.ts";
import { spectrum } from "./spectrum.ts";

const { mix, rgb } = pixelArt;

/** Ramps from a stuff's deepest shade to full light, each step a colour and its share. */
type Tones = readonly (readonly [color: string, share: number])[];

/** What things are made of, in a theme's colours, and how far light comes through them from
 * behind. The hue turns as each brightens, so nothing passes through grey. */
export function stuffsOf(
  palette: ThemePalette,
): Record<Exclude<Stuff, "window" | "lamp">, readonly [Tones, through: number]> {
  const dark = palette.mode === "dark";
  const hues = spectrum(palette);
  const pale = dark ? palette.bright_foreground : palette.background;
  const [mr, mg] = rgb(palette.magenta);
  // Blossom is the theme's pink, or its red where it has none.
  const pink = mr > mg * 1.04 ? mix(palette.magenta, palette.red, 0.72) : palette.red;
  const [, gg, gb] = rgb(palette.green);
  const green = palette.green;
  const sunny = gb > gg ? mix(green, hues(0.44), 0.45) : mix(green, palette.yellow, 0.5);
  const deep = mix(green, hues(0.08), 0.5);
  const cream = mix(pale, hues(0.6), 0.5);
  /** From the deepest up in a dark theme. On paper shade is the strong ink and light the thin. */
  const tones = (night: Tones, paper: Tones): Tones => (dark ? night : paper);
  return {
    bark: [
      tones(
        [
          [hues(0.04), 0.14],
          [hues(0.98), 0.28],
          [hues(0.86), 0.52],
          [hues(0.7), 0.86],
        ],
        [
          [mix(hues(0.02), palette.foreground, 0.4), 0.95],
          [mix(hues(0.96), hues(0.02), 0.4), 0.84],
          [hues(0.86), 0.7],
          [hues(0.7), 0.42],
        ],
      ),
      0,
    ],
    moss: [
      tones(
        [
          [deep, 0.24],
          [green, 0.46],
          [sunny, 0.76],
          [mix(sunny, cream, 0.6), 0.92],
        ],
        [
          [deep, 0.94],
          [green, 0.84],
          [sunny, 0.66],
          [sunny, 0.4],
        ],
      ),
      0,
    ],
    leaf: [
      tones(
        [
          [deep, 0.26],
          [green, 0.5],
          [sunny, 0.78],
          [mix(sunny, cream, 0.6), 0.94],
        ],
        [
          [deep, 0.92],
          [green, 0.8],
          [sunny, 0.62],
          [sunny, 0.36],
        ],
      ),
      0.5,
    ],
    petal: [
      tones(
        [
          [mix(pink, hues(0.03), 0.72), 0.32],
          [pink, 0.62],
          [mix(pink, pale, 0.68), 0.86],
          [mix(pink, pale, 0.36), 0.96],
          [mix(pink, pale, 0.12), 1],
        ],
        [
          [mix(pink, palette.red, 0.6), 0.95],
          [pink, 0.84],
          [pink, 0.56],
          [pink, 0.28],
          [pale, 0.96],
        ],
      ),
      0.55,
    ],
    throat: [
      tones(
        [
          [mix(pink, palette.red, 0.5), 0.4],
          [mix(pink, palette.red, 0.5), 0.7],
          [mix(pink, palette.red, 0.3), 0.94],
        ],
        [
          [palette.red, 0.95],
          [mix(pink, palette.red, 0.5), 0.9],
          [pink, 0.8],
        ],
      ),
      0.3,
    ],
    heart: [
      tones(
        [
          [hues(0.82), 0.6],
          [hues(0.7), 0.94],
          [hues(0.6), 1],
        ],
        [
          [hues(0.84), 0.95],
          [hues(0.74), 0.95],
          [hues(0.66), 0.8],
        ],
      ),
      0,
    ],
    snow: [
      tones(
        [
          [hues(0.08), 0.42],
          [mix(hues(0.3), pink, 0.8), 0.68],
          [mix(pale, pink, 0.84), 0.9],
          [pale, 1],
        ],
        [
          [mix(hues(0.05), pink, 0.6), 0.6],
          [mix(hues(0.05), pink, 0.5), 0.34],
          [pink, 0.12],
          [pale, 0.98],
        ],
      ),
      0.5,
    ],
    honey: [
      tones(
        [
          [hues(0.93), 0.36],
          [hues(0.8), 0.64],
          [hues(0.68), 0.88],
          [hues(0.58), 0.97],
        ],
        [
          [hues(0.86), 0.92],
          [hues(0.76), 0.84],
          [hues(0.7), 0.6],
          [hues(0.66), 0.32],
        ],
      ),
      0.5,
    ],
    ember: [
      tones(
        [
          [hues(0.98), 0.32],
          [hues(0.94), 0.6],
          [hues(0.85), 0.86],
          [hues(0.7), 0.95],
        ],
        [
          [hues(1), 0.94],
          [hues(0.93), 0.86],
          [hues(0.86), 0.66],
          [hues(0.8), 0.38],
        ],
      ),
      0.5,
    ],
    pine: [
      tones(
        [
          [hues(0.08), 0.2],
          [deep, 0.36],
          [mix(green, hues(0.2), 0.4), 0.56],
          [mix(sunny, hues(0.3), 0.4), 0.76],
        ],
        [
          [hues(0.08), 0.92],
          [deep, 0.84],
          [mix(green, hues(0.2), 0.5), 0.66],
          [hues(0.3), 0.4],
        ],
      ),
      0.2,
    ],
    hill: [
      tones(
        [
          [hues(0.03), 0.3],
          [hues(0.08), 0.5],
          [hues(0.2), 0.66],
          [hues(0.4), 0.8],
        ],
        [
          [hues(0.02), 0.72],
          [hues(0.06), 0.56],
          [hues(0.12), 0.4],
          [hues(0.3), 0.22],
        ],
      ),
      0,
    ],
    water: [
      tones(
        [
          [hues(0.06), 0.34],
          [hues(0.16), 0.56],
          [hues(0.32), 0.8],
          [mix(pale, hues(0.46), 0.6), 0.98],
        ],
        [
          [hues(0.08), 0.84],
          [hues(0.12), 0.62],
          [hues(0.24), 0.36],
          [pale, 0.98],
        ],
      ),
      0,
    ],
    wood: [
      tones(
        [
          [hues(0.99), 0.24],
          [hues(0.88), 0.48],
          [hues(0.76), 0.74],
          [hues(0.64), 0.94],
        ],
        [
          [hues(0.98), 0.92],
          [hues(0.88), 0.82],
          [hues(0.78), 0.62],
          [hues(0.7), 0.36],
        ],
      ),
      0,
    ],
    thatch: [
      tones(
        [
          [hues(0.94), 0.28],
          [hues(0.8), 0.58],
          [hues(0.7), 0.86],
          [hues(0.58), 0.98],
        ],
        [
          [hues(0.86), 0.9],
          [hues(0.78), 0.8],
          [hues(0.72), 0.6],
          [hues(0.66), 0.34],
        ],
      ),
      0,
    ],
    straw: [
      tones(
        [
          [hues(0.9), 0.3],
          [hues(0.76), 0.62],
          [hues(0.62), 0.92],
        ],
        [
          [hues(0.86), 0.92],
          [hues(0.76), 0.74],
          [hues(0.68), 0.42],
        ],
      ),
      0,
    ],
    paper: [
      tones(
        [
          [hues(0.74), 0.6],
          [hues(0.62), 0.84],
          [mix(pale, hues(0.6), 0.5), 0.98],
        ],
        [
          [hues(0.74), 0.72],
          [hues(0.7), 0.46],
          [hues(0.66), 0.22],
        ],
      ),
      0.8,
    ],
    cloth: [
      tones(
        [
          [hues(0.98), 0.5],
          [hues(0.94), 0.86],
          [hues(0.8), 0.98],
        ],
        [
          [hues(0.98), 0.95],
          [hues(0.92), 0.92],
          [hues(0.84), 0.8],
        ],
      ),
      0.6,
    ],
    hair: [
      tones(
        [
          [hues(0.04), 0.16],
          [hues(0.96), 0.3],
          [hues(0.8), 0.66],
        ],
        [
          [palette.foreground, 0.95],
          [hues(0.98), 0.85],
          [hues(0.84), 0.7],
        ],
      ),
      0,
    ],
    fur: [
      tones(
        [
          [hues(0.05), 0.06],
          [hues(0.06), 0.16],
          [hues(0.16), 0.5],
          [mix(hues(0.44), pale, 0.4), 0.92],
        ],
        [
          [palette.foreground, 1],
          [mix(palette.foreground, hues(0.03), 0.75), 0.96],
          [hues(0.03), 0.8],
          [hues(0.1), 0.6],
        ],
      ),
      0,
    ],
    down: [
      tones(
        [
          [hues(0.8), 0.5],
          [hues(0.66), 0.8],
          [cream, 0.98],
        ],
        [
          [hues(0.8), 0.8],
          [hues(0.7), 0.5],
          [pale, 0.95],
        ],
      ),
      0,
    ],
    brass: [
      tones(
        [
          [hues(0.9), 0.4],
          [hues(0.74), 0.8],
          [cream, 1],
        ],
        [
          [hues(0.9), 0.95],
          [hues(0.78), 0.9],
          [hues(0.66), 0.5],
        ],
      ),
      0,
    ],
  };
}
