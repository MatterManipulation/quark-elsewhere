import { pixelArt } from "@matter/ui";
import { noise, smooth } from "./noise.ts";
import type { Making } from "./sun-making.ts";

/** What a cloud of cool gas looks like: a curtain of hanging threads, a twisted arch on two
 * feet, a long low bridge on many, a feather that leans in a wind, or, seen from
 * above, a long body with barbs. */
export type Form = "curtain" | "arch" | "bridge" | "feather" | "body";

/** Takes one knot of gas: how far along its foot, up and to its side, in pixels of a stage
 * of ordinary size, how bright it is, and where in the slow stream of its thread it is. */
type Put = (along: number, up: number, side: number, light: number, stream: number) => void;

const TURN = Math.PI * 2;
/** Knots lie this close along a thread. */
const STEP = 0.8;

/** Lays a thread's knots down, `at` its places from 0 to 1 along it. */
type Spin = (
  long: number,
  put: Put,
  stream: number,
  at: (t: number) => readonly [along: number, up: number, side: number, light: number],
) => void;

/** Threads of one knot where `sparse` would be, each with the light of all it stands for. */
const spinOf =
  (sparse: number): Spin =>
  (long, put, stream, at) => {
    const all = Math.max(3, Math.ceil(long / STEP));
    const steps = Math.max(3, Math.ceil(all / sparse));
    const each = (all + 1) / (steps + 1);
    for (let k = 0; k <= steps; k++) {
      const [along, up, side, light] = at(k / steps);
      if (up >= 0 && light > 0.004)
        put(along, up, side, light * each, stream + (k * STEP * sparse) / 34);
    }
  };

/** The same gas in a wind that is never still: threads are carried off their lines, part
 * and gather, and thin away in places. */
function torn(seed: number, put: Put): Put {
  const wind = (a: number, b: number, size: number, own: number) =>
    noise(a / size, b / size, 256, seed + own) - 0.5;
  return (along, up, side, light, stream) => {
    // It is held at its feet and freer the higher it stands.
    const free = smooth(0, 16, up);
    const [a, b] = [along + 60, up + 40];
    const x = along + free * (13 * wind(a, b, 24, 11) + 4 * wind(a, b, 8, 12));
    const y = up + free * (9 * wind(a, b, 24, 13) + 4 * wind(a, b, 8, 14));
    const smoke =
      0.55 * noise(x / 13, y / 13, 256, seed + 15) + 0.45 * noise(x / 4.5, y / 4.5, 256, seed + 16);
    put(x, Math.max(0, y), side, light * (0.12 + 1.6 * smooth(0.34, 0.72, smoke)), stream);
  };
}

type Forming = (wide: number, tall: number, seed: number, put: Put, thread: Spin) => Making<void>;

const FORMS: Record<Form, Forming> = {
  *curtain(wide, tall, seed, put, thread) {
    const next = pixelArt.seeded(4100 + seed);
    // Its top is a ragged line, higher in places, and dark hollows rise into it from below.
    const top = (a: number) =>
      tall *
      smooth(0, wide * 0.1, a) *
      smooth(wide, wide * 0.88, a) *
      (0.3 +
        0.62 * smooth(0.2, 0.8, noise(a / 30, 3, 256, seed)) +
        0.2 * noise(a / 6, 5, 256, seed));
    for (let n = 0; n < wide * 9; n++) {
      yield;
      const a = wide * next();
      const high = top(a) * (1 - 0.7 * next() ** 1.7);
      const long = Math.min(high, tall * (0.08 + 0.6 * next() ** 1.5));
      const bright = 0.035 + 0.17 * next() ** 3;
      const [side, slant] = [2.4 * (next() - 0.5), 0.22 * (next() - 0.5)];
      thread(long, put, next(), (t) => {
        const up = high - long * t;
        const hollow = noise(a / 15, up / 19 + 9, 256, seed + 3);
        const full = smooth(0.26, 0.5, hollow + 0.3 * (up / Math.max(8, top(a))) ** 2);
        const lit =
          bright * Math.sin(Math.PI * Math.min(1, 0.12 + t)) ** 0.7 * (0.06 + 0.94 * full);
        return [a + slant * long * t, up, side, lit];
      });
    }
  },

  *arch(wide, tall, seed, put, thread) {
    const next = pixelArt.seeded(4200 + seed);
    const spine = (t: number) => {
      const lean = 7 * Math.sin(t * 4 + seed);
      const up = tall * Math.sin(Math.PI * t) ** 0.62 * (0.86 + 0.22 * noise(t * 5, 1, 256, seed));
      return [wide * (0.06 + 0.88 * t) + lean * Math.sin(Math.PI * t), up] as const;
    };
    // Its threads wind round it like a rope's, loosely, so it opens and closes.
    for (let n = 0; n < 620; n++) {
      yield;
      const [from, long] = [next() * 1.05 - 0.12, 0.06 + 0.3 * next()];
      const [phase, twist] = [TURN * next(), 1.6 + 1.4 * next()];
      const out = 0.15 + 0.95 * Math.sqrt(next());
      const bright = 0.05 + 0.26 * next() ** 3;
      thread(long * (wide + 1.6 * tall), put, next(), (k) => {
        const t = from + long * k;
        if (t < 0 || t > 1) return [0, 0, 0, 0];
        const [along, up] = spine(t);
        const [ahead, higher] = spine(Math.min(1, t + 0.01));
        const slope = Math.hypot(ahead - along, higher - up) || 1;
        const thick = tall * (0.03 + 0.26 * noise(t * 8, 4, 256, seed + 1) ** 1.6);
        const off = out * thick * Math.sin(phase + twist * TURN * t);
        return [
          along - (off * (higher - up)) / slope,
          up + (off * (ahead - along)) / slope,
          out * thick * Math.cos(phase + twist * TURN * t),
          bright * Math.sin(Math.PI * k) ** 0.6,
        ];
      });
    }
    // Gas drips from it, and never far.
    for (let n = 0; n < wide * 2.4; n++) {
      yield;
      const t = 0.08 + 0.84 * next();
      const [along, up] = spine(t);
      const long = up * (0.1 + 0.9 * next() ** 2);
      const bright = 0.03 + 0.13 * next() ** 2;
      const slant = 0.25 * (next() - 0.5);
      thread(long, put, next(), (k) => [
        along + slant * long * k,
        up - long * k,
        0,
        bright * (1 - k) ** 0.6,
      ]);
    }
  },

  *bridge(wide, tall, seed, put, thread) {
    const next = pixelArt.seeded(4300 + seed);
    // It stands on feet of uneven stride, and each span between two is as high as it likes.
    const feet = [0.02, 0.2, 0.31, 0.56, 0.74, 0.97].map((foot) => foot * wide);
    const spans = feet.slice(1).map((to, n) => {
      const from = feet[n] as number;
      return { from, to, high: tall * (0.5 + 0.5 * noise(n * 2.3, 7, 256, seed)) };
    });
    const top = (a: number) =>
      tall *
      smooth(-0.02 * wide, 0.12 * wide, a) *
      smooth(1.02 * wide, 0.86 * wide, a) *
      (0.62 + 0.55 * (noise(a / 38, 3, 256, seed) - 0.3));
    // Its deck: long threads that lie along it and sag a little between its feet.
    for (let n = 0; n < wide * 4.2; n++) {
      yield;
      const a = wide * next();
      const long = 10 + 34 * next() ** 1.5;
      const deep = next() ** 1.6;
      const bright = 0.04 + 0.2 * next() ** 3;
      const [tilt, sag] = [0.16 * (next() - 0.5), 3 * next()];
      thread(long, put, next(), (k) => {
        const along = a + long * (k - 0.5);
        const over = top(along);
        return [
          along,
          over * (1 - 0.42 * deep) + tilt * long * (k - 0.5) - sag * Math.sin(Math.PI * k),
          2 * (deep - 0.5),
          bright * Math.sin(Math.PI * k) ** 0.6 * (1 - 0.5 * deep),
        ];
      });
    }
    // Under it, arches of gas lean from foot to foot, and leave dark hollows between.
    for (const { from, to, high } of spans)
      for (let n = 0; n < (to - from) * 3; n++) {
        yield;
        const [start, much] = [next(), 0.12 + 0.3 * next()];
        const inside = 0.55 + 0.5 * next() ** 0.6;
        const bright = 0.03 + 0.18 * next() ** 3;
        const half = ((to - from) / 2) * (0.86 + 0.2 * inside * next());
        const middle = (from + to) / 2;
        thread((2 * half + high) * much, put, next(), (k) => {
          const t = start + much * (k - 0.5);
          if (t < 0 || t > 1) return [0, 0, 0, 0];
          const turn = Math.PI * t;
          return [
            middle - half * Math.cos(turn),
            Math.min(top(middle), high) * inside * Math.sin(turn) ** 0.55,
            0,
            bright * Math.sin(Math.PI * k) ** 0.6,
          ];
        });
      }
    // Its feet: sheaves of threads that spread where they meet the surface.
    for (const foot of feet)
      for (let n = 0; n < 70; n++) {
        yield;
        const lean = (next() + next() - 1) * 9;
        const high = top(Math.min(wide * 0.9, Math.max(wide * 0.1, foot))) * (0.4 + 0.55 * next());
        const bright = 0.03 + 0.14 * next() ** 2.5;
        thread(high, put, next(), (k) => [
          foot + lean * (1 - k) ** 2 + 0.35 * lean * k,
          high * k,
          0,
          bright * Math.sin(Math.PI * Math.min(1, 0.2 + 0.8 * k)) ** 0.5,
        ]);
      }
  },

  *feather(wide, tall, seed, put, thread) {
    const next = pixelArt.seeded(4400 + seed);
    // Many quills from one long foot, that lean as one and part toward their tips.
    for (let q = 0; q < 26; q++) {
      yield;
      const root = wide * (0.1 + 0.42 * next());
      const reach = tall * (0.3 + 0.8 * next() ** 1.5);
      const curl = 0.25 + 0.45 * next();
      for (let n = 0; n < 34; n++) {
        const [from, long] = [0.8 * next() ** 1.3, 0.15 + 0.4 * next()];
        const side = (next() - 0.5) * tall * 0.3;
        const bright = 0.02 + 0.13 * next() ** 3;
        thread(long * reach * 1.2, put, next(), (k) => {
          const t = Math.min(1.1, from + long * k);
          const off = side * t * t;
          return [
            root + reach * curl * t ** 2 + off,
            reach * (t - 0.14 * t ** 3) - 0.3 * Math.abs(off),
            2 * (q % 3) - 2,
            bright * Math.sin(Math.PI * k) ** 0.5 * smooth(1.1, 0.5, t),
          ];
        });
      }
    }
  },

  *body(wide, tall, seed, put, thread) {
    const next = pixelArt.seeded(4500 + seed);
    const thick = (a: number) =>
      (2 + 7 * noise(a / 23, 2, 256, seed) ** 1.4) * smooth(0, 16, a) * smooth(wide, wide - 16, a);
    const middle = (a: number) =>
      16 * (noise(a / 34, 6, 256, seed + 1) - 0.5) + 3 * (noise(a / 9, 6, 256, seed + 3) - 0.5);
    // Threads run along it, a little askew.
    for (let n = 0; n < wide * 3; n++) {
      yield;
      const a = wide * next();
      const long = 7 + 26 * next();
      const [off, lift] = [1.5 * (next() + next() - 1), 0.35 + 0.5 * next()];
      const bright = 0.2 + 0.4 * next() ** 2;
      // Here and there it is thin enough to see through.
      const whole = smooth(0.12, 0.42, noise(a / 17, 8, 256, seed + 2));
      thread(long, put, next(), (k) => {
        const along = a + long * (k - 0.5);
        return [
          along,
          tall * lift,
          middle(along) + thick(along) * off + 3.4 * (k - 0.5),
          bright * (0.15 + 0.85 * whole) * Math.sin(Math.PI * k) ** 0.6,
        ];
      });
    }
    // Its barbs reach down to the surface on either side, all leaning one way.
    for (let a = 9; a < wide - 9; a += 8 + 22 * next()) {
      yield;
      const side = next() < 0.5 ? -1 : 1;
      const reach = 5 + 13 * next();
      for (let n = 0; n < 11; n++) {
        const [start, spread] = [a + 5 * next(), 0.5 + 0.7 * next()];
        const bright = 0.08 + 0.22 * next();
        thread(reach * 1.3, put, next(), (k) => [
          start + reach * k * spread,
          tall * 0.6 * (1 - k),
          middle(start) + side * reach * k * (0.7 + 0.5 * (n / 11)),
          bright * (1 - k) ** 0.8,
        ]);
      }
    }
  },
};

/** Forms a prominence, with one knot in `sparse` of those an ordinary stage needs. */
export const formed = (
  form: Form,
  wide: number,
  tall: number,
  seed: number,
  sparse: number,
  put: Put,
) => FORMS[form](wide, tall, seed, form === "body" ? put : torn(seed, put), spinOf(sparse));
