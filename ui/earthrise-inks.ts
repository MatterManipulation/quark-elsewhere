import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { smooth } from "./noise.ts";
import { quietLight } from "./quiet.ts";

/** Light with no hue, which an ink is thinned with: no theme names it. */
// biome-ignore lint/plugin: art is mixed into pixels here, not styled.
const WHITE = "#ffffff";

const { mix, pack, rgb } = pixelArt;
type Rgb = pixelArt.Rgb;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

const coolness = (color: string) => {
  const [r, , b] = rgb(color);
  return b - r;
};

/** How finely light is cut, and the most of it the picture gives. */
const LEVELS = 30;
const MOST = 0.94;

// The curves from light to ink, worked out once: the whole Earth goes through them many times a
// second while the day is played.
const STEPS = 2048;
const FINE = 340;
/** How far up the levels so much light comes, as film takes it. */
const EXPOSED = Float32Array.from(
  { length: STEPS + 1 },
  (_, k) => MOST * (1 - Math.exp(-(k + 0.5) / FINE / MOST)) * LEVELS,
);
/** How much of the Sun's own colour a level has. */
const WHITES = Float32Array.from(
  { length: LEVELS + 2 },
  (_, k) => 0.6 * smooth(0.5, 0.95, k / LEVELS),
);
/** A share of the strongest colour, made purer. */
const PURER = Float32Array.from({ length: STEPS + 1 }, (_, k) => 255 * (k / STEPS) ** 1.45);

/** What each thing under the Sun shines with in a theme, and how light becomes ink. */
export function inksOf(palette: ThemePalette, small: boolean) {
  const { red, yellow, green, blue, cyan, magenta, background } = palette;
  const dark = palette.mode === "dark";
  // Some themes call a warm colour blue; the sea takes the coolest they have.
  const cool = [blue, cyan, magenta].reduce((a, b) => (coolness(b) > coolness(a) + 40 ? b : a));
  const pale = dark ? palette.bright_foreground : mix(background, WHITE, 0.5);
  const of = (color: string): Rgb => {
    const [r, g, b] = rgb(color);
    return [r / 255, g / 255, b / 255];
  };
  const gold = mix(yellow, pale, dark ? 0.62 : 0.7);
  const lights = {
    // A theme's palest ink is often bluish; the Sun and what it lights are not.
    white: of(dark ? mix(mix(pale, yellow, 0.86), WHITE, 0.6) : pale),
    sun: of(mix(pale, yellow, dark ? 0.64 : 0.92)),
    gold: of(gold),
    amber: of(mix(yellow, red, 0.78)),
    ember: of(mix(red, yellow, 0.52)),
    sea: of(dark ? mix(cool, cyan, 0.8) : cool),
    air: of(mix(mix(cool, cyan, 0.7), pale, dark ? 0.72 : 0.3)),
    // Where a theme's green is nearly its sea, forests take more of the earth's colour.
    moss: of(mix(green, yellow, coolness(green) > 40 ? 0.4 : 0.58)),
    sand: of(mix(yellow, pale, dark ? 0.8 : 0.7)),
    rust: of(mix(mix(red, yellow, 0.4), pale, 0.84)),
    aurora: of(mix(green, cyan, 0.7)),
    dusk: of(mix(cool, magenta, 0.7)),
  };
  // The Moon's dust is tan where the Sun strikes it, and cool only in the shade. Where a theme's
  // sunlight is that warm already, a little of the cool keeps it from turning to rust.
  const warm = smooth(0.05, 0.3, lights.sun[0] - lights.sun[2]);
  const blend = (a: Rgb, b: Rgb, by: number): Rgb => [
    lerp(a[0], b[0], by),
    lerp(a[1], b[1], by),
    lerp(a[2], b[2], by),
  ];
  const dust = {
    lit: dark
      ? blend(blend(lights.sun, lights.sand, 0.62 * (1 - warm)), lights.air, 0.1 * warm)
      : blend(lights.sun, lights.sand, 0.2),
    cool: dark ? 0.05 + 0.13 * warm : 0.2,
  };
  // In the dark the night is the theme's darkest ground; on paper it is a deep tint of it.
  const night = mix(cool, magenta, 0.86);
  const ground = dark
    ? rgb(palette.darker_background)
    : rgb(
        mix(
          night,
          palette.darker_background,
          Math.min(0.5, 0.85 * quietLight(palette, [[night, 1]])),
        ),
      );
  // The brightest things go to the colour of the Sun.
  const top = rgb(mix(pale, yellow, dark ? 0.64 : 0.96));
  const quiet = quietLight(palette, [[pale, MOST]]);
  const calm = Math.min(1, small ? quiet * 1.3 : 0.69 + 0.4 * quiet);
  // On paper the sky is a wash, thin enough in places for the sheet to show.
  const sheet = rgb(mix(palette.background, mix(magenta, pale, 0.2), 0.82));
  // Wide lit ground is as bright as words over it allow.
  const wide = dark ? 0.75 + 0.95 * quiet : 1.5;
  /** So much light of each colour, cut into levels with `dither` (0 to 1), as ink, over a
   * ground of which `bare` is the sheet. */
  const ink = (r: number, g: number, b: number, dither: number, bare = 0): number => {
    const most = Math.max(r, g, b, 1e-4);
    const step = Math.floor((EXPOSED[Math.min(STEPS, most * FINE) | 0] as number) + dither);
    const level = step / LEVELS;
    const white = WHITES[step] as number;
    const channel = (value: number, c: number) =>
      lerp(
        lerp(ground[c] as number, sheet[c] as number, bare),
        lerp(PURER[((Math.max(0, value) / most) * STEPS) | 0] as number, top[c] as number, white),
        level * calm,
      );
    return pack([channel(r, 0), channel(g, 1), channel(b, 2)]);
  };
  return { lights, ink, dark, dust, ground: pack(ground), wide };
}
export type Inks = ReturnType<typeof inksOf>;
