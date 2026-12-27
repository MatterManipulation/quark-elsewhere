import { pixelArt } from "@matter/ui";
import { noise, smooth, sweep } from "./noise.ts";

const { hash, seeded } = pixelArt;

/** The sea as a place, measured in depths of the ice over the eye: x to the right,
 * up from the eye, z away from it. The ice hangs at 1 and the floor lies at `FLOOR`. */
export const FLOOR = -1.02;
/** How far off the last things are that can still be told from the water. */
export const FAR = 15;

/** Where the eye looks from: a pixel's place on the stage gives its line of sight. */
export interface View {
  width: number;
  height: number;
  /** The point straight ahead. */
  x: number;
  y: number;
  /** Pixels a thing of size 1 takes up at a distance of 1. */
  eye: number;
}

/** The cracks, each a line in the ice from [x, z] to [x, z], and how wide it stands open. */
const CRACKS: readonly { wide: number; line: readonly (readonly [number, number])[] }[] = [
  {
    wide: 0.12,
    line: [
      [-1.9, 0.4],
      [-0.9, 1.8],
      [-0.2, 3.1],
      [0.42, 4.5],
      [0.3, 6.2],
      [1.15, 8],
      [1.2, 10.5],
      [2.4, 13],
      [2.6, 16],
    ],
  },
  {
    wide: 0.055,
    line: [
      [0.42, 4.5],
      [1.5, 5.3],
      [3.2, 5.5],
      [5.5, 6.8],
      [10, 7.3],
    ],
  },
  {
    wide: 0.055,
    line: [
      [0.42, 4.5],
      [-0.85, 5.6],
      [-3.2, 6.3],
      [-6, 8.7],
      [-10, 9.3],
    ],
  },
  // Where the bell was let down.
  {
    wide: 0.12,
    line: [
      [-1.2, 5.72],
      [-0.85, 5.6],
      [-0.5, 5.4],
    ],
  },
  {
    wide: 0.05,
    line: [
      [-0.9, 1.8],
      [-2.2, 2.9],
      [-3.2, 4.4],
      [-5.6, 5.3],
      [-10, 5.7],
    ],
  },
  {
    wide: 0.055,
    line: [
      [0.4, 0.5],
      [1.5, 2.1],
      [2.5, 3.3],
      [4.6, 3.8],
      [8, 3.5],
    ],
  },
  {
    wide: 0.06,
    line: [
      [1.15, 8],
      [3.5, 9.4],
      [6.5, 9.7],
      [10, 11],
    ],
  },
  {
    wide: 0.07,
    line: [
      [-10, 12.6],
      [-4, 11.6],
      [1.6, 12],
      [10, 13.4],
    ],
  },
];

/** The ice as a map of squares, `CELL` across, seen from above. */
const CELL = 0.05;
const WIDE = 400;
const DEEP = 330;
const EDGE = 10;
const place = (x: number, z: number) => {
  const [column, row] = [Math.floor((x + EDGE) / CELL), Math.floor(z / CELL)];
  return column < 0 || row < 0 || column >= WIDE || row >= DEEP ? -1 : row * WIDE + column;
};
/** What a map says between its squares. */
const between = (map: Float32Array, x: number, z: number) => {
  const u = Math.min(WIDE - 1.001, Math.max(0, (x + EDGE) / CELL - 0.5));
  const v = Math.min(DEEP - 1.001, Math.max(0, z / CELL - 0.5));
  const [column, row] = [Math.floor(u), Math.floor(v)];
  const [fu, fv, i] = [u - column, v - row, row * WIDE + column];
  const top = (map[i] as number) * (1 - fu) + (map[i + 1] as number) * fu;
  const low = (map[i + WIDE] as number) * (1 - fu) + (map[i + WIDE + 1] as number) * fu;
  return top * (1 - fv) + low * fv;
};

/** How far each square of the ice is from the nearest crack, in widths of that crack
 * and in lengths. */
function crackMaps() {
  const widths = new Float32Array(WIDE * DEEP).fill(99);
  const lengths = new Float32Array(WIDE * DEEP).fill(9);
  const next = seeded(0x1ce);
  for (const { wide, line } of CRACKS) {
    // Ice breaks unevenly: every stretch is bent at its middle, and its halves again.
    let points = line.map((point) => [...point] as [number, number]);
    for (let round = 0, bend = 0.17; round < 4; round++, bend *= 0.62)
      points = points.flatMap((to, index) => {
        const from = points[index - 1];
        if (!from) return [to];
        const off = (next() - 0.5) * 2 * bend * Math.hypot(to[0] - from[0], to[1] - from[1]);
        const long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
        const middle: [number, number] = [
          (from[0] + to[0]) / 2 - ((to[1] - from[1]) / long) * off,
          (from[1] + to[1]) / 2 + ((to[0] - from[0]) / long) * off,
        ];
        return [middle, to];
      });
    const reach = 0.9;
    for (let n = 1; n < points.length; n++) {
      const [ax, az] = points[n - 1] as [number, number];
      const [bx, bz] = points[n] as [number, number];
      const [dx, dz] = [bx - ax, bz - az];
      const long = dx * dx + dz * dz || 1;
      const own = wide * (0.55 + 0.9 * noise(n * 0.37, wide * 90, 256, 5));
      const [x0, x1] = [Math.min(ax, bx) - reach, Math.max(ax, bx) + reach];
      const [z0, z1] = [Math.min(az, bz) - reach, Math.max(az, bz) + reach];
      for (let row = Math.max(0, Math.floor(z0 / CELL)); row < Math.min(DEEP, z1 / CELL); row++)
        for (
          let column = Math.max(0, Math.floor((x0 + EDGE) / CELL));
          column < Math.min(WIDE, (x1 + EDGE) / CELL);
          column++
        ) {
          const [x, z] = [(column + 0.5) * CELL - EDGE, (row + 0.5) * CELL];
          const f = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / long));
          const far = Math.hypot(x - ax - dx * f, z - az - dz * f);
          const i = row * WIDE + column;
          if (far < (lengths[i] as number)) lengths[i] = far;
          if (far / own < (widths[i] as number)) widths[i] = far / own;
        }
    }
  }
  return { widths, lengths };
}

/** Each square with its neighbours', `by` to either side. */
function spread(map: Float32Array, by: number): Float32Array {
  let from = map;
  for (const [step, size, lines, stride] of [
    [1, WIDE, DEEP, WIDE],
    [WIDE, DEEP, WIDE, 1],
  ] as const) {
    const to = new Float32Array(map.length);
    for (let line = 0; line < lines; line++) {
      const first = line * stride;
      let sum = 0;
      for (let n = -by; n < size; n++) {
        if (n + by < size) sum += from[first + (n + by) * step] as number;
        if (n - by - 1 >= 0) sum -= from[first + (n - by - 1) * step] as number;
        if (n >= 0) to[first + n * step] = sum / (by * 2 + 1);
      }
    }
    from = to;
  }
  return from;
}

const JITTER = (() => {
  const next = seeded(0xce11);
  return Float32Array.from({ length: 65536 }, next);
})();
/** What `cell` found last: how far the middle of the cell is, squared, how far the border
 * with the next one, where in the cell it is and which cell, 0 to 1. All in cells. */
const found = { far: 0, edge: 0, x: 0, z: 0, id: 0, own: 0 };
/** Finds the cell a place is in, as ice and salt break the plane into cells. */
export function cell(x: number, z: number, seed: number) {
  const [column, row] = [Math.floor(x), Math.floor(z)];
  let [best, second, bx, bz, which] = [9, 9, 0, 0, 0];
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      const n = (((row + dz) * 157 + seed * 1009) ^ ((column + dx) * 7919)) & 65535;
      const ox = column + dx + 0.14 + 0.72 * (JITTER[n] as number) - x;
      const oz = row + dz + 0.14 + 0.72 * (JITTER[(n + 31337) & 65535] as number) - z;
      const far = ox * ox + oz * oz;
      if (far < best) {
        second = best;
        [best, bx, bz, which] = [far, ox, oz, n];
      } else if (far < second) second = far;
    }
  found.far = best;
  found.edge = Math.sqrt(second) - Math.sqrt(best);
  found.x = bx;
  found.z = bz;
  found.id = JITTER[(which * 13 + 7) & 65535] as number;
  found.own = JITTER[(which * 29 + 3) & 65535] as number;
  return found;
}

/** Great keels of ice that hang down, and hollows that go up into it: where, how wide
 * across and along, and how deep. */
const KEELS = [
  { x: 2.3, z: 4.3, wide: 0.55, long: 0.34, deep: 0.36 },
  { x: -2.1, z: 4.0, wide: 0.7, long: 0.4, deep: 0.3 },
  { x: -1.4, z: 5.6, wide: 0.9, long: 0.3, deep: 0.2 },
  { x: 3.6, z: 7.6, wide: 1.4, long: 0.4, deep: 0.36 },
  { x: -4.2, z: 8.2, wide: 1.6, long: 0.5, deep: 0.42 },
  { x: -1.2, z: 9.6, wide: 1.2, long: 0.4, deep: 0.26 },
  { x: 1.35, z: 3.1, wide: 0.34, long: 0.24, deep: -0.4 },
  { x: -1.05, z: 3.5, wide: 0.42, long: 0.3, deep: -0.42 },
  { x: 2.3, z: 6.3, wide: 0.6, long: 0.42, deep: -0.4 },
  { x: -2.9, z: 6.1, wide: 0.7, long: 0.4, deep: -0.42 },
] as const;

/** A mound on the floor: where, how wide and how high. */
export interface Mound {
  x: number;
  z: number;
  wide: number;
  high: number;
}

/** A lake at the bottom of the sea: the brine that sinks out of the ice is so much
 * heavier than the water that it lies in a hollow of the floor, with a shore of its own.
 * Toward the eye it brims over, and the salt it leaves has built a stair of pans. */
const POOL = { x: 0.1, z: 4.85, wide: 1.72, long: 1.75, level: -1.04 } as const;
/** How far each pan lies under the one it is filled from, and how much further out. */
const PAN = { drop: 0.036, out: 0.165 } as const;
interface Pan {
  x: number;
  z: number;
  wide: number;
  long: number;
  up: number;
}

/** What stops the light on its way down: something long that swims level. */
export interface Shade {
  x: number;
  up: number;
  z: number;
  half: number;
}

/** How far apart the points are at which the light in the water is worked out, in pixels. */
const GRID = 4;
const NEAR_PART = 4.4;

/** The ice, the floor and the light that falls between them. */
export function makeSea(view: View, mounds: readonly Mound[]) {
  // An upright stage sees less to the sides, so its lake is narrower, and nearer.
  const narrow = view.height > view.width ? 0.5 : 1;
  const pool = narrow < 1 ? { ...POOL, z: 4.1, wide: POOL.wide * narrow } : POOL;
  const { widths, lengths } = crackMaps();

  /** How far the ice hangs below its own level at a place, or goes up into it. */
  const hangs = (x: number, z: number) => {
    const crack = between(lengths, x, z);
    const broad = sweep(x * 0.7, z * 0.7, 3, 11) - 0.42;
    const bend = sweep(x * 1.9, z * 1.9, 2, 13) - 0.5;
    // Water that streams along ice melts it into hollows, with a sharp edge between each
    // and the next. Great ones hold small ones.
    const great = cell(x * 1.55 + bend * 0.9, z * 1.9 - bend * 0.7, 3).far;
    const small = cell(x * 5.2 + bend * 2, z * 6 + bend, 5).far;
    // The tide works the two sides of a crack against each other, and crushed ice
    // piles up along both: a pair of ridges, as all over Europa.
    const rough = 0.4 + 1.1 * sweep(x * 2.2, z * 2.2, 2, 17);
    const ridges =
      0.12 * Math.exp(-(((crack - 0.27) / 0.085) ** 2)) * rough +
      0.06 * Math.exp(-(((crack - 0.5) / 0.08) ** 2)) * rough;
    let keels = 0;
    for (const { x: kx, z: kz, wide, long, deep } of KEELS) {
      const far = ((x - kx) / wide) ** 2 + ((z - kz) / long) ** 2;
      if (far < 5) keels += deep * Math.exp(-far * 1.3) * (0.8 + bend * 0.8);
    }
    return (
      broad * 0.24 +
      (Math.min(great, 0.6) - 0.25) * 0.34 +
      (Math.min(small, 0.6) - 0.25) * 0.055 +
      ridges +
      keels -
      0.12 * smooth(0.16, 0.05, crack)
    );
  };
  /** What is in the ice at a place: how its facets catch the light, about −0.5 to 0.5,
   * and how bright a fracture or an edge is there, 0 to 1. `fine` is a pixel's size. */
  const holds = (x: number, z: number, fine: number) => {
    const bend = sweep(x * 1.9, z * 1.9, 2, 13) - 0.5;
    const facet = cell(x * 5.2 + bend * 2, z * 6 + bend, 5);
    const angle = facet.id * 6.28;
    const plane =
      (facet.own - 0.5) * 0.4 + (facet.x * Math.cos(angle) + facet.z * Math.sin(angle)) * 0.85;
    // An edge shows only where it is turned to the light.
    const caught = smooth(0.4, 0.75, sweep(x * 3.3, z * 3.3, 2, 25));
    const rim = smooth(fine * 11, fine * 2, facet.edge) * (0.12 + 0.88 * caught);
    // Old breaks go deep into it, each a sheet that shines along one side.
    const crack = cell(x * 0.95 + bend * 0.5, z * 1.25 + 3, 7);
    const kept = smooth(0.42, 0.62, sweep(x * 1.4, z * 1.4, 2, 21));
    const line = smooth(fine * 3.4, fine * 1.2, crack.edge) * kept;
    const sheet = crack.id > 0.45 ? 0.5 * Math.exp(-crack.edge * 9) * kept : 0;
    return { plane, shine: Math.max(rim * 0.5, line, sheet * (0.6 + 0.4 * facet.own)) };
  };

  /** How far out from the middle of the lake a place is: its shore is at 1. */
  const shores = (x: number, z: number) =>
    Math.hypot((x - pool.x) / pool.wide, (z - pool.z) / pool.long) +
    (sweep(x * 1.15, z * 1.15, 2, 43) - 0.5) * 0.75;
  /** How high the floor stands at a place. */
  const stands = (x: number, z: number) => {
    let up = FLOOR + 0.012 * x * x * smooth(9, 3, z);
    up += (sweep(x * 0.9, z * 0.9, 3, 23) - 0.45) * 0.24;
    up += (sweep(x * 4.5, z * 4.5, 2, 29) - 0.5) * 0.05;
    const shore = shores(x, z);
    up += (pool.level + 0.03 - up) * smooth(1.5, 1.05, shore);
    // It is let into the floor, and toward the eye the ground falls away under its pans.
    up -= 0.2 * smooth(1.02, 0.9, shore);
    const valley = (Math.abs(x - pool.x) + (sweep(x * 1.3, z * 1.3, 2, 49) - 0.5) * 0.7) / narrow;
    up -= 0.55 * smooth(1.25, 0.7, valley) * smooth(pool.z - 0.7, pool.z - 1.7, z);
    for (const { x: mx, z: mz, wide, high } of mounds) {
      const far = ((x - mx) ** 2 + (z - mz) ** 2) / (wide * wide);
      if (far < 6)
        up += high * Math.exp(-far) * (0.86 + 0.5 * (sweep(x * 2.4, z * 2.4, 3, 31) - 0.5));
    }
    return up;
  };
  /** Salt grows outward from where the brine runs over, so every pan is round toward the
   * eye, and those nearer the lake stand higher and lie over the ones they fill. */
  const pans: Pan[] = [];
  for (let ring = 0; ring < 7; ring++)
    for (let n = -11; n <= 11; n++) {
      const own = ring * 23 + n + 11;
      const angle = (n + (ring % 2) / 2 + (hash(own, 561) - 0.5) * 0.4) * 0.19 * (1 - ring * 0.05);
      const out = 1.02 + ring * PAN.out + (hash(own, 562) - 0.5) * 0.03;
      const at = (far: number) =>
        [
          pool.x + Math.sin(angle) * pool.wide * far,
          pool.z - Math.cos(angle) * pool.long * far,
        ] as const;
      let far = out;
      for (let round = 0; round < 3; round++) far += out - shores(...at(far));
      const [x, z] = at(far);
      const up = pool.level - PAN.drop * (ring + 0.75 + 0.5 * hash(own, 564));
      pans.push({ x, z, wide: 0.21 + 0.1 * hash(own, 563), long: 0.29, up });
    }
  /** The pans that may reach into each square of the floor, the highest first. */
  const SQUARE = 0.15;
  const squares = new Map<number, number[]>();
  const square = (x: number, z: number) => Math.floor(z / SQUARE) * 1024 + Math.floor(x / SQUARE);
  pans.sort((a, b) => b.up - a.up);
  for (const [index, { x, z, wide, long }] of pans.entries()) {
    const [aside, along] = [wide + 0.08, long + 0.08];
    for (let row = Math.floor((z - along) / SQUARE); row * SQUARE < z + along; row++)
      for (let column = Math.floor((x - aside) / SQUARE); column * SQUARE < x + aside; column++) {
        const own = row * 1024 + column;
        squares.set(own, [...(squares.get(own) ?? []), index]);
      }
  }
  /** The brine at a place: how high its surface is, how deep it is there, 0 at a rim, and in
   * which pan, or 0 for the lake itself. Nothing where the floor is dry. */
  const brims = (x: number, z: number) => {
    if (z > pool.z + pool.long * 1.5) return;
    const out = shores(x, z);
    if (out < 1) return { up: pool.level, deep: 1 - out, pan: 0 };
    if (z > pool.z - 0.5) return;
    const near = squares.get(square(x, z));
    if (!near) return;
    const bend = (sweep(x * 5, z * 5, 2, 47) - 0.5) * 0.16;
    for (const index of near) {
      const { x: px, z: pz, wide, long, up } = pans[index] as Pan;
      const far = ((x + bend - px) / wide) ** 2 + ((z + bend - pz) / long) ** 2;
      if (far < 1) return { up, deep: 1 - far, pan: index + 1 };
    }
    return;
  };

  // The light that comes through the ice, just under it and further down, where it has spread.
  let sharp: Float32Array = new Float32Array(WIDE * DEEP);
  let soft: Float32Array = sharp;
  let light = { lean: 0, strong: 0 };
  /** Light comes a little toward the eye, so the shafts stand before what they light. */
  const TOWARD = 0.22;
  /** Lets the light of an hour in: how it leans, how strong it is and how far the cracks stand open. */
  const letIn = (lean: number, strong: number, open: number) => {
    light = { lean, strong };
    const through = new Float32Array(WIDE * DEEP);
    for (let row = 0; row < DEEP; row++)
      for (let column = 0; column < WIDE; column++) {
        const i = row * WIDE + column;
        const off = (widths[i] as number) / open;
        if (off > 3) continue;
        // Ice bridges a crack here and there, so its light comes down in separate shafts.
        const gaps = smooth(0.4, 0.62, noise(column * 0.1, row * 0.1, 256, 37));
        const fine = smooth(0.3, 0.6, noise(column * 0.31, row * 0.31, 256, 39));
        through[i] = Math.exp(-off * off) * (0.05 + 1.7 * gaps * (0.25 + 0.75 * fine));
      }
    sharp = spread(through, 1);
    soft = spread(spread(through, 1), 1);
  };
  /** The light that reaches a place in the water, 0 to about 1. */
  const reaches = (x: number, up: number, z: number) => {
    const fall = Math.max(0, 1 - up);
    const [ix, iz] = [x - light.lean * fall, z + TOWARD * fall];
    if (place(ix, iz) < 0) return 0;
    const spreads = Math.min(1, fall * 0.8);
    const own = between(sharp, ix, iz) * (1 - spreads) + between(soft, ix, iz) * 1.7 * spreads;
    return own * light.strong * Math.exp(-fall * 0.22);
  };
  /** How much light stands in the crack itself, as seen from under it. */
  const opens = (x: number, z: number, open: number) => {
    const off = between(widths, x, z) / open;
    return Math.exp(-off * off * 1.1);
  };
  /** How near a crack a place in the ice is, 1 at it. */
  const nears = (x: number, z: number) => Math.exp(-between(lengths, x, z) * 3.4);

  // The light water sends on to the eye, all along each line of sight.
  const columns = Math.ceil(view.width / GRID) + 2;
  const rows = Math.ceil(view.height / GRID) + 2;
  /** Up to a little way off, and all of it. */
  const before = new Float32Array(columns * rows);
  const all = new Float32Array(columns * rows);
  const steps: { z: number; share: number }[] = [];
  for (let z = 0.7, last = 0.5; z < FAR - 1; ) {
    steps.push({ z, share: (z - last) * Math.exp(-z * 0.17) });
    last = z;
    z += 0.07 + z * 0.034;
  }
  const RIPPLE = 64;
  const ripple = new Float32Array(RIPPLE * RIPPLE);
  for (let y = 0; y < RIPPLE; y++)
    for (let x = 0; x < RIPPLE; x++) {
      const own = noise(x / 4, y / 4, 16, 41);
      const wrapped = noise(x / 4, y / 4 - 16, 16, 41);
      ripple[y * RIPPLE + x] = 0.45 + 1.1 * (own * (1 - y / RIPPLE) + wrapped * (y / RIPPLE));
    }
  /** Works out the light along the lines of sight of every `every`th row, from the
   * `from`th, at a time that only goes on. */
  const fill = (from: number, every: number, time: number, shade?: Shade) => {
    const [run, back] = [time * 0.02, time * 0.013];
    for (let row = from; row < rows; row += every)
      for (let column = 0; column < columns; column++) {
        const right = (column * GRID - view.x) / view.eye;
        const rise = (view.y - row * GRID) / view.eye;
        let sum = 0;
        let part = 0;
        for (const { z, share } of steps) {
          const up = rise * z;
          if (up > 1 || up < FLOOR) break;
          if (z < NEAR_PART) part = sum;
          const x = right * z;
          const fall = 1 - up;
          const i = place(x - light.lean * fall, z + TOWARD * fall);
          if (i < 0) continue;
          const spreads = fall < 1.25 ? fall * 0.8 : 1;
          const own = (sharp[i] as number) * (1 - spreads) + (soft[i] as number) * 1.7 * spreads;
          if (own < 0.01) continue;
          if (shade && up < shade.up) {
            const under = shade.up - up;
            const [sx, sz] = [x - light.lean * under - shade.x, z + TOWARD * under - shade.z];
            if ((sx / shade.half) ** 2 + (sz * 3) ** 2 < 1) continue;
          }
          const u = (i % WIDE) * 0.45;
          const v = ((i / WIDE) | 0) * 0.45;
          const waver =
            (ripple[((v & 63) << 6) | ((u + run) & 63)] as number) *
            (ripple[(((v + 31) & 63) << 6) | ((u * 0.6 - back) & 63)] as number);
          sum += own * share * waver * Math.exp(-fall * 0.22);
        }
        const i = row * columns + column;
        before[i] = part * light.strong;
        all[i] = sum * light.strong;
      }
  };
  return {
    pool,
    hangs,
    holds,
    stands,
    shores,
    brims,
    letIn,
    reaches,
    opens,
    nears,
    fill,
    before,
    all,
    columns,
    GRID,
  };
}
export type Sea = ReturnType<typeof makeSea>;
