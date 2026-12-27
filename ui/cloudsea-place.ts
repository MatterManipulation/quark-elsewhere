import { pixelArt } from "@matter/ui";
import { LAST, raiseCanyon } from "./cloudsea-canyon.ts";
import { type Bank, FOCAL, winding } from "./cloudsea-clouds.ts";
import { type Arch, type Lens, raiseArch } from "./cloudsea-light.ts";
import { type Screen, screenOf } from "./cloudsea-shade.ts";
import { layered, smooth, sweep } from "./noise.ts";

const { threshold } = pixelArt;
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** How many levels of air the gulf has, and how many kilometres down it glows by itself. */
export const LEVELS = 24;
export const BOTTOM = 300;
/** How many steps the air takes to hide what is far. */
export const HAZES = 14;
/** The veils that hang across the gulf's glow, one under another: a seed for each. */
const VEILS = [3, 17] as const;
/** How long the strip of high cloud is before it comes round, in pixels. */
export const LONG = 1024;
/** What an ember of 1 is in `Air.ember`. */
export const EMBER = 8192;

/** What lies between the eye and each pixel of a bank, whatever the light. */
export interface Air {
  /** How much of its colour the air takes, in `HAZES`. */
  haze: Uint8Array;
  /** Which level of the gulf's air that is, and how much of it there is over the sky's,
   * in `HAZES`. */
  level: Uint8Array;
  gulf: Uint8Array;
  /** How the gulf's own glow falls on it, in `EMBER`. */
  ember: Uint16Array;
}

/** Mist that streams through the canyon, before the bank it names. */
interface Mist {
  before: number;
  top: number;
  rows: number;
  /** Pixels go by at one in so many ticks. */
  pace: number;
  share: Uint8Array;
}

/** All there is at one size of stage, whatever the theme and the hour. */
export interface Place {
  unit: number;
  horizon: number;
  lens: Lens;
  /** The banks are wider than the stage by `margin` on either side, `wide` in all. */
  margin: number;
  wide: number;
  banks: readonly Bank[];
  airs: readonly Air[];
  /** What the banks hide between them of all behind, however they slide. */
  hidden: Uint8Array;
  screen: Screen;
  arch: Arch;
  /** How much of the sky the rings hide, for what is behind them. */
  ringed: Float32Array;
  /** Ice crystals high above, combed out by the wind: a strip `LONG` pixels round. */
  cirrus: Uint8Array;
  /** How strongly the deep glows. */
  well: Float32Array;
  mists: readonly Mist[];
}

/** Paints a strip that comes round after `LONG` pixels. Along it things are so drawn out
 * that only each `apart`th pixel is looked up; those between lie between. */
function strip(rows: number, apart: number, of: (along: number, y: number) => number) {
  const out = new Uint8Array(LONG * rows);
  const row = new Float32Array(LONG / apart + 1);
  for (let y = 0; y < rows; y++) {
    for (let n = 0; n < LONG / apart; n++) row[n] = of((n * apart) / LONG, y);
    row[LONG / apart] = row[0] as number;
    for (let x = 0; x < LONG; x++) {
      const from = Math.floor(x / apart);
      out[y * LONG + x] =
        255 * lerp(row[from] as number, row[from + 1] as number, (x % apart) / apart);
    }
  }
  return out;
}

function combCirrus(horizon: number, unit: number) {
  const cells = Math.max(4, Math.round(LONG / (150 * unit)));
  return strip(horizon, 4, (along, y) => {
    const u = along * cells;
    const v = y / (34 * unit);
    const patch = smooth(0.42, 0.66, layered(u, v * 0.7, cells, 2, 333));
    if (patch === 0) return 0;
    const bend = layered(u, v * 0.6, cells, 2, 321) - 0.5;
    const comb = layered(u + bend * 0.5, v * 3 + bend * 2.2, cells, 4, 327);
    const fades = smooth(1, 0.75, y / horizon) * smooth(0, 0.2, y / horizon);
    return smooth(0.46, 0.8, comb) * patch * fades * 0.62;
  });
}

function streamMists(height: number, horizon: number, unit: number): Mist[] {
  return [
    { before: 4, top: Math.round(horizon * 1.02), foot: 0.93, thick: 0.66, pace: 16, seed: 341 },
    { before: 6, top: Math.round(horizon * 1.2), foot: 1.1, thick: 0.6, pace: 8, seed: 347 },
  ].map(({ before, top, foot, thick, pace, seed }) => {
    const rows = Math.max(1, Math.min(height, Math.round(height * foot)) - top);
    const cells = Math.max(3, Math.round(LONG / (190 * unit)));
    const share = strip(rows, 2, (along, y) => {
      const u = along * cells;
      const v = (y / (30 * unit)) * (1.5 - 0.7 * (y / rows));
      const bank = smooth(0.44, 0.62, layered(u, v * 0.6, cells, 2, seed + 11));
      if (bank === 0) return 0;
      const bend = layered(u, v * 0.5, cells, 2, seed) - 0.5;
      const wisp = layered(u * 2, v * 2 + bend * 4, cells * 2, 4, seed + 5);
      return thick * smooth(0.42, 0.78, wisp) * bank * Math.sin((Math.PI * y) / rows) ** 0.7;
    });
    return { before, top, rows, pace, share };
  });
}

/** The bottom that is no bottom: it glows most where the gulf opens on it, through thin
 * veils one under another. */
function deepWell(width: number, height: number, horizon: number, unit: number) {
  const well = new Float32Array(width * height);
  const row = new Float32Array(Math.ceil(width / 2) + 1);
  for (let y = horizon + 1; y < height; y++) {
    const steep = (y - horizon) / (FOCAL * unit);
    const heart = width / 2 + (winding(LAST / steep) * FOCAL * unit * steep) / LAST;
    const below = smooth(0.3, 1.05, (y - horizon) / (height - horizon));
    // It is soft enough to look up every other pixel.
    for (let n = 0; n < row.length; n++) {
      const x = n * 2;
      const aside = (x - heart) / ((26 + 64 * below) * unit);
      const lit = Math.exp(-(Math.abs(aside) ** 1.3)) * (0.35 + 0.65 * below);
      let glow = 0.36 + 0.74 * lit;
      // Off to the sides the decks hide it, veils and all.
      const shows = clamp(lit * 12);
      for (const seed of shows > 0.05 ? VEILS : []) {
        const u = (x - width / 2) / (FOCAL * unit * steep);
        const v = 1 / steep;
        const bend = sweep(u * 4 + seed, v * 3, 2, 433) - 0.5;
        const veil = sweep(u * 7 + seed + bend * 2, v * 4.5 + bend, 4, 431);
        glow *= 1 - 0.22 * shows * smooth(0.42, 0.74, veil);
      }
      row[n] = clamp(glow);
    }
    for (let x = 0; x < width; x++)
      well[y * width + x] =
        x % 2 === 0
          ? (row[x / 2] as number)
          : ((row[(x - 1) / 2] as number) + (row[(x + 1) / 2] as number)) / 2;
  }
  return well;
}

/** The air before each pixel of a bank that ever shows. */
function airOver(
  { kind, solid, deep, nx, ny, top, width: wide, height, margin }: Bank,
  { horizon, unit, well }: Pick<Place, "horizon" | "unit" | "well">,
): Air {
  const width = wide - margin * 2;
  const [haze, level, gulf] = Array.from({ length: 3 }, () => new Uint8Array(kind.length)) as [
    Uint8Array,
    Uint8Array,
    Uint8Array,
  ];
  const ember = new Uint16Array(kind.length);
  const span = FOCAL * unit;
  for (let y = top; y < height; y++)
    for (let x = 0, i = y * wide; x < wide; x++, i++) {
      if (kind[i] === 0 || solid[i] === 0) continue;
      const away = Math.exp((deep[i] as number) / span);
      const down = (Math.max(0, y - horizon) / span) * away;
      // What hangs lowest still shows dark against the glow.
      const hides = Math.min(0.68, 1 - Math.exp(-away / 1000 - down / 240));
      haze[i] = Math.floor(hides * HAZES + threshold(x + 1, y + 2));
      const at = x - margin;
      if (y > horizon) {
        const glow = well[y * width + Math.max(0, Math.min(width - 1, at))] as number;
        level[i] = Math.min(
          LEVELS - 1,
          Math.floor(
            clamp(down / BOTTOM) * lerp(0.3, 1, glow) * (LEVELS - 1) + threshold(at + 2, y + 1),
          ),
        );
        const share = Math.exp(-away / 1500) * (1 - Math.exp(-down / 45));
        gulf[i] = Math.floor(share * HAZES + threshold(at + 2, y));
      }
      // It lights what leans out over it.
      const up = (ny[i] as number) / 127;
      const aside = (nx[i] as number) / 127;
      const across = (x - wide / 2) / (span / away) - winding(away);
      const leans = -0.75 * up - (clamp(across / 80 + 0.5) - 0.5) * 1.2 * aside;
      if (leans > -0.3)
        ember[i] =
          (0.3 + leans) *
          Math.exp(-Math.abs(across) / 130 - Math.max(0, BOTTOM - down) / 260) *
          2.4 *
          EMBER;
    }
  return { haze, level, gulf, ember };
}

function makePlace(width: number, height: number, small: boolean): Place {
  const unit = Math.min(height / 360, width / 330);
  const horizon = Math.round(height * 0.53);
  const lens = { middle: width / 2, horizon, across: width * 0.47, degree: height * 0.0148 };
  const margin = Math.ceil(17 * unit);
  const { banks, hidden } = raiseCanyon(width, height, small, { margin, unit, horizon });
  const well = deepWell(width, height, horizon, unit);
  const arch = raiseArch(lens, width);
  const ringed = new Float32Array(width * height);
  for (let n = 0; n < arch.pixels.length; n++)
    ringed[arch.pixels[n] as number] = arch.opacity[n] as number;
  return {
    unit,
    horizon,
    lens,
    margin,
    wide: width + margin * 2,
    banks,
    airs: banks.map((bank) => airOver(bank, { horizon, unit, well })),
    hidden,
    screen: screenOf(banks),
    arch,
    ringed,
    cirrus: combCirrus(horizon, unit),
    well,
    mists: streamMists(height, horizon, unit),
  };
}

/** The place last made, for as long as a scene holds it: a new theme finds it there, and
 * once another background hangs, nothing holds its megabytes. */
let last: { key: string; place: WeakRef<Place> } | undefined;

export function placeOf(width: number, height: number, small: boolean): Place {
  const key = JSON.stringify([width, height, small]);
  const kept = last?.key === key ? last.place.deref() : undefined;
  if (kept) return kept;
  const place = makePlace(width, height, small);
  last = { key, place: new WeakRef(place) };
  return place;
}
