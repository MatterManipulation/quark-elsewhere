import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import { makeBough, watching } from "./blackhole-bough.ts";
import { makeLens } from "./blackhole-lens.ts";
import { type Layer, STUFFS } from "./blackhole-parts.ts";
import { along, between, blend, makeSky } from "./blackhole-sky.ts";
import { stuffsOf } from "./blackhole-stuffs.ts";
import { type Light, lightAt } from "./farshore-light.ts";
import { smooth } from "./noise.ts";
import { quietLight } from "./quiet.ts";
import type { Scene } from "./SceneStage.tsx";
import { spectrum } from "./spectrum.ts";
import { keep, type Steps } from "./steps.ts";

const { hash, mix, pack, seeded, threshold, tinter } = pixelArt;
type Rgb = pixelArt.Rgb;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** Where the hole hangs, as shares of the stage. */
const PLACE = { wide: { x: 0.565, y: 0.455 }, small: { x: 0.46, y: 0.36 } } as const;
const BESIDE = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
/** Ticks are far past 32 bits, so what moves counts from the last of these. */
const LONG = 1_000_000;
/** Steps of light a stuff is painted in. */
const LIT = 18;
/** Ticks to a minute of the clock. */
const MINUTE = 480;
/** How long the scene is prepared for at a time, in milliseconds: half a frame. */
const SLICE = 8;

/** A great blossom tree under a quiet black hole, on whose bough two friends sit and
 * watch it bend a garden of galaxies, through a day and a night. */
export function createBlackHole(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Scene {
  const data = new Uint8ClampedArray(width * height * 4);
  const shown = new Uint32Array(data.buffer);
  const made = keep(() => compose(palette, shown, width, height, small, hourAt));
  let work: Steps<void> | undefined;
  return {
    pixels: { width, height, data },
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

/** Makes all the scene paints with, and what paints it into `shown`. */
function* compose(
  palette: ThemePalette,
  shown: Uint32Array,
  width: number,
  height: number,
  small: boolean,
  hourAt: (tick: number) => number,
): Steps<Pick<Scene, "draw"> & { light(tick: number): Steps<void> }> {
  const dark = palette.mode === "dark";
  const tint = tinter(palette);
  const hues = spectrum(palette);
  const count = width * height;
  const unit = Math.min(height / 360, width / 330);
  const pale = dark ? palette.bright_foreground : palette.background;
  // On paper it is the strong inks that words are lost in.
  const reads = quietLight(
    palette,
    dark
      ? [[hues(0.52), 0.96]]
      : [
          [hues(0.04), 0.8],
          [hues(0.22), 0.9],
          [hues(0.97), 0.8],
        ],
  );
  const calm = small ? reads : lerp(1, reads, dark ? 0.38 : 0.3);
  const paint = (color: string, share: number): Rgb => tint(color, share * calm);
  const { x: shareX, y: shareY } = small ? PLACE.small : PLACE.wide;
  const cx = Math.round(width * shareX);
  const cy = Math.round(height * shareY);

  const reach = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy)) + 2;
  const lens = yield* makeLens(unit, reach);
  const sky = yield* makeSky(palette, width, height, small, unit, cx, cy, lens, paint);

  // ---- The bough, as what it is made of, and the light its lamps throw at night.
  const bough = yield* makeBough(width, height, unit, cy, small);
  const solid = bough.layer.stuff;
  const spread = (indoors: boolean) => {
    const cast = new Float32Array(count);
    for (const lamp of bough.lamps) {
      if ((lamp.indoors ?? false) !== indoors) continue;
      const { x, y, reach, strong } = lamp;
      for (let j = Math.max(0, Math.floor(y - reach)); j < Math.min(height, y + reach); j++)
        for (let k = Math.max(0, Math.floor(x - reach)); k < Math.min(width, x + reach); k++) {
          const near = 1 - Math.hypot(k - x, j - y) / reach;
          if (near > 0)
            cast[j * width + k] = Math.max(cast[j * width + k] as number, strong * near * near);
        }
    }
    return cast;
  };
  const [lanternlight, windowlight] = [spread(false), spread(true)];

  yield;
  const stuffs = stuffsOf(palette);
  const colors = Object.fromEntries(
    Object.entries(stuffs).map(([name, [tones]]) => [
      name,
      tones.map(([color, share]) => paint(color, share)),
    ]),
  ) as unknown as Record<keyof typeof stuffs, readonly Rgb[]>;
  const through = STUFFS.map((name) =>
    name in stuffs ? stuffs[name as keyof typeof stuffs][1] : 0,
  );
  const pane = [paint(hues(0.06), dark ? 0.3 : 0.8), paint(hues(0.2), dark ? 0.62 : 0.5)] as const;
  const flame = paint(mix(pale, hues(0.64), 0.42), 1);
  const glow = [paint(hues(0.78), 0.96), flame, paint(mix(pale, hues(0.58), 0.3), 1)] as const;
  const flameWord = pack(flame);
  const cream = pack(paint(mix(pale, hues(0.62), dark ? 0.6 : 0.9), dark ? 0.86 : 0.96));
  const starInk = pack(paint(mix(pale, hues(0.4), 0.75), 1));
  const [WINDOW, WATER, PETAL, FUR] = (["window", "water", "petal", "fur"] as const).map((name) =>
    STUFFS.indexOf(name),
  ) as [number, number, number, number];

  let light: Light = lightAt(0);
  let hour = 0;
  let night = 0;
  /** How far the windows are lit: from dusk until people go to bed. */
  let indoors = 0;
  /** How far the great spiral lights the bough, most as its ring closes. */
  let ringlight = 0;
  let inks: Uint32Array[] = [];
  let lanternInks: Uint32Array[] = [];
  const hangings = bough.hanging.map((hung) => ({
    ...hung,
    words: new Uint32Array(hung.layer.stuff.length),
  }));

  const setLight = (at: number) => {
    hour = at;
    light = lightAt(hour);
    sky.set(hour, light);
    night = 1 - light.day;
    indoors =
      night *
      (hour > 12 ? 1 : 0.16 + 0.84 * Math.max(smooth(1.2, 0.2, hour), smooth(5.4, 6, hour)));
    ringlight =
      Math.exp(-((Math.hypot(sky.way.x, sky.way.y) / unit / 70) ** 2)) * (0.55 + 0.45 * night);
    const ember = paint(hues(0.74), 0.96);
    const warm = 0.1 * light.moods.dawn + 0.2 * light.moods.dusk;
    const over = sky.air[Math.round(width * 0.2)] as number;
    const airy = [over & 255, (over >> 8) & 255, (over >> 16) & 255] as const;
    const table = (inner: number) =>
      STUFFS.map((name) =>
        Uint32Array.from({ length: LIT + 1 }, (_, step) => {
          const by = step / LIT;
          if (name === "none") return 0;
          if (name === "lamp") return pack(along(glow, by));
          if (name === "window")
            return pack(between(along(pane, by), along(glow, 0.3 + 0.7 * by), indoors));
          const own = along(colors[name], by);
          if (name === "paper" || name === "cloth")
            return pack(between(own, along(glow, by), night * inner));
          // Water shows the sky, and a low sun gilds only what is warm already.
          if (name === "water") return pack(between(own, airy, 0.4 * (1 - by)));
          const cool = own[2] > own[0];
          return pack(cool ? own : between(own, ember, warm * by));
        }),
      );
    inks = table(0);
    lanternInks = table(0.86);
    for (const { layer: part, words } of hangings)
      for (let n = 0; n < words.length; n++)
        if (part.stuff[n])
          words[n] = lit(
            part,
            n,
            part.left + (n % part.width),
            part.top + Math.floor(n / part.width),
            lanternInks,
          );
  };
  const lampsAt = (i: number) =>
    Math.max((lanternlight[i] as number) * night, (windowlight[i] as number) * indoors);
  /** A pixel of the bough in the light of the hour. */
  const lit = (part: Layer, n: number, x: number, y: number, ink: Uint32Array[]) => {
    const kind = part.stuff[n] as number;
    const nx = (part.right[n] as number) / 127;
    const ny = (part.up[n] as number) / 127;
    const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const { toward, day } = light;
    const facing = nx * toward[0] + ny * toward[1] + nz * toward[2];
    const [gx, gy] = [cx - x, y - cy];
    const ring = Math.max(0, (nx * gx + ny * gy) / Math.hypot(gx, gy, 1)) * (1 - 0.6 * nz);
    const lamp = x >= 0 && y >= 0 && x < width && y < height ? lampsAt(y * width + x) : 0;
    const v =
      0.12 +
      0.1 * day +
      ((part.own[n] as number) / 255) * (0.56 + 0.12 * day) +
      day * (0.29 * Math.max(0, facing) + 0.3 * (through[kind] as number) * Math.max(0, -facing)) +
      0.6 * ringlight * ring +
      0.4 * lamp;
    const dither = threshold(x, y);
    let word = (ink[kind] as Uint32Array)[
      Math.max(0, Math.min(LIT, Math.floor(v * LIT + dither)))
    ] as number;
    const haze = ((part.haze[n] as number) / 255) * (kind === WINDOW ? 1 - 0.9 * indoors : 1);
    if (haze > 0) {
      // By day what is far off pales before it takes the air's colour, or warm and cool
      // would meet as brown.
      word = blend(word, cream, Math.min(haze, 1 - haze) * 1.25 * day);
      word = blend(
        word,
        sky.air[x] as number,
        Math.floor(haze * (1 - 0.5 * day * (1 - haze)) * 32 + dither) / 32,
      );
    }
    return lamp > 0.02 ? blend(word, flameWord, Math.floor(lamp * 0.42 * 24 + dither) / 24) : word;
  };
  /** What stands still at a pixel: who is there, the bough, or the sky past it. */
  const pixelAt = (i: number) => {
    const x = i % width;
    const y = (i - x) / width;
    for (const { layer: part, at } of bough.poses) {
      const [px, py] = [x - part.left, y - part.top];
      if (px < 0 || py < 0 || px >= part.width || py >= part.height) continue;
      const n = py * part.width + px;
      if (part.stuff[n] && at(hour)) return lit(part, n, x, y, inks);
    }
    if (solid[i]) return lit(bough.layer, i, x, y, inks);
    const word = sky.at(i, x, y);
    const lamp = lampsAt(i);
    return lamp > 0.02
      ? blend(word, flameWord, Math.floor(lamp * 0.62 * 24 + threshold(x, y)) / 24)
      : word;
  };

  // ---- What stirs.
  /** The picture without what stirs. Each minute it is worked out afresh, a scatter of
   * pixels at a time, so that no change of light or place is ever seen to happen. */
  const base = new Uint32Array(count);
  const stirred: number[] = [];
  const over = (x: number, y: number, word: number, share = 1) => {
    if (x < 0 || y < 0 || x >= width || y >= height || share <= 0.01) return;
    const i = y * width + x;
    stirred.push(i);
    shown[i] = share >= 1 ? word : blend(shown[i] as number, word, share);
  };
  /** The same, but behind the tree and the wood. */
  const beyond = (x: number, y: number, word: number, share: number) => {
    if (x >= 0 && x < width && y >= 0 && y < height && !solid[y * width + x])
      over(x, y, word, share);
  };
  const next = seeded(0xbead);
  const px = Math.max(1, Math.round(unit));

  /** A star of the great spiral that blows up now and then: where it stands in the disc,
   * and how often, in minutes, the first of them `from` minutes after midnight, which has
   * one come soon after the ring has closed. Its light comes round the hole by two ways, one
   * some minutes the longer, so it is seen to happen twice. */
  const NOVA = {
    out: 0.52,
    turned: 3.9,
    every: 48,
    from: 24,
    late: 1900,
    lasts: 1700,
  } as const;
  const nova = (tick: number) => {
    const { x, y } = sky.star(NOVA.out, NOVA.turned);
    const far = Math.hypot(x, y);
    for (const [side, late] of [
      [1, 0],
      [-1, NOVA.late],
    ] as const) {
      const since = (Math.round(hour * 60) + NOVA.every - NOVA.from) % NOVA.every;
      const age = since * MINUTE + (tick % MINUTE) - late;
      if (age < 0 || age > NOVA.lasts) continue;
      const share = smooth(0, 120, age) * (1 - (age / NOVA.lasts) ** 2);
      const out = lens.seen(far * side) * side;
      const [sx, sy] = [Math.floor(cx + (x / far) * out), Math.floor(cy + (y / far) * out)];
      const reach = Math.round((side > 0 ? 12 : 7) * unit);
      // A white heart in a round glow, with the long cross the eye gives anything so bright.
      for (let j = -reach; j <= reach; j++)
        for (let i = -reach; i <= reach; i++) {
          const near = 1 - Math.hypot(i, j) / (reach * 0.7);
          const cross = i === 0 || j === 0 ? 1 - Math.hypot(i, j) / (reach + 1) : 0;
          const strong = Math.max(
            near > 0 ? near ** 1.6 : 0,
            cross * 0.85,
            Math.hypot(i, j) < 1.5 * unit ? 1 : 0,
          );
          beyond(sx + i, sy + j, starInk, share * strong);
        }
    }
  };
  /** Stars of our own sky, before the hole, so nothing bends them. */
  const stars = Array.from({ length: Math.round(count / 9000) + 5 }, () => ({
    x: Math.floor(next() * width),
    y: Math.floor(next() * height * 0.86),
    big: next() > 0.7,
    beat: next(),
  })).filter(({ x, y }) => Math.hypot(x - cx, y - cy) > 130 * unit);
  const twinkle = (tick: number) => {
    for (const { x, y, big, beat } of stars) {
      const swell = 0.5 + 0.5 * Math.sin((tick % LONG) / (26 + beat * 30) + beat * 70);
      const share = (big ? 0.95 : 0.55 + 0.35 * swell) * (1 - 0.7 * light.day);
      beyond(x, y, starInk, share);
      if (!big) continue;
      for (let out = 1; out <= 3; out++)
        for (const [dx, dy] of BESIDE)
          beyond(x + dx * out, y + dy * out, starInk, (share * (0.55 + 0.35 * swell)) / out);
    }
  };
  /** Each evening, as the ring comes open, the people of the wood send up lanterns to it. */
  const WISHES = small ? 14 : 22;
  const wishes = Array.from({ length: WISHES }, (_, n) => ({
    x: small ? 0.04 + 0.8 * next() : 0.03 + 0.6 * next(),
    start: n / WISHES + 0.04 * next(),
    beat: next(),
    from: 18.9 + 0.7 * next(),
  }));
  const wishInks = [paint(hues(0.82), 0.95), paint(hues(0.7), 0.98), glow[2]].map(pack);
  const lanterns = (tick: number) => {
    for (const { x, start, beat, from } of wishes) {
      const here = smooth(from, from + 0.3, hour) * smooth(from + 3, from + 2.6, hour);
      if (here === 0) continue;
      const life = (start + (tick % 72000) / (beat < 0.5 ? 7200 : 9000)) % 1;
      const wx = Math.round(width * x + unit * (26 * life + 9 * Math.sin(life * 11 + beat * 30)));
      const wy = Math.round(height * (0.94 - 0.9 * life));
      // They keep out from before the hole, where two of them would look like eyes.
      const clear = smooth(lens.dark, lens.dark + 12 * unit, Math.hypot(wx - cx, wy - cy));
      const share = here * clear * smooth(0, 0.06, life) * smooth(1, 0.75, life);
      // They grow small as they rise.
      const wide = Math.max(2, Math.round(lerp(4.4, 1.6, life ** 0.7) * unit));
      const tall = Math.round(wide * 1.35);
      const flicker = 0.92 + 0.08 * Math.sin((tick % LONG) / 9 + beat * 60);
      const halo = wide + 1;
      for (let j = -halo; j < tall + halo; j++)
        for (let i = -halo; i < wide + halo; i++) {
          const inside = i >= 0 && j >= 0 && i < wide && j < tall;
          if (inside) {
            // Round-shouldered, and brightest over the flame at its foot.
            if (j === 0 && wide > 3 && (i === 0 || i === wide - 1)) continue;
            beyond(
              wx + i,
              wy + j,
              wishInks[Math.min(2, Math.floor(((j + 1) / tall) * 3))] as number,
              share * flicker,
            );
            continue;
          }
          const off =
            Math.hypot(Math.max(0, -i, i - wide + 1), Math.max(0, -j, j - tall + 1)) / halo;
          if (off < 1)
            beyond(wx + i, wy + j, wishInks[0] as number, share * 0.42 * (1 - off) ** 1.5);
        }
    }
  };
  /** A few birds that wheel over the wood by day. */
  const birds = Array.from({ length: small ? 5 : 7 }, (_, n) => ({
    lag: n * (small ? 0.3 : 0.16) + 0.1 * next(),
    high: next(),
    beat: next(),
  }));
  const flock = (tick: number) => {
    const share = 0.95 * smooth(0.5, 0.95, light.day);
    if (share === 0) return;
    for (const { lag, high, beat } of birds) {
      const round = (tick % 125664) / 500 + lag;
      const bx = Math.round(
        width * (small ? 0.4 : 0.19) + (70 + 16 * high) * unit * Math.cos(round),
      );
      const by = Math.round(height - (88 + 18 * high) * unit - 12 * unit * Math.sin(round * 2));
      // They glide, and beat their wings a few times now and then.
      const beats = Math.sin(round * 6 + beat * 6) > 0.1;
      const wing = beats
        ? ([1, 0, -1, 0][(Math.floor(tick / 2) + Math.floor(beat * 4)) % 4] as number)
        : 0;
      over(bx, by, starInk, share);
      for (const side of [-1, 1]) {
        over(bx + side, by - 1, starInk, share);
        over(bx + side * 2, by - 1 - wing, starInk, share);
        if (unit > 0.8) over(bx + side * 3, by - wing * 2, starInk, share * 0.7);
      }
    }
  };
  const smoke = (tick: number) => {
    const [x, y] = bough.chimney;
    const share =
      0.34 *
      Math.max(
        smooth(6, 6.6, hour) * smooth(9.6, 8.6, hour),
        smooth(16.8, 17.6, hour) * smooth(23.6, 22.6, hour),
      );
    if (share === 0) return;
    for (let n = 0; n < 26; n++) {
      const life = ((tick % 416000) / 208 + n / 26) % 1;
      const bend = Math.sin(life * 5 + (tick % LONG) / 130) * 5 * life;
      const [sx, sy] = [
        Math.round(x + (bend - 13 * life * life) * unit),
        Math.round(y - 40 * life * unit),
      ];
      const size = px + Math.floor(life * 3 * unit);
      for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++)
          if (threshold(sx + i, sy + j) < 1 - life)
            over(sx + i, sy + j, starInk, share * (1 - 0.6 * life));
    }
  };
  /** Light runs over the river now and then. */
  const glints = Array.from({ length: count }, (_, i) => i).filter(
    (i) => solid[i] === WATER && hash(i, 3) < 0.12,
  );
  const river = (tick: number) => {
    const ink = (inks[WATER] as Uint32Array)[LIT] as number;
    for (const i of glints) {
      const beat = hash(i, 5);
      const swell = Math.sin((tick % LONG) / (14 + 20 * beat) + beat * 90);
      if (swell > 0.55)
        over(
          i % width,
          Math.floor(i / width),
          ink,
          (swell - 0.55) * (0.7 + 0.8 * Math.max(light.day, ringlight)),
        );
    }
  };
  const sway = (tick: number) => {
    for (const { layer: part, swing, beat, words } of hangings) {
      const wind = 0.7 + 0.3 * Math.sin((tick % LONG) / 97 + beat * 9);
      const push = Math.sin((tick % LONG) / (13 + beat * 7) + beat * 40) * swing * wind;
      for (let row = 0, n = 0; row < part.height; row++) {
        const aside = Math.round(push * (row / part.height) ** 1.3);
        for (let column = 0; column < part.width; column++, n++)
          if (part.stuff[n]) over(part.left + column + aside, part.top + row, words[n] as number);
      }
    }
  };
  /** The cat's tail, down over the edge of the bough. */
  const tail = (tick: number) => {
    if (!watching(hour)) return;
    const curl = Math.sin((tick % LONG) / 19) * smooth(-0.2, 0.6, Math.sin((tick % LONG) / 83));
    const fur = (inks[FUR] as Uint32Array)[5] as number;
    for (let down = 0; down < 9 * px; down++) {
      const f = down / (9 * px);
      const aside = Math.round((curl * f * f * 3 - f ** 3 * 2) * px);
      for (let k = 0; k < px; k++) over(bough.tail[0] + aside + k, bough.tail[1] + down, fur);
    }
  };
  const motes = Array.from({ length: Math.round(26 * (width / 576)) + 8 }, () => ({
    x: next(),
    y: next(),
    beat: next(),
  }));
  /** Petals let go now and then, and at night there are fireflies among the blossom. */
  const drift = (tick: number) => {
    const petal = (inks[PETAL] as Uint32Array)[
      Math.round(LIT * (0.66 + 0.2 * light.day))
    ] as number;
    for (const { x, y, beat } of motes) {
      const life = (y + (tick % 10_000_000) / (900 + beat * 700)) % 1;
      const mx = Math.round(
        width * (0.36 + 0.72 * x + 0.05 * Math.sin(life * 9 + beat * 30) - life * 0.2),
      );
      const my = Math.round(height * (0.08 + 0.94 * life));
      const share = Math.sin(life * Math.PI);
      if (beat < 0.66) {
        over(mx, my, petal, share * 0.95);
        // It turns as it falls, and is broad or thin.
        if (Math.sin(life * 60 + beat * 50) > -0.2) over(mx + 1, my, petal, share * 0.75);
      } else if (night > 0.1) {
        const pulse = Math.max(0, Math.sin((tick % LONG) / 15 + beat * 60)) * night;
        const fy = Math.round(
          height * (0.72 + 0.26 * y) + Math.sin((tick % LONG) / 60 + beat * 20) * 7 * unit,
        );
        over(mx, fy, flameWord, pulse);
        for (const [dx, dy] of BESIDE) over(mx + dx, fy + dy, flameWord, pulse * 0.26);
      }
    }
  };
  const stir = (now: number, still: boolean) => {
    for (const i of stirred) shown[i] = base[i] as number;
    stirred.length = 0;
    const tick = still ? 0 : now;
    // From the farthest to the nearest. With motion reduced no star blows up.
    if (!still) nova(tick);
    for (const part of [twinkle, lanterns, river, flock, smoke, tail, sway, drift]) part(tick);
  };

  /** Steps through every pixel once, far apart from one to the next. */
  const stride = (() => {
    const shares = (a: number, b: number): boolean => (b === 0 ? a > 1 : shares(b, a % b));
    let by = Math.round(count * 0.618);
    while (shares(count, by)) by++;
    return by;
  })();
  /** Every pixel is renewed over this many turns, which is half a minute. */
  const batch = Math.ceil(count / 120);
  let renewed = 0;
  let due = 0;
  let ready = false;
  let shownAt = Number.NaN;
  let landed = false;
  /** Whether what is shown was painted with motion. */
  let moving = false;
  /** Shows the whole picture at once, with what stirs over it. */
  const land = (now: number, still: boolean) => {
    shown.set(base);
    stirred.length = 0;
    landed = true;
    moving = !still;
    stir(now, still);
  };
  return {
    /** Paints the whole picture for the first time, a row at a step. */
    *light(tick) {
      if (landed) return;
      const at = hourAt(tick);
      setLight(at);
      for (let i = 0; i < count; i++) {
        if (i % width === 0) yield;
        base[i] = pixelAt(i);
      }
      shownAt = at;
    },
    draw(now, still = false) {
      const at = hourAt(now);
      const gap = Math.abs(at - shownAt);
      if (at !== shownAt) {
        shownAt = at;
        setLight(at);
        due = count;
      }
      // A clock that has jumped, as when the computer wakes, is followed at once.
      const jumped = !(Math.min(gap, 24 - gap) < 0.05);
      if (jumped) {
        for (let i = 0; i < count; i++) base[i] = pixelAt(i);
        due = 0;
      }
      // Nothing is left hanging in the air when motion is reduced.
      if (jumped || !landed || (still && moving)) {
        land(now, still);
        return true;
      }
      // Pixels are renewed on one tick, and what stirs moves on the next.
      if (now % 2 !== 0) {
        for (let n = Math.min(batch, due); n > 0; n--, due--) {
          ready = due === 1;
          renewed = (renewed + stride) % count;
          base[renewed] = pixelAt(renewed);
          if (!still) shown[renewed] = base[renewed] as number;
        }
        // With motion reduced the new light is shown once, when all of it is ready.
        if (!still || !ready) return false;
        ready = false;
        land(now, still);
        return true;
      }
      if (still) return false;
      moving = true;
      stir(now, still);
      return true;
    },
  };
}
