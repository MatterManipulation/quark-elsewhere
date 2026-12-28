import { pixelArt } from "@matter/ui";
import { smooth, sweep } from "./noise.ts";
import type { Steps } from "./steps.ts";

const { hash } = pixelArt;
const TURN = Math.PI * 2;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** What things are made of; a pixel names one by its place here, and 0 is nothing. */
export const STUFFS = [
  "none",
  "bark",
  "moss",
  "leaf",
  "petal",
  "throat",
  "heart",
  "snow",
  "honey",
  "ember",
  "pine",
  "hill",
  "water",
  "wood",
  "thatch",
  "straw",
  "paper",
  "window",
  "lamp",
  "cloth",
  "hair",
  "fur",
  "down",
  "brass",
] as const;
export type Stuff = Exclude<(typeof STUFFS)[number], "none">;

/** A part of the picture as what it is made of and which way each pixel of it faces, so
 * that any hour's light can be laid on it. */
export interface Layer {
  left: number;
  top: number;
  width: number;
  height: number;
  stuff: Uint8Array;
  /** Its own shade, 0–255. */
  own: Uint8Array;
  /** Which way it faces: right and up, −127 to 127. */
  right: Int8Array;
  up: Int8Array;
  /** How much air lies before it, 0–255. */
  haze: Uint8Array;
}
export const layerOf = (left: number, top: number, width: number, height: number): Layer => ({
  left: Math.round(left),
  top: Math.round(top),
  width,
  height,
  stuff: new Uint8Array(width * height),
  own: new Uint8Array(width * height),
  right: new Int8Array(width * height),
  up: new Int8Array(width * height),
  haze: new Uint8Array(width * height),
});

/** Something that hangs and stirs in the air: a layer whose rows swing from its top. */
export interface Hanging {
  layer: Layer;
  /** How far its foot swings, in pixels, and its own beat. */
  swing: number;
  beat: number;
}
/** A light that shows in the dark: where, how far it reaches, how strong, and whether it is
 * a window's, put out when people go to bed. */
export interface Lamp {
  x: number;
  y: number;
  reach: number;
  strong: number;
  indoors?: boolean;
}
/** A part that is there at some hours and not at others. */
export interface Pose {
  layer: Layer;
  at(hour: number): boolean;
}
export type Point = readonly [x: number, y: number];
/** A place on a limb, and half how thick it is there. */
interface Spot {
  x: number;
  y: number;
  r: number;
}
/** The way a limb runs: where it is at a share of its length. */
export type Way = (share: number) => Spot;

/** Draws on a layer, with `haze` before what is drawn. */
export function brush(layer: Layer, haze = (_y: number) => 0) {
  const dot = (x: number, y: number, stuff: Stuff, own: number, right = 0, up = 0) => {
    const [px, py] = [Math.round(x) - layer.left, Math.round(y) - layer.top];
    if (px < 0 || py < 0 || px >= layer.width || py >= layer.height) return;
    const i = py * layer.width + px;
    layer.stuff[i] = STUFFS.indexOf(stuff);
    layer.own[i] = Math.round(Math.min(1, Math.max(0, own)) * 255);
    layer.right[i] = Math.round(Math.max(-1, Math.min(1, right)) * 127);
    layer.up[i] = Math.round(Math.max(-1, Math.min(1, up)) * 127);
    layer.haze[i] = Math.round(haze(y) * 255);
  };
  /** Darkens what is already drawn, in a round patch. */
  const shadow = (cx: number, cy: number, r: number, keep: number) => {
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const [px, py] = [x - layer.left, y - layer.top];
        if (
          px < 0 ||
          py < 0 ||
          px >= layer.width ||
          py >= layer.height ||
          Math.hypot(x - cx, y - cy) > r
        )
          continue;
        const i = py * layer.width + px;
        layer.own[i] = (layer.own[i] as number) * keep;
      }
  };
  /** A round thing, lit as a ball; `ragged` frays its edge and ruffles it. */
  const ball = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    stuff: Stuff,
    own: number,
    ragged = 0,
  ) => {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        const [dx, dy] = [(x - cx) / (rx + 0.3), (y - cy) / (ry + 0.3)];
        if (Math.hypot(dx, dy) + (hash(x, y) - 0.5) * ragged > 1) continue;
        const tuft = ((hash(x >> 1, y >> 1) - 0.5) * 0.9 + (hash(x, y + 77) - 0.5) * 0.6) * ragged;
        dot(x, y, stuff, own + tuft, dx * 0.9, -dy * 0.9);
      }
  };
  /** A limb through `points`, thinning from `thick` to `thin`, with furrowed bark and
   * moss along its top. Gives back the way it runs, to set things on. */
  const limb = function* (
    points: readonly Point[],
    thick: number,
    thin: number,
    mossy = 0,
  ): Steps<Way> {
    const spots: (Spot & { along: number })[] = [];
    const last = points.length - 1;
    for (let leg = 0; leg < last; leg++) {
      const [p0, p1, p2, p3] = [-1, 0, 1, 2].map(
        (by) => points[Math.min(last, Math.max(0, leg + by))] as Point,
      ) as [Point, Point, Point, Point];
      const long = Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 1.5) + 1;
      for (let step = 0; step < long; step++) {
        const f = step / long;
        const curve = (k: 0 | 1) =>
          0.5 *
          (2 * p1[k] +
            (p2[k] - p0[k]) * f +
            (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * f * f +
            (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * f ** 3);
        const along = (leg + f) / last;
        spots.push({ x: curve(0), y: curve(1), r: lerp(thick, thin, along ** 0.8), along });
      }
    }
    let gone = 0;
    for (const [n, { x, y, r, along }] of spots.entries()) {
      if (n % 8 === 0) yield;
      const [to, from] = [spots[n + 1] ?? { x, y }, spots[n - 1] ?? { x, y }];
      const [tx, ty] = [to.x - from.x, to.y - from.y];
      const size = Math.hypot(tx, ty) || 1;
      const [nx, ny] = [-ty / size, tx / size];
      gone += size / 2;
      for (let off = -r; off <= r; off += 0.45) {
        const across = off / (r + 0.4);
        const furrow =
          r > 2
            ? sweep(gone * 0.055, off * 0.55 + sweep(gone * 0.03, 0.5, 2, 603) * 5, 3, 601) - 0.5
            : 0;
        const up = -ny * across;
        // Moss in cushions along the top, wherever rain would lie.
        const wet =
          sweep(gone * 0.09, 3.5, 3, 607) + 0.3 * up + (hash(n, Math.round(off)) - 0.5) * 0.3;
        const moss = mossy > 0 && up > 0.1 && along > 0.1 && wet > 1.24 - mossy;
        dot(
          x + nx * off,
          y + ny * off,
          moss ? "moss" : "bark",
          0.5 + furrow * 1.5,
          nx * across * 0.92 + furrow * 0.5,
          up * 0.92,
        );
      }
    }
    return (f) => spots[Math.min(spots.length - 1, Math.round(f * (spots.length - 1)))] as Spot;
  };
  /** One blossom: five petals, notched at the tip and deeper toward the throat, round a
   * spray of golden stamens; `lean` is how far it is turned from us. */
  const flower = (
    cx: number,
    cy: number,
    r: number,
    turn: number,
    lean: number,
    own: number,
    kind: Stuff = "petal",
  ) => {
    const squash = 1 - 0.38 * lean;
    const [c, s] = [Math.cos(turn * 2), Math.sin(turn * 2)];
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const [px, py] = [(x - cx) / r, (y - cy) / r];
        const [dx, dy] = [px * c + py * s, (py * c - px * s) / squash];
        const out = Math.hypot(dx, dy);
        const round = ((((Math.atan2(dy, dx) + turn) / TURN) * 5) % 5) + 5;
        const mid = Math.abs((round % 1) - 0.5) * 2;
        const notch = r > 3.4 ? 0.15 * Math.exp(-((mid / 0.16) ** 2)) : 0;
        const edge = 1.03 - (r > 3.4 ? 0.34 : 0.46) * mid ** 3.4 - notch;
        if (out > edge) continue;
        if (out < 0.16 && r > 2.4) {
          dot(x, y, "throat", 0.5, 0, 0.3);
          continue;
        }
        const reach = out / edge;
        const seam = mid > (r > 7 ? 0.9 : 0.84) && r > 3 ? 0.3 : 0;
        const vein =
          r > 7 && reach > 0.3 && reach < 0.86 && Math.abs(((mid * 2.6 + 0.5) % 1) - 0.5) < 0.09
            ? 0.1
            : 0;
        // Each petal lies a little under the next.
        const under = r > 3.4 ? 0.2 * ((round % 1) - 0.5) : 0;
        const deep = r > 3.4 && reach < 0.5 ? 0.34 * (1 - reach / 0.5) : 0;
        const lip = r > 5 && reach > 0.86 ? 0.1 : 0;
        dot(
          x,
          y,
          kind,
          own + 0.3 * reach - 0.14 - seam - vein + under - deep + lip,
          px * 0.6,
          -py * 0.6,
        );
      }
    if (r <= 2.4) return;
    const stamens = r > 6 ? 13 : r > 3.4 ? 7 : 3;
    for (let n = 0; n < stamens; n++) {
      const angle = (n / stamens) * TURN + turn;
      const out = r * (r > 6 ? 0.28 + 0.24 * hash(n, Math.round(cx)) : r > 3.4 ? 0.34 : 0.2);
      const tip = (far: number): Point => {
        const [dx, dy] = [Math.cos(angle) * far, Math.sin(angle) * far * squash];
        return [cx + dx * c - dy * s, cy + dx * s + dy * c];
      };
      if (r > 6 && n % 2 === 0)
        for (let far = 1; far < out; far++) dot(...tip(far), "down", 0.9, 0, 0.3);
      dot(...tip(out), "heart", 0.9, 0, 0.4);
    }
  };
  /** A leaf from its stalk, `long` pixels toward `angle`. */
  const leaf = (x: number, y: number, long: number, angle: number, own: number) => {
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    for (let step = 0; step <= long; step += 0.5) {
      const half = Math.sin((step / long) * Math.PI) ** 0.8 * long * 0.24;
      for (let off = -half; off <= half; off += 0.5)
        dot(
          x + dx * step - dy * off,
          y + dy * step + dx * off,
          "leaf",
          own + (off > 0 ? 0.12 : -0.1),
          -dy * Math.sign(off) * 0.5,
          0.4,
        );
    }
  };
  return { dot, shadow, ball, limb, flower, leaf };
}
export type Brush = ReturnType<typeof brush>;

/** A cloud of blossom: puffs of flowers heaped from the back to the front, deep in the
 * hollows and pale where they catch the light. The nearer it hangs, the larger its flowers
 * (`bold`), and `near` of them are close enough to see whole. */
export function* blossom(
  { ball, shadow, flower, leaf }: Brush,
  next: () => number,
  cx: number,
  cy: number,
  r: number,
  unit: number,
  near: number,
  bold: number,
): Steps<void> {
  const many = Math.max(3, Math.round(4 + r / (5 * unit)));
  const puffs = Array.from({ length: many }, (_, n) => {
    const [angle, out] = [n * 2.39996 + next(), Math.sqrt(n / many) * 0.74];
    return {
      x: cx + Math.cos(angle) * out * r,
      y: cy + Math.sin(angle) * out * r * 0.74,
      r: r * (0.32 + 0.16 * next()),
    };
  }).sort((a, b) => a.y - b.y);
  /** A sprig: a leaf or two with a bud between them. */
  const sprig = (x: number, y: number, angle: number, own: number) => {
    const long = (3.6 + 2.6 * next()) * unit * bold;
    leaf(x, y, long, angle - 0.4 - 0.3 * next(), own);
    if (next() < 0.5) leaf(x, y, long * 0.8, angle + 0.7, own - 0.1);
    const bud = Math.max(0.6, 0.9 * unit);
    ball(
      Math.round(x + Math.cos(angle) * long),
      Math.round(y + Math.sin(angle) * long),
      bud,
      bud,
      "throat",
      0.6,
    );
  };
  for (let n = 0; n < many; n++) {
    const angle = next() * TURN;
    sprig(
      cx + Math.cos(angle) * r * 0.96,
      cy + Math.sin(angle) * r * 0.76,
      angle + next() - 0.5,
      0.5,
    );
  }
  for (const puff of puffs) {
    yield;
    shadow(puff.x, puff.y + puff.r * 0.25, puff.r * 1.12, 0.6);
    ball(puff.x, puff.y, puff.r, puff.r * 0.86, "petal", 0.02, 0.22);
    const flowers = Array.from({ length: Math.ceil((puff.r / unit / bold) ** 2 * 0.5) }, () => {
      const [angle, out] = [next() * TURN, Math.sqrt(next()) * 0.98];
      return { dx: Math.cos(angle) * out, dy: Math.sin(angle) * out, up: Math.sqrt(1 - out * out) };
    }).sort((a, b) => a.up - b.up);
    for (const [n, { dx, dy, up }] of flowers.entries()) {
      if (n % 8 === 0) yield;
      const lit = Math.max(0, -0.24 * dx - 0.76 * dy + 0.52 * up);
      const own = 0.1 + 0.56 * lit + 0.16 * (next() - 0.5) - 0.14 * ((puff.y - cy) / r);
      const size = Math.max(1.3, lerp(1.8, 3.1, up) * unit * bold);
      const [x, y] = [puff.x + dx * puff.r, puff.y + dy * puff.r * 0.86];
      if (up > 0.3) shadow(x + 0.16 * size, y + 0.42 * size, size * 1.05, 0.7);
      flower(x, y, size, next() * TURN, next(), own);
    }
    if (next() < 0.5)
      sprig(puff.x + (next() - 0.5) * puff.r, puff.y + puff.r * 0.5, 0.6 + 2 * next(), 0.46);
  }
  const whole = Array.from({ length: near }, () => {
    const [angle, out] = [next() * TURN, Math.sqrt(next()) * 0.84];
    return {
      dx: Math.cos(angle) * out,
      dy: Math.sin(angle) * out * 0.74,
      size: (3.6 + 2 * next()) * unit * bold,
    };
  }).sort((a, b) => a.size - b.size);
  for (const { dx, dy, size } of whole) {
    const [x, y] = [cx + dx * r, cy + dy * r];
    yield;
    shadow(x + size * 0.12, y + size * 0.4, size * 1.05, 0.6);
    flower(x, y, size, next() * TURN, next() * 0.8, 0.58 - dy * 0.24);
  }
}

/** How far a mist has risen at `y` before what stands on a foot at `foot`. */
export const mistAt = (y: number, foot: number, deep: number) => smooth(foot - deep, foot, y);
