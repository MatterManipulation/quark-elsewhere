import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import type { Mood } from "./farshore-light.ts";
import type { Flesh } from "./ice-life.ts";
import { quietLight } from "./quiet.ts";
import { spectrum } from "./spectrum.ts";

const { mix, rgb, tinter } = pixelArt;
type Rgb = pixelArt.Rgb;

/** What things that don't move are made of; 0 is open water. */
export const STUFFS = ["water", "ice", "silt", "mat", "chalk", "salt", "pool"] as const;
export type Stuff = (typeof STUFFS)[number];

/** The lights that living things make go round one ring, each step close to the next, so
 * where two meet they pass through each other's neighbours: gold, rose, violet, blue, cyan. */
export const GLOWS = 12;

/** How far a colour is from grey. */
const vivid = (color: string) => Math.max(...rgb(color)) - Math.min(...rgb(color));
/** The theme's own blue of deep ice: its strongest colour between green and violet. */
function deepIce({ blue, cyan, green }: ThemePalette): string {
  const strength = (color: string) => {
    const [r, g, b] = rgb(color);
    return b > r && b > g * 0.9 ? vivid(color) : 0;
  };
  return [cyan, green].reduce((best, own) => (strength(own) > strength(best) ? own : best), blue);
}

/** Every colour of the picture, from the theme's. */
export function makeInks(palette: ThemePalette, small: boolean) {
  const dark = palette.mode === "dark";
  const tint = tinter(palette);
  const hues = spectrum(palette);
  const deep = deepIce(palette);
  const pale = dark ? palette.bright_foreground : palette.background;
  const reads = quietLight(palette, [[hues(0.5), 0.92]]);
  const calm = 1 + (reads - 1) * (small ? 0.85 : 0.3);
  const paint = (color: string, share: number): Rgb => tint(color, share * calm);
  /** What shines keeps its strength, except on a phone, where words lie over all of it. */
  const bright = small ? paint : tint;
  const rose = mix(hues(0.98), hues(0.02), 0.55);
  /** Where the theme's violet is really a teal, red goes to it through brown. There the
   * evening goes through pale gold instead, as a clear sky does. */
  const muddy = vivid(rose) < 0.225 * (vivid(hues(0.98)) + vivid(hues(0.02)));
  const sea = (tone: number) => mix(deep, hues(tone), 0.55);

  /** Each mood's water from its deepest to the light itself, and the tint it lays on
   * things and how much. */
  const moods: Record<Mood, { water: readonly Rgb[]; grade: Rgb; by: number }> = dark
    ? {
        night: {
          water: [
            paint(sea(0.0), 0.24),
            paint(sea(0.03), 0.36),
            paint(sea(0.07), 0.5),
            paint(sea(0.16), 0.64),
            paint(hues(0.26), 0.78),
            paint(hues(0.36), 0.92),
          ],
          grade: paint(sea(0.04), 0.26),
          by: 0.62,
        },
        dawn: {
          water: [
            paint(hues(0.06), 0.42),
            paint(hues(0.13), 0.56),
            paint(hues(0.25), 0.7),
            paint(hues(0.44), 0.84),
            paint(hues(0.59), 0.93),
            paint(mix(hues(0.6), pale, 0.8), 0.99),
          ],
          grade: paint(hues(0.66), 0.8),
          by: 0.1,
        },
        noon: {
          water: [
            paint(sea(0.06), 0.42),
            paint(sea(0.12), 0.6),
            paint(sea(0.22), 0.76),
            paint(hues(0.33), 0.86),
            paint(hues(0.43), 0.92),
            paint(mix(hues(0.48), pale, 0.65), 0.99),
          ],
          grade: paint(hues(0.36), 0.9),
          by: 0.08,
        },
        dusk: {
          water: [
            paint(hues(0.02), 0.36),
            paint(muddy ? sea(0.1) : mix(hues(0.03), rose, 0.85), 0.5),
            paint(muddy ? hues(0.32) : mix(hues(0.06), rose, 0.62), muddy ? 0.72 : 0.64),
            paint(hues(muddy ? 0.67 : 0.8), muddy ? 0.86 : 0.76),
            paint(hues(0.63), 0.9),
            paint(mix(hues(0.56), pale, 0.85), 0.98),
          ],
          grade: paint(muddy ? hues(0.72) : mix(rose, hues(0.85), 0.5), 0.6),
          by: muddy ? 0.1 : 0.2,
        },
      }
    : {
        night: {
          water: [
            paint(hues(0.01), 0.84),
            paint(hues(0.03), 0.74),
            paint(hues(0.06), 0.64),
            paint(hues(0.11), 0.53),
            paint(hues(0.2), 0.4),
            paint(pale, 0.8),
          ],
          grade: paint(hues(0.05), 0.6),
          by: 0.4,
        },
        dawn: {
          water: [
            paint(hues(0.09), 0.62),
            paint(hues(0.18), 0.52),
            paint(hues(0.3), 0.42),
            paint(hues(0.48), 0.32),
            paint(hues(0.6), 0.4),
            paint(pale, 0.9),
          ],
          grade: paint(hues(0.66), 0.4),
          by: 0.08,
        },
        noon: {
          water: [
            paint(hues(0.11), 0.66),
            paint(hues(0.15), 0.56),
            paint(hues(0.21), 0.44),
            paint(hues(0.3), 0.32),
            paint(hues(0.4), 0.2),
            paint(pale, 0.9),
          ],
          grade: paint(pale, 0.9),
          by: 0.06,
        },
        dusk: {
          water: [
            paint(hues(0.02), 0.6),
            paint(mix(hues(0.02), rose, 0.35), 0.52),
            paint(mix(hues(0.02), rose, 0.8), 0.44),
            paint(hues(0.86), 0.4),
            paint(hues(0.68), 0.42),
            paint(pale, 0.9),
          ],
          grade: paint(mix(rose, hues(0.85), 0.5), 0.5),
          by: 0.2,
        },
      };
  /** Each stuff from its shade to full light; the pool has only what it mirrors. */
  const stuffs: Record<Exclude<Stuff, "water" | "pool">, readonly Rgb[]> = dark
    ? {
        ice: [
          paint(sea(0.02), 0.24),
          paint(sea(0.05), 0.44),
          paint(mix(deep, hues(0.16), 0.5), 0.68),
          paint(hues(0.24), 0.84),
          paint(mix(hues(0.32), pale, 0.7), 0.95),
          paint(mix(pale, hues(0.36), 0.75), 1),
        ],
        silt: [paint(sea(0.06), 0.26), paint(sea(0.2), 0.52), paint(hues(0.36), 0.8)],
        mat: [
          paint(mix(hues(0.02), hues(0.95), 0.6), 0.36),
          paint(hues(0.86), 0.62),
          paint(hues(0.7), 0.92),
        ],
        salt: [
          paint(sea(0.04), 0.4),
          paint(hues(0.26), 0.76),
          paint(mix(pale, hues(0.42), 0.7), 1),
        ],
        chalk: [
          paint(mix(hues(0.03), hues(0.96), 0.72), 0.34),
          paint(mix(hues(0.03), hues(0.66), 0.4), 0.62),
          paint(mix(hues(0.55), pale, 0.7), 0.95),
        ],
      }
    : {
        ice: [
          paint(mix(deep, hues(0.05), 0.6), 0.74),
          paint(hues(0.1), 0.58),
          paint(hues(0.2), 0.42),
          paint(hues(0.3), 0.24),
          paint(pale, 0.7),
          paint(pale, 1),
        ],
        silt: [paint(hues(0.09), 0.62), paint(hues(0.16), 0.42), paint(hues(0.4), 0.24)],
        mat: [paint(mix(hues(0.02), hues(0.95), 0.6), 0.6), paint(hues(0.7), 0.5)],
        salt: [paint(hues(0.12), 0.5), paint(hues(0.3), 0.2), paint(pale, 1)],
        chalk: [
          paint(mix(hues(0.05), hues(0.96), 0.68), 0.62),
          paint(mix(hues(0.55), pale, 0.7), 0.5),
        ],
      };

  /** The same for what lives, and the light it makes itself. */
  const flesh: Record<Flesh, readonly [shade: Rgb, lit: Rgb, shining: Rgb]> = (() => {
    const own = (
      [shade, much]: readonly [string, number],
      [lit, more]: readonly [string, number],
      [shining, most]: readonly [string, number],
    ) => [paint(shade, much), paint(lit, more), bright(shining, most)] as const;
    const low = (share: number) => (dark ? share : 0.95 - share * 0.35);
    const green = mix(palette.green, hues(0.3), 0.7);
    const near = (tone: number, by = 0.4) => [mix(pale, hues(tone), by), 0.98] as const;
    return {
      tube: own(
        [mix(hues(0.05), hues(0.6), 0.6), low(0.46)],
        [mix(pale, hues(0.55), 0.5), 0.92],
        near(0.5),
      ),
      plume: own([hues(0.99), low(0.52)], [hues(0.9), 0.95], near(0.9, 0.12)),
      fan: own(
        [mix(hues(0.01), hues(0.99), 0.4), low(0.5)],
        [mix(hues(0.99), pale, 0.62), 0.94],
        near(0.98, 0.22),
      ),
      glass: own([hues(0.16), low(0.56)], [mix(pale, hues(0.38), 0.5), 0.95], near(0.3, 0.3)),
      stalk: own([mix(green, hues(0.06), 0.5), low(0.4)], [green, 0.88], [green, 0.95]),
      bulb: own([hues(0.8), low(0.6)], [hues(0.62), 0.95], near(0.62)),
      ribbon: own(
        [mix(green, hues(0.08), 0.5), low(0.38)],
        [mix(green, hues(0.5), 0.6), 0.86],
        [mix(green, hues(0.36), 0.42), 0.95],
      ),
      bead: own([hues(0.24), low(0.6)], [mix(pale, hues(0.34), 0.4), 0.95], near(0.34)),
      plate: own([mix(hues(0.9), hues(0.02), 0.6), low(0.5)], [hues(0.74), 0.94], near(0.76, 0.12)),
      hide: own([hues(0.05), low(0.44)], [mix(hues(0.3), pale, 0.6), 0.88], [hues(0.24), 0.9]),
      sail: own(
        [muddy ? hues(0.08) : mix(hues(0.02), hues(0.99), 0.7), low(0.5)],
        [mix(hues(0.3), pale, 0.55), 0.94],
        near(0.12, 0.15),
      ),
      spot: own([hues(0.2), low(0.6)], [hues(0.42), 0.92], near(0.42)),
      rose: own(
        [mix(hues(0.99), hues(0.02), 0.6), low(0.6)],
        [mix(pale, hues(0.98), 0.5), 0.95],
        near(0.97, 0.32),
      ),
      gold: own([hues(0.86), low(0.62)], [mix(pale, hues(0.64), 0.45), 0.96], near(0.62, 0.3)),
      cyan: own([hues(0.12), low(0.62)], [mix(pale, hues(0.32), 0.45), 0.95], near(0.3)),
      kite: own([hues(0.12), low(0.5)], [mix(pale, hues(0.46), 0.6), 0.96], near(0.4)),
      brass: own(
        [mix(hues(0.9), hues(0.03), 0.5), low(0.42)],
        [hues(0.6), 0.95],
        [hues(0.66), 0.95],
      ),
      cloak: own([hues(0.94), low(0.62)], [hues(0.88), 0.96], [hues(0.84), 0.98]),
      fur: own([hues(0.06), dark ? 0.12 : 0.98], [hues(0.56), dark ? 0.6 : 0.7], [hues(0.56), 0.8]),
      lamplight: own([hues(0.78), low(0.72)], [mix(pale, hues(0.6), 0.2), 0.98], near(0.6, 0.2)),
      hair: own(
        [mix(hues(0.94), hues(0.04), 0.5), low(0.34)],
        [mix(hues(0.66), pale, 0.7), 0.92],
        near(0.66),
      ),
    };
  })();
  const ring = [hues(0.62), hues(0.8), hues(0.97), rose, hues(0.04), deep, hues(0.24), hues(0.34)];
  const glows = Array.from({ length: GLOWS }, (_, index) => {
    const at = (index / (GLOWS - 1)) * (ring.length - 1);
    const from = Math.min(ring.length - 2, Math.floor(at));
    return mix(ring[from + 1] as string, ring[from] as string, at - from);
  });
  return {
    dark,
    paint,
    moods,
    stuffs,
    flesh,
    /** Each living light, and what it is at its heart. */
    glows: glows.map((own) => bright(dark ? own : mix(pale, own, 0.45), dark ? 1 : 0.9)),
    hearts: glows.map((own) => bright(mix(pale, own, dark ? 0.62 : 0.8), 1)),
    cable: paint(hues(0.08), dark ? 0.2 : 0.9),
    star: paint(pale, 0.95),
  };
}
