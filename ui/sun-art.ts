import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import type { Scene } from "./SceneStage.tsx";
import { hangerOf, type Piece } from "./sun-cool.ts";
import { storyAt, turnOf } from "./sun-cycle.ts";
import { inksOf } from "./sun-inks.ts";
import { edgeIn } from "./sun-jets.ts";
import { livelyOf } from "./sun-lively.ts";
import { lightRopes, lotsOf } from "./sun-loops.ts";
import type { Making } from "./sun-making.ts";
import { placeOf } from "./sun-place.ts";
import { between, KINDS } from "./sun-plates.ts";
import { puffsOf } from "./sun-puffs.ts";
import { swayOf } from "./sun-sway.ts";

/** The light of the next picture is gathered over this many ticks, 4 seconds, while the
 * last one is painted. */
const ROUND = 32;
/** Which parts of a round gather what. */
const STEPS = {
  rows: { start: 0, parts: 8 },
  puffs: { start: 8, parts: 2 },
  ropes: { start: 10, parts: 11 },
  sheets: { start: 21, parts: 11 },
} as const;
/** The clock has jumped when the story's hour, or the tick, is this far from the last
 * picture's. The clock tells whole minutes, and the story goes up to half as fast again. */
const LEAP = { hours: 0.05, ticks: ROUND * 2 } as const;
/** How many hours lie between two of the day's, the short way round the clock. */
const apart = (a: number, b: number) => Math.abs(((a - b + 36) % 24) - 12);
/** So many pixels of a row of the corona sway as one. */
const SWAYS_AS_ONE = 4;
/** How wide a tile of the dither is, in pixels. */
const TILE = 8;
/** Gas that moves fast enough to see is painted this often, in ticks. */
const LIVELY = 2;
/** How many milliseconds at a time go into making it before it is first seen, half a frame,
 * and then, a tick, into the rest of the day. */
const MAKES = { first: 8, later: 6 } as const;
/** How many ticks the Sun's face takes to seethe once through, a prominence to sway, and
 * the wind in the corona to come round. */
const [SEETHES, SWAYS, WINDS] = [760, 1100, 800] as const;

/** What the light being gathered is for: a moment, and what was made by then. */
interface Aim {
  tick: number;
  hour: number;
  /** The ropes that shine then, those of each part of a round. */
  lots: ReturnType<typeof lotsOf>;
  pieces: Piece[];
}

/** The Sun from close by, in the light of its hot gas. One day is one solar cycle, eleven
 * years: quiet at midnight, busiest around noon, and at five its great arch lets go. All that
 * shines is worked out as light of four temperatures (`KINDS`) and only then turned into a
 * theme's inks. */
export function createSun(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Scene {
  const place = placeOf(width, height, small);
  const { view, face, plates, ropes, sheets, seethe, work } = place;
  const ink = inksOf(palette, small);
  const edge = edgeIn(view);
  const liven = livelyOf(place, edge);
  const puffs = puffsOf(place, edge);
  const sway = swayOf(view, SWAYS_AS_ONE);
  const { there, hang } = hangerOf(view, sheets, face);
  const size = width * height;
  const data = new Uint8ClampedArray(size * 4);
  const words = new Uint32Array(data.buffer);
  /** The picture without what moves on it, the light it shows, and the light of the next. */
  const base = new Uint32Array(size);
  let shown = new Float32Array(size * KINDS);
  let coming = new Float32Array(size * KINDS);
  /** The places in a tile of pixels, in the order of the dither: painted so, one picture
   * melts into the next and nothing sweeps. */
  const order = Array.from({ length: TILE * TILE }, (_, k): [x: number, y: number] => [
    k % TILE,
    Math.floor(k / TILE),
  ]).sort((a, b) => pixelArt.threshold(...a) - pixelArt.threshold(...b));

  const gatherRows = (top: number, end: number, hour: number, tick: number) => {
    const [before, after, by] = between(hour);
    const [a, b] = [plates[before], plates[after]] as [Float32Array, Float32Array];
    const turn = turnOf(tick, SEETHES, 0) * Math.PI * 2;
    const wind = turnOf(tick, WINDS, 0) * Math.PI * 2;
    const [one, other] = [Math.cos(turn), Math.sin(turn)];
    for (let y = top; y < end; y++) {
      let shift = 0;
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const much = 1 + one * (seethe[i * 2] as number) + other * (seethe[i * 2 + 1] as number);
        // The corona's streamers sway, a few pixels at a time as one; the face stays.
        if (x % SWAYS_AS_ONE === 0) shift = sway(x, y, wind);
        const still = shift === 0 || face[i] === 1 || face[i + shift] === 1;
        const [at, from] = [i * KINDS, (still ? i : i + shift) * KINDS];
        const [first, second] = [much * (1 - by), much * by];
        for (let kind = 0; kind < KINDS; kind++)
          coming[at + kind] =
            (a[from + kind] as number) * first + (b[from + kind] as number) * second;
      }
    }
  };
  const paint = (from: number, to: number) => {
    for (const [left, top] of order.slice(from, to))
      for (let y = top; y < height; y += TILE)
        for (let x = left; x < width; x += TILE) {
          const i = y * width + x;
          base[i] = ink(shown, i * KINDS, x, y);
        }
  };
  const share = (whole: number, part: number, parts: number) =>
    Math.floor((whole * Math.min(parts, Math.max(0, part))) / parts);
  /** Gathers the light for an hour and a tick, `from` one part of a round `to` another: the
   * Sun without its loops, what its streamers carry, then its loops, then what hangs before both. */
  const gather = (from: number, to: number, { hour, tick, lots, pieces }: Aim) => {
    const of = (whole: number, { start, parts }: { start: number; parts: number }) =>
      [from, to].map((part) => share(whole, part - start, parts)) as [number, number];
    gatherRows(...of(height, STEPS.rows), hour, tick);
    puffs.carry(...of(puffs.many, STEPS.puffs), tick, coming);
    for (const lot of lots.slice(...of(lots.length, STEPS.ropes)))
      lightRopes(lot, tick, face, coming);
    for (const piece of pieces.slice(...of(pieces.length, STEPS.sheets)))
      hang(piece, hour, turnOf(tick, SWAYS, 0), coming);
  };
  const show = () => {
    [shown, coming] = [coming, shown];
  };

  const aimAt = (tick: number, hour: number): Aim => {
    work.finish(hour);
    return { tick, hour, lots: lotsOf(ropes, hour, STEPS.ropes.parts), pieces: there(hour) };
  };
  /** What the round is for, how many of its parts are done, and whether what is seen holds
   * still. */
  let aim: Aim | undefined;
  let done = 0;
  let held = false;
  /** Whether the part of a round that belongs to the next tick is done already. */
  let ahead = false;
  const isNear = (tick: number, hour: number) =>
    aim !== undefined &&
    apart(hour, aim.hour) < LEAP.hours &&
    Math.abs(tick - aim.tick) <= LEAP.ticks;
  const reveal = (tick: number, hour: number) => {
    words.set(base);
    liven(tick, hour, turnOf(tick, SWAYS, 0), shown, words, ink);
  };

  /** Does one part of a round: paints some of the last light, and gathers some of the next. */
  const advance = (tick: number, hour: number) => {
    paint(share(order.length, done, ROUND), share(order.length, done + 1, ROUND));
    gather(done, done + 1, aim as Aim);
    done++;
    if (done < ROUND) return;
    show();
    [aim, done] = [aimAt(tick, hour), 0];
  };

  /** The first picture, a part at a time. */
  function* begin(tick: number, hour: number): Making<void> {
    const now = aimAt(tick, hour);
    for (let part = 0; part < ROUND; part++) {
      gather(part, part + 1, now);
      yield;
    }
    show();
    for (let part = 0; part < ROUND; part++) {
      paint(share(order.length, part, ROUND), share(order.length, part + 1, ROUND));
      yield;
    }
    reveal(tick, hour);
    aim = now;
  }
  let starting: Making<void> | undefined;
  return {
    pixels: { width, height, data },
    prepare(tick) {
      if (aim) return false;
      const hour = storyAt(hourAt(tick));
      const until = performance.now() + MAKES.first;
      if (!starting && work.lacks(hour)) {
        work.work(hour, MAKES.first);
        return true;
      }
      starting ??= begin(tick, hour);
      while (performance.now() < until) if (starting.next().done) return false;
      return true;
    },
    draw(tick, still = false) {
      const hour = storyAt(hourAt(tick));
      if (still) {
        // With motion reduced only the hour counts: the gas holds as it is at tick 0.
        if (held && aim && apart(hour, aim.hour) < LEAP.hours) return false;
      } else work.work(hour, MAKES.later);
      if (still || held || !isNear(tick, hour)) {
        const now = still ? 0 : tick;
        gather(0, ROUND, aimAt(now, hour));
        show();
        paint(0, order.length);
        [aim, done, held, ahead] = [aimAt(tick, hour), 0, still, false];
        reveal(now, hour);
        return true;
      }
      const shows = tick % LIVELY === 0;
      if (ahead) ahead = false;
      else advance(tick, hour);
      if (!shows) {
        // A tick that shows nothing takes on the next one's part, so none has all to do.
        advance(tick, hour);
        ahead = true;
        return false;
      }
      reveal(tick, hour);
      return true;
    },
  };
}
