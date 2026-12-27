import { pixelArt } from "@matter/ui";
import { brush, type Lamp, type Layer, mistAt, type Stuff } from "./blackhole-parts.ts";
import { smooth, sweep } from "./noise.ts";
import type { Steps } from "./steps.ts";

const { hash, seeded } = pixelArt;
const TURN = Math.PI * 2;
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** The rows of crowns from the far side to the near: how high they stand over the foot of
 * the stage, how large, and how much air lies before them. */
const ROWS = [
  { up: 66, big: 2.6, haze: 0.66 },
  { up: 60, big: 4, haze: 0.56 },
  { up: 52, big: 6, haze: 0.44 },
  { up: 41, big: 9, haze: 0.3 },
  { up: 26, big: 13, haze: 0.16 },
  { up: 5, big: 20, haze: 0.04 },
] as const;
/** Kinds of tree, in the order groves of them run into each other. */
const KINDS = [
  "pine",
  "leaf",
  "honey",
  "petal",
  "ember",
  "petal",
  "snow",
  "leaf",
] as const satisfies readonly Stuff[];

/** The wood far below, all in flower, with hills behind it and a river coming down through
 * it. People live there too: `lamps` gets their windows. */
export function* drawWood(layer: Layer, unit: number, lamps: Lamp[]): Steps<void> {
  const { width, height } = layer;
  const u = unit;
  const next = seeded(0x7ee5);
  const foot = (up: number) => height - up * u;
  const rough = (x: number, fine: number, seed: number) =>
    sweep((x / u) * fine, 0.5, 3, seed) - 0.5;

  // Hills, each range nearer and clearer than the last.
  for (const [up, haze, seed] of [
    [85, 0.74, 621],
    [74, 0.56, 622],
  ] as const) {
    const { dot } = brush(layer, (y) => lerp(haze, 0.97, mistAt(y, foot(62), 22 * u)));
    for (let x = 0; x < width; x++) {
      if (x % 16 === 0) yield;
      const crest = foot(up + 34 * rough(x, 0.012, seed) + 5 * rough(x, 0.12, seed + 5));
      const slope = rough(x + 3 * u, 0.02, seed) - rough(x - 3 * u, 0.02, seed);
      for (let y = Math.ceil(crest); y < foot(52); y++) {
        // Spurs run down from the crest, with woods in the folds between them.
        const spur =
          sweep(x / u / 11 + (y - crest) / u / 16, (y - crest) / u / 40, 3, seed + 9) - 0.5;
        const wooded = spur < -0.02 && hash(x >> 1, y >> 1) < 0.5 - spur * 3;
        dot(
          x,
          y,
          wooded ? "pine" : "hill",
          (wooded ? 0.42 : 0.56) + 1.5 * spur + (y - crest < 1.5 ? 0.3 : 0),
          slope * 9 + spur * 2,
          0.4,
        );
      }
    }
  }

  /** The river's middle and half its width, `up` over the foot of the stage. */
  const bank = (up: number) => {
    const near = 1 - up / 68;
    return {
      x: (118 + 30 * Math.sin(up * 0.1 + 0.6) * (0.35 + near) - 20 * near) * u,
      half: (0.7 + 20 * near ** 1.9) * u,
    };
  };
  const water = brush(layer, (y) => lerp(0.62, 0.04, smooth(foot(68), foot(20), y)));
  for (let y = Math.floor(foot(68)); y < height; y++) {
    if (y % 8 === 0) yield;
    const { x, half } = bank((height - y) / u);
    for (let dx = -half - 1; dx <= half + 1; dx++) {
      const ripple = sweep((x + dx) / u / 7, y / u / 1.3, 3, 631) - 0.5;
      const shore = 1 - Math.abs(dx) / (half + 1);
      water.dot(x + dx, y, "water", 0.62 + 1.1 * ripple - 0.5 * smooth(0.24, 0, shore), 0, 0.5);
    }
  }

  for (const [row, { up, big, haze }] of ROWS.entries()) {
    const crowns: { x: number; y: number; r: number; kind: Stuff }[] = [];
    for (let x = -big * u; x < width + big * u; x += big * (0.62 + 0.62 * next()) * u) {
      // Here and there an old one stands above the rest.
      const old = row < 5 && next() < 0.12 ? 1 : 0;
      const r = big * (0.55 + 0.75 * next() + 0.45 * old) * u;
      const y = foot(up + big * (2.4 * rough(x, 0.024, 641 + row) + next() - 0.5 + 0.8 * old));
      const river = bank(Math.max(0, up - big * 0.7));
      if (Math.abs(x - river.x) < river.half + r * 0.8) continue;
      const grove =
        sweep((x / u) * 0.017 + row * 7, 0.5, 2, 651) * 1.5 - 0.25 + 0.16 * (next() - 0.5);
      crowns.push({
        x,
        y,
        r,
        kind: KINDS[Math.floor(Math.max(0, Math.min(0.999, grove)) * KINDS.length)] as Stuff,
      });
    }
    crowns.sort((a, b) => a.y - b.y);
    for (const { x, y, r, kind } of crowns) {
      // Mist lies among the trunks, so each row stands out of the one before it.
      const { ball, dot } = brush(layer, (at) =>
        lerp(haze, Math.min(0.9, haze + 0.6), smooth(0.1 * r, 1.5 * r, at - y)),
      );
      const [ground, stem] = [Math.min(height, y + 2.1 * r), Math.max(1, r * 0.13)];
      for (let at = y; at < ground; at++)
        for (let dx = -stem; dx <= stem; dx++) dot(x + dx, at, "bark", 0.45, dx / stem, 0);
      const pointed = kind === "pine";
      const lobes = Math.max(3, Math.round(4 + r / 2.2));
      const heap = Array.from({ length: lobes }, (_, n) => {
        const [angle, out] = [n * 2.39996 + x, Math.sqrt((n + 0.3) / lobes)];
        return { dx: Math.cos(angle) * out * 0.78, dy: Math.sin(angle) * out * 0.56 };
      }).sort((a, b) => b.dy - a.dy);
      for (const { dx, dy } of heap) {
        yield;
        const [lx, ly] = [
          x + dx * r * (pointed ? 0.7 - dy * -0.5 : 1),
          y + dy * r * (pointed ? 1.5 : 1),
        ];
        const lobe = r * (r > 12 * u ? 0.32 : 0.42);
        ball(lx, ly, lobe, lobe * 0.8, kind, 0.4 - dy * 0.34, 0.2);
        // Light catches the top of each lobe, and each has a hollow under it.
        for (let n = 0; n < lobe * lobe * 0.9; n++) {
          const [angle, out] = [next() * TURN, Math.sqrt(next())];
          const [tx, ty] = [Math.cos(angle) * out, Math.sin(angle) * out];
          const own = 0.46 - ty * 0.44 - dy * 0.22 + 0.2 * (next() - 0.5);
          dot(lx + tx * lobe, ly + ty * lobe * 0.8, kind, own, tx * 0.7, -ty * 0.8);
          if (row > 3)
            dot(lx + tx * lobe + 1, ly + ty * lobe * 0.8, kind, own - 0.05, tx * 0.7, -ty * 0.8);
        }
      }
      if (row < 1 || next() > 0.4) continue;
      // Someone's window, up among the flowers.
      const [wx, wy] = [
        Math.round(x + (next() - 0.5) * r),
        Math.round(y + (next() * 0.5 - 0.1) * r),
      ];
      const size = row > 4 ? 3 : row > 3 ? 2 : 1;
      if (size > 1)
        for (let i = -1; i <= size - 1; i++) {
          dot(wx + i, wy - 1, "wood", 0.9, 0, 0.6);
          dot(wx + i, wy + size, "wood", 0.7);
        }
      for (let j = 0; j < size; j++)
        for (let i = 0; i < Math.max(1, size - 1); i++) dot(wx + i, wy + j, "window", 0.8);
      lamps.push({
        x: wx,
        y: wy,
        reach: (3 + 2.8 * row) * u,
        strong: 0.34 + 0.08 * row,
        indoors: hash(wx, wy) < 0.7,
      });
    }
    // A footbridge over the river, and a boat below it with a lamp at its bow.
    if (row === 3) {
      const { x, half } = bank(41);
      const { dot } = brush(layer, () => haze);
      for (let dx = -half - 5 * u; dx <= half + 5 * u; dx++) {
        const arch = foot(41) - 4.5 * u * (1 - (dx / (half + 5 * u)) ** 2);
        dot(x + dx, arch, "wood", 0.85, 0, 0.8);
        dot(x + dx, arch + 1, "wood", 0.3);
        if (Math.round(dx) % 3 === 0) dot(x + dx, arch - 2, "wood", 0.7);
      }
    }
    if (row === 4) {
      const { x, half } = bank(23);
      const { dot, ball } = brush(layer, () => 0.08);
      const [bx, by] = [Math.round(x - half * 0.2), Math.round(foot(23))];
      for (let dx = -5 * u; dx <= 5 * u; dx++) {
        const rise = (dx / (5 * u)) ** 2 * 2 * u;
        for (let dy = 0; dy < 2.4 * u; dy++)
          dot(
            bx + dx * (1 - 0.1 * dy),
            by - rise + dy,
            "wood",
            dy < 1 ? 0.9 : 0.4,
            dx / (6 * u),
            0.2,
          );
      }
      ball(bx - 5 * u, by - 5 * u, Math.max(0.6, 0.9 * u), Math.max(0.6, 1.1 * u), "lamp", 0.9);
      for (let up = 0; up < 3 * u; up++) dot(bx - 5 * u, by - 2 * u - up, "bark", 0.5);
      lamps.push({
        x: Math.round(bx - 5 * u),
        y: Math.round(by - 5 * u),
        reach: 13 * u,
        strong: 0.8,
      });
    }
  }
}
