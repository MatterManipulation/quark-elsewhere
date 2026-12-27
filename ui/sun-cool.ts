import { noise, smooth } from "./noise.ts";
import type { Point } from "./sun-field.ts";
import { type Form, formed } from "./sun-forms.ts";
import type { Making } from "./sun-making.ts";
import { COOL, HOT, KINDS, MILD, WARM } from "./sun-plates.ts";
import { ORDINARY, onSun, type View } from "./sun-view.ts";

/** Cool gas held up over the line between two polarities: a prominence, glowing beyond
 * the Sun's edge, and a filament, dark, in front of its face. */
interface Prominence {
  form: Form;
  /** Hours it is there from and to; the day is a circle. */
  from: number;
  to: number;
  /** Where its foot runs, as longitudes and latitudes. */
  path: readonly (readonly [longitude: number, latitude: number])[];
  /** How high it stands, in solar radii. */
  height: number;
  /** It ends by letting go of the Sun, not by draining away. */
  erupts?: boolean;
}

export const PROMINENCES: readonly Prominence[] = [
  {
    form: "arch",
    from: 22.8,
    to: 6.8,
    path: [
      [88, -13],
      [91, 7],
    ],
    height: 0.13,
  },
  {
    form: "curtain",
    from: 1,
    to: 11,
    path: [
      [91, 73],
      [90, 58],
      [91, 41],
    ],
    height: 0.135,
  },
  {
    form: "body",
    from: 8.4,
    to: 17.6,
    path: [
      [2, 41],
      [22, 45],
      [44, 43],
      [60, 50],
      [76, 53],
    ],
    height: 0.02,
  },
  {
    // Where the dark body on the face runs over the Sun's edge, it is seen to glow.
    form: "bridge",
    from: 11.2,
    to: 18.6,
    path: [
      [91, 82],
      [90, 64],
      [91, 47],
    ],
    height: 0.085,
  },
  {
    form: "body",
    from: 15.6,
    to: 1.2,
    path: [
      [4, 33],
      [24, 37],
      [40, 30],
      [56, 32],
    ],
    height: 0.02,
  },
  {
    // The evening's great one: it lets go, and an arcade of loops lights up where it stood.
    form: "arch",
    from: 16.6,
    to: 20.1,
    path: [
      [89, 35],
      [91, 20],
      [89, 3],
    ],
    height: 0.17,
    erupts: true,
  },
  {
    form: "feather",
    from: 19,
    to: 2.6,
    path: [
      [90, 62],
      [91, 46],
    ],
    height: 0.12,
  },
];
/** How long an eruption takes, in hours. */
const LETS_GO = 1.1;

export interface Sheet extends Prominence {
  /** Its knots of gas, `KNOT` numbers each: where along it, counted in `ground`, how high,
   * how far to its side, how bright, how far along the slow stream of its thread, how
   * much it rises when its middle does, and how much of a whole knot it is. */
  knots: Float32Array;
  /** How many knots of an ordinary stage each stands for. */
  sparse: number;
  /** The ground under it in short straight parts, `PART` numbers each: where one begins, the
   * way over it, and the ways across and along it, a solar radius long. */
  ground: Float64Array;
  /** The threads long enough for gas to be seen moving along: the first knot of each, and
   * the one after its last. */
  threads: Uint32Array;
}
export const KNOT = 7;
const PART = 12;
/** How many knots a thread has at least, for gas to be seen moving along it. */
const LONG = 14;
/** How far apart knots may be drawn as a prominence lets go, in pixels of an ordinary stage,
 * and the most that take the place of one: farther apart, they are of two threads. */
const FINE = 0.8;
const MOST_FINE = 8;
/** How much higher a prominence is drawn as it lets go, and how far its middle rises, in
 * solar radii, while there is still much of it to see. */
const DRAWN = { higher: 1.7, rises: 0.12 } as const;
/** At most this many knots are laid at once. */
const PIECE = 4000;

/** A part of a prominence. */
export interface Piece {
  sheet: Sheet;
  n: number;
  last: boolean;
}

/** Whether a prominence is there at an hour. */
export const isThere = ({ from, to }: Prominence, hour: number) =>
  (hour - from + 24) % 24 <= (to - from + 24) % 24;

/** Whether a knot goes on with the thread of the one before it, by where in their streams
 * they are. Along a thread its stream goes on; to the next one it leaps. */
const follows = (before: number, own: number, sparse: number) =>
  (own - before + 1) % 1 < 0.03 * sparse;

/** The knots of a prominence that will let go, with finer ones where it is drawn out then,
 * which share the light, so that no thread parts into dashes. `step` and `tall` are how long
 * a part of its ground is and how high it stands, in pixels of an ordinary stage. */
function finer(knots: readonly number[], step: number, tall: number, sparse: number): number[] {
  const all = knots.slice(0, KNOT);
  for (let o = KNOT; o < knots.length; o += KNOT) {
    const before = knots.slice(o - KNOT, o);
    const knot = knots.slice(o, o + KNOT);
    const by = knot.map((own, k) => own - (before[k] as number)) as [number, number, ...number[]];
    const up = by[1] * tall * DRAWN.higher + (by[5] as number) * DRAWN.rises * ORDINARY;
    const parts = Math.ceil(Math.hypot(by[0] * step, up) / (FINE * sparse));
    // Its stream starts again at 1, and there one knot stands for itself.
    const isOne = (by[4] as number) > 0 && follows(before[4] as number, knot[4] as number, sparse);
    if (!isOne || parts < 2 || parts > MOST_FINE) {
      all.push(...knot);
      continue;
    }
    for (let n = parts - 1; n >= 0; n--)
      for (let k = 0; k < KNOT; k++) {
        const own = knot[k] as number;
        // Its light and what it stands for are shared out; all else goes evenly.
        all.push(k === 3 || k === 6 ? own / parts : own - ((by[k] as number) * n) / parts);
      }
  }
  return all;
}

export function* sheetOf(view: View, prominence: Prominence): Making<Sheet> {
  const p = PROMINENCES.indexOf(prominence);
  const { path } = prominence;
  const STEPS = 60;
  const places = Array.from({ length: STEPS + 1 }, (_, k): Point => {
    const at = (k / STEPS) * (path.length - 1);
    const i = Math.min(path.length - 2, Math.floor(at));
    const t = at - i;
    // A smooth curve through its places (Catmull–Rom), never quite where they say.
    const through = (axis: 0 | 1) => {
      const [o, a, b, c] = [i - 1, i, i + 1, i + 2].map(
        (n) => (path[Math.min(path.length - 1, Math.max(0, n))] as readonly number[])[axis],
      ) as [number, number, number, number];
      const wave = 2.2 * (noise(at * 1.9 + 7 * axis, p, 256, 61) - 0.5);
      return (
        a + 0.5 * t * (b - o + t * (2 * o - 5 * a + 4 * b - c + t * (3 * (a - b) + c - o))) + wave
      );
    };
    return onSun(view, through(0), through(1));
  });
  let long = 0;
  const ground = Float64Array.from(
    places.slice(1).flatMap(([x, y, z], k) => {
      const [a, b, c] = places[k] as Point;
      const [dx, dy, dz] = [x - a, y - b, z - c];
      const own = Math.hypot(dx, dy, dz);
      long += own;
      const across = [b * dz - c * dy, c * dx - a * dz, a * dy - b * dx];
      return [a, b, c, dx, dy, dz, ...[...across, dx, dy, dz].map((value) => value / own)];
    }),
  );
  const [wide, tall] = [long * ORDINARY, prominence.height * ORDINARY];
  // On a small stage the knots of an ordinary one would lie several to a pixel.
  const sparse = Math.max(1, Math.floor(ORDINARY / view.radius));
  const formedKnots: number[] = [];
  yield* formed(prominence.form, wide, tall, p * 7 + 60, sparse, (along, up, side, light, at) => {
    const s = Math.min(1, Math.max(0, along / wide));
    const arch = Math.sin(Math.PI * s) ** 0.9;
    formedKnots.push(s * STEPS, up / tall, side / ORDINARY, light, at % 1, arch, 1);
  });
  const knots = prominence.erupts ? finer(formedKnots, wide / STEPS, tall, sparse) : formedKnots;
  const stream = (k: number) => knots[k * KNOT + 4] as number;
  const threads: number[] = [];
  const many = knots.length / KNOT;
  let first = 0;
  for (let k = 1; k <= many; k++) {
    if (k < many && follows(stream(k - 1), stream(k), sparse)) continue;
    if ((k - first) * sparse >= LONG) threads.push(first, k);
    first = k;
  }
  return {
    ...prominence,
    ground,
    sparse,
    knots: Float32Array.from(knots),
    threads: Uint32Array.from(threads),
  };
}

/** How bright a stream of gas is, by how far along it: it comes in slow waves. */
const WAVES = Float32Array.from(
  { length: 64 },
  (_, k) => 0.78 + 0.34 * Math.sin((k / 64) * Math.PI * 2),
);

/** One slow breath, finely enough that no gas is seen to step. */
const BREATHS = 1024;
const BREATH = Float32Array.from(
  { length: BREATHS },
  (_, k) => 0.008 * Math.sin((k / BREATHS) * Math.PI * 2),
);

/** A prominence as it stands at an hour, `sway` turns through its slow breath: how much of
 * its gas is there, and what puts the place of the knot whose numbers begin at `k`, as we see
 * it, in `spot`. */
export function posed(sheet: Sheet, hour: number, sway: number) {
  const { from, to, height: tall, erupts, ground, knots } = sheet;
  const lasts = (to - from + 24) % 24;
  const age = (hour - from + 24) % 24;
  const left = lasts - age;
  const go = erupts ? smooth(LETS_GO, 0, left) : 0;
  const slow = erupts ? smooth(LETS_GO + 1.6, LETS_GO * 0.6, left) : 0;
  const much = smooth(0, 1.5, age) * (erupts ? 1 - smooth(0.45, 1, go) : smooth(0, 1.5, left));
  // It goes on growing as long as it stands.
  const high = tall * (0.72 + 0.28 * Math.sqrt(age / lasts));
  const spot = new Float64Array(3);
  const last = ground.length / PART - 1;
  const [grows, rises] = [1 + 0.3 * slow + 0.5 * go, 0.03 * slow + 0.3 * go * go];
  const place = (k: number) => {
    const along = knots[k] as number;
    const h = knots[k + 1] as number;
    const i = Math.min(last, Math.floor(along));
    const t = along - i;
    const g = i * PART;
    // Its side lies on the surface, across the way its foot runs.
    const side = (knots[k + 2] as number) * (1 + 2 * go);
    const turn = sway + (0.8 * along) / (last + 1) + h * 0.35;
    const breath = h * (BREATH[Math.floor(turn * BREATHS) & (BREATHS - 1)] as number);
    // Its middle rises first while its ends hold on, so it opens into an arch.
    const up = 1 + (0.004 + h * high) * grows + (knots[k + 5] as number) * rises;
    for (let axis = 0; axis < 3; axis++)
      spot[axis] =
        ((ground[g + axis] as number) + (ground[g + 3 + axis] as number) * t) * up +
        (ground[g + 6 + axis] as number) * side +
        (ground[g + 9 + axis] as number) * breath;
  };
  return { much: much * (1 - 0.5 * go), place, spot };
}

/** Lays the prominences into the light, a piece at a call. */
export function hangerOf(view: View, sheets: readonly Sheet[], face: Uint8Array) {
  const { width, height, cx, cy, radius } = view;
  /** How much gas hangs before each pixel, and which have any. */
  const veil = new Float32Array(width * height);
  const veiled: number[] = [];
  /** A knot is as wide as the stage is large, so threads never part into stitches. */
  const wide = Math.max(1, radius / ORDINARY);
  const thin = Math.min(1, radius / ORDINARY);
  const lay = (x: number, y: number, z: number, light: number) => {
    if (z < 0 && x * x + y * y < 1) return;
    const sx = cx + x * radius - 0.5;
    const sy = cy - y * radius - 0.5;
    const last = Math.min(width - 1, Math.floor(sx + wide));
    const low = Math.min(height - 1, Math.floor(sy + wide));
    for (let py = Math.max(0, Math.ceil(sy - wide)); py <= low; py++) {
      const down = light * thin * (1 - Math.abs(py - sy) / wide);
      for (let px = Math.max(0, Math.ceil(sx - wide)); px <= last; px++) {
        const i = py * width + px;
        if (veil[i] === 0) veiled.push(i);
        veil[i] = (veil[i] as number) + down * (1 - Math.abs(px - sx) / wide) + 1e-9;
      }
    }
  };

  /** The pieces of those that are there at an hour. */
  const there = (hour: number) =>
    sheets
      .filter((sheet) => isThere(sheet, hour))
      .flatMap((sheet) => {
        const many = Math.ceil(sheet.knots.length / KNOT / PIECE);
        return Array.from({ length: many }, (_, n): Piece => ({ sheet, n, last: n === many - 1 }));
      });

  /** Lays one piece as it is at an hour into `sum`: `sway` is how far through a slow breath
   * its gas is, in turns. Only its prominence's last shows it. */
  const hang = ({ sheet, n, last }: Piece, hour: number, sway: number, sum: Float32Array) => {
    const { form, knots } = sheet;
    // A round the clock's jump cut short may have left some gas behind.
    if (n === 0) {
      for (const i of veiled) veil[i] = 0;
      veiled.length = 0;
    }
    const { much, place, spot } = posed(sheet, hour, sway);
    const end = Math.min(knots.length, (n + 1) * PIECE * KNOT);
    for (let k = n * PIECE * KNOT; k < end; k += KNOT) {
      const wave = WAVES[
        Math.floor((((knots[k + 4] as number) + sway * 3 + hour * 5) % 1) * 64)
      ] as number;
      place(k);
      const light = (knots[k + 3] as number) * much * wave;
      lay(spot[0] as number, spot[1] as number, spot[2] as number, light);
    }
    if (!last) return;
    // Seen from above it is thick; one that stands beyond the edge hides little before it.
    const most = form === "body" ? 0.92 : 0.3;
    for (const i of veiled) {
      const at = i * KINDS;
      const gas = veil[i] as number;
      const through = Math.exp(-1.6 * gas);
      veil[i] = 0;
      if (face[i] === 1) {
        // In front of the bright face it takes light away, and gives back a little.
        for (let kind = COOL; kind < KINDS; kind++)
          sum[at + kind] = (sum[at + kind] as number) * (1 - most * (1 - through));
        sum[at + COOL] = (sum[at + COOL] as number) + 0.03 * (1 - through);
        continue;
      }
      // Beyond the edge it glows, red where thin and gold where thick, and hides what is
      // behind it.
      sum[at + COOL] = (sum[at + COOL] as number) + 0.85 * (1 - through);
      sum[at + WARM] = (sum[at + WARM] as number) + 0.95 * (1 - through) ** 3;
      sum[at + MILD] = (sum[at + MILD] as number) * (0.25 + 0.75 * through);
      sum[at + HOT] = (sum[at + HOT] as number) * (0.25 + 0.75 * through);
    }
    veiled.length = 0;
  };
  return { there, hang };
}
