import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import type { KINDS } from "./cloudsea-clouds.ts";
import type { Stuff } from "./cloudsea-life.ts";
import type { Mood } from "./farshore-light.ts";
import { quietLight } from "./quiet.ts";
import { spectrum } from "./spectrum.ts";

const { mix, tinter } = pixelArt;
type Rgb = pixelArt.Rgb;
type Ramp = readonly Rgb[];

export interface SeaColors {
  /** A colour laid over the theme's ground, held to what the words above it need. */
  paint(color: string, share: number): Rgb;
  hues(tone: number): string;
  pale: string;
  /** Each mood's sky from overhead to the sun, how bright it is low down, and the air
   * of the gulf from the first deck down to where it glows by itself. */
  moods: Record<Mood, { sky: Ramp; low: number; gulf: Ramp }>;
  /** Each kind of cloud from its deepest shade to its burning edges. */
  clouds: Record<(typeof KINDS)[1 | 2 | 3], Record<Mood, Ramp>>;
  /** What lives here, in its own shade and in full sun. */
  stuffs: Record<Stuff, readonly [shade: Rgb, sunlit: Rgb]>;
}

export function seaColors(palette: ThemePalette, small: boolean): SeaColors {
  const dark = palette.mode === "dark";
  const tint = tinter(palette);
  const hues = spectrum(palette);
  const pale = dark ? palette.bright_foreground : palette.background;
  // The day lies under windows whole, so its light is held to what their words need.
  const reads = quietLight(palette, [[hues(0.52), 0.96]]);
  const calm = small ? reads : 0.6 + 0.4 * reads;
  const paint = (color: string, share: number): Rgb => tint(color, share * calm);
  /** The day's inks, which on paper are thinner washes. */
  const wash = (color: string, share: number) => paint(color, dark ? share : share * 0.8);

  const rose = mix(hues(0.98), hues(0.02), 0.55);
  const moods: SeaColors["moods"] = {
    night: dark
      ? {
          sky: [
            paint(hues(0.05), 0.16),
            paint(hues(0.07), 0.24),
            paint(hues(0.1), 0.34),
            paint(hues(0.16), 0.46),
            paint(hues(0.3), 0.58),
            paint(hues(0.5), 0.7),
          ],
          low: 0.62,
          gulf: [
            paint(hues(0.08), 0.36),
            paint(mix(rose, hues(0.02), 0.5), 0.5),
            paint(hues(0.9), 0.66),
            paint(hues(0.74), 0.84),
          ],
        }
      : {
          sky: [
            paint(hues(0.04), 0.66),
            paint(hues(0.06), 0.6),
            paint(hues(0.09), 0.52),
            paint(hues(0.14), 0.44),
            paint(hues(0.22), 0.36),
            paint(hues(0.4), 0.26),
          ],
          low: 0.62,
          gulf: [
            paint(hues(0.06), 0.56),
            paint(mix(rose, hues(0.02), 0.4), 0.5),
            paint(mix(rose, hues(0.8), 0.5), 0.5),
            paint(hues(0.62), 0.6),
          ],
        },
    dawn: {
      sky: [
        wash(hues(0.12), 0.6),
        wash(hues(0.2), 0.68),
        wash(hues(0.36), 0.78),
        wash(hues(0.54), 0.86),
        wash(hues(0.66), 0.92),
        wash(mix(hues(0.55), pale, 0.5), 0.98),
      ],
      low: 0.66,
      gulf: [
        wash(mix(rose, hues(0.6), 0.6), 0.74),
        wash(mix(rose, hues(0.72), 0.5), 0.8),
        wash(hues(0.68), 0.9),
        wash(mix(hues(0.56), pale, 0.3), 0.98),
      ],
    },
    noon: {
      sky: [
        wash(hues(0.1), 0.66),
        wash(hues(0.14), 0.74),
        wash(hues(0.22), 0.82),
        wash(hues(0.32), 0.88),
        wash(hues(0.44), 0.94),
        wash(mix(hues(0.5), pale, 0.4), 0.98),
      ],
      low: 0.7,
      gulf: [
        wash(hues(0.3), 0.8),
        wash(hues(0.38), 0.84),
        wash(hues(0.47), 0.88),
        wash(hues(0.58), 0.95),
      ],
    },
    dusk: {
      sky: [
        wash(hues(0.05), 0.56),
        wash(mix(hues(0.04), rose, 0.35), 0.62),
        wash(mix(rose, hues(0.8), 0.7), 0.72),
        wash(hues(0.86), 0.82),
        wash(hues(0.72), 0.9),
        wash(mix(hues(0.58), pale, 0.6), 0.98),
      ],
      low: 0.66,
      gulf: [
        wash(mix(rose, hues(0.04), 0.4), 0.54),
        wash(rose, 0.64),
        wash(hues(0.86), 0.8),
        wash(hues(0.7), 0.94),
      ],
    },
  };
  const clouds: SeaColors["clouds"] = {
    ice: {
      night: dark
        ? [
            paint(hues(0.04), 0.33),
            paint(hues(0.08), 0.5),
            paint(hues(0.2), 0.64),
            paint(hues(0.42), 0.8),
            paint(mix(pale, hues(0.5), 0.5), 0.92),
          ]
        : [
            paint(hues(0.03), 0.66),
            paint(hues(0.06), 0.56),
            paint(hues(0.1), 0.42),
            paint(hues(0.16), 0.24),
            paint(pale, 1),
          ],
      dawn: [
        wash(hues(0.03), 0.52),
        wash(mix(rose, hues(0.02), 0.5), 0.64),
        wash(mix(rose, hues(0.6), 0.55), 0.8),
        wash(hues(0.62), 0.92),
        wash(mix(pale, hues(0.58), 0.4), 1),
      ],
      noon: [
        wash(hues(0.08), 0.6),
        wash(hues(0.18), 0.72),
        wash(mix(hues(0.36), pale, 0.2), 0.84),
        wash(mix(hues(0.52), pale, 0.5), 0.94),
        wash(mix(hues(0.5), pale, 0.8), 1),
      ],
      dusk: [
        wash(hues(0.04), 0.42),
        wash(mix(rose, hues(0.03), 0.45), 0.6),
        wash(mix(rose, hues(0.86), 0.5), 0.74),
        wash(hues(0.74), 0.9),
        wash(mix(pale, hues(0.6), 0.5), 1),
      ],
    },
    rose: {
      night: dark
        ? [
            paint(hues(0.02), 0.32),
            paint(mix(hues(0.04), rose, 0.3), 0.46),
            paint(mix(hues(0.08), rose, 0.4), 0.58),
            paint(mix(rose, hues(0.5), 0.4), 0.7),
            paint(hues(0.55), 0.8),
          ]
        : [
            paint(mix(hues(0.02), rose, 0.7), 0.64),
            paint(mix(hues(0.02), rose, 0.6), 0.54),
            paint(mix(hues(0.04), rose, 0.5), 0.44),
            paint(mix(rose, hues(0.3), 0.5), 0.28),
            paint(pale, 0.9),
          ],
      dawn: [
        wash(mix(rose, hues(0.03), 0.6), 0.56),
        wash(mix(rose, hues(0.3), 0.75), 0.66),
        wash(mix(rose, hues(0.72), 0.45), 0.78),
        wash(hues(0.68), 0.9),
        wash(hues(0.58), 0.98),
      ],
      noon: [
        wash(mix(rose, hues(0.9), 0.5), 0.56),
        wash(mix(rose, hues(0.86), 0.4), 0.68),
        wash(mix(rose, hues(0.72), 0.36), 0.82),
        wash(mix(hues(0.84), hues(0.58), 0.35), 0.93),
        wash(mix(pale, hues(0.58), 0.5), 0.98),
      ],
      dusk: [
        wash(mix(rose, hues(0.02), 0.5), 0.4),
        wash(rose, 0.52),
        wash(hues(0.92), 0.64),
        wash(hues(0.8), 0.8),
        wash(hues(0.68), 0.96),
      ],
    },
    water: {
      night: dark
        ? [
            paint(hues(0.04), 0.28),
            paint(hues(0.08), 0.4),
            paint(hues(0.13), 0.51),
            paint(hues(0.24), 0.63),
            paint(hues(0.4), 0.78),
          ]
        : [
            paint(hues(0.05), 0.7),
            paint(hues(0.08), 0.6),
            paint(hues(0.12), 0.5),
            paint(hues(0.2), 0.36),
            paint(pale, 0.8),
          ],
      dawn: [
        wash(hues(0.05), 0.5),
        wash(hues(0.1), 0.6),
        wash(hues(0.24), 0.68),
        wash(hues(0.44), 0.8),
        wash(hues(0.56), 0.92),
      ],
      noon: [
        wash(hues(0.08), 0.5),
        wash(hues(0.12), 0.62),
        wash(hues(0.2), 0.72),
        wash(hues(0.32), 0.84),
        wash(hues(0.48), 0.94),
      ],
      dusk: [
        wash(hues(0.03), 0.36),
        wash(hues(0.05), 0.46),
        wash(mix(hues(0.05), rose, 0.4), 0.56),
        wash(rose, 0.7),
        wash(hues(0.74), 0.9),
      ],
    },
  };
  const deep = dark ? 0.55 : 0.9;
  const stuffs: SeaColors["stuffs"] = {
    cloth: [
      paint(mix(palette.red, hues(0.02), 0.62), deep),
      paint(mix(palette.red, hues(0.78), 0.72), 0.96),
    ],
    patch: [paint(mix(rose, hues(0.02), 0.6), deep), paint(mix(rose, hues(0.8), 0.5), 0.9)],
    cream: [
      paint(mix(hues(0.5), hues(0.06), 0.45), deep),
      paint(mix(pale, hues(0.52), 0.5), dark ? 0.96 : 0.7),
    ],
    teal: [paint(hues(0.08), deep), paint(hues(0.3), 0.88)],
    gold: [paint(mix(hues(0.76), hues(0.02), 0.6), deep), paint(hues(0.66), 0.94)],
    wood: [
      paint(mix(hues(0.86), hues(0.02), 0.35), dark ? 0.34 : 0.95),
      paint(hues(0.72), dark ? 0.7 : 0.8),
    ],
    rope: [
      paint(mix(hues(0.8), hues(0.04), 0.3), dark ? 0.32 : 0.9),
      paint(hues(0.62), dark ? 0.66 : 0.7),
    ],
    fur: [paint(hues(0.05), dark ? 0.12 : 1), paint(hues(0.4), dark ? 0.6 : 0.8)],
    skin: [
      paint(mix(hues(0.94), hues(0.02), 0.5), dark ? 0.46 : 0.85),
      paint(mix(hues(0.84), rose, 0.62), 0.9),
    ],
    rib: [
      paint(mix(hues(0.6), hues(0.02), 0.45), dark ? 0.56 : 0.6),
      paint(mix(pale, hues(0.6), 0.4), 0.95),
    ],
    spot: [paint(mix(hues(0.3), hues(0.02), 0.3), dark ? 0.6 : 0.7), paint(hues(0.36), 0.92)],
    leaf: [
      paint(mix(palette.green, hues(0.06), 0.45), dark ? 0.46 : 0.9),
      paint(mix(palette.green, hues(0.56), 0.66), 0.86),
    ],
    // Dark panes by day, and lamplight behind them at night.
    window: [paint(hues(0.06), dark ? 0.4 : 0.8), paint(hues(0.12), dark ? 0.5 : 0.7)],
  };
  // On paper a low sun's gold is darker than the shade beside it, so its light pales
  // and its shade deepens.
  const paper = paint(pale, 1);
  const TOWARD_PAPER = [-0.16, -0.16, 0.12, 0.6, 0.6];
  if (!dark)
    for (const kind of [clouds.ice, clouds.rose, clouds.water])
      for (const mood of ["dawn", "dusk"] as const)
        kind[mood] = kind[mood].map((ink, step) => {
          const by = TOWARD_PAPER[step] as number;
          const [r, g, b] = ink.map(
            (value, channel) => value + ((paper[channel] as number) - value) * by,
          ) as [number, number, number];
          return [r, g, b];
        });
  return { paint, hues, pale, moods, clouds, stuffs };
}
