import { pixelArt } from "@matter/ui";
import { smooth } from "./noise.ts";
import {
  carried,
  lifeAt,
  polesOf,
  REGIONS,
  type Region,
  strength,
  turnOf,
  wholeSun,
} from "./sun-cycle.ts";
import { type Field, fieldOf, type Line, type Point, type Pole, trace } from "./sun-field.ts";
import type { Making } from "./sun-making.ts";
import { KINDS, MILD, WARM } from "./sun-plates.ts";
import { ALONG, type gather, type Lit } from "./sun-stroke.ts";
import { onSun, type View } from "./sun-view.ts";

/** The stages of a region's life its field is worked out at: how far its poles have drawn
 * apart, their strength, and when in its life that is, from -1, new, to 1, gone. */
const STAGES = [
  { spread: 0.55, share: 0.55, life: -0.5 },
  { spread: 1, share: 1, life: 0.05 },
  { spread: 1.3, share: 0.6, life: 0.6 },
] as const;
/** How far a row's best moment strays from its stage's, and how long it lasts either way, as
 * shares of its region's life. */
const [STRAYS, LASTS] = [0.5, 0.6] as const;
/** How many rows of loops a region of ordinary size has at a stage. */
const ROWS = 9;
/** How high the field is followed, in solar radii. */
const REACH = 0.5;
/** How many ticks a rope's gas takes to fill it, cool and drain, from and to. */
const TURNS = [1100, 3300] as const;
/** How many places a rail is told by. */
const PLACES = 40;
/** Strands that share a rope heat and cool as one. */
const STRANDS = 7;
/** The share of ropes that rain falls down, and that plasma runs along. */
const [WET, CARRIES] = [0.12, 0.42] as const;

/** Some strands of hot gas side by side. */
export interface Rope extends Lit {
  region: Region;
  /** When in its region's life it is at its best, and the turn its gas goes through. */
  life: number;
  period: number;
  offset: number;
  /** How warm it is at its best, 0 cool to 1 hottest. */
  heat: number;
  /** Tells it apart from every other rope of the day, and its row from every other row. */
  seed: number;
  row: number;
  /** The way along one strand, if anything moves along it (`pathOf`). */
  path?: Float32Array;
  /** Rain falls down it. */
  wet: boolean;
}

/** A line of the field, told by `PLACES` places evenly along it. */
interface Rail {
  places: Float32Array;
  long: number;
  closed: boolean;
  height: number;
}

function railOf({ path, closed, height }: Line): Rail {
  const last = path.length / 3 - 1;
  const at = (k: number, axis: number) => path[k * 3 + axis] as number;
  const ways = [0];
  for (let k = 0; k < last; k++)
    ways.push(
      (ways[k] as number) +
        Math.hypot(at(k + 1, 0) - at(k, 0), at(k + 1, 1) - at(k, 1), at(k + 1, 2) - at(k, 2)),
    );
  const long = ways[last] as number;
  const places = new Float32Array(PLACES * 3);
  let k = 0;
  for (let n = 0; n < PLACES; n++) {
    const way = (long * n) / (PLACES - 1);
    while (k < last - 1 && (ways[k + 1] as number) < way) k++;
    const t = Math.min(
      1,
      (way - (ways[k] as number)) / ((ways[k + 1] as number) - (ways[k] as number)),
    );
    for (let axis = 0; axis < 3; axis++)
      places[n * 3 + axis] = at(k, axis) + (at(k + 1, axis) - at(k, axis)) * t;
  }
  return { places, long, closed, height };
}

/** Feet in a row, close together: the loops that stand on them make one sheet, and share
 * a mood. */
interface Row {
  from: Point;
  to: Point;
  rails: number;
  strands: number;
  /** Those of a fan leave the Sun and shine at their feet. */
  fan: boolean;
  heat: number;
  bright: number;
  /** How far they stray off the field, as a share of their length each way. */
  sway: Point;
  life: number;
  period: number;
  offset: number;
}

const between = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** The rows of a region's loops. An arcade's run beside the line its two sides meet at,
 * one behind the other; round a pair of spots they are short, and lie every way. */
function rowsOf(
  view: View,
  region: Region,
  own: readonly Pole[],
  { spread, life }: (typeof STAGES)[number],
  next: () => number,
): Row[] {
  const full = (region.size / 11) * Math.min(1.3, 0.5 + 0.5 * region.flux);
  const many = Math.max(
    3,
    Math.round(
      ROWS * (region.grand ? 1.25 : 1) * full * (region.grand || Math.abs(life) < 0.3 ? 1 : 0.6),
    ),
  );
  const reach = ((region.size * Math.PI) / 180) * spread;
  return Array.from({ length: many }, (_, n): Row => {
    const bend = 0.09 * next() * next();
    const fan = region.shape === "pair" ? next() < 0.3 : next() < 0.1;
    const mood = next();
    const row = {
      fan,
      heat: fan ? 0.3 + 0.35 * mood : 0.29 + 0.12 * mood + (mood > 0.88 ? 0.25 : 0),
      bright: 0.55 + 0.9 * next() ** 2,
      sway: [next() - 0.5, next() - 0.5, next() - 0.5].map((value) => value * bend) as Point,
      life: life + (next() - 0.5) * STRAYS,
      period: TURNS[0] + (TURNS[1] - TURNS[0]) * next(),
      offset: next(),
    };
    if (region.shape === "arcade") {
      const out = 0.1 + 0.4 * ((n + next()) / many) ** 1.3;
      const [start, end] = [-0.72 + 0.7 * next(), 0.72 - 0.5 * next()];
      const foot = (along: number) =>
        onRegion(view, region, -out * spread, along * (0.5 + 0.5 * spread));
      return {
        ...row,
        bright: row.bright * (region.grand ? 2.1 : 1),
        from: foot(start),
        to: foot(Math.max(start + 0.25, end)),
        rails: 8,
        strands: region.grand ? 150 : 45,
      };
    }
    const all = own.reduce((sum, { flux }) => sum + Math.abs(flux), 0);
    let pick = next() * all;
    const pole = own.find(({ flux }) => {
      pick -= Math.abs(flux);
      return pick <= 0;
    }) as Pole;
    const about = (much: number): Point => [
      pole.at[0] + (next() - 0.5) * much,
      pole.at[1] + (next() - 0.5) * much,
      pole.at[2] + (next() - 0.5) * much,
    ];
    const from = about(reach * 0.3);
    const wide = reach * (0.15 + 0.6 * next());
    const to: Point = [
      from[0] + (next() - 0.5) * wide,
      from[1] + (next() - 0.5) * wide,
      from[2] + (next() - 0.5) * wide,
    ];
    return { ...row, from, to, rails: 5, strands: 24 + Math.floor(32 * next()) };
  });
}

/** A place in a region, `across` and `along` its axis as shares of its size. */
function onRegion(
  view: View,
  { longitude, latitude, size, turn }: Region,
  across: number,
  along: number,
): Point {
  const lean = ((turn - 0.5 * latitude) * Math.PI) / 180;
  const east = (across * Math.cos(lean) - along * Math.sin(lean)) * size;
  const north = (across * Math.sin(lean) + along * Math.cos(lean)) * size;
  return onSun(view, longitude + east / Math.cos((latitude * Math.PI) / 180), latitude + north);
}

/** The ropes of one region at one stage of its life. */
export interface Batch {
  home: Region;
  r: number;
  stage: (typeof STAGES)[number];
  s: number;
}
export const BATCHES: readonly Batch[] = REGIONS.flatMap((home, r) =>
  STAGES.map((stage, s) => ({ home, r, stage, s })),
);

/** Whether any of a batch may shine at an hour. */
export const batchShines = ({ home, stage }: Batch, hour: number) => {
  const life = lifeAt(home, hour);
  return Math.abs(life) < 1 && Math.abs(life - stage.life) < LASTS + STRAYS / 2;
};

/** Makes a batch of ropes and adds them to `list` as they are done. */
export function* ropesOf(
  view: View,
  canvas: ReturnType<typeof gather>,
  list: Rope[],
  { home, r, stage, s }: Batch,
): Making<void> {
  /** Tells every rope of the day apart. */
  let own = (r * STAGES.length + s) * 1000;

  /** The rails of a row, with a gap where the field parts. */
  const railsOf = (field: Field, row: Row) =>
    Array.from({ length: row.rails }, (_, n): Rail | undefined => {
      const foot = between(row.from, row.to, n / (row.rails - 1));
      const r = Math.hypot(...foot) / 1.0015;
      const line = trace(field, foot.map((value) => value / r) as Point, REACH);
      if (!line || line.path.length < 18 || (!line.closed && !row.fan)) return undefined;
      return railOf(line);
    });

  function* draw(region: Region, field: Field, row: Row, next: () => number): Making<void> {
    const rails = railsOf(field, row);
    yield;
    const pairs = rails.flatMap((a, n) => {
      const b = rails[n + 1];
      return a && b && a.closed === b.closed && Math.max(a.long / b.long, b.long / a.long) < 1.5
        ? [[a, b] as const]
        : [];
    });
    if (pairs.length === 0) return;
    const above = (rail: Rail, k: number) =>
      Math.hypot(rail.places[k * 3] as number, rail.places[k * 3 + 1] as number) < 1;
    const [first, last] = [pairs[0]?.[0], pairs.at(-1)?.[1]] as [Rail, Rail];
    // Seen from above a tall one is a straight wire across the face, so none is drawn.
    const before = [first, last].every((rail) => above(rail, PLACES / 2));
    if (before && Math.max(first.height, last.height) > 0.05) return;
    // And very short ones are a flat fleck.
    if (before && Math.max(first.long, last.long) * view.radius < 16) return;
    const share = row.strands * (pairs.length / (row.rails - 1));
    // Where many strands crowd into little room, each gives less.
    const apart = (k: number) =>
      Math.hypot(
        (first.places[k * 3] as number) - (last.places[k * 3] as number),
        (first.places[k * 3 + 1] as number) - (last.places[k * 3 + 1] as number),
      );
    const room = view.radius * Math.max(apart(0), apart(PLACES / 2));
    const each = Math.min(1, Math.sqrt((0.5 * room + 3) / share));
    const ropes = Math.max(1, Math.round(share / STRANDS));
    const lead = own;
    for (let r = 0; r < ropes; r++) {
      const home = ((r + next()) / ropes) * pairs.length;
      const seed = own++;
      let wet = pixelArt.hash(seed, 8) < WET;
      const carries = wet || pixelArt.hash(seed, 9) < CARRIES;
      let path: Float32Array | undefined;
      for (let s = 0; s < STRANDS; s++) {
        const at = Math.min(pairs.length - 0.001, Math.max(0, home + (next() - 0.5) * 1.8));
        const [a, b] = pairs[Math.floor(at)] as readonly [Rail, Rail];
        const strand = strandOf(a, b, at % 1, { ...row, bright: row.bright * each }, s === 0, next);
        weave(canvas, view, strand);
        if (s !== 1) continue;
        if (carries && a.closed) path = pathOf(view, strand);
        // Rain falls down loops, not up to where they can't be seen.
        wet &&= a.closed && a.height > 0.05 && a.height < 0.17;
      }
      list.push({
        ...canvas.rope(),
        region,
        life: row.life,
        period: row.period * (0.85 + 0.3 * next()),
        offset: row.offset + 0.3 * next(),
        // The hottest are only seen against the dark beyond the Sun's edge.
        heat: Math.min(before ? 0.34 : 1, row.heat + 0.08 * (next() - 0.5)),
        seed,
        row: lead,
        wet,
        ...(path ? { path } : {}),
      });
      yield;
    }
  }

  const region = carried(home, stage.life);
  const next = pixelArt.seeded(9000 + r * 31 + s * 7);
  const hour = region.at + stage.life * (stage.life < 0 ? region.rise : region.fall);
  const poles = polesOf(view, region, stage.spread, stage.share, 6, r + 1);
  const others = REGIONS.flatMap((other, o): Pole[] => {
    // An arcade's own field is too strong for others to bend.
    const now = other === home || region.shape === "arcade" ? 0 : strength(other, hour);
    return now > 0.1 ? polesOf(view, other, 1, now, 2, o + 1) : [];
  });
  const field = fieldOf([...poles, ...others, ...wholeSun(view, hour)]);
  for (const row of rowsOf(view, region, poles, stage, next)) yield* draw(region, field, row, next);
}

/** One strand between two rails. */
interface Strand {
  /** Where it runs and how bright it is at each of its places, four numbers each. */
  told: Float32Array;
  long: number;
  wide: number;
  glow: boolean;
}

/** The strand `t` of the way from one rail to another, of a row. The first of a rope is its
 * soft glow. */
function strandOf(
  a: Rail,
  b: Rail,
  t: number,
  { fan, bright, sway }: Row,
  glow: boolean,
  next: () => number,
): Strand {
  const wide = glow ? 2.2 + 2.4 * next() : next() < 0.2 ? 1.5 + 0.8 * next() : 1;
  const much =
    bright * (glow ? 0.02 : wide > 1 ? 0.04 + 0.065 * next() : 0.03 + 0.42 * next() ** 5);
  // Most are bright at both feet, some only up one leg, and a few at the top.
  const way = next();
  const upTo = !glow && way < 0.35 ? 0.3 + 0.5 * next() : 2;
  const crown = !glow && way > 0.88 ? 1.2 : 0;
  const flip = next() < 0.5;
  const [turn, start, own] = [5 + 9 * next(), 6 * next(), 0.011 * (next() - 0.5)];
  // Each comes into sight at a height of its own, so no row of feet draws an edge.
  const root = 0.022 * ((start * 7.3) % 1) ** 2;
  const height = a.height + (b.height - a.height) * t;
  const scale = (0.05 + 0.75 * height) * (1 - 0.8 * smooth(0.24, 0.42, height));
  const long = a.long + (b.long - a.long) * t;
  const told = new Float32Array(PLACES * 4);
  for (let k = 0; k < PLACES; k++) {
    const u = k / (PLACES - 1);
    // A slow stray off the field, none at its feet.
    const arch = Math.sin(Math.PI * (a.closed ? u : u * 0.5));
    const off = arch * long * (1 + 0.3 * Math.sin(u * 7 + start));
    const fray = arch * own * (0.6 + Math.sin(u * turn + start));
    for (let axis = 0; axis < 3; axis++) {
      const [one, two] = [a.places[k * 3 + axis] as number, b.places[k * 3 + axis] as number];
      told[k * 4 + axis] =
        one + (two - one) * t + (sway[axis] as number) * off + fray * (axis === 1 ? -0.7 : 1);
    }
    const [x, y, z] = told.subarray(k * 4) as unknown as Point;
    const up = Math.max(0, Math.hypot(x, y, z) - 1);
    const from = flip ? 1 - u : u;
    const foot = smooth(root - 0.003, 2.5 * root + 0.006, up) * (0.5 + 1.1 * Math.exp(-up / 0.016));
    const leg = 1 - smooth(upTo - 0.3, upTo, from);
    // Seen from above, some come into sight sooner and some later along their way.
    const late = 0.01 + 0.42 * smooth(0.25, 0.6, z) * ((start * 13.7) % 1);
    const seen = smooth(0, late, Math.min(u, a.closed ? 1 - u : 1));
    const end = a.closed ? 1 : 1 - smooth(0.12, fan ? 0.75 : 1, u);
    const uneven = 0.75 + 0.45 * Math.sin(u * turn + start) * Math.sin(u * 23 + start * 3);
    // The glow is only seen beyond the edge; on the face it would be a flat wash.
    const faint = glow && x * x + y * y < 1 ? 0.25 : 1;
    told[k * 4 + 3] =
      much * faint * foot * seen * leg * end * uneven * (Math.exp(-up / scale) + crown * arch ** 6);
  }
  return { told, long, wide, glow };
}

/** Goes along a strand in even steps, about `step` pixels each. */
function follow(
  { told, long }: Strand,
  radius: number,
  step: number,
  visit: (x: number, y: number, z: number, light: number, u: number, n: number) => void,
) {
  const steps = Math.max(PLACES, Math.ceil((long * radius) / step));
  for (let n = 0; n < steps; n++) {
    const u = n / (steps - 1);
    const at = u * (PLACES - 1.001);
    const k = Math.floor(at) * 4;
    const f = at % 1;
    const on = (which: number) =>
      (told[k + which] as number) * (1 - f) + (told[k + 4 + which] as number) * f;
    visit(on(0), on(1), on(2), on(3), u, n);
  }
}

/** Lays a strand's light down. */
function weave(canvas: ReturnType<typeof gather>, view: View, strand: Strand) {
  const { wide, glow } = strand;
  // Wide strands need fewer spots, each of them brighter for it.
  const step = glow ? wide : wide > 1 ? 1.3 : 1;
  follow(strand, view.radius, step, (x, y, z, light, u) => canvas.spot(x, y, z, light, wide, u));
}

/** Where a strand runs on the stage, two numbers a pixel of its way: across and down, or
 * `HIDDEN` where it is behind the Sun or off the stage. */
function pathOf({ width, height, cx, cy, radius }: View, strand: Strand): Float32Array {
  const path: number[] = [];
  follow(strand, radius, 1, (x, y, z) => {
    const [px, py] = [cx + x * radius - 0.5, cy - y * radius - 0.5];
    const seen = px >= 0 && py >= 0 && px < width - 1 && py < height - 1;
    if (seen && (z > 0 || x * x + y * y > 1)) path.push(px, py);
    else path.push(HIDDEN, HIDDEN);
  });
  return Float32Array.from(path);
}
export const HIDDEN = -1;

/** How much a rope shines, 0 to 1, that is at its best at `best` in its region's life. */
export function shines(best: number, life: number): number {
  if (Math.abs(life) >= 1) return 0;
  const near = Math.max(0, 1 - Math.abs(life - best) / LASTS);
  return near * near * (3 - 2 * near) * (1 - life * life);
}

/** How full of glowing gas each part of a rope is at `turn` of its turn: heated, it rises
 * from both feet and meets at the top; cooling, the top empties first. */
function fillOf(turn: number, fill: Float32Array) {
  const rise = 1.3 * smooth(0, 0.34, turn);
  const drain = 1.3 * smooth(0.58, 1, turn);
  for (let k = 0; k < ALONG; k++) {
    const up = 1 - Math.abs((2 * (k + 0.5)) / ALONG - 1);
    fill[k] = 0.22 + 0.78 * smooth(up - 0.02, up + 0.3, rise) * smooth(1.3 - up, 1 - up, drain);
  }
}
const fill = new Float32Array(ALONG);

/** A rope that shines at an hour, and how much. */
interface Shining {
  rope: Rope;
  near: number;
}

/** The ropes that shine at an hour, in `parts` lots about as much work each: a great arcade
 * has most of them at once. */
export function lotsOf(list: readonly Rope[], hour: number, parts: number): Shining[][] {
  const lots = Array.from({ length: parts }, (): Shining[] => []);
  const shining: Shining[] = [];
  let all = 0;
  for (const rope of list) {
    const near = shines(rope.life, lifeAt(rope.region, hour));
    if (near < 0.01) continue;
    shining.push({ rope, near });
    all += rope.place.length;
  }
  let before = 0;
  for (const one of shining) {
    lots[Math.min(parts - 1, Math.floor((before / all) * parts))]?.push(one);
    before += one.rope.place.length;
  }
  return lots;
}

/** Adds the light of some ropes, as they are at a tick, to `sum`. */
export function lightRopes(
  lot: readonly Shining[],
  tick: number,
  face: Uint8Array,
  sum: Float32Array,
) {
  for (const { rope, near } of lot) {
    const turn = turnOf(tick, rope.period, rope.offset);
    fillOf(turn, fill);
    const heat = rope.heat * (1 - 0.35 * smooth(0.45, 1, turn));
    // It shines in the two kinds of light its heat lies between.
    const level = Math.min(KINDS - 1.001, heat * KINDS);
    const kind = Math.floor(level);
    const hotter = smooth(0.2, 0.8, level - kind) * near * 1.5;
    const cooler = near * 1.5 - hotter;
    const { place, light, along } = rope;
    // Before the bright face even the hottest is lost in the gold beneath it.
    const gold = kind >= WARM ? 0.14 * (cooler + hotter) : 0;
    for (let k = 0; k < place.length; k++) {
      const i = place[k] as number;
      const own = (light[k] as number) * (fill[along[k] as number] as number);
      const warm = sum[i * KINDS + WARM] as number;
      if (gold > 0 && face[i] === 1) {
        // However many cross, they never drown each other in one flat glare.
        sum[i * KINDS + WARM] = warm + (gold * own) / (1 + 9 * warm * warm);
        continue;
      }
      const at = i * KINDS + kind;
      const lies = warm + (sum[i * KINDS + MILD] as number);
      const lit = own / (1 + 0.65 * lies * lies);
      sum[at] = (sum[at] as number) + lit * cooler;
      sum[at + 1] = (sum[at + 1] as number) + lit * hotter;
    }
  }
}

/** A rope that something moves along. */
export type Way = Rope & { path: Float32Array };

/** The ropes that something moves along, each as `told`, by their region, so that all of a
 * region that is gone are passed over at once. Those `list` has gained since are added at
 * each call. */
export function waysOf<T>(list: readonly Rope[], told: (way: Way) => T) {
  const ways = new Map<Region, T[]>();
  let known = 0;
  return () => {
    for (; known < list.length; known++) {
      const rope = list[known] as Rope;
      if (!rope.path) continue;
      const own = ways.get(rope.region);
      if (own) own.push(told(rope as Way));
      else ways.set(rope.region, [told(rope as Way)]);
    }
    return ways;
  };
}
