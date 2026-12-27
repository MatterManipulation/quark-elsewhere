import { pixelArt } from "@matter/ui";
import { smooth } from "./noise.ts";
import { lifeAt, roundOf } from "./sun-cycle.ts";
import type { Kindle } from "./sun-kindle.ts";
import { HIDDEN, type Rope, shines, type Way, waysOf } from "./sun-loops.ts";
import type { Over } from "./sun-over.ts";
import { ORDINARY, type View } from "./sun-view.ts";

const { hash } = pixelArt;

/** Plasma that runs along a loop, up one leg and down the other: how many pixels of an
 * ordinary stage it goes a tick, how long its tail is, how many ticks a loop rests between
 * two, from and to, and how often one comes at all: seldom to one of a great arcade's many. */
const RUNS = {
  speed: [0.5, 1.25],
  tail: [36, 125],
  rests: [30, 420],
  often: 0.42,
  oftenGrand: 0.22,
} as const;
/** A run's light comes up over so many pixels before its head. */
const SOFT = 15;
/** No run is over in fewer ticks than this, however short its loop: it would blink. */
const BRIEFEST = 70;
/** By this many times the way over its loop, a run has faded. */
const FADED = 1.3;
/** No light fainter than this is laid. */
const LEAST = 0.02;
/** Runs brighter than this are wider. */
const STRONG = 0.3;
/** Coronal rain: how many drops fall down a loop, and how many ticks a fall takes. */
const RAIN = { drops: 3, falls: [190, 460] } as const;

const within = ([least, most]: readonly [number, number], by: number) =>
  least + (most - least) * by;

/** A rope and the pace of what runs along it, in ticks: how long a run takes, how long it
 * rests at most, how long a turn of both is, and where in its turns it is at tick 0. */
interface Course {
  way: Way;
  takes: number;
  rests: number;
  every: number;
  starts: number;
}

/** The gas that moves along the loops. */
export function runsOf({ radius }: View, ropes: readonly Rope[], kindle: Kindle) {
  const scale = radius / ORDINARY;
  const courses = waysOf(ropes, (way): Course => {
    const { seed, path } = way;
    const speed = within(RUNS.speed, hash(seed, 11)) * scale;
    const takes = Math.max(BRIEFEST, path.length / 2 / speed);
    const rests = within(RUNS.rests, hash(seed, 12) ** 2);
    // A turn holds all of a run, to the last of its light, wherever in its rest it starts.
    return { way, takes, rests, every: takes * FADED + rests, starts: hash(seed, 13) };
  });

  /** How much of what moves along a rope is seen, `now` in its region's life. */
  const nearOf = (life: number, now: number) => Math.min(1, 1.5 * shines(life, now));

  const run = (over: Over, course: Course, now: number, tick: number) => {
    const { way, takes, rests, every, starts } = course;
    const { seed, region, path, life } = way;
    const [n, turn] = roundOf(tick, every, starts);
    if (hash(seed, n) > (region.grand ? RUNS.oftenGrand : RUNS.often)) return;
    const t = (turn * every - rests * hash(seed + 1, n)) / takes;
    if (t <= 0 || t >= FADED) return;
    const near = nearOf(life, now);
    if (near < 0.03) return;
    const many = path.length / 2;
    // Most are faint and a few are strong. Some fade on their way.
    const bright = 0.12 + 0.54 * hash(seed + 2, n) ** 2.6;
    const goes = 0.6 + (FADED - 0.6) * hash(seed + 3, n);
    const lit = near * bright * smooth(0, 0.18, t) * (1 - smooth(goes - 0.4, goes, t));
    const back = hash(seed + 4, n) < 0.5;
    /** Where in its path the `k`th place of its way is. */
    const at = (k: number) => 2 * (back ? many - 1 - k : k);
    if (t < 0.4) {
      let foot = 0;
      while (foot < many * 0.4 && path[at(foot)] === HIDDEN) foot++;
      const [x, y] = [path[at(foot)] as number, path[at(foot) + 1] as number];
      // Its foot flares as gas is let into it.
      const much = near * bright * smooth(0, 0.1, t) * (1 - smooth(0.12, 0.4, t));
      if (x !== HIDDEN)
        kindle(over, Math.round(x), Math.round(y), 5 * scale, 2.4 * much, 0.4 * much);
    }
    if (lit < 1.5 * LEAST) return;
    // Thrown up, it slows toward the top and falls faster and faster.
    const head = (t + 0.07 * Math.sin(Math.PI * 2 * t)) * many;
    const soft = SOFT * scale;
    const tail = Math.min(many * 0.7, within(RUNS.tail, hash(seed + 5, n)) * scale);
    const wide = bright > STRONG ? 1.5 : 1;
    // As far as it is bright enough to see.
    const seen = 1 - Math.sqrt(LEAST / lit);
    const end = Math.min(many, head + soft * seen);
    for (let k = Math.max(0, Math.ceil(head - tail * seen)); k < end; k++) {
      const x = path[at(k)] as number;
      if (x === HIDDEN) continue;
      const off = k - head;
      const much = lit * (off > 0 ? (1 - off / soft) ** 2 : (1 + off / tail) ** 2);
      over.soft(x, path[at(k) + 1] as number, wide, 0, wide * much);
    }
  };

  const rain = (over: Over, { seed, path, life }: Way, now: number, tick: number) => {
    const near = nearOf(life, now);
    if (near < 0.03) return;
    const many = path.length / 2;
    for (let drop = 0; drop < RAIN.drops; drop++) {
      const own = seed * RAIN.drops + drop;
      const [n, turn] = roundOf(tick, within(RAIN.falls, hash(own, 21)), hash(own, 22));
      const bright = 0.08 + 0.75 * hash(own, n) ** 2;
      const much = near * bright * smooth(0, 0.25, turn) * smooth(1, 0.9, turn);
      // From near the top it gathers speed, down one side or the other.
      const way = hash(own + 1, n) < 0.5 ? -1 : 1;
      const place = (0.5 + way * (0.03 + 0.46 * turn ** 1.7)) * many;
      const half = (2 + 7 * turn) * scale;
      const end = Math.min(many, place + half);
      for (let k = Math.max(0, Math.ceil(place - half)); k < end; k++) {
        const x = path[k * 2] as number;
        const lit = much * (1 - Math.abs(k - place) / half);
        if (x !== HIDDEN && lit > LEAST)
          over.soft(x, path[k * 2 + 1] as number, 1, 0.7 * lit, 0.8 * lit);
      }
    }
  };

  return (over: Over, tick: number, hour: number) => {
    for (const [region, own] of courses()) {
      const now = lifeAt(region, hour);
      if (Math.abs(now) >= 1) continue;
      for (const course of own) {
        run(over, course, now, tick);
        if (course.way.wet) rain(over, course.way, now, tick);
      }
    }
  };
}
