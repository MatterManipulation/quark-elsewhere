import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { type Color, inkOf, stuffsOf } from "./hotspring-colors.ts";
import { POOL } from "./hotspring-land.ts";
import { type Day, dayAt } from "./hotspring-light.ts";
import { dye, makePainter } from "./hotspring-paint.ts";
import {
  cloudAt,
  milkyInSteps,
  moonAt,
  type Star,
  skyTurn,
  starsOf,
  TURNS_AT,
} from "./hotspring-sky.ts";
import { makeSteam, puffsInSteps } from "./hotspring-steam.ts";
import { GROUND, lookOut, POOLS, SKY, type View } from "./hotspring-view.ts";
import { smooth } from "./noise.ts";
import type { Scene } from "./SceneStage.tsx";
import { type Kept, keep, type Steps } from "./steps.ts";

const { hash, threshold } = pixelArt;
const RADIANS = Math.PI / 180;

/** The light moves on this often, in hours, and takes this many ticks to be laid. */
const STEP = 1 / 90;
const PARTS = 60;
const STEPS = Math.round(24 / STEP);
/** Ticks in a minute. */
const MINUTE = 480;
/** Steam's rows are painted in turn, one in this many a tick. */
const TURNS = 6;
/** How bright a glint is on a stream, as a share of the light there is. */
const GLINT = 0.16;
/** How long the scene is prepared for at a time, in milliseconds: half a frame. */
const SLICE = 8;

let kept: { key: string; view: Kept<View> } | undefined;
/** The view for a size, the same in every theme. */
function viewOf(width: number, height: number, small: boolean): Kept<View> {
  const key = `${width}×${height}×${small}`;
  if (kept?.key !== key) kept = { key, view: keep(() => lookOut(width, height, small)) };
  return kept.view;
}

/** Snow sparkles where a crystal happens to face us: where, and when in its turn. */
function crystalsOf({ width, height, kind, mat, far, snow }: View) {
  const crystals: { i: number; x: number; y: number; needs: number; beat: number }[] = [];
  for (let i = 0; i < width * height; i++) {
    if (kind[i] !== GROUND || (snow[i] as number) > 0.95 || hash(i, 23) > 0.022) continue;
    if ((mat[i] as number) > 0.05 || (far[i] as number) > 240) continue;
    const [x, y] = [i % width, Math.floor(i / width)];
    crystals.push({ i, x, y, needs: snow[i] as number, beat: 6.2832 * hash(i, 24) });
  }
  return crystals;
}

/** Light runs down the streams near us: where each glint is, and how far down its
 * stream, which is when it shines. */
function glintsOf({ width, height, eye, kind, mat, far }: View) {
  const glints: { i: number; x: number; y: number; beat: number }[] = [];
  for (let i = Math.round(eye.horizon * 1.6) * width; i < width * height; i++) {
    if (kind[i] !== GROUND || (mat[i] as number) < 0.7 || hash(i, 21) > 0.05) continue;
    const [x, y, z] = [i % width, Math.floor(i / width), far[i] as number];
    const out = Math.hypot(((x - eye.middle) / eye.length) * z - POOL.x, z - POOL.z);
    glints.push({ i, x, y, beat: out * 0.55 + 6 * hash(i, 22) });
  }
  return glints;
}

/** Hot spring: a great pool in a geyser basin, its water cooling as it runs toward us
 * and a different life colouring each warmth, through a day that carries the year. */
export function createHotSpring(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Scene {
  const words = new Uint32Array(width * height);
  const made = keep(() => compose(palette, words, width, height, small, hourAt));
  let work: Steps<void> | undefined;
  return {
    pixels: { width, height, data: new Uint8ClampedArray(words.buffer) },
    prepare(tick) {
      work ??= (function* () {
        yield* (yield* made.steps()).light(tick);
      })();
      const until = performance.now() + SLICE;
      while (performance.now() < until) if (work.next().done) return false;
      return true;
    },
    draw: (tick, still) => made.get().draw(tick, still),
  };
}

/** Makes all the scene paints with, and what paints it into `words`. */
function* compose(
  palette: ThemePalette,
  words: Uint32Array,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Steps<Pick<Scene, "draw"> & { light(tick: number): Steps<void> }> {
  const view = yield* viewOf(width, height, small).steps();
  yield* milkyInSteps();
  yield* puffsInSteps();
  const { eye, kind } = view;
  const stuffs = stuffsOf(palette);
  const ink = inkOf(palette, small);
  const steam = makeSteam(view, stuffs);
  yield;
  const painter = makePainter(view, stuffs, steam, yield* dye(view, stuffs));
  const { lit } = painter;
  const glints = glintsOf(view);
  yield;
  const crystals = crystalsOf(view);
  yield;
  let winter = 0;
  const row = new Float32Array(width * 3);

  const put = (x: number, y: number, from: Float32Array, at: number) => {
    const [r, g, b] = [from[at] as number, from[at + 1] as number, from[at + 2] as number];
    words[y * width + x] = ink(r, g, b, threshold(x, y));
  };

  /** Each row's stars, and how much of each is seen: in the pool, only a little. */
  const starry = new Map<number, { x: number; star: Star; seen: number }[]>();
  const placeStars = (day: Day) => {
    starry.clear();
    const night = painter.stars() * (1 - 0.35 * day.moonlight);
    if (night <= 0) return;
    const place = (x: number, y: number, on: number, star: Star, seen: number) => {
      if (x < 0 || y < 0 || x >= width || y >= height || kind[y * width + x] !== on) return;
      const own = starry.get(y) ?? [];
      own.push({ x, star, seen });
      starry.set(y, own);
    };
    const [c, s] = skyTurn(day.hour);
    for (const star of starsOf()) {
      const [right, up] = [
        star.x * c - star.y * s + TURNS_AT[0],
        star.x * s + star.y * c + TURNS_AT[1],
      ];
      if (up < 0 || (star.thick > 0 && painter.galaxy.at(right, up) < star.thick)) continue;
      const x = Math.floor(eye.middle + right * eye.length);
      const behind =
        day.moonlight > 0 &&
        moonAt(
          Math.atan(right) / RADIANS - day.moon.aside,
          Math.atan(up) / RADIANS - day.moon.up,
        ) >= 0;
      if (behind) continue;
      const cloud = cloudAt(day, right, up);
      const seen = night * star.bright * 1.5 * Math.max(0, 1 - 1.3 * cloud);
      place(
        x,
        Math.floor(eye.horizon - up * eye.length),
        SKY,
        star,
        seen * smooth(-0.05, 0.12, up),
      );
      place(x, Math.floor(eye.horizon + up * eye.length), POOLS, star, seen * 0.4);
    }
  };

  /** Lays a row's stars over its light, each twinkling a little. */
  const shineStars = (y: number, tick: number, first: number, last: number) => {
    for (const { x, star, seen } of starry.get(y) ?? []) {
      const beat = Math.sin((tick % 100003) * (0.12 + 0.2 * star.beat) + star.beat * 80);
      const [light, at, from] = [seen * (0.8 + 0.2 * beat), x * 3, (y * width + x) * 3];
      const color =
        star.warm < 0.25
          ? stuffs.light.gold
          : star.warm > 0.8
            ? stuffs.light.sky
            : stuffs.light.star;
      for (let k = 0; k < 3; k++)
        row[at + k] = (lit[from + k] as number) + (color[k] as number) * light;
      if (x < first || x >= last) put(x, y, row, at);
    }
  };

  /** Paints the part of a row that moves, or all of it once its light is new. */
  const showRow = (y: number, tick: number, fresh: boolean, geyser: boolean) => {
    const own = y * width * 3;
    const all = geyser && y < eye.horizon * 1.8;
    const first = all ? 0 : (steam.from[y] as number);
    const last = all ? width : (steam.to[y] as number);
    if (fresh)
      for (let x = 0; x < width; x++) if (x < first || x >= last) put(x, y, lit, own + x * 3);
    if (first < last) row.set(lit.subarray(own + first * 3, own + last * 3), first * 3);
    shineStars(y, tick, first, last);
    if (first >= last) return;
    steam.over(row, y, tick, geyser);
    for (let x = first; x < last; x++) put(x, y, row, x * 3);
  };

  const glisten = (tick: number) => {
    const glare = painter.glare();
    const spot = new Float32Array(3);
    for (const { i, x, y, beat } of glints) {
      // Under steam a glint would show through it.
      if (x >= (steam.from[y] as number) && x < (steam.to[y] as number)) continue;
      const swell = GLINT * Math.max(0, Math.sin((tick % 125664) * 0.1 - beat)) ** 6;
      for (let k = 0; k < 3; k++)
        spot[k] = (lit[i * 3 + k] as number) + (glare[k] as Color[number]) * swell;
      put(x, y, spot, 0);
    }
    if (winter <= 0) return;
    for (const { i, x, y, needs, beat } of crystals) {
      if (needs > winter || (x >= (steam.from[y] as number) && x < (steam.to[y] as number)))
        continue;
      // In shade there is little for it to throw back.
      const swell = 2.6 * Math.max(0, Math.sin((tick % 125664) * 0.05 + beat)) ** 8;
      for (let k = 0; k < 3; k++) spot[k] = (lit[i * 3 + k] as number) * (1 + swell);
      put(x, y, spot, 0);
    }
  };

  let step = Number.NaN;
  let done = height;
  let shown = false;
  const part = Math.ceil(height / PARTS);
  /** The clock tells minutes; the tick tells the seconds of one, so no step is skipped. */
  const stepAt = (tick: number) =>
    Math.floor(((hourAt(tick) + (tick % MINUTE) / MINUTE / 60) / STEP) % STEPS);
  /** Turns to the light of a step, which its rows then take on. */
  const turn = (to: number) => {
    step = to;
    const day = dayAt(step * STEP);
    painter.take(day);
    placeStars(day);
    winter = day.winter;
    done = 0;
  };
  return {
    /** Lights the whole scene for the first time, a row at a step. */
    *light(tick) {
      if (Number.isNaN(step)) turn(stepAt(tick));
      for (; done < height; done++) {
        painter.row(done);
        yield;
      }
    },
    draw(now, still = false) {
      const coming = stepAt(now);
      const late = (coming - step + STEPS) % STEPS;
      // Behind by a step or more, as when the computer wakes, the light catches up at once.
      const whole = still || Number.isNaN(step) || late > 1 || (late > 0 && done < height);
      if (coming !== step) turn(coming);
      // With motion reduced nothing else changes.
      if (still && shown && done === height) return false;
      const from = done;
      done = whole ? height : Math.min(height, done + part);
      for (let y = from; y < done; y++) painter.row(y);
      const tick = still ? 0 : now;
      const geyser = !still && steam.geyserShows(tick);
      for (let y = 0; y < height; y++) {
        const fresh = !shown || (y >= from && y < done);
        if (fresh || (!still && (y + now) % TURNS === 0)) showRow(y, tick, fresh, geyser);
      }
      shown = true;
      if (!still) glisten(tick);
      return true;
    },
  };
}
