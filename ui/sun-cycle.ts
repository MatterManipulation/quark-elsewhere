import { pixelArt } from "@matter/ui";
import { smooth } from "./noise.ts";
import type { Point, Pole } from "./sun-field.ts";
import { onSun, type View } from "./sun-view.ts";

/** The day's story against the clock: at which hour of the clock which hour of the story is
 * told. All else here counts in the story's hours. It is told so that the great arch lets go
 * at five, when most people are there to see it, after an afternoon of growing; then the
 * evening, with its arcade, takes its time. */
const TOLD: readonly (readonly [clock: number, story: number])[] = [
  [0, 0],
  [8, 8.2],
  [12.5, 13.8],
  [14.5, 16.6],
  [16.4, 18.8],
  [17, 19.45],
  [17.7, 20.15],
  [20, 21.9],
];
const DAY = 24;

/** The story's hour at an hour of the clock. It always goes forward and never changes its
 * pace at once, over midnight too: a monotone cubic (Fritsch–Carlson) round the day. */
export function storyAt(clock: number): number {
  const many = TOLD.length;
  const told = (n: number): [clock: number, story: number] => {
    const [at, story] = TOLD[(n + many) % many] as (typeof TOLD)[number];
    const days = Math.floor(n / many) * DAY;
    return [at + days, story + days];
  };
  const pace = (n: number) => {
    const [[a, from], [b, to]] = [told(n), told(n + 1)];
    return (to - from) / (b - a);
  };
  /** The pace at a place told of, between those before and after it. */
  const paceAt = (n: number) => 2 / (1 / pace(n - 1) + 1 / pace(n));
  const hour = ((clock % DAY) + DAY) % DAY;
  const n = TOLD.findLastIndex(([at]) => at <= hour);
  const [[start, from], [end, to]] = [told(n), told(n + 1)];
  const long = end - start;
  const t = (hour - start) / long;
  const story =
    from +
    (to - from) * t * t * (3 - 2 * t) +
    long * t * (1 - t) * (paceAt(n) * (1 - t) - paceAt(n + 1) * t);
  return story % DAY;
}

/** One day is one solar cycle, eleven years: quiet at midnight, busiest at this hour. */
const BUSIEST = 14.5;

/** How busy the Sun is at an hour, 0 to 1. It climbs faster than it falls, as cycles do. */
export const activity = (hour: number) =>
  smooth(3, BUSIEST, hour) * (1 - smooth(BUSIEST + 0.5, 23.6, hour));

/** How strong the field at the poles is: least when the Sun is busiest, when it turns over. */
export const polar = (hour: number) => 1 - smooth(4, 12.5, hour) * (1 - smooth(16, 23, hour));

/** How far through a turn of `period` ticks it is, 0 to 1. */
export const turnOf = (tick: number, period: number, offset: number) =>
  ((((tick % period) + period) % period) / period + offset) % 1;

/** Which of its turns of `period` ticks it is in, and how far through that, 0 to 1: with
 * the first, every turn can be unlike the one before. */
export function roundOf(tick: number, period: number, offset: number): [n: number, t: number] {
  const all = tick / period + offset;
  const n = Math.floor(all);
  return [n, all - n];
}

/** A place where field breaks through the surface in a pair of poles. */
export interface Region {
  /** When it is at its height, and how long it takes to come up and to fade, in hours. */
  at: number;
  rise: number;
  fall: number;
  longitude: number;
  latitude: number;
  /** How far apart its poles stand, in degrees. */
  size: number;
  /** How its poles lie: two knots of spots, or two ribbons side by side. */
  shape: "pair" | "arcade";
  /** The turn of its pair from east and west, in degrees, beside the lean all have. */
  turn: number;
  flux: number;
  /** How far round the Sun's edge it comes toward us from its height to its end, in degrees. */
  moves: number;
  /** One of the day's two great arcades, with many more loops than others. */
  grand: boolean;
}

const region = (
  at: number,
  longitude: number,
  latitude: number,
  size: number,
  more: Partial<Region> = {},
): Region => ({
  at,
  rise: 2.6,
  fall: 3.4,
  longitude,
  latitude,
  size,
  shape: "pair",
  turn: 0,
  flux: 1,
  moves: 0,
  grand: false,
  ...more,
});

/** The day's regions. They begin at middle latitudes and come up ever nearer the equator
 * (Spörer's law), a last few of the old cycle's near it while the new one starts. */
export const REGIONS: readonly Region[] = [
  region(1.2, 88, 7, 6, { flux: 0.35, rise: 5, fall: 3 }),
  region(5.6, 60, 35, 6, { flux: 0.5 }),
  region(7.2, 88, 34, 10, { flux: 0.8, turn: 70 }),
  region(8.4, 26, 30, 7, { flux: 0.6 }),
  region(9.6, 58, 27, 12, { flux: 1 }),
  region(10.6, 87, 26, 16, { flux: 1.3, shape: "arcade", turn: 62 }),
  region(11.6, 8, 31, 10, { flux: 0.8 }),
  region(12.6, 92, 41, 17, { flux: 1.2, turn: 110 }),
  region(13.2, 36, 23, 13, { flux: 1.2, turn: 8 }),
  region(13.6, 79, 17, 25, {
    rise: 3.6,
    fall: 3.4,
    flux: 2.2,
    shape: "arcade",
    turn: 72,
    grand: true,
  }),
  region(14.6, 62, 39, 8, { flux: 0.6 }),
  region(15.4, 63, 15, 12, { flux: 1.2, shape: "arcade", turn: -34 }),
  region(16.4, 90, 0, 14, { flux: 1, turn: 60 }),
  region(16.8, 22, 19, 12, { flux: 1 }),
  region(19.2, 50, 11, 11, { flux: 0.9, fall: 4 }),
  region(21, 82, 18, 23, { rise: 1.5, fall: 4, flux: 2.2, shape: "arcade", turn: 14, grand: true }),
  region(22, 66, 6, 7, { flux: 0.45, fall: 3 }),
  // The first bright one, which comes over the edge and wakes the morning.
  region(8.5, 86, 20, 15, {
    rise: 2.6,
    fall: 3.8,
    flux: 1.7,
    shape: "arcade",
    turn: 66,
    moves: 10,
  }),
];

/** Where in its life a region is at an hour: -1 new, 0 at its height, 1 gone. The day is a
 * circle. */
export function lifeAt({ at, rise, fall }: Region, hour: number): number {
  const since = ((hour - at + 36) % 24) - 12;
  return since / (since < 0 ? rise : fall);
}

/** A region where it has come to at one moment of its life. */
export const carried = (region: Region, life: number): Region => ({
  ...region,
  longitude: region.longitude - region.moves * life,
});

/** How strong a region is at an hour, 0 to 1. */
export const strength = (region: Region, hour: number) =>
  1 - smooth(0, 1, Math.abs(lifeAt(region, hour)));

/** The poles of a region at one stage of its life: `spread` its poles' distance and
 * `flux` its strength, each against its own at its height. The more, the finer. */
export function polesOf(
  view: View,
  { longitude, latitude, size, shape, turn, flux }: Region,
  spread: number,
  share: number,
  many: number,
  seed: number,
): Pole[] {
  const { hash } = pixelArt;
  // Joy's law: the leading pole is nearer the equator, more so farther from it.
  const lean = ((turn - 0.5 * latitude) * Math.PI) / 180;
  const poles: Pole[] = [];
  for (const side of [-1, 1])
    for (let k = 0; k < many; k++) {
      const [a, b, c] = [1, 2, 3].map((n) => hash(seed * 131 + k * 7 + n, side + 3)) as Point;
      const along =
        shape === "arcade" ? ((k + 0.3 + 0.4 * b) / many - 0.5) * 1.6 : (b - 0.5) * 0.55;
      const across =
        shape === "arcade"
          ? side * 0.24 + (a - 0.5) * 0.12
          : side * (0.5 - 0.42 * a * a) + (a - 0.5) * 0.1;
      const [u, v] = [across * size * spread, along * size * (0.5 + 0.5 * spread)];
      const [east, north] = [
        u * Math.cos(lean) - v * Math.sin(lean),
        u * Math.sin(lean) + v * Math.cos(lean),
      ];
      const wide = Math.cos((latitude * Math.PI) / 180);
      // The leading spot is the tighter and stronger.
      const own =
        shape === "arcade" ? 0.7 + 0.6 * c : (0.25 + c * c * 1.5) * (side > 0 && k === 0 ? 2.6 : 1);
      poles.push({
        at: onSun(
          view,
          longitude + east / wide,
          latitude + north,
          1 - (shape === "arcade" ? 0.04 : 0.012 + 0.02 * a * spread),
        ),
        flux: side * own * share * flux,
      });
    }
  // As much comes out as goes in.
  const total = (side: number) =>
    poles.reduce((sum, { flux: f }) => sum + (Math.sign(f) === side ? Math.abs(f) : 0), 0);
  const [out, into] = [total(1), total(-1)];
  const each = ((out + into) / 2) * (6 / many);
  return poles.map(({ at, flux: f }) => ({ at, flux: (f * each) / (f > 0 ? out : into) }));
}

/** The field of the whole Sun at an hour, without its regions: strong at the poles in
 * quiet years. */
export function wholeSun(view: View, hour: number): Pole[] {
  const poles: Pole[] = [];
  const strong = polar(hour);
  for (const side of [-1, 1])
    for (let k = 0; k < 9; k++)
      poles.push({
        at: onSun(view, k * 137.5, side * (90 - 11 * Math.sqrt(k)), 0.9),
        flux: side * (0.95 + 3 * strong),
      });
  return poles;
}
