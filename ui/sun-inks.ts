import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { hueOf, nearest } from "./fire-hues.ts";
import { quietLight } from "./quiet.ts";
import { COOL, HOT, MILD, WARM } from "./sun-plates.ts";

const { mix, rgb, threshold } = pixelArt;

/** How finely light is told apart. */
const LEVELS = 44;

/** How much of all there can be so much light gives: 1 - exp(-light), looked up, `FINE` places
 * to a unit of light, as this is asked for every pixel painted. */
const [FINE, ENDS] = [512, 9] as const;
const GIVES = Float32Array.from({ length: FINE * ENDS + 2 }, (_, k) => 1 - Math.exp(-k / FINE));
const givenBy = (light: number) => {
  const at = Math.min(ENDS, light) * FINE;
  const k = at | 0;
  const from = GIVES[k] as number;
  return from + ((GIVES[k + 1] as number) - from) * (at - k);
};

/** The hue, in degrees, a red burns at. */
const BURNS = 12;

type Stop = readonly [at: number, color: readonly number[]];

/** A ramp of `LEVELS` colours through `stops`, three numbers each. */
function rampOf(stops: readonly Stop[]): Float32Array {
  const ramp = new Float32Array((LEVELS + 1) * 3);
  for (let k = 0; k <= LEVELS; k++) {
    const at = k / LEVELS;
    const next = Math.max(
      1,
      stops.findIndex(([place]) => place >= at),
    );
    const [[from, a], [to, b]] = [stops[next - 1], stops[next]] as [Stop, Stop];
    const t = (at - from) / (to - from);
    for (let c = 0; c < 3; c++)
      ramp[k * 3 + c] = (a[c] as number) + ((b[c] as number) - (a[c] as number)) * t;
  }
  return ramp;
}

/** How light becomes ink. The Sun's own gas burns in the theme's fire, from ember through
 * red, orange and gold to cream; the hotter gas of its corona shines in the theme's cool
 * colours. The two meet through cream, so neither muddies the other. */
export function inksOf(palette: ThemePalette, small: boolean) {
  const dark = palette.mode === "dark";
  const { background, darker_background: ground } = palette;
  const pale = dark ? palette.bright_foreground : background;
  const red = nearest(palette, 8, 30);
  const reddest = red ?? palette.red;
  const golden = nearest(palette, 40, 20) ?? (red ? mix(red, pale, 0.55) : palette.yellow);
  /** A theme without a hue for fire has only light and dark to tell its parts apart by. */
  const grey = hueOf(golden)[1] < 40;
  const teal = nearest(palette, 192, 42) ?? palette.cyan;
  /** A colour as bright as light can be. */
  const lit = (color: string) => {
    const own = rgb(color);
    const most = dark ? Math.max(...own) : 255;
    return own.map((value) => (value * 255) / most);
  };
  /** The same light when it is dim: as a fire dies down, it reddens. A pale red has
   * further to go. */
  const deep = (color: string, much: number) => {
    const own = rgb(color);
    const most = Math.max(...own);
    const paleness = Math.min(...own) / most;
    const power = 1 + much * Math.min(2, 1 + 2 * paleness);
    return own.map((value) => most * (value / most) ** power);
  };
  const over = (color: readonly number[], share: number, on: string) =>
    rgb(on).map((value, c) => value + ((color[c] as number) - value) * share);
  /** A colour thinned on paper until it is as light as `least`, 0 to 1, and a grey one
   * lighter still: a dark one would leave the Sun a stone. */
  const onPaper = (color: readonly number[], least: number) => {
    const light = (own: readonly number[]) =>
      (0.3 * (own[0] as number) + 0.59 * (own[1] as number) + 0.11 * (own[2] as number)) / 255;
    const enough = least + (grey ? 0.06 : 0);
    let share = 0.92;
    while (share > 0.2 && light(over(color, share, background)) < enough) share -= 0.02;
    return over(color, share, background);
  };
  const laid = (color: string, share: number, on = ground) => rgb(mix(color, on, share));
  // A pink red is warmed with gold until it burns.
  const burns = (color: string) => ((hueOf(color)[0] + 60) % 360) - 60 >= BURNS;
  let ember = reddest;
  for (let share = 1; red && share > 0.4 && !burns(ember); share -= 0.05)
    ember = mix(red, golden, share);
  const cream = lit(mix(golden, pale, dark ? 0.42 : 0.12));
  const fire = rampOf(
    dark
      ? [
          [0, over(deep(ember, 0.8), 0.1, ground)],
          [0.2, over(deep(ember, 0.75), 0.4, ground)],
          [0.36, over(deep(mix(ember, golden, 0.78), 0.7), 0.74, ground)],
          [0.5, deep(mix(ember, golden, 0.42), 0.35)],
          [0.64, deep(mix(ember, golden, 0.08), 0.3)],
          [0.78, lit(golden)],
          [0.92, cream],
          [1, cream],
        ]
      : [
          [0, onPaper(deep(mix(ember, golden, 0.72), 0.3), 0.52)],
          [0.14, onPaper(deep(mix(ember, golden, 0.52), 0.25), 0.63)],
          [0.3, onPaper(deep(mix(ember, golden, 0.32), 0.2), 0.68)],
          [0.5, onPaper(deep(mix(ember, golden, 0.12), 0.1), 0.74)],
          [0.72, onPaper(rgb(golden), 0.81)],
          [1, cream],
        ],
  );
  const cold = rampOf(
    dark
      ? [
          [0, laid(teal, 0.05)],
          [0.45, laid(teal, 0.55)],
          [0.8, laid(teal, 1)],
          [1, lit(mix(teal, pale, 0.45))],
        ]
      : [
          [0, laid(teal, 0.34)],
          [0.5, laid(teal, 0.22, background)],
          [1, cream],
        ],
  );
  const base = rgb(ground);
  const brightest = `#${cream.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
  const quiet = quietLight(palette, [[brightest, 0.95]]);
  const gives = grey ? 0.92 : 0.72;
  const [cream0, cream1, cream2] = cream as [number, number, number];
  const [base0, base1, base2] = base as unknown as [number, number, number];
  return (kinds: Float32Array, at: number, x: number, y: number): number => {
    const warm = kinds[at + WARM] as number;
    const fuel = (kinds[at + COOL] as number) + warm;
    const burning = givenBy(1.5 * fuel);
    // Cool gas stays red however thick it is; warmer gas goes on to gold and cream.
    const tone = 0.5 * (burning + (Math.sqrt(burning) * warm) / (fuel + 1e-5));
    const shining = givenBy(1.4 * ((kinds[at + MILD] as number) + (kinds[at + HOT] as number)));
    const dither = threshold(x, y);
    const a = Math.min(LEVELS, (tone * LEVELS + dither) | 0) * 3;
    const b = Math.min(LEVELS, (shining * LEVELS + dither) | 0) * 3;
    // A little fire outshines more of the corona, so loops stay gold before it.
    const f2 = burning * burning + 1e-6;
    const own = f2 / (f2 + 0.5 * shining * shining);
    const meets = 2.4 * own * (1 - own) * Math.min(burning, shining);
    const most = Math.max(tone, shining);
    // Where a window's words would drown, the brightest light gives way, and little else.
    const calm = small
      ? 1 - 0.84 * (1 - quiet)
      : 1 - (1 - quiet) * (0.08 + gives * most * most * most);
    // Written out, not looped over: this is where most of a tick's time goes.
    const other = 1 - own;
    let red = (fire[a] as number) * own + (cold[b] as number) * other;
    let green = (fire[a + 1] as number) * own + (cold[b + 1] as number) * other;
    let blue = (fire[a + 2] as number) * own + (cold[b + 2] as number) * other;
    red += (cream0 - red) * meets;
    green += (cream1 - green) * meets;
    blue += (cream2 - blue) * meets;
    return (
      (255 << 24) |
      ((base2 + (blue - base2) * calm + 0.5) << 16) |
      ((base1 + (green - base1) * calm + 0.5) << 8) |
      (base0 + (red - base0) * calm + 0.5)
    );
  };
}
