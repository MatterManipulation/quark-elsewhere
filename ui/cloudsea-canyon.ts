import { pixelArt } from "@matter/ui";
import {
  type Bank,
  bankOf,
  FRAYS,
  type Heap,
  hideBehind,
  type Isle,
  type Sea,
  type Tower,
  type Wave,
  winding,
} from "./cloudsea-clouds.ts";

const { seeded } = pixelArt;

/** What stands in one bank of cloud. */
interface Stand {
  seas?: readonly Sea[];
  towers?: readonly Tower[];
  waves?: readonly Wave[];
  heaps?: readonly Heap[];
  isles?: readonly Isle[];
  /** Over how many pixels its edges fray, where it hangs in the gulf. */
  melt?: number;
  /** And over how many against the sky, where the wind tears it. */
  spray?: number;
}

/** The great tower's swells, from its crown down to where it stands in the rose deck. */
const TOWER = [
  [20, 130, 17],
  [8, 121, 18],
  [32, 116, 18],
  [0, 104, 23],
  [38, 97, 22],
  [18, 100, 26],
  [14, 74, 36],
  [44, 60, 27],
  [-44, 66, 23],
  [-62, 44, 20],
  [-30, 42, 30],
  [-66, 14, 24],
  [76, 28, 19],
  [62, 6, 28],
  [90, -4, 17],
  [8, 24, 46],
  [-30, -4, 42],
  [40, -12, 42],
  [0, -44, 44],
  [-58, -40, 34],
  [60, -46, 36],
  [94, -44, 20],
  [-92, -44, 22],
  [-70, -66, 15],
  [-36, -72, 17],
  [-6, -70, 13],
  [28, -74, 18],
  [66, -72, 14],
  [92, -66, 12],
] as const;

/** How many kilometres down the last deck lies. */
export const LAST = 210;

/** Small clouds strewn down the gulf, `many` of them from `top` to `foot` kilometres
 * under the eye, where a look down as steep as `steep` (the drop over the distance)
 * finds them: with distance they shrink, and with depth they take the glow's colour. */
const strew = (
  many: number,
  [top, foot]: readonly [number, number],
  [least, most]: readonly [number, number],
  seed: number,
): Isle[] => {
  const next = seeded(seed);
  return Array.from({ length: many }, (_, n) => {
    const under = top + (foot - top) * next();
    const steep = least + (most - least) * ((n + next()) / many);
    // Under where the last deck lies open.
    const right = (winding(LAST / steep) + (next() - 0.5) * 170) * (under / LAST);
    return {
      right,
      under,
      away: under / steep,
      wide: under * (0.08 + 0.2 * next() ** 2),
      seed: seed + n,
    };
  });
};
/** From under the balloon to the foot of a wide stage, and of an upright one. */
const WIDE_LOOK = [0.3, 0.66] as const;
const UPRIGHT_LOOK = [0.68, 1.3] as const;

/** The banks, from the farthest. */
const BANKS: readonly Stand[] = [
  { isles: strew(42, [300, 660], WIDE_LOOK, 5), melt: 1 },
  {
    seas: [{ level: LAST, kind: 3, left: 92, right: 108, lump: 0.08, flat: 0.5, seed: 4 }],
    melt: 13,
  },
  {
    seas: [{ level: 130, kind: 3, left: 84, right: 96, lump: 0.11, flat: 0.34, seed: 3 }],
    melt: 8,
  },
  {
    // Nearer, its left side belongs to the great tower's bank.
    seas: [
      { level: 66, kind: 2, left: 66, right: 88, lump: 0.1, flat: 0.3, seed: 2, to: 270 },
      { level: 66, kind: 2, left: 1e9, right: 88, lump: 0.1, flat: 0.3, seed: 2, from: 270 },
    ],
    towers: [
      { x: 0.43, away: 900, up: 0.045, down: 0.07, wide: 0.14, seed: 15 },
      { x: 0.54, away: 760, up: 0.075, down: 0.07, wide: 0.16, seed: 13 },
      { x: 0.04, away: 900, up: 0.02, down: 0.07, wide: 0.3, seed: 18 },
      { x: 0.17, away: 1000, up: 0.045, down: 0.07, wide: 0.16, seed: 28 },
      { x: 0.7, away: 1100, up: 0.03, down: 0.05, wide: 0.2, seed: 29 },
      { x: 0.95, away: 1000, up: 0.03, down: 0.07, wide: 0.24, seed: 19 },
    ],
    isles: strew(5, [150, 230], WIDE_LOOK, 12),
    melt: 2.5,
  },
  {
    seas: [
      {
        level: 24,
        kind: 1,
        left: 1e9,
        right: 66,
        lump: 0.24,
        flat: 0.45,
        seed: 6,
        from: 540,
        to: 84,
      },
    ],
    spray: 2,
    waves: [
      { x: 0.605, y: 0.562, away: 620, high: 0.075, seed: 6 },
      { x: 0.665, y: 0.576, away: 500, high: 0.107, seed: 5 },
      { x: 0.75, y: 0.6, away: 400, high: 0.165, seed: 4 },
      { x: 0.89, y: 0.67, away: 260, high: 0.3, seed: 1 },
    ],
  },
  {
    seas: [{ level: 66, kind: 2, left: 66, right: 1e9, lump: 0.1, flat: 0.3, seed: 2, from: 270 }],
    heaps: [{ x: 0.3, away: 230, seed: 8, swells: TOWER }],
  },
  {
    towers: [{ x: 0.0, away: 110, up: -0.32, down: 0.6, wide: 0.4, seed: 9 }],
  },
];

/** The same canyon for an upright stage, which has room for one tower and two waves. */
const UPRIGHT: readonly Stand[] = [
  { isles: strew(42, [300, 660], UPRIGHT_LOOK, 5), melt: 1 },
  {
    seas: [{ level: LAST, kind: 3, left: 72, right: 66, lump: 0.08, flat: 0.5, seed: 4 }],
    melt: 13,
  },
  {
    seas: [{ level: 130, kind: 3, left: 60, right: 54, lump: 0.11, flat: 0.34, seed: 3 }],
    melt: 8,
  },
  {
    seas: [{ level: 66, kind: 2, left: 40, right: 34, lump: 0.1, flat: 0.3, seed: 2 }],
    towers: [
      { x: 0.55, away: 900, up: 0.06, down: 0.07, wide: 0.15, seed: 15 },
      { x: 0.02, away: 900, up: 0.03, down: 0.07, wide: 0.2, seed: 18 },
      { x: 0.98, away: 1000, up: 0.05, down: 0.07, wide: 0.24, seed: 19 },
    ],
    isles: strew(5, [150, 230], UPRIGHT_LOOK, 12),
    melt: 2.5,
  },
  {
    seas: [
      {
        level: 24,
        kind: 1,
        left: 1e9,
        right: 44,
        lump: 0.24,
        flat: 0.45,
        seed: 6,
        from: 540,
        to: 84,
      },
    ],
    spray: 2,
    waves: [
      { x: 0.6, y: 0.562, away: 500, high: 0.1, seed: 5 },
      { x: 0.84, y: 0.605, away: 280, high: 0.25, seed: 1 },
    ],
  },
  {
    seas: [{ level: 66, kind: 2, left: 40, right: 1e9, lump: 0.1, flat: 0.3, seed: 2, from: 270 }],
    heaps: [{ x: 0.26, away: 230, seed: 8, swells: TOWER }],
  },
  { towers: [{ x: 0.0, away: 110, up: -0.62, down: 0.8, wide: 0.4, seed: 9 }] },
];

/** How far each bank slides as we drift, in pixels of a 360-high stage. */
export const SWAY = [1, 2, 4, 3, 8, 11, 16] as const;
const SHELF = SWAY[6];

/** Grows every bank for a stage whose horizon is at `horizon`, each wider than it by
 * `margin` on either side: the nearest first, so that none grows what those always hide.
 * What they all hide, of a bank's size too, needs nothing behind it. */
export const raiseCanyon = (
  width: number,
  height: number,
  small: boolean,
  { margin, unit, horizon }: { margin: number; unit: number; horizon: number },
): { banks: Bank[]; hidden: Uint8Array } => {
  const hidden = new Uint8Array((width + margin * 2) * height);
  const banks = (small ? UPRIGHT : BANKS)
    .map((stand, index) => ({ ...stand, sway: SWAY[index] as number }))
    .reverse()
    .map(
      ({ seas = [], towers = [], waves = [], heaps = [], isles = [], melt = 0, spray, sway }) => {
        const reach = Math.ceil(Math.max(14, melt * FRAYS) * unit) + 1;
        const grow = bankOf(width, height, margin, unit, hidden, reach);
        for (const sea of seas) grow.sea(horizon, sea);
        for (const wave of waves) grow.wave(wave);
        for (const heap of heaps) grow.heap(heap, horizon);
        for (const tower of towers) grow.tower(tower, horizon);
        for (const isle of isles) grow.isle(horizon, isle);
        const bank = grow.settle(horizon, melt, spray);
        // The shelf at our feet is lit through the deck it stands in, which has to be there.
        if (sway < SHELF) hideBehind(bank, Math.ceil(sway * unit) + 1, hidden);
        return bank;
      },
    )
    .reverse();
  return { banks, hidden };
};
