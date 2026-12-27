import { pixelArt } from "@matter/ui";
import type { Dot } from "./ice-life.ts";
import { once, smooth, sweep } from "./noise.ts";

const { hash, threshold } = pixelArt;
const TURN = Math.PI * 2;

/** The leviathan is measured in its own lengths, and `s` runs along it from its brow, at 0,
 * to the end of its tail, at 1. It leans as it glides, so the far sail is seen over its back
 * and the near one, which is closer to being seen flat, under it. */
const BANK = { far: 0.56, near: 0.7 } as const;
const RAYS = 30;
/** How many straight pieces its spine is made of. */
const PIECES = 96;

/** Half how thick its body is: a long low snout, a jaw, a neck, a chest, and a long taper. */
const thickness = (s: number, young: boolean) =>
  (young ? 0.08 : 0.043) *
  Math.max(0, 1 - (1 - Math.min(1, s / (young ? 0.125 : 0.088))) ** 2.3) ** 0.54 *
  ((1 - s) ** 1.3 +
    0.08 * Math.exp(-(((s - 0.08) / 0.026) ** 2)) +
    0.17 * Math.exp(-(((s - 0.27) / 0.1) ** 2)) -
    0.17 * Math.exp(-(((s - 0.14) / 0.035) ** 2)));
/** How far its middle lies under its spine: its brow slopes down to the snout. */
const droops = (s: number, half: number) => half * 0.42 * Math.exp(-((s / 0.045) ** 2));

/** The marks on its skin, along it and from belly to back: pale clouds and small dapples. */
const ALONG = 512;
const ROUND = 32;
const marks = once(() =>
  Float32Array.from({ length: ALONG * ROUND }, (_, n) => {
    const [s, q] = [(n % ALONG) / ALONG, Math.floor(n / ALONG) / ROUND];
    const cloud = smooth(0.46, 0.62, sweep(s * 24, q * 2.6, 3, 181));
    const dapple = smooth(0.66, 0.74, sweep(s * 95, q * 7, 1, 183));
    const own = 0.3 * cloud * smooth(0.1, 0.2, s) + 0.34 * dapple * smooth(0.12, 0.16, s);
    return own * smooth(0.25, 0.6, q) - 0.1;
  }),
);

/** Its head, as far as its neck: `u` is 0 at the snout and 1 at its gills, and `v` runs from
 * −1 under it to 1 over it. */
const HEAD = 0.1;
const NECK = 1.6;
const EYE = { u: 0.7, v: 0.03 } as const;
const ridge = (off: number, wide: number) => Math.exp(-((off / wide) ** 2));
/** Where its mouth lies: long and level, and lost in the skin under its eye. */
const mouth = (u: number) => -0.34 + 0.11 * smooth(0.7, 0.1, u);
/** How far the skin stands out over the bone and the folds under it. */
function relief(u: number, v: number) {
  const lips = smooth(0.1, 0.45, u) * smooth(0.92, 0.55, u);
  const off = v - mouth(u);
  // It arches over the eye and comes down behind it, which is what makes it look mild.
  const brow = v - 0.4 + 2.6 * (u - 0.66) ** 2;
  const cheek = v + 0.12 + 0.35 * (u - 0.8);
  const rough = sweep(u * 9, v * 4, 3, 191) - 0.5;
  const folds = Math.sin((u + 0.16 * v * v + rough * 0.09) * 46);
  const grooves = Math.sin((v + 0.1 * u + rough * 0.05) * 38);
  return (
    0.11 * ridge(off - 0.15, 0.13) * lips -
    0.045 * ridge(off, 0.11) * lips +
    0.11 * ridge(brow, 0.14) * ridge(u - 0.68, 0.22) +
    0.1 * ridge(cheek, 0.14) * ridge(u - 0.86, 0.2) -
    0.13 * ridge(u - EYE.u, 0.1) * ridge(v - EYE.v, 0.18) +
    0.012 * folds * smooth(0.82, 1.02, u) * smooth(NECK, 1.3, u) +
    0.011 * grooves * smooth(-0.35, -0.6, v) * smooth(0.25, 0.5, u) +
    0.13 * rough
  );
}
/** How lit each place on its head is, more or less than a smooth one, and how much it shines. */
const FACE = { along: 176, round: 72 } as const;
const skull = once(() => {
  const { along, round } = FACE;
  const light = new Float32Array(along * round);
  const shine = new Float32Array(along * round);
  for (let n = 0; n < along * round; n++) {
    const u = (((n % along) + 0.5) / along) * NECK;
    const v = ((Math.floor(n / along) + 0.5) / round) * 2 - 1;
    // The light comes from above, and a little from ahead.
    const slope =
      (relief(u, v - 0.03) - relief(u, v + 0.03)) / 0.06 +
      (0.16 * (relief(u + 0.015, v) - relief(u - 0.015, v))) / 0.03;
    const dapple = smooth(0.58, 0.72, sweep(u * 11, v * 4.6, 2, 183));
    const small = smooth(0.66, 0.76, sweep(u * 24, v * 10, 1, 187));
    const pale = (0.3 * dapple + 0.24 * small) * smooth(-0.35, 0.25, v);
    const socket = ridge(u - EYE.u, 0.075) * ridge(v - EYE.v, 0.15);
    const lips = ridge(v - mouth(u), 0.075) * smooth(0.02, 0.4, u) * smooth(0.95, 0.55, u);
    const own = smooth(NECK, 1.2, u);
    light[n] = own * (0.34 * slope + pale - 0.3 * socket - 0.08 * lips - 0.04);
    shine[n] = own * (1.3 * pale + 0.26 * slope - 0.4 * socket - 0.18 * lips);
  }
  return { light, shine };
});
const lobe = (from: number, to: number, s: number) => {
  const f = (s - from) / (to - from);
  return f <= 0 || f >= 1 ? 0 : Math.sin(Math.PI * f ** 0.62) ** 1.1;
};
/** How wide its sails are: great ones at the chest, a frill along the tail, a veil at its end. */
const span = (s: number) =>
  0.185 * lobe(0.12, 0.62, s) + 0.036 * lobe(0.3, 1, s) + 0.075 * lobe(0.7, 1, s);

/** Where its spine lies at a moment: for the start of each piece its place, forward of the
 * animal's middle and over it, and the way forward there. */
interface Spine {
  on: Float32Array;
  up: Float32Array;
  ahead: Float32Array;
  above: Float32Array;
}
/** One slow bend after another runs down it, small at the head and wide at the tail. */
function bend(time: number): Spine {
  const make = () => new Float32Array(PIECES + 2);
  const [on, up, ahead, above] = [make(), make(), make(), make()];
  let [x, y, sumX, sumY] = [0, 0, 0, 0];
  for (let n = 0; n < PIECES + 2; n++) {
    const s = n / PIECES;
    const angle =
      (0.13 + 0.5 * s ** 1.2) * Math.sin(s * 6.4 - time * 0.017) + 0.1 * Math.sin(time * 0.0061);
    ahead[n] = Math.cos(angle);
    above[n] = Math.sin(angle);
    on[n] = x;
    up[n] = y;
    sumX += x;
    sumY += y;
    x -= Math.cos(angle) / PIECES;
    y -= Math.sin(angle) / PIECES;
  }
  const many = PIECES + 2;
  return { on: on.map((v) => v - sumX / many), up: up.map((v) => v - sumY / many), ahead, above };
}

/** The spine at a place along it. */
const joint = { on: 0, up: 0, ahead: 0, above: 0 };
function follow({ on, up, ahead, above }: Spine, s: number) {
  const n = Math.min(PIECES, Math.max(0, Math.floor(s * PIECES)));
  const f = s * PIECES - n;
  const read = (own: Float32Array) => (own[n] as number) * (1 - f) + (own[n + 1] as number) * f;
  joint.on = read(on);
  joint.up = read(up);
  joint.ahead = read(ahead);
  joint.above = read(above);
  return joint;
}

/** What a sail is like all across it, by how far out: worked out once, as every point needs it. */
const OUT = 128;
const fan = (own: (t: number) => number) =>
  Float32Array.from({ length: OUT + 1 }, (_, n) => own(n / OUT));
const SIN = fan((t) => Math.sin(t * 1.7));
const COS = fan((t) => Math.cos(t * 1.7));
const TRAIL = fan((t) => t ** 1.5);
const LIFT = fan((t) => t ** 1.6 * 0.42);
const RUFFLE = fan((t) => t ** 5 * 0.006);
const ROOT = fan((t) => (1 - t) ** 3);
const EDGE = fan((t) => 1.1 * smooth(0.78, 1, t));
/** A sail at a place along the body. `side` is 1 for the far one and −1 for the near. */
const sail = { wide: 0, sin: 0, cos: 0, frill: 0, trail: 0, root: 0, bank: 0 };
function spread(s: number, side: number, half: number, time: number) {
  // Slow waves run down each sail and out along it, so its edge comes last.
  const run = s * 9 - time * 0.021 + (side > 0 ? 0 : 0.7);
  sail.wide = span(s);
  sail.sin = Math.sin(run);
  sail.cos = Math.cos(run);
  sail.frill = Math.sin(s * 52 - time * 0.036 + side);
  sail.trail = 0.78 + 1.1 * smooth(0.6, 0.95, s);
  sail.root = side * half * 0.42;
  sail.bank = side > 0 ? BANK.far : -BANK.near;
  return sail;
}
/** A point of it, `n` of `OUT` out: over the spine, behind its root, and how high on a wave. */
const point = { up: 0, back: 0, crest: 0 };
function reach(n: number) {
  const [sin, cos] = [SIN[n] as number, COS[n] as number];
  const t = n / OUT;
  const wave = sail.sin * cos - sail.cos * sin;
  const slope = sail.cos * cos + sail.sin * sin;
  point.up =
    sail.root +
    sail.wide * (t * sail.bank + wave * (LIFT[n] as number)) +
    sail.frill * (RUFFLE[n] as number);
  point.back = sail.wide * ((TRAIL[n] as number) * sail.trail - slope * t * t * 0.12);
  point.crest = slope * 0.76 + wave * 0.65;
  return point;
}

/** The film it is laid down as, on a map as large as it is: for each pixel how thick it is,
 * and by how thick, how lit, how much it shines and how far it is body (1), sail (0) or a
 * sail's edge (−1). */
const film = {
  map: new Float32Array(0),
  wide: 0,
  high: 0,
  /** The columns the stage shows. */
  from: 0,
  to: 0,
  /** The first and last columns it was laid at in each row; each time the next column and
   * the next row had their share too. */
  first: new Int32Array(0),
  last: new Int32Array(0),
};
/** Lays a little of it at a place, shared among the four pixels round it. */
function lay(px: number, py: number, own: number, light: number, shine: number, body: number) {
  const { map, wide, first, last } = film;
  if (px < film.from || py < 0 || px >= film.to || py >= film.high - 1) return;
  const [column, row] = [px | 0, py | 0];
  const [fx, fy] = [px - column, py - row];
  if (column < (first[row] as number)) first[row] = column;
  if (column > (last[row] as number)) last[row] = column;
  const i = (row * wide + column) * 4;
  const [a, b] = [own * (1 - fx) * (1 - fy), own * fx * (1 - fy)];
  map[i] = (map[i] as number) + a;
  map[i + 1] = (map[i + 1] as number) + a * light;
  map[i + 2] = (map[i + 2] as number) + a * shine;
  map[i + 3] = (map[i + 3] as number) + a * body;
  map[i + 4] = (map[i + 4] as number) + b;
  map[i + 5] = (map[i + 5] as number) + b * light;
  map[i + 6] = (map[i + 6] as number) + b * shine;
  map[i + 7] = (map[i + 7] as number) + b * body;
  const j = i + wide * 4;
  const [c, d] = [own * (1 - fx) * fy, own * fx * fy];
  map[j] = (map[j] as number) + c;
  map[j + 1] = (map[j + 1] as number) + c * light;
  map[j + 2] = (map[j + 2] as number) + c * shine;
  map[j + 3] = (map[j + 3] as number) + c * body;
  map[j + 4] = (map[j + 4] as number) + d;
  map[j + 5] = (map[j + 5] as number) + d * light;
  map[j + 6] = (map[j + 6] as number) + d * shine;
  map[j + 7] = (map[j + 7] as number) + d * body;
}

/** Lays down both sails, for an animal whose middle is at [x, y] on the map. */
function laySails(
  x: number,
  y: number,
  long: number,
  to: number,
  time: number,
  spine: Spine,
  young: boolean,
) {
  const steps = Math.ceil(long * 0.7);
  for (let a = 0; a < steps; a++) {
    const s = (a + 0.5) / steps;
    const half = thickness(s, young);
    const { on, up, ahead, above } = follow(spine, s);
    const ray = smooth(0.35, 0.95, Math.cos(s * RAYS * TURN));
    // Neighbouring rows are set off from each other, or their points would beat together.
    const off = (a * 0.618) % 1;
    for (const side of [1, -1]) {
      const { wide } = spread(s, side, half, time);
      const many = Math.ceil(wide * long * 1.12);
      for (let b = 0; b < many; b++) {
        const n = (((b + off) / many) * OUT) | 0;
        const { up: over, back, crest } = reach(n);
        const edge = many - b < 2.4 ? 1 : 0;
        // Thick as the body where it leaves it, and hardly there at its edge.
        const root = ROOT[n] as number;
        lay(
          x + to * (on - back * ahead - over * above) * long,
          y - (up + over * ahead - back * above) * long,
          0.4 + 1.45 * root + 0.38 * ray * (1 - (n / OUT) * 0.6) + edge * 0.75,
          0.46 + crest * 0.42 * (1 - root) + side * 0.08 + ray * 0.2 + edge * 0.3,
          0.14 + 0.32 * Math.max(0, crest) * (n / OUT) + 0.16 * ray + edge * 0.5,
          // Its edge has the colour of its gills.
          root * 0.7 - (EDGE[n] as number),
        );
      }
    }
  }
}

/** Lays down the body: round, lit from the ice above, with a light inside that beats slowly. */
function layBody(
  x: number,
  y: number,
  long: number,
  to: number,
  time: number,
  spine: Spine,
  young: boolean,
) {
  const skin = marks();
  const { light: lights, shine: shines } = skull();
  const steps = Math.ceil(long);
  for (let a = 0; a < steps; a++) {
    const s = (a + 0.5) / steps;
    const half = thickness(s, young);
    const low = droops(s, half);
    const { on, up, ahead, above } = follow(spine, s);
    const beat = 0.4 + 0.5 * (0.5 + 0.5 * Math.sin(s * 9 - time * 0.02));
    const inside = smooth(0.1, 0.24, s) * (1 - s * 0.6) * beat;
    // Its gills light its cheek, and its chin has a light of its own.
    const cheek = 0.2 + 0.4 * Math.exp(-(((s - 0.108) / 0.03) ** 2));
    const chin = 0.3 * smooth(0.12, 0.04, s);
    const u = ((s / HEAD / NECK) * FACE.along) | 0;
    const many = Math.max(2, Math.ceil(half * 2 * long));
    for (let b = 0; b < many; b++) {
      const f = (b + 0.5) / many;
      const q = f * 2 - 1;
      const over = q * half - low;
      const mark = skin[((f * ROUND) | 0) * ALONG + ((s * ALONG) | 0)] as number;
      const m = u < FACE.along ? ((f * FACE.round) | 0) * FACE.along + u : -1;
      const bone = m < 0 ? 0 : (lights[m] as number);
      const glow = m < 0 ? 0 : (shines[m] as number);
      const heart = Math.max(0, 1 - ((q + 0.12) * 2) ** 2) ** 2;
      lay(
        x + to * (on - over * above) * long,
        y - (up + over * ahead) * long,
        1.1 + 2.6 * Math.sqrt(1 - q * q),
        // The lake sends some of the light up again, on its belly.
        0.5 + 0.34 * q + mark + bone + 0.3 * smooth(-0.55, -1, q),
        cheek + glow + 0.5 * Math.max(0, mark) + inside * heart + chin * smooth(0.2, -0.9, q),
        1,
      );
    }
  }
}

/** The leviathan, or its calf: a long body that thins out into two great sails, all one skin.
 * It is laid down as film is, layer on layer, so light comes through the sails and where
 * one folds it is denser. `to` is the way it swims, −1 left and 1 right, and `lit` how much
 * of the shafts falls on it at an x. */
export function leviathan(
  dot: Dot,
  x: number,
  y: number,
  long: number,
  to: number,
  time: number,
  lit: (x: number) => number,
  stage: number,
  young = false,
) {
  const wide = Math.ceil(long * 1.24);
  const high = Math.ceil(long * 0.52);
  const [left, top] = [Math.round(x - wide / 2), Math.round(y - high / 2)];
  // It is left empty again below, so it need only be as large as the largest of them.
  if (film.map.length < wide * high * 4) film.map = new Float32Array(wide * high * 4);
  [film.wide, film.high] = [wide, high];
  [film.from, film.to] = [Math.max(0, -left), Math.min(wide - 1, stage - left)];
  film.first = new Int32Array(high).fill(wide);
  film.last = new Int32Array(high).fill(-9);
  const spine = bend(time);
  laySails(x - left - 0.5, y - top - 0.5, long, to, time, spine, young);
  layBody(x - left - 0.5, y - top - 0.5, long, to, time, spine, young);

  const plume = (which: number, near: boolean) =>
    gill(dot, x, y, long, to, time, spine, which, near, young);
  for (let which = 0; which < 3; which++) plume(which, false);
  const falls = Float32Array.from({ length: wide }, (_, column) => lit(left + column));
  const { map, first, last } = film;
  for (let row = 0; row < high; row++) {
    const above = Math.max(0, row - 1);
    const from = Math.min(first[row] as number, first[above] as number);
    const end = Math.max(last[row] as number, last[above] as number) + 1;
    if (end < from) continue;
    for (let column = from; column <= end; column++) {
      const i = (row * wide + column) * 4;
      const own = map[i] as number;
      if (own < 0.1) continue;
      const [px, py] = [left + column, top + row];
      const body = (map[i + 3] as number) / own;
      const grain = threshold(px, py);
      dot(
        px,
        py,
        body < -0.75 * grain - 0.12 ? "fan" : body > 0.15 + 0.7 * grain ? "hide" : "sail",
        (map[i + 1] as number) / own + (falls[column] as number) * (0.75 - 0.3 * body),
        (map[i + 2] as number) / own,
        1 - Math.exp(-own * 1.3),
      );
    }
    map.fill(0, (row * wide + from) * 4, (row * wide + end + 1) * 4);
  }

  threads(dot, x, y, long, to, time, spine);
  if (!young) stars(dot, x, y, long, to, time, spine);
  eye(dot, x, y, long, to, time, spine, young);
  for (let which = 0; which < 3; which++) plume(which, true);
}

type Part = (
  dot: Dot,
  x: number,
  y: number,
  long: number,
  to: number,
  time: number,
  spine: Spine,
) => void;

/** One of the feathery gills it wears behind its cheeks, three to a side, that sway after it. */
function gill(
  dot: Dot,
  x: number,
  y: number,
  long: number,
  to: number,
  time: number,
  spine: Spine,
  which: number,
  near: boolean,
  young: boolean,
) {
  const s = 0.098 + which * 0.013;
  const half = thickness(s, young);
  const { on, up, ahead, above } = follow(spine, s);
  const tall = (young ? 0.1 : 0.088) * (1 - which * 0.13);
  // They stand up like a crest, the first one steepest.
  const lean = (near ? 0.72 : 1.05) - which * 0.34;
  const root = half * (near ? 0.25 : 0.7);
  const steps = Math.ceil(tall * long * 1.3);
  for (let n = 0; n <= steps; n++) {
    const f = n / steps;
    const sway = 0.2 * Math.sin(time * 0.026 - f * 1.8 - which * 0.6 - (near ? 0 : 0.8)) * f;
    const angle = lean - f * 0.75 + sway;
    const back = tall * f * Math.cos(angle);
    const over = root + tall * f * Math.sin(angle);
    const px = x + to * (on - back * ahead - over * above) * long;
    const py = y - (up + over * ahead - back * above) * long;
    dot(Math.round(px), Math.round(py), "plume", near ? 0.7 : 0.45, 0.35 + 0.5 * f, 1);
    if (n % 2) continue;
    // Its filaments, on both sides, longest in the middle.
    const own = tall * long * 0.2 * Math.sin(Math.PI * (0.12 + 0.8 * f));
    for (const side of [1, -1])
      for (let out = 1; out <= own; out++) {
        const g = out / own;
        const turned = angle + side * (1.15 - 0.4 * g);
        dot(
          Math.round(px - to * Math.cos(turned) * out),
          Math.round(py - Math.sin(turned) * out),
          "plume",
          (near ? 0.5 : 0.25) + 0.4 * g,
          0.3 + 0.7 * g,
          near ? 0.95 : 0.7,
        );
      }
  }
}

/** Threads stream from the end of its tail, with small lights along them. */
const threads: Part = (dot, x, y, long, to, time, spine) => {
  const { on, up, ahead, above } = follow(spine, 0.985);
  for (const [thread, length] of [0.2, 0.27, 0.16].entries())
    for (let far = 0; far < length; far += 0.8 / long) {
      const f = far / length;
      const over = (Math.sin(f * 5 - time * 0.02 + thread * 1.3) * 0.02 + (thread - 1) * 0.02) * f;
      const bead = Math.round(far * long) % 11 === 5;
      dot(
        Math.round(x + to * (on - far * ahead - over * above) * long),
        Math.round(y - (up + over * ahead - far * above) * long),
        "spot",
        0.75,
        bead ? 1 : 0.35,
        (bead ? 1 : 0.7) * (1 - f * 0.7),
      );
    }
};

/** Lights stand in its sails like stars, great ones and small ones, and in a row along its
 * side, which light up one after the other. */
const stars: Part = (dot, x, y, long, to, time, spine) => {
  const glint = (on: number, up: number, great: number, swell: number) => {
    const [px, py] = [Math.round(x + to * on * long), Math.round(y - up * long)];
    dot(px, py, "spot", 0.8, swell, 1);
    if (great < 0.18) return;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      dot(px + dx, py + dy, "spot", 0.7, swell * 0.8, great < 0.5 ? 0.5 : 0.9);
      if (great > 0.62) dot(px + dx * 2, py + dy * 2, "spot", 0.6, swell * 0.6, 0.4);
    }
  };
  for (let star = 0; star < 96; star++) {
    const s = 0.16 + 0.8 * hash(star, 151) ** 1.3;
    const t = 0.15 + 0.8 * hash(star, 152) ** 0.8;
    const { on, up, ahead, above } = follow(spine, s);
    spread(s, star % 2 ? 1 : -1, thickness(s, false), time);
    if (sail.wide < 0.02) continue;
    const { up: over, back } = reach(Math.round(t * OUT));
    glint(
      on - back * ahead - over * above,
      up + over * ahead - back * above,
      hash(star, 153) ** 3,
      0.7 + 0.3 * Math.sin(time * 0.03 + star * 2.1),
    );
  }
  for (let light = 0; light < 17; light++) {
    const s = 0.17 + light * 0.043;
    const { on, up, ahead, above } = follow(spine, s);
    const over = thickness(s, false) * 0.3;
    const swell = 0.45 + 0.55 * Math.max(0, Math.sin(light * 0.55 - time * 0.025));
    glint(on - over * above, up + over * ahead, light < 9 ? 0.55 : 0.3, swell);
  }
};

/** How often it closes its eyes, and for how long, in ticks. */
const BLINK = 620;
const CLOSES = 24;

/** Its eye: small and dark, deep under its brow, with a heavy lid that now and then closes
 * slowly. At night a faint light stands round it. */
function eye(
  dot: Dot,
  x: number,
  y: number,
  long: number,
  to: number,
  time: number,
  spine: Spine,
  young: boolean,
) {
  const s = EYE.u * HEAD;
  const { on, up, ahead, above } = follow(spine, s);
  const half = thickness(s, young);
  const over = EYE.v * half - droops(s, half);
  const ex = x + to * (on - over * above) * long;
  const ey = y - (up + over * ahead) * long;
  const r = Math.max(1.2, (young ? 0.0088 : 0.0046) * long);
  const blink = ((time % BLINK) + BLINK) % BLINK;
  const closed = blink < CLOSES ? Math.sin((blink / CLOSES) * Math.PI) : 0;
  const reach = r * 2.4;
  for (let py = Math.floor(ey - reach); py <= ey + reach; py++)
    for (let px = Math.floor(ex - reach); px <= ex + reach; px++) {
      // It is longer than it is high, and lies along its head.
      const [dx, dy] = [px + 0.5 - ex, py + 0.5 - ey + to * above * (px + 0.5 - ex)];
      const far = Math.hypot(dx / 1.25, dy) / r;
      const open =
        smooth(1.25, 0.8, far) * smooth(closed * 1.9 - 0.95, closed * 1.9 - 0.55, dy / r);
      dot(px, py, "hide", 0.42, 1, 0.6 * ridge(far - 1.55, 0.28));
      dot(px, py, "fur", 0.04, 0, 0.94 * open);
    }
}
