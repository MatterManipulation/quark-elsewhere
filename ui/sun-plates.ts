import { smooth } from "./noise.ts";
import {
  activity,
  carried,
  lifeAt,
  polar,
  polesOf,
  REGIONS,
  strength,
  wholeSun,
} from "./sun-cycle.ts";
import { type Field, fieldOf, type Pole, SOURCE_SURFACE } from "./sun-field.ts";
import type { Making } from "./sun-making.ts";
import type { Patterns } from "./sun-patterns.ts";
import { sineOfLatitude, type View } from "./sun-view.ts";

/** What shines, coolest first: gas at 50,000 degrees (which telescopes show at 304 Å),
 * 600,000 (171 Å), 1.5 million (193 Å) and 2 million or more (211 Å). */
export const COOL = 0;
export const WARM = 1;
export const MILD = 2;
export const HOT = 3;
export const KINDS = 4;

/** The hours the Sun's face and corona are worked out for. Between two, one passes into
 * the other. */
export const HOURS = [0, 8.6, 14, 19.5] as const;

/** The plates an hour stands between, and how far it is from the first to the second. */
export function between(hour: number): [from: number, to: number, by: number] {
  let from = HOURS.length - 1;
  while (from > 0 && hour < (HOURS[from] as number)) from--;
  const to = (from + 1) % HOURS.length;
  const start = HOURS[from] as number;
  const end = to === 0 ? 24 : (HOURS[to] as number);
  return [from, to, smooth(start, end, hour)];
}

/** Pixels between the places the field is worked out for them. */
const GRID = 6;
/** How far a grain of light is drawn out along the field, each way, in pixels. */
const DRAWN = 11;

/** How finely the way round the Sun's edge is cut for its streamers. */
const TURNS = 720;

/** How busy the Sun is, and how strong the field at its poles. */
interface Year {
  busy: number;
  pole: number;
}

/** One pixel's part of the picture, as the field and its patterns have it. */
interface Spot {
  /** How far it is right, up and from the Sun's middle, in solar radii. */
  u: number;
  v: number;
  far: number;
  /** How near strong field it is, and how upright the field stands there. */
  warm: number;
  up: number;
  /** The patterns there: threads drawn out along the field, and the surface's own. */
  comb: number;
  skin: number;
  moss: number;
  drift: number;
}

/** The field on a coarse grid over the stage. */
interface Grid {
  /** Which way it runs across the picture, two numbers a place. */
  run: Float32Array;
  stand: Float32Array;
  warmth: Float32Array;
  /** One of these numbers at a pixel, between the places round it. */
  at(from: Float32Array, x: number, y: number, step: number, offset: number): number;
}

function* gridOf(
  { width, height, cx, cy, radius }: View,
  field: Field,
  poles: readonly Pole[],
): Making<Grid> {
  const wide = Math.ceil(width / GRID) + 2;
  const high = Math.ceil(height / GRID) + 2;
  const run = new Float32Array(wide * high * 2);
  const stand = new Float32Array(wide * high);
  const warmth = new Float32Array(wide * high);
  const out = new Float64Array(3);
  for (let j = 0; j < high; j++) {
    yield;
    for (let i = 0; i < wide; i++) {
      const k = j * wide + i;
      const [u, v] = [(i * GRID - cx) / radius, (cy - j * GRID) / radius];
      const far = Math.hypot(u, v);
      const z = far < 1 ? Math.sqrt(1 - far * far) : 0;
      // A little over the surface on its face; beyond its edge, right above that edge.
      const r = far < 1 ? 1.03 : 1;
      field.at(u * r, v * r, z * r, out);
      const [bx, by, bz] = out as unknown as [number, number, number];
      const flat = Math.hypot(bx, by) || 1;
      run[k * 2] = bx / flat;
      run[k * 2 + 1] = -by / flat;
      stand[k] = (bx * u + by * v + bz * z) / Math.hypot(bx, by, bz) / Math.max(1, far);
      let warm = 0;
      for (const { at, flux } of poles) {
        const d2 = (at[0] - u) ** 2 + (at[1] - v) ** 2 + (at[2] - z) ** 2;
        warm += (Math.abs(flux) * 0.0011) / (d2 + 0.004);
      }
      warmth[k] = warm;
    }
  }
  const grid: Grid = {
    run,
    stand,
    warmth,
    at(from, x, y, step, offset) {
      const [i, j] = [Math.floor(x / GRID), Math.floor(y / GRID)];
      const [fx, fy] = [x / GRID - i, y / GRID - j];
      const at = (j * wide + i) * step + offset;
      const down = at + wide * step;
      const top = (from[at] as number) * (1 - fx) + (from[at + step] as number) * fx;
      const low = (from[down] as number) * (1 - fx) + (from[down + step] as number) * fx;
      return top * (1 - fy) + low * fy;
    },
  };
  return grid;
}

/** The field straight out from each way round the Sun's edge at the source surface, from -1
 * to 1. Streamers stand where it turns over, as the current sheet between the Sun's two
 * halves does. */
function edgeOf(field: Field): Float32Array {
  const out = new Float64Array(3);
  const r = SOURCE_SURFACE * 0.97;
  const edge = Float32Array.from({ length: TURNS }, (_, k) => {
    const a = (k / TURNS) * Math.PI * 2;
    let sum = 0;
    for (const lean of [-0.35, 0, 0.35]) {
      const [x, y] = [Math.sin(a) * Math.cos(lean), Math.cos(a) * Math.cos(lean)];
      const z = Math.sin(lean);
      field.at(x * r, y * r, z * r, out);
      sum += (out[0] as number) * x + (out[1] as number) * y + (out[2] as number) * z;
    }
    return sum;
  });
  const most = edge.reduce((sum, value) => Math.max(sum, Math.abs(value)), 0);
  return edge.map((value) => value / most);
}

/** The light of the Sun's face at a pixel, into `plate` at `o`. */
function lightFace(view: View, { busy, pole }: Year, spot: Spot, plate: Float32Array, o: number) {
  const { u, v, far, warm, up, comb, skin, moss, drift } = spot;
  const z = Math.sqrt(1 - far * far);
  const lat = Math.asin(sineOfLatitude(view, u, v, z)) / 1.5708;
  // Open field lets its gas go: the polar holes are dark. In the years the cycle
  // falls, they send an arm toward the equator.
  const hole = smooth(
    -0.05,
    0.05,
    lat + 0.42 * (drift - 0.5) + 0.02 * skin - (0.66 + 0.4 * (1 - pole)),
  );
  // Where the field turns over, it lies flat and holds cool gas: a dark, winding lane.
  const lane = Math.exp(-((up / 0.2) ** 2)) * smooth(0.36, 0.56, drift) * (0.3 + 0.7 * busy);
  const near = smooth(0.08, 0.8, warm);
  const core = smooth(0.5, 2.4, warm);
  // Most of it sleeps, a deep ember with hardly a grain. Its light gathers where the
  // surface is awake, and there in the knots of its net.
  const awake = Math.max(smooth(0.4, 0.68, drift), 0.9 * near);
  const power =
    skin * (0.3 + 0.6 * awake) +
    1.3 * awake -
    1.02 +
    // Even asleep it breathes, brighter here and dimmer there.
    1.6 * (drift - 0.5) +
    0.9 * awake * smooth(0.5, 1.7, skin) +
    0.75 * near * (2 * comb - 1) +
    1.1 * core * (2 * moss - 0.9) -
    0.9 * hole -
    1.1 * lane * (1 - 0.6 * core) -
    // A ball, not a disc: it is dimmer and redder away from the side that burns.
    1.1 * smooth(0.75, -0.2, 0.85 * u + 0.4 * v);
  const light = Math.exp(power);
  // At its edge we look along the glowing layer and not down through it.
  const rim = Math.min(1, 0.06 / (z + 0.01));
  const warmth = Math.exp(1.9 * power);
  plate[o + COOL] = 0.08 + 0.2 * Math.min(2.4, light) + 0.2 * rim;
  plate[o + WARM] = (0.062 * warmth) / (1 + warmth / 16) + (0.08 + 0.26 * light) * rim ** 1.5;
  plate[o + MILD] = 0.03 * hole + 0.05 * core * comb;
  plate[o + HOT] = 0;
}

/** The light of the corona at a pixel beyond the edge, into `plate` at `o`. */
function lightCorona(
  { busy }: Year,
  edge: Float32Array,
  spot: Spot,
  plate: Float32Array,
  o: number,
) {
  const { u, v, far, warm, comb, drift } = spot;
  const h = far - 1;
  const turn = ((Math.atan2(u, v) / (Math.PI * 2) + 1) % 1) * TURNS;
  const flip = edge[turn | 0] as number;
  const narrow = 0.75 * Math.exp(-h / 0.22) + 0.13;
  const stream = Math.exp(-((flip / narrow) ** 2));
  const rays = 0.4 + 0.8 * comb;
  const low = Math.exp(-h / 0.032);
  const mid = Math.exp(-h / 0.13);
  const high = Math.exp(-h / 0.5);
  const full = (0.24 + 0.86 * stream) * (0.7 + 0.5 * drift);
  plate[o + WARM] =
    (0.5 * low * (0.4 + 0.6 * full) + 0.1 * mid * full + 0.14 * warm * mid) * (0.6 + 0.5 * comb);
  plate[o + MILD] =
    (0.5 * low + 0.42 * mid) * full * rays + 0.22 * high * stream * rays + 0.1 * warm * rays * mid;
  plate[o + HOT] =
    (0.17 * mid + 0.15 * high * (0.35 + stream)) * (0.5 + 0.5 * comb) * (0.7 + 0.5 * busy);
}

/** Dims the light round a region's strongest poles, where its dark spots are: field so
 * strong there that no heat comes up through it. */
function darken(
  { width, height, cx, cy, radius }: View,
  poles: readonly Pole[],
  grain: Float32Array,
  plate: Float32Array,
) {
  for (const { at, flux } of poles) {
    const [x, y, z] = at;
    if (z < 0.12) continue;
    const wide = radius * 0.0085 * Math.min(1.5, Math.sqrt(Math.abs(flux)));
    const [px, py] = [cx + x * radius, cy - y * radius];
    const reach = Math.ceil(wide * 2.4);
    for (let j = Math.floor(py) - reach; j <= py + reach; j++)
      for (let i = Math.floor(px) - reach; i <= px + reach; i++) {
        if (i < 0 || j < 0 || i >= width || j >= height) continue;
        // Round on the surface, so narrower across toward the edge.
        const [dx, dy] = [i + 0.5 - px, py - j - 0.5];
        const out = (dx * x + dy * y) / Math.hypot(x, y);
        const ragged = wide * (0.35 + 1.3 * (grain[j * width + i] as number));
        const d2 = (dx * dx + dy * dy - out * out + (out / z) ** 2) / (ragged * ragged);
        const keeps = 1 - 0.72 * Math.exp(-0.7 * d2 ** 1.5);
        for (let k = 0; k < KINDS; k++) {
          const o = (j * width + i) * KINDS + k;
          plate[o] = (plate[o] as number) * keeps;
        }
      }
  }
}

/** The face of the Sun and the corona round it without its regions' own loops, at the `n`th of
 * `HOURS`: how much of each kind of light comes from each pixel, `KINDS` numbers a pixel. The
 * surface is of another age from each to the next. */
export function* plateOf(
  view: View,
  face: Uint8Array,
  ages: readonly [Patterns, Patterns],
  n: number,
): Making<Float32Array> {
  const hour = HOURS[n] as number;
  const { width, height, cx, cy, radius } = view;
  const { grain, skin, moss, drift } = ages[n % 2] as Patterns;
  const regions = REGIONS.flatMap((home, r) => {
    const region = carried(home, lifeAt(home, hour));
    const now = strength(home, hour);
    return now > 0.04 ? [{ region, poles: polesOf(view, region, 1, now, 4, r + 1) }] : [];
  });
  const poles = regions.flatMap((own) => own.poles);
  const field = fieldOf([...poles, ...wholeSun(view, hour)]);
  const year = { busy: activity(hour), pole: polar(hour) };
  const grid = yield* gridOf(view, field, poles);
  const edge = edgeOf(field);
  const size = width * height;
  const ways = new Float32Array(size * 2);
  for (let i = 0; i < size; i++) {
    if (i % (width * 4) === 0) yield;
    const [x, y] = [i % width, Math.floor(i / width)];
    const [a, b] = [grid.at(grid.run, x, y, 2, 0), grid.at(grid.run, x, y, 2, 1)];
    const long = Math.hypot(a, b) || 1;
    ways[i * 2] = a / long;
    ways[i * 2 + 1] = b / long;
  }
  const plate = new Float32Array(size * KINDS);
  for (let i = 0; i < size; i++) {
    if (i % width === 0) yield;
    const [x, y] = [i % width, Math.floor(i / width)];
    const warm = grid.at(grid.warmth, x, y, 1, 0);
    // The stronger the field, the longer the threads; in the corona they are longest.
    const round = face[i] === 1;
    const reach = round ? (warm > 0.1 ? 2 + 10 * Math.min(1, warm) : 0) : DRAWN;
    const stride = round ? 1 : 3;
    let sum = grain[i] as number;
    let many = 1;
    for (let way = -stride; way <= stride; way += 2 * stride) {
      let [px, py] = [x + 0.5, y + 0.5];
      let at = i;
      for (let step = 1; step <= reach; step++) {
        px += (ways[at * 2] as number) * way;
        py += (ways[at * 2 + 1] as number) * way;
        if (px < 0 || py < 0 || px >= width || py >= height) break;
        at = (py | 0) * width + (px | 0);
        if (face[at] !== face[i]) break;
        sum += grain[at] as number;
        many++;
      }
    }
    const [u, v] = [(x + 0.5 - cx) / radius, (cy - y - 0.5) / radius];
    const spot: Spot = {
      u,
      v,
      far: Math.hypot(u, v),
      warm,
      up: grid.at(grid.stand, x, y, 1, 0),
      comb: round
        ? smooth(-1, 1, (sum / many - 0.5) * Math.sqrt(many) * 1.9)
        : smooth(0.37, 0.63, sum / many),
      skin: skin[i] as number,
      moss: moss[i] as number,
      drift: drift[i] as number,
    };
    if (round) lightFace(view, year, spot, plate, i * KINDS);
    else lightCorona(year, edge, spot, plate, i * KINDS);
  }
  // A pair's first pole and its last are its trailing spot and its leading one.
  darken(
    view,
    regions.flatMap(({ region, poles: own }) =>
      region.shape === "pair" ? ([own[0], own[4]] as Pole[]) : [],
    ),
    grain,
    plate,
  );
  return plate;
}
