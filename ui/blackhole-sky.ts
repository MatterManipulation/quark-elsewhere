import type { ThemePalette } from "@matter/sdk/window";
import { pixelArt } from "@matter/ui";
import {
  DETAIL,
  type Kind,
  makeCompanion,
  makeField,
  makeMist,
  makeSpiral,
  type Plate,
  type Showpiece,
} from "./blackhole-galaxies.ts";
import { FINE, type Lens } from "./blackhole-lens.ts";
import type { Light, Mood } from "./farshore-light.ts";
import { smooth } from "./noise.ts";
import { spectrum } from "./spectrum.ts";
import { keep, type Steps } from "./steps.ts";

const { mix, pack, rgb, threshold, tinter } = pixelArt;
type Rgb = pixelArt.Rgb;

const TURN = Math.PI * 2;
const MOODS = ["night", "dawn", "noon", "dusk"] as const;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;
export const between = (a: Rgb, b: Rgb, by: number): Rgb => [
  lerp(a[0], b[0], by),
  lerp(a[1], b[1], by),
  lerp(a[2], b[2], by),
];
/** `over` laid on `under`, both packed, by a share of 0 to 1. */
export const blend = (under: number, over: number, share: number) => {
  const by = Math.round(share * 256);
  const keep = 256 - by;
  return (
    ((255 << 24) |
      ((((under & 0xff00ff) * keep + (over & 0xff00ff) * by) >>> 8) & 0xff00ff) |
      ((((under >>> 8) & 255) * keep + ((over >>> 8) & 255) * by) & 0xff00)) >>>
    0
  );
};
/** A ramp of colours at a place from 0 to 1. */
export const along = (stops: readonly Rgb[], at: number): Rgb => {
  const f = Math.min(1, Math.max(0, at)) * (stops.length - 1);
  const from = Math.min(stops.length - 2, Math.floor(f));
  return between(stops[from] as Rgb, stops[from + 1] as Rgb, f - from);
};

/** When the great spiral passes behind the hole and its light opens into a ring. */
const RING = 17;
/** The hole's way over the sky: once a day round a loop that takes it straight across the
 * great spiral's heart and, half a day later, farthest from it, in pixels of a stage 360
 * high. It swings `aside` one way coming and the other going, and `bow` the same way both
 * times, which keeps the spiral clear of the hills. */
const LOOP = {
  wide: { x: -172, y: -26, aside: 40, bow: -16 },
  small: { x: -34, y: 214, aside: 54, bow: 0 },
} as const;
type Loop = (typeof LOOP)[keyof typeof LOOP];
/** Where the great spiral truly is from straight behind the hole, at an hour. */
const spiralAt = (hour: number, loop: Loop) => {
  const even = ((hour - RING) / 24) * TURN;
  // Quicker by the heart, so that the ring is seen to close and to open, and slower far off.
  const round = even + 0.35 * Math.sin(even);
  const out = (1 - Math.cos(round)) / 2;
  const long = Math.hypot(loop.x, loop.y);
  const aside = Math.sin(round) * loop.aside + Math.sin(round) ** 2 * loop.bow;
  return {
    x: loop.x * out + (loop.y / long) * aside,
    y: loop.y * out - (loop.x / long) * aside,
  };
};

/** Galaxies strung along the hole's way, so that through the day one after another passes
 * behind it and is drawn out: when, what, how far off its way, and how large. */
const PASSING: readonly (readonly [hour: number, kind: Kind, x: number, y: number, r: number])[] = [
  [23, "wheel", 2, -1.5, 18],
  [1, "pair", 9, 7, 13],
  [3, "edge", -5, 8, 25],
  [5, "barred", 10, -6, 20],
  [7, "torn", -9, -6, 14],
  [9, "halo", 2, 1.2, 19],
  [11, "edge", 9, 7, 20],
];
/** Those near enough to admire from afar, from the great spiral's heart. */
const NEAR: readonly Showpiece[] = [
  ["cluster", 268, -34, 15],
  ["cluster", -248, -96, 17],
  ["grand", 120, -128, 26],
  ["barred", 262, 118, 22],
  ["edge", 60, 150, 27],
  ["wheel", 330, -120, 18],
  ["pair", 330, 70, 15],
  ["grand", -210, 70, 25],
  ["pair", -150, -160, 15],
  ["edge", -300, 0, 27],
  ["wheel", -290, 150, 18],
  ["barred", -110, 190, 22],
  ["torn", 200, 190, 15],
  ["gold", 210, -90, 12],
  ["grand", 420, 0, 24],
  ["edge", 420, 150, 26],
];

/** The great spiral on the sky: its disc's radius, and how it leans. */
const SPIRAL = { radius: 128, flat: 0.72, roll: -0.46 } as const;
/** How far its disc has turned when the ring closes. */
const TURNED = 0.65;
/** The companion's place in the same disc, and its size. */
const COMPANION = { out: 1.12, turned: 3.9, radius: 0.17 } as const;

/** What stands in the sky is the same in every theme and at every size, so it is made once:
 * the garden for each shape of stage, and the two great ones before it. */
const garden = (small: boolean) =>
  keep(function* () {
    const passing = PASSING.map(([hour, kind, x, y, r]): Showpiece => {
      const at = spiralAt(hour, small ? LOOP.small : LOOP.wide);
      return [kind, x - at.x, y - at.y, r];
    });
    const near = NEAR.map(
      ([kind, x, y, r]): Showpiece => (small ? [kind, -y, x, r] : [kind, x, y, r]),
    );
    return {
      field: yield* makeField(small, [...passing, ...near]),
      mist: yield* makeMist(small),
    };
  });
const gardens = { wide: garden(false), small: garden(true) };
const giants = keep(function* () {
  return {
    spiral: yield* makeSpiral(SPIRAL.radius * DETAIL),
    companion: yield* makeCompanion(SPIRAL.radius * COMPANION.radius * DETAIL),
  };
});

/** Looks a pixel takes through the lens. */
const LOOKS = 4;
const SKIES = 64;
const BANDS = 5;
const GLOWS = 32;
const HUES = 32;

export interface HoleSky {
  /** Sets the light and where everything is at an hour. */
  set(hour: number, light: Light): void;
  /** The sky at a pixel, through the lens. */
  at(i: number, x: number, y: number): number;
  /** The great spiral's heart from straight behind the hole, in pixels of the stage. */
  way: { x: number; y: number };
  /** Where a place in its disc is as it has turned, from straight behind the hole: `out` in
   * lengths of its radius, `turned` in radians. */
  star(out: number, turned: number): { x: number; y: number };
  /** The colour of the air before what is far off, for each column: the horizon's own. */
  air: Uint32Array;
}

/** The sky behind the hole at `cx`, `cy`, seen through `lens`. */
export function* makeSky(
  palette: ThemePalette,
  width: number,
  height: number,
  small: boolean,
  unit: number,
  cx: number,
  cy: number,
  lens: Lens,
  paint: (color: string, share: number) => Rgb,
): Steps<HoleSky> {
  const tint = tinter(palette);
  const dark = palette.mode === "dark";
  const hues = spectrum(palette);
  const pale = dark ? palette.bright_foreground : palette.background;
  const count = width * height;
  const loop = small ? LOOP.small : LOOP.wide;
  const { field, mist } = yield* (small ? gardens.small : gardens.wide).steps();
  const { spiral, companion } = yield* giants.steps();

  // Where in the sky the light at each pixel set out, in plate pixels from straight behind.
  const lookX = new Float32Array(count * LOOKS);
  const lookY = new Float32Array(count * LOOKS);
  const fine = DETAIL / unit;
  /** How much of each pixel the dark disc fills, and the thread of light at its edge, where
   * all the sky is seen again and again, squeezed to a line. */
  const disc = new Float32Array(count);
  const thread = new Float32Array(count);
  const line = Math.max(0.8, 0.9 * unit);
  for (let y = 0, i = 0; y < height; y++) {
    yield;
    for (let x = 0; x < width; x++, i++) {
      for (let look = 0; look < LOOKS; look++) {
        const dx = x - cx + (look & 1 ? 0.75 : 0.25);
        const dy = y - cy + (look & 2 ? 0.75 : 0.25);
        const out = Math.max(Math.hypot(dx, dy), lens.dark + 0.3);
        const row = Math.floor(out * FINE);
        const [a, b] = [lens.from[row] as number, lens.from[row + 1] as number];
        const by = ((a + (b - a) * (out * FINE - row)) / Math.hypot(dx, dy)) * fine;
        lookX[i * LOOKS + look] = dx * by;
        lookY[i * LOOKS + look] = dy * by;
      }
      const far = Math.hypot(x - cx + 0.5, y - cy + 0.5) - lens.dark;
      if (far > 4) continue;
      for (let n = 0; n < 16; n++) {
        const out =
          Math.hypot(x - cx + ((n & 3) + 0.5) / 4, y - cy + ((n >> 2) + 0.5) / 4) - lens.dark;
        if (out < 0) disc[i] = (disc[i] as number) + 1 / 16;
        else if (out < line) thread[i] = (thread[i] as number) + 1 / 16;
      }
    }
  }

  // ---- Its colours, by the hour.
  // Where blue and red make violet, evening comes by way of it. Where they would make brown,
  // it comes by way of cream, as a clear evening does.
  const violet = (() => {
    const [r, g, b] = rgb(mix(hues(0), hues(1), 0.5));
    return b > g * 1.12 && r >= g;
  })();
  const rose = mix(hues(0.98), hues(0.02), 0.55);
  /** The clearest blue the theme has, for the air: its blue is often a greyed one. */
  const azure = [palette.blue, palette.cyan, palette.green]
    .map((color) => ({ color, parts: rgb(color) }))
    .filter(({ parts: [r, g, b] }) => b >= g * 0.95 && b > r)
    .map(({ color, parts }) => ({ color, pure: 1 - Math.min(...parts) / Math.max(...parts, 1) }))
    .reduce((best, next) => (next.pure > best.pure + 0.2 ? next : best), {
      color: palette.blue,
      pure: 0,
    }).color;
  const air = (tone: number, clear = 0.6) => mix(azure, hues(tone), clear);
  type Tones = readonly (readonly [color: string, share: number])[];
  const cream = mix(hues(0.56), pale, 0.6);
  const tones: Record<Mood, { sky: Tones; low: number; mist: number }> = dark
    ? {
        night: {
          sky: [
            [air(0.05), 0.15],
            [air(0.08), 0.25],
            [air(0.13), 0.37],
            [air(0.22), 0.5],
            [air(0.4, 0.3), 0.64],
          ],
          low: 0.34,
          mist: 0.42,
        },
        dawn: {
          sky: [
            [air(0.08), 0.4],
            [air(0.17), 0.54],
            [air(0.34, 0.35), 0.7],
            [hues(0.55), 0.86],
            [mix(hues(0.66), pale, 0.4), 0.98],
          ],
          low: 0.62,
          mist: 0.24,
        },
        noon: {
          sky: [
            [air(0.08), 0.58],
            [air(0.14), 0.7],
            [air(0.24, 0.5), 0.81],
            [air(0.38, 0.3), 0.9],
            [cream, 0.96],
          ],
          low: 0.72,
          mist: 0.26,
        },
        dusk: {
          sky: violet
            ? [
                [hues(0.05), 0.36],
                [mix(hues(0.03), rose, 0.2), 0.48],
                [mix(rose, hues(0.9), 0.4), 0.64],
                [hues(0.84), 0.84],
                [hues(0.66), 0.97],
              ]
            : [
                [air(0.08), 0.32],
                [air(0.13), 0.44],
                [air(0.2), 0.56],
                [air(0.32, 0.4), 0.7],
                [hues(0.46), 0.86],
                [hues(0.62), 0.94],
                [hues(0.78), 0.98],
              ],
          low: 0.62,
          mist: 0.2,
        },
      }
    : {
        night: {
          sky: [
            [hues(0.04), 0.68],
            [hues(0.06), 0.6],
            [hues(0.09), 0.5],
            [hues(0.16), 0.4],
            [hues(0.3), 0.3],
          ],
          low: 0.4,
          mist: 0.5,
        },
        dawn: {
          sky: [
            [hues(0.1), 0.54],
            [hues(0.2), 0.42],
            [hues(0.36), 0.32],
            [hues(0.56), 0.32],
            [pale, 0.9],
          ],
          low: 0.6,
          mist: 0.3,
        },
        noon: {
          sky: [
            [hues(0.08), 0.56],
            [hues(0.14), 0.46],
            [hues(0.22), 0.34],
            [hues(0.34), 0.22],
            [pale, 0.9],
          ],
          low: 0.66,
          mist: 0.32,
        },
        dusk: {
          sky: [
            [hues(0.02), 0.54],
            [mix(hues(0.02), rose, 0.5), 0.46],
            [rose, 0.38],
            [hues(0.84), 0.4],
            [pale, 0.9],
          ],
          low: 0.56,
          mist: 0.3,
        },
      };
  const moods = Object.fromEntries(
    MOODS.map((mood) => [
      mood,
      { ...tones[mood], sky: tones[mood].sky.map(([color, share]) => paint(color, share)) },
    ]),
  ) as unknown as Record<Mood, { sky: readonly Rgb[]; low: number; mist: number }>;
  /** What the night's thin starlight leans to, from place to place. */
  const leans = [
    violet ? mix(hues(0.98), hues(0.02), 0.26) : hues(0.04),
    hues(0.03),
    hues(0.1),
    hues(0.2),
    hues(0.32),
  ];
  /** Starlight at every hue, from faint to full: laid on by its strength, so by day a faint
   * galaxy only brightens the sky. */
  const glows = Array.from({ length: HUES }, (_, hue) => {
    const own = hues(hue / (HUES - 1));
    const stops = dark
      ? [
          paint(own, 0.8),
          paint(own, 0.94),
          paint(mix(pale, own, 0.4), 0.98),
          paint(mix(pale, own, 0.8), 1),
        ]
      : [
          paint(own, 0.62),
          paint(own, 0.86),
          paint(own, 0.98),
          paint(mix(own, pale, 0.45), 0.98),
          paint(mix(pale, own, 0.86), 1),
        ];
    return Uint32Array.from({ length: GLOWS }, (_, step) => pack(along(stops, step / (GLOWS - 1))));
  });
  // On paper the dark is ink, the deepest there is.
  const ink = mix(palette.foreground, hues(0.04), 0.65);
  const pearl = pack(dark ? tint(hues(0.05), 0.015) : tint(ink, 0.9));
  const threadInk = pack(paint(mix(pale, hues(0.52), 0.35), 1));
  const threadWarm = pack(paint(mix(pale, hues(0.66), 0.6), 1));
  const sunInk = pack(paint(mix(pale, hues(0.64), 0.42), 1));

  let skies: Uint32Array[] = [];
  let dustInk = 0;
  let [low, misty, day] = [0, 0, 0];
  const sun = { x: 0, y: 0, size: 9 * unit, glare: 0 };
  /** From the sky to the spiral's disc as it has turned: a row for each way. */
  const turn = [1, 0, 0, 1] as [number, number, number, number];
  const beside = { x: 0, y: 0 };
  let spun = 0;
  const sky: HoleSky = {
    way: { x: 0, y: 0 },
    air: new Uint32Array(width),
    set(hour, light) {
      const at = spiralAt(hour, loop);
      sky.way = { x: at.x * unit, y: at.y * unit };
      ({ day } = light);
      const sum = (own: (mood: Mood) => number) =>
        MOODS.reduce((all, mood) => all + light.moods[mood] * own(mood), 0);
      low = sum((mood) => moods[mood].low);
      misty = sum((mood) => moods[mood].mist);
      sun.x = width * (0.5 + 0.42 * (light.seen?.x ?? 99));
      sun.y = height * 0.9 - width * 0.4 * (light.seen?.up ?? 0);
      sun.glare = light.seen
        ? (small ? 0.5 : 0.62) *
          smooth(-0.5, 0.05, light.seen.up) *
          smooth(3, 1.4, Math.abs(light.seen.x))
        : 0;
      const ramp = Array.from({ length: SKIES }, (_, step) =>
        [0, 1, 2].map((c) => sum((mood) => along(moods[mood].sky, step / (SKIES - 1))[c as 0])),
      ) as unknown as Rgb[];
      skies = leans.map((lean) =>
        Uint32Array.from(ramp, (color, step) => {
          const f = step / (SKIES - 1);
          const share = dark ? 0.16 + 0.44 * f + 0.34 * day : 0.62 - 0.3 * f;
          return pack(between(color, paint(lean, share), (dark ? 0.7 - 0.5 * day : 0.6) * (1 - f)));
        }),
      );
      const still = sum((mood) =>
        mood === "dusk" || mood === "dawn" ? 0.34 : moods[mood].low * 0.94 + 0.05,
      );
      for (let x = 0; x < width; x++) {
        const at = still + 0.8 * sun.glare * Math.exp((-Math.abs(x - sun.x) / height) * 2.6);
        sky.air[x] = pack(ramp[Math.round(Math.min(1, at) * (SKIES - 1))] as Rgb);
      }
      // Dust is the sky's own deepest colour, deeper still.
      dustInk = pack(
        dark ? paint(hues(0.05), 0.09 + 0.17 * day) : paint(mix(hues(0.03), ink, 0.25), 0.72),
      );

      // The disc turns once a day, as nothing so great does, its arms trailing and its
      // companion with it.
      const spin = TURNED - ((hour - RING) / 24) * TURN;
      const [c, s] = [Math.cos(SPIRAL.roll), Math.sin(SPIRAL.roll)];
      const [p, q] = [Math.cos(spin), Math.sin(spin)];
      const flat = 1 / SPIRAL.flat;
      turn[0] = p * c - q * -s * flat;
      turn[1] = p * s - q * c * flat;
      turn[2] = q * c + p * -s * flat;
      turn[3] = q * s + p * c * flat;
      spun = spin;
      const near = sky.star(COMPANION.out, COMPANION.turned);
      beside.x = ((near.x - sky.way.x) / unit) * DETAIL;
      beside.y = ((near.y - sky.way.y) / unit) * DETAIL;
    },
    star(out, turned) {
      const [c, s] = [Math.cos(SPIRAL.roll), Math.sin(SPIRAL.roll)];
      const a = Math.cos(turned - spun) * out * SPIRAL.radius * unit;
      const b = Math.sin(turned - spun) * out * SPIRAL.radius * unit * SPIRAL.flat;
      return { x: sky.way.x + a * c - b * s, y: sky.way.y + a * s + b * c };
    },
    at(i, x, y) {
      const hole = disc[i] as number;
      if (hole >= 0.97) return pearl;
      const rift = 0.4 - 0.3 * day;
      let [lit, warm, veil, thin, lean] = [0, 0, 0, 0, 0];
      const [wx, wy] = [(sky.way.x / unit) * DETAIL, (sky.way.y / unit) * DETAIL];
      const middle = spiral.width / 2;
      const half = companion.width / 2;
      for (let n = i * LOOKS; n < i * LOOKS + LOOKS; n++) {
        const [gx, gy] = [(lookX[n] as number) - wx, (lookY[n] as number) - wy];
        const f = place(field, gx, gy);
        const own = field.light[f] as number;
        const m = place(mist, gx / 4, gy / 4);
        let hides = Math.max(field.dust[f] as number, (mist.dust[m] as number) * rift) / 255;
        let [light, hue] = [own, own * (field.hue[f] as number)];
        const nearer = (plate: Plate, u: number, v: number) => {
          if (u < 0 || v < 0 || u >= plate.width || v >= plate.height) return;
          const at = Math.floor(v) * plate.width + Math.floor(u);
          const cover = (plate.dust[at] as number) / 255;
          const more = plate.light[at] as number;
          light = light * (1 - cover) + more;
          hue = hue * (1 - cover) + more * (plate.hue[at] as number);
          hides = hides * (1 - cover) + cover;
        };
        nearer(companion, gx - beside.x + half, gy - beside.y + half);
        nearer(spiral, gx * turn[0] + gy * turn[1] + middle, gx * turn[2] + gy * turn[3] + middle);
        lit += light;
        warm += hue;
        veil += hides;
        thin += (mist.light[m] as number) * (1 - 0.8 * hides);
        lean += mist.hue[m] as number;
      }
      const dither = threshold(x, y);
      const sunward = Math.hypot(x - sun.x, y - sun.y);
      const at =
        low * (y / height) ** 1.7 +
        (misty * thin) / (255 * LOOKS) +
        (sun.glare > 0 ? sun.glare * Math.exp((-sunward / height) * 3.2) : 0);
      const band = Math.min(
        BANDS - 1,
        Math.floor((lean / (255 * LOOKS)) * (BANDS - 1) + threshold(x + 1, y + 2)),
      );
      let word = (skies[band] as Uint32Array)[
        Math.min(SKIES - 1, Math.floor(at * (SKIES - 1) + dither))
      ] as number;
      const glow = (lit / (255 * LOOKS)) * 1.3;
      const share = 1 - Math.exp(-glow * 3.4);
      const dusty = (veil / LOOKS) * (1 - 0.5 * share) * 0.8;
      if (dusty > 0.02) word = blend(word, dustInk, Math.floor(dusty * 24 + dither) / 24);
      if (glow > 0.008) {
        const hue = warm / Math.max(1, lit) / 255;
        // The faintest warm light goes by way of cream, or it would lie brown on the blue.
        const clean = hue > 0.5 ? lerp(0.5, hue, smooth(0.04, 0.42, glow)) : hue;
        const inks = glows[Math.round(clean * (HUES - 1))] as Uint32Array;
        const own = inks[Math.min(GLOWS - 1, Math.floor(glow * (GLOWS - 1) + dither))] as number;
        word = blend(word, own, Math.min(1, Math.floor(share * 28 + dither) / 28));
      }
      if (sunward < sun.size + 2)
        word = blend(word, sunInk, Math.min(1, Math.max(0, sun.size + 1 - sunward)));
      const string = thread[i] as number;
      if (string > 0 || hole > 0) {
        // The thread is brightest toward the great spiral, and again straight across from it.
        const toward = Math.cos(Math.atan2(y - cy, x - cx) - Math.atan2(sky.way.y, sky.way.x)) ** 2;
        word = blend(
          word,
          toward > 0.5 + 0.5 * (dither - 0.5) ? threadWarm : threadInk,
          string * (0.5 + 0.5 * toward),
        );
        word = blend(word, pearl, hole);
      }
      return word;
    },
  };
  return sky;
}

/** The pixel of a plate that repeats at a place from its first. */
const place = ({ width, height }: Plate, x: number, y: number) => {
  const [px, py] = [Math.floor(x) % width, Math.floor(y) % height];
  return (py < 0 ? py + height : py) * width + (px < 0 ? px + width : px);
};
