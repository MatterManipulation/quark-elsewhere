import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { createEvents } from "./earthrise-events.ts";
import { AIR, createGlobe, createWeather, type Facing, facingOf } from "./earthrise-globe.ts";
import { createGround, groundOf } from "./earthrise-ground.ts";
import { createHeavens } from "./earthrise-heavens.ts";
import { inksOf } from "./earthrise-inks.ts";
import { createLayer } from "./earthrise-life.ts";
import { type Light, lightAt } from "./earthrise-light.ts";
import { globeAt, turnsAt } from "./earthrise-sky.ts";
import { stageOf } from "./earthrise-stage.ts";
import type { Scene } from "./SceneStage.tsx";
import { keep, type Steps } from "./steps.ts";

const { hash, seeded } = pixelArt;

/** How long the scene is prepared for at a time, in milliseconds: half a frame. */
const SLICE = 8;
/** How many pixels are gone through at a step, and how many are painted. */
const MANY = 8_192;
const PAINTED = 1_024;

/** The pixels in no order, so that a few made anew at a time never show as a line. */
function* shuffled(pixels: Uint32Array): Steps<Uint32Array> {
  const next = seeded(0x0a11);
  for (let i = pixels.length - 1; i > 0; i--) {
    if (i % MANY === 0) yield;
    const j = Math.floor(next() * (i + 1));
    const held = pixels[i] as number;
    pixels[i] = pixels[j] as number;
    pixels[j] = held;
  }
  return pixels;
}

/** In how many ticks each part is made anew, a few pixels at a time: before then the Sun has
 * gone a degree at most, or little more in the night, and the Earth has turned by one pixel. */
const LAND_TICKS = 480;
const SKY_TICKS = 320;
const EARTH_TICKS = 40;
/** The most the Earth turns in a tick, in turns. Played, the day would spin it past what an eye
 * can follow; it goes round at this instead, and glides to its true place afterward. */
const SPIN = 1 / 36;
/** Farther from its place than this, it is painted whole as it turns there. */
const TURNING = 1 / 1500;
/** How far the hour goes on in a tick of the clock, and how far it may be behind and still
 * glide: the clock tells minutes. */
const HOUR_TICK = 1 / 28_800;
const GLIDES = 0.05;
/** It comes to an hour this far short of it, so the Earth turns from the first moment on and not
 * only once the clock has told its next minute. */
const SHORT = 1 / 60;
/** The hour is played: land and sky follow so many pixels a tick, a share of each in turn. The
 * sky costs little, and its glow must not linger where the Sun was. */
const LAND_PLAYED = 8_000;
const SKY_PLAYED = 28_000;
/** Whose turn it is among `turns` at a tick. */
const turnOf = (tick: number, turns: number) => ((tick % turns) + turns) % turns;
/** The hour jumped: the light follows at once. */
const JUMPED = 0.8;

/** The Earth over Sinus Roris on the Moon, for one of the Moon's days in one of ours: the
 * Earth is bright over sunlit ground all morning, the Sun sets at one, and the Earth is full at
 * twenty-five to two. By half past three it is a crescent before the Milky Way; the Sun comes
 * over the hills at twenty past four, and at five the Earth covers it. The Earth and the Sun are
 * drawn far larger than they look from there, by a long lens, and the ground by a wide one. */
export function createEarthrise(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Scene {
  const words = new Uint32Array(width * height);
  // Held here for as long as the scene is, so that another theme finds it.
  const laid = groundOf(stageOf(width, height, small));
  const made = keep(() => compose(palette, words, width, height, small, hourAt, laid));
  let first: Steps<void> | undefined;
  return {
    pixels: { width, height, data: new Uint8ClampedArray(words.buffer) },
    prepare(tick) {
      first ??= (function* () {
        yield* (yield* made.steps()).open(tick);
      })();
      const until = performance.now() + SLICE;
      while (performance.now() < until) if (first.next().done) return false;
      return true;
    },
    draw(tick, still) {
      // A first picture that was begun is finished first.
      if (first) finish(first);
      return made.get().draw(tick, still);
    },
  };
}

/** Takes all the steps there are at once. */
function finish(steps: Steps<void>) {
  while (!steps.next().done);
}

/** Makes all the scene paints with, and what paints it into `words`. */
function* compose(
  palette: ThemePalette,
  words: Uint32Array,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
  laid: ReturnType<typeof groundOf>,
): Steps<Pick<Scene, "draw"> & { open(tick: number): Steps<void> }> {
  const stage = stageOf(width, height, small);
  const inks = inksOf(palette, small);
  words.fill(inks.ground);
  const { earth } = stage;

  const lies = yield* laid.steps();
  const ground = createGround(stage, inks, lies);
  const happens = createEvents(stage, inks, lies, ground);
  yield;
  const weather = createWeather();
  const heavens = yield* createHeavens(stage, inks);

  const [disc, sky] = [[], []] as [number[], number[]];
  for (let i = 0; i < words.length; i++) {
    if (i % MANY === 0) yield;
    if (ground.covers(i)) continue;
    const x = (i % width) + 0.5 - earth.x;
    const y = earth.y - Math.floor(i / width) - 0.5;
    (Math.hypot(x, y) < earth.radius + AIR ? disc : sky).push(i);
  }
  const discs = yield* shuffled(Uint32Array.from(disc));
  const globe = yield* createGlobe(earth, width, discs, inks);
  const skies = yield* shuffled(Uint32Array.from(sky));
  heavens.open(sky);

  let light: Light = lightAt(12, stage);
  /** Paints the `part`th of `parts` of everything that has `count` places. */
  const share = (count: number, part: number, parts: number) =>
    [Math.floor((count * part) / parts), Math.floor((count * (part + 1)) / parts)] as const;
  const paintLand = (part: number, parts: number) =>
    ground.paint(words, light, ...share(ground.count, part, parts));
  const paintSky = (part: number, parts: number) => {
    const [from, to] = share(skies.length, part, parts);
    for (let k = from; k < to; k++) {
      const i = skies[k] as number;
      words[i] = heavens.ink(i, light);
    }
  };
  const paintPlace = (k: number, facing: Facing) => {
    const i = discs[k] as number;
    // Past the edge of its air the sky shows.
    words[i] = globe.ink(k, facing) || heavens.ink(i, light);
  };
  const paintEarth = (part: number, parts: number, facing: Facing) => {
    const [from, to] = share(discs.length, part, parts);
    for (let k = from; k < to; k++) paintPlace(k, facing);
  };

  // Lightning: a storm in the night flares for a moment, seen from here as a point.
  const bolt = inks.ink(...inks.lights.air, 1);
  let struck = -1;
  const thunder = (facing: Facing) => {
    if (struck >= 0) {
      paintPlace(struck, facing);
      struck = -1;
    }
    // The same bolt flares again a moment later.
    const beat = Math.floor(facing.tick / 5);
    const since = facing.tick - beat * 5;
    if (since !== 0 && since !== 2) return;
    for (let n = 0; n < 6 && struck < 0; n++) {
      const k = Math.floor(hash(beat % 1e9, n) * discs.length);
      if (globe.storms(k, facing)) struck = k;
    }
    if (struck >= 0) words[discs[struck] as number] = bolt;
  };

  const layer = createLayer(words, width);
  /** Lays on all that glows for a moment. */
  const enliven = (tick: number) => {
    heavens.glimmer(layer, tick);
    ground.glimmer(layer, light, tick);
    happens(layer, light, tick);
  };

  // How far the Earth has turned, and how far it has yet to turn to be where the hour has it.
  let turned = Number.NaN;
  let aim = Number.NaN;
  let behind = 0;
  let settled = true;
  /** Turns the Earth toward where it is at `goal`, and tells whether it went so far that all of
   * it wants painting. */
  const spin = (goal: number, jumped: boolean): boolean => {
    const went = ((((goal - aim + 0.5) % 1) + 1) % 1) - 0.5;
    aim = goal;
    if (jumped) {
      behind = 0;
      turned = goal;
      settled = true;
      return true;
    }
    behind += went;
    // Whole turns it owes from a played day are let go, once the hour slows.
    if (Math.abs(went) < SPIN) behind %= 1;
    const far = Math.abs(behind) >= TURNING;
    const step = far ? Math.max(-SPIN, Math.min(SPIN, went + (behind - went) * 0.2)) : behind;
    behind -= step;
    turned += step;
    // Its last step to where it belongs is painted whole as well.
    const whole = far || !settled;
    settled = !far;
    return whole;
  };

  const landShares = Math.ceil(ground.count / LAND_PLAYED);
  const skyShares = Math.ceil(skies.length / SKY_PLAYED);
  let held: { tick: number; hour: number } | undefined;
  let hour = Number.NaN;
  let drawn = Number.NaN;
  let catching = 0;
  /** All of the picture is of one moment, as a jump leaves it. */
  let whole = false;
  /** The Earth as it stands now, under a clock's clouds. */
  const face = (tick: number) =>
    facingOf(globeAt(hour, tick, turned), light.onEarth, weather.clouds(), {
      tick,
      dark: light.dark,
    });
  /** Paints all of it for an hour it jumped to, whose day is as far on as `clock` has it. */
  function* jump(now: number, clock: number, tick: number, still: boolean): Steps<void> {
    catching = 0;
    whole = true;
    hour = now % 24;
    drawn = tick;
    light = lightAt(hour, stage);
    yield* weather.jump(clock, tick, still);
    spin(turnsAt(clock, tick), true);
    const facing = face(tick);
    yield* heavens.jump(hour, light, tick);
    ground.light(light);
    ground.shift(tick);
    for (const [count, paint] of [
      [ground.count, paintLand],
      [skies.length, paintSky],
      [discs.length, (part: number, parts: number) => paintEarth(part, parts, facing)],
    ] as const) {
      const parts = Math.ceil(count / PAINTED);
      for (let part = 0; part < parts; part++) {
        paint(part, parts);
        yield;
      }
    }
  }
  return {
    /** Paints the first picture. */
    *open(tick) {
      const now = (hourAt(tick) - SHORT + 24) % 24;
      yield* jump(now, now, tick, false);
    },
    draw(time, still = false) {
      // Held still, only the light goes on.
      const lifted = layer.lift();
      const now = hourAt(time);
      held = still ? (held ?? { tick: time, hour: now }) : undefined;
      const tick = held?.tick ?? time;
      const ahead = ((((now - hour + 12) % 24) + 24) % 24) - 12;
      const passed = tick - drawn;
      // It opens a little short of the hour, and is not painted all over again for that.
      if (still && whole && Math.abs(ahead) < 1.01 * SHORT) return lifted;
      if (!(Math.abs(ahead) < JUMPED) || !(Math.abs(passed) < 80) || still) {
        const to = still ? now : now - SHORT + 24;
        finish(jump(to, held?.hour ?? to % 24, tick, still));
        if (!still) enliven(tick);
        return true;
      }
      if (Math.abs(ahead) > GLIDES) {
        catching = Math.max(landShares, skyShares);
        hour = now;
      } else hour += Math.min(Math.max(ahead, 0), HOUR_TICK * Math.max(0, passed));
      hour %= 24;
      whole = false;
      drawn = tick;
      light = lightAt(hour, stage);
      const cleared = weather.follow(hour, tick);
      const turning = spin(turnsAt(hour, tick), false);
      const facing = face(tick);
      heavens.turn(hour, light, tick);
      ground.light(light);
      const played = catching > 0;
      if (played) catching--;
      const [landTurns, skyTurns] = played ? [landShares, skyShares] : [LAND_TICKS, SKY_TICKS];
      paintLand(turnOf(tick, landTurns), landTurns);
      ground.follow(words, light, tick);
      paintSky(turnOf(tick, skyTurns), skyTurns);
      if (played || cleared || turning) paintEarth(0, 1, facing);
      else {
        paintEarth(turnOf(tick, EARTH_TICKS), EARTH_TICKS, facing);
        thunder(facing);
      }
      heavens.paint(words, light);
      enliven(tick);
      return true;
    },
  };
}
