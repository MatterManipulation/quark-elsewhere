import { pixelArt } from "@matter/ui";
import {
  type Brush,
  blossom,
  brush,
  type Hanging,
  type Lamp,
  type Layer,
  layerOf,
  type Point,
  type Pose,
  type Stuff,
  type Way,
} from "./blackhole-parts.ts";
import { drawWood } from "./blackhole-wood.ts";
import { sweep } from "./noise.ts";
import type { Steps } from "./steps.ts";

const { hash, seeded } = pixelArt;

/** What a mark in a drawing below is made of, its shade, and which way it faces. */
const MARKS: Record<string, readonly [stuff: Stuff, own: number, right: number]> = {
  "#": ["cloth", 0.4, 0.5],
  "/": ["cloth", 0.74, -0.7],
  "|": ["cloth", 0.12, 0.6],
  "~": ["paper", 0.6, 0],
  h: ["hair", 0.5, 0],
  "*": ["fur", 0.12, 0],
  "+": ["fur", 0.8, 0.6],
  w: ["hill", 0.5, 0.4],
  o: ["ember", 0.8, -0.4],
  d: ["down", 0.8, -0.3],
  k: ["heart", 0.9, 0],
  e: ["fur", 0, 0],
};
/** The traveller sits with their back to us, or sleeps under the cloak. */
const SITTING = [
  "...hhhh....",
  "..hhhhhh...",
  "..hhhhhh...",
  "..hhhhhh...",
  "...hhhh....",
  "..~~~~~....",
  ".//###|~...",
  ".//####|~..",
  ".//|###|...",
  ".//|###||..",
  ".//|####|..",
  ".//|##|#|..",
  ".//#|#|#|..",
  ".//#|#|##|.",
  ".//#|#||#|.",
  "///#|##|##|",
  "///#|##|##|",
] as const;
const ASLEEP = [
  "..hhh................",
  ".hhhhh....//////.....",
  ".hhhhh~~////#|###....",
  "..hhh~~////##|#####..",
  ".~~~~/////###|###|##.",
  ".~~~/////###|###|####",
] as const;
/** The cat sits up to look, lies along the bough in the warm of the day, and at night
 * sleeps on the traveller. */
const CAT = {
  up: [
    ".+...+.",
    ".*+.+*.",
    ".*****+",
    ".*****+",
    ".*****.",
    "..***+.",
    ".****+.",
    ".*****+",
    ".*****+",
    "*******",
    "*******",
    "*******",
    ".*****+",
  ],
  lying: ["+..+.......", "*++*..+++..", "****+*****+", "***********", ".**********"],
  curled: ["..++++...", ".******+.", "+*******+", "**+******"],
} as const;
const BIRD = [
  "..dd.....",
  ".ded.....",
  "kddww....",
  ".oowwww..",
  ".ooowwww.",
  "..ooo...w",
] as const;

export interface Bough {
  layer: Layer;
  hanging: Hanging[];
  poses: Pose[];
  lamps: Lamp[];
  /** Where the cat's tail hangs from while it sits up. */
  tail: Point;
  /** The mouth of the chimney. */
  chimney: Point;
}

const upAndAbout = (hour: number) => hour > 5.8 || hour < 0.6;
const basking = (hour: number) => hour > 10.2 && hour < 15.6;
export const watching = (hour: number) => upAndAbout(hour) && !basking(hour);

/** The bough and all that lives on it, down the right of the stage and under the hole at
 * `cy`; and far below, the wood. */
export function* makeBough(
  width: number,
  height: number,
  unit: number,
  cy: number,
  small: boolean,
): Steps<Bough> {
  const layer = layerOf(0, 0, width, height);
  const u = unit;
  const lamps: Lamp[] = [];
  const hanging: Hanging[] = [];
  const poses: Pose[] = [];
  /** A place given on a stage 576 × 360 with the hole at 164: from its right edge, and
   * from the hole up and down. */
  const at = (x: number, y: number): Point => [width - (576 - x) * u, cy + (y - 164) * u];
  yield* drawWood(layer, u, lamps);

  const next = seeded(0xb10550);
  const own = brush(layer);
  const { dot, ball, limb, flower, shadow } = own;
  const cloud = (x: number, y: number, r: number, near: number, bold = 1) =>
    blossom(own, next, ...at(x, y), r * u, u, near, bold);
  // Behind the limbs.
  yield* cloud(562, 20, 40, 0);
  yield* cloud(502, 12, 27, 0);
  yield* cloud(570, 150, 22, 0);
  // The trunk, and the two boughs it holds out.
  const trunk: Point[] = [
    at(566, 360),
    at(548, 262),
    at(556, 160),
    at(538, 88),
    at(560, 10),
    at(580, -40),
  ];
  // On an upright stage there is room to see it go down to its roots.
  if (small) trunk.unshift(at(540, 740), at(562, 640), at(572, 500));
  else trunk.unshift(at(574, 420));
  yield* limb(trunk, (small ? 34 : 21) * u, 11 * u, 0.42);
  const upper = yield* limb(
    [at(545, 104), at(500, 56), at(446, 34), at(396, 30), at(344, 42)],
    8 * u,
    1.1 * u,
    0.5,
  );
  yield* limb([at(500, 56), at(486, 26), at(470, -6)], 4.4 * u, 2 * u);
  yield* limb([at(446, 34), at(420, 16), at(384, 8)], 2.6 * u, 0.8 * u);
  yield* limb([at(556, 170), at(584, 130)], 6 * u, 4 * u);
  const lower = yield* limb(
    [
      at(552, 250),
      at(506, 276),
      at(440, 292),
      at(372, 299),
      at(304, 298),
      at(250, 288),
      at(206, 268),
    ],
    11 * u,
    1 * u,
    0.62,
  );
  yield* limb([at(404, 297), at(372, 316), at(330, 326)], 2.6 * u, 0.7 * u);
  yield* limb([at(262, 291), at(236, 300), at(214, 298)], 1.5 * u, 0.6 * u);
  yield* limb([at(470, 286), at(486, 316), at(520, 338)], 4 * u, 2 * u);
  {
    const [x, y] = at(551, 204);
    ball(x, y, 4.6 * u, 6 * u, "bark", 0.3);
    ball(x, y, 2.4 * u, 3.6 * u, "bark", 0.02);
  }

  const lamp = (x: number, y: number, reach: number, strong: number, indoors = false) =>
    lamps.push({ x: Math.round(x), y: Math.round(y), reach: reach * u, strong, indoors });

  yield;
  // The house at the fork: round, of planks, under a thatched cap, with a porch.
  const [hx, floor] = at(500, 273);
  const [half, tall] = [15 * u, 23 * u];
  const chimney: Point = [hx + 9.4 * u, floor - tall - 19 * u];
  {
    for (let up = 0; up < tall; up++)
      for (let dx = -Math.ceil(half); dx <= half; dx++) {
        const round = dx / (half + 0.5);
        if (Math.abs(round) > 1) continue;
        const plank = Math.floor((Math.asin(round) / Math.PI) * 9 + 9);
        const seam =
          Math.floor((Math.asin(Math.min(1, (dx + 1) / (half + 0.5))) / Math.PI) * 9 + 9) !== plank;
        const under = up > tall - 4 * u ? 0.24 : 0;
        dot(
          hx + dx,
          floor - up,
          "wood",
          0.5 + (hash(plank, 5) - 0.5) * 0.26 - (seam ? 0.24 : 0) - under,
          round * 0.92,
          0,
        );
      }
    // A round window with flowers under it, and a round-headed door with a pane of its own.
    const pane = (px: number, py: number, r: number) => {
      ball(px, py, r + 1.1, r + 1.1, "wood", 0.86);
      ball(px, py, r, r, "window", 0.9);
      for (let k = -Math.floor(r); k <= r; k++) {
        dot(px + k, py, "wood", 0.4);
        dot(px, py + k, "wood", 0.4);
      }
    };
    pane(hx - 6 * u, floor - 12 * u, 3.4 * u);
    lamp(hx - 6 * u, floor - 12 * u, 22, 0.8, true);
    for (let dx = -4 * u; dx <= 4 * u; dx++) {
      dot(hx - 6 * u + dx, floor - 6.6 * u, "wood", 0.8, 0, 0.6);
      dot(
        hx - 6 * u + dx,
        floor - 7.6 * u,
        hash(Math.round(dx), 4) < 0.4 ? "leaf" : "petal",
        0.75,
        0,
        0.6,
      );
      if (hash(Math.round(dx), 8) < 0.5) dot(hx - 6 * u + dx, floor - 8.6 * u, "snow", 0.8, 0, 0.6);
    }
    for (let up = 0; up < 13 * u; up++)
      for (let dx = -3.4 * u; dx <= 3.4 * u; dx++) {
        const round =
          up > 9.4 * u ? Math.sqrt(Math.max(0, 1 - ((up - 9.4 * u) / (3.8 * u)) ** 2)) : 1;
        if (Math.abs(dx) > 3.4 * u * round) continue;
        const rim = Math.abs(dx) > 3.4 * u * round - 1.1;
        dot(hx + 6 * u + dx, floor - 1 - up, "wood", rim ? 0.9 : 0.2, 0.3, 0);
      }
    ball(hx + 6 * u, floor - 9.4 * u, 1.3 * u, 1.3 * u, "window", 0.8);
    dot(hx + 7.6 * u, floor - 5 * u, "brass", 0.95);
    // A crooked chimney, and thatch, course over course.
    for (let up = 0; up < 10 * u; up++)
      for (let dx = 0; dx < 3.4 * u; dx++)
        dot(
          hx + 7 * u + dx + up * 0.12,
          floor - tall - 9 * u - up,
          up > 8.6 * u ? "thatch" : "bark",
          0.7,
          dx / u - 1.2,
          0,
        );
    for (let up = -3 * u; up < 17 * u; up++) {
      const f = (up + 3 * u) / (20 * u);
      const across = (half + 5 * u) * (1 - f ** 1.5) ** 0.72;
      const course = up / Math.max(1, 3 * u);
      for (let dx = -across; dx <= across; dx++) {
        const lip = ((course % 1) + 1) % 1 < 0.34 ? -0.2 : 0.08;
        if (up < -1.4 * u && hash(Math.round(dx), 3) > 0.6) continue;
        const straw = (hash(Math.round(hx + dx), Math.floor(course)) - 0.5) * 0.36;
        dot(
          hx + dx,
          floor - tall - up,
          "thatch",
          0.55 + lip + straw,
          (dx / across) * 0.8,
          0.3 + 0.4 * f,
        );
      }
    }
    // Petals and moss have settled on the thatch.
    for (let n = 0; n < 22; n++) {
      const [side, up] = [next() * 2 - 1, next()];
      const across = (half + 3 * u) * (1 - up ** 1.5) ** 0.72;
      dot(
        hx + side * across,
        floor - tall - up * 15 * u,
        next() < 0.6 ? "petal" : "moss",
        0.7,
        side * 0.6,
        0.6,
      );
    }
    // The porch, its rail, and a telescope turned on the hole.
    for (let dx = -half - 11 * u; dx <= half + 4 * u; dx++) {
      dot(hx + dx, floor, "wood", 0.85, 0, 0.9);
      dot(hx + dx, floor + 1, "wood", 0.42, 0, -0.2);
      if (dx < -half + 1 && u > 0.7) {
        dot(hx + dx, floor - 6 * u, "wood", 0.8, 0, 0.6);
        if (Math.round(dx) % 3 === 0)
          for (let up = 0; up < 6 * u; up++) dot(hx + dx, floor - up, "wood", 0.62, -0.4, 0);
      }
    }
    for (const dx of [-half - 7 * u, 0, half])
      yield* limb(
        [
          [hx + dx, floor + 1],
          [hx + dx * 0.5, floor + 11 * u],
        ],
        1.1 * u,
        0.8 * u,
      );
    const [tx, ty] = [hx - half - 5 * u, floor - 9 * u];
    for (const lean of [-0.4, 0, 0.4])
      for (let down = 0; down < 9 * u; down++) dot(tx + lean * down, ty + down, "wood", 0.36);
    for (let along = -4 * u; along < 7 * u; along += 0.5) {
      const thick = along > 3 * u ? 1.7 * u : 1.2 * u;
      for (let off = -thick; off <= thick; off += 0.5)
        dot(
          tx - along * 0.82 + off * 0.57,
          ty - along * 0.57 - off * 0.82,
          "brass",
          0.62 + (off / thick) * 0.3,
          0,
          off / thick,
        );
    }
  }
  yield;
  // Steps wind down round the trunk from the porch.
  for (let step = 0; step < 9; step++) {
    const [x, y] = at(536 + step * 3.6 + (step > 5 ? (step - 5) * 1.5 : 0), 284 + step * 7);
    for (let dx = -4.5 * u; dx <= 4.5 * u; dx++) {
      dot(x + dx, y, "wood", 0.9, 0, 0.9);
      dot(x + dx, y + 1, "wood", 0.36, 0, -0.3);
      dot(x + dx, y + 2, "bark", 0.12);
    }
  }

  // A nest where the bough is broad, with three in it who are always hungry.
  {
    const seat = lower(0.31);
    const [x, y] = [Math.round(seat.x), Math.round(seat.y - seat.r - 1.5 * u)];
    const chicks = layerOf(x - 9 * u, y - 11 * u, Math.ceil(18 * u) + 1, Math.ceil(16 * u) + 1);
    const parent = layerOf(chicks.left, chicks.top, chicks.width, chicks.height);
    const { dot: chick, ball: fluff } = brush(chicks);
    for (const [side, high] of [
      [-4.2, 3.2],
      [0.2, 5],
      [4.4, 3.8],
    ] as const) {
      const [bx, by] = [Math.round(x + side * u), Math.round(y - high * u)];
      fluff(bx, by + 2.4 * u, 1.6 * u, 2.8 * u, "down", 0.7);
      for (const open of [-1, 1]) chick(bx + open, by - 1, "heart", 0.95, 0, 0.6);
      chick(bx, by, "throat", 0.4);
      chick(bx + 1, by + 1, "fur", 0);
    }
    stamp(parent, BIRD, x - 4 * u, y, u);
    const bowl = (layer: Layer) => {
      const { dot } = brush(layer);
      for (let dy = -2 * u; dy <= 4 * u; dy++)
        for (let dx = -8 * u; dx <= 8 * u; dx++) {
          const out = Math.hypot(dx / (8 * u), (dy + 2 * u) / (6 * u));
          if (out > 1 + (hash(Math.round(dx), Math.round(dy)) - 0.5) * 0.3) continue;
          const twig = sweep(dx * 0.5 + dy * 0.4, dy * 0.9 - dx * 0.16, 2, 617) - 0.5;
          dot(x + dx, y + dy, "straw", 0.34 + twig * 1.5, dx / (9 * u), 0.2 - dy / (9 * u));
        }
    };
    bowl(chicks);
    bowl(parent);
    const covered = (hour: number) => hour > 20.4 || hour < 6.3;
    poses.push({ layer: chicks, at: (hour) => !covered(hour) }, { layer: parent, at: covered });
    // Someone comes with their dinner every so often.
    const visit = layerOf(x + 5 * u, y - 13 * u, Math.ceil(12 * u), Math.ceil(12 * u));
    stamp(visit, BIRD, x + 5 * u, y, u);
    poses.push({
      layer: visit,
      at: (hour) => !covered(hour) && hash(Math.floor(hour * 5), 0xb12d) < 0.4,
    });
  }

  yield;
  // Before the limbs.
  yield* cloud(560, 62, 30, 6, 1.25);
  yield* cloud(516, 34, 24, 5, 1.2);
  yield* cloud(474, 22, 18, 4, 1.1);
  yield* cloud(436, 42, 12, 3);
  yield* cloud(404, 24, 11, 3);
  yield* cloud(566, 118, 18, 4, 1.2);
  yield* cloud(366, 38, 7, 2);
  yield* cloud(568, 234, 14, 4);
  yield* cloud(436, 306, 12, 3);
  yield* cloud(384, 318, 9, 2);
  yield* cloud(336, 326, 7, 2);
  yield* cloud(262, 296, 7, 2);
  yield* cloud(216, 296, 7, 2);
  yield* cloud(208, 266, 8, 2);
  if (small) {
    yield* cloud(548, 384, 26, 7, 1.3);
    yield* cloud(498, 370, 17, 5, 1.2);
  }
  // The nearest of all, at the foot, close enough to count its stamens.
  yield* cloud(532, 344, 36, 8, 1.6);
  yield* cloud(478, 354, 21, 4, 1.4);
  for (const [x, y, r, turn, lean] of [
    [462, 352, 7, 1.7, 0.7],
    [558, 316, 9, 2, 0.6],
    [500, 330, 8.5, 0.8, 0.5],
    [486, 351, 9.5, 0.1, 0.2],
    [571, 349, 11, 0.2, 0.3],
    [524, 338, 13, 1.1, 0.12],
    [545, 358, 10, 0.4, 0.5],
  ] as const) {
    const [px, py] = at(x, y);
    shadow(px + r * 0.14 * u, py + r * 0.3 * u, r * 1.1 * u, 0.5);
    flower(px, py, r * u, turn, lean, 0.66);
  }

  // Small lights among the flowers.
  for (const [x, y] of [
    [548, 40],
    [520, 22],
    [494, 30],
    [562, 74],
    [530, 58],
    [470, 24],
    [566, 120],
    [566, 236],
    [508, 344],
    [550, 330],
    [440, 310],
  ] as const) {
    const [px, py] = at(x, y);
    dot(px, py, "lamp", 0.9);
    lamp(px, py, 21, 0.62);
  }

  yield;
  // What hangs from it: lanterns, strands of blossom and a swing.
  const hang = (
    x: number,
    y: number,
    wide: number,
    long: number,
    swing: number,
    draw: (brush: Brush) => void,
  ) => {
    const reach = Math.ceil(wide) + 1;
    const piece = layerOf(x - reach, y, reach * 2 + 1, Math.ceil(long) + 2);
    draw(brush(piece));
    hanging.push({ layer: piece, swing: swing * u, beat: next() });
  };
  const lantern = ([x, y]: Point, drop: number, r: number, kind: "paper" | "cloth") => {
    const [body, wide] = [r * 1.12 * u, r * u];
    const middle = y + drop * u + body;
    hang(x, y, wide + 1, drop * u + body * 2 + 6 * u, 1.3, ({ dot, ball }) => {
      for (let down = 0; down < drop * u; down++) dot(x, y + down, "bark", 0.5);
      ball(x, middle, wide, body, kind, 0.7);
      for (let dy = -body; dy <= body; dy += Math.max(2, 2.2 * u)) {
        const across = Math.sqrt(1 - (dy / (body + 0.2)) ** 2) * wide;
        for (let dx = -across; dx <= across; dx++)
          dot(x + dx, middle + dy, kind, 0.46, (dx / wide) * 0.9, 0);
      }
      for (let dx = -wide * 0.45; dx <= wide * 0.45; dx++) {
        dot(x + dx, middle - body, "wood", 0.5, 0, 0.6);
        dot(x + dx, middle + body, "wood", 0.4, 0, -0.4);
      }
      for (let down = 1; down < 5 * u; down++) dot(x, middle + body + down, "heart", 0.8);
    });
    lamp(x, middle, r * 5, 0.95);
  };
  const under = (way: Way, f: number): Point => {
    const spot = way(f);
    return [Math.round(spot.x), Math.round(spot.y + spot.r)];
  };
  lantern(under(upper, 0.36), 26, 5.2, "paper");
  lantern(under(upper, 0.62), 12, 4, "cloth");
  lantern(under(upper, 0.12), 44, 6, "cloth");
  lantern(under(lower, 0.45), 15, 5, "paper");
  lantern(under(lower, 0.86), 9, 3.6, "cloth");
  const strand = (x: number, y: number, long: number) =>
    hang(x, y, 4 * u, long * u, 1.8, ({ dot }) => {
      for (let down = 0; down < long * u; down++) {
        const f = down / (long * u);
        const bend = Math.round(Math.sin(down * 0.12 + x) * 0.8);
        dot(x + bend, y + down, "leaf", 0.45);
        // Bells of blossom, fullest at the top and down to buds at the tip.
        if (hash(Math.round(x), down) < 0.2 + 0.2 * f) continue;
        const wide = f < 0.6 ? 2 : 1;
        for (let side = -wide; side <= wide; side++) {
          if (hash(down * 7 + side, Math.round(x)) < 0.45 && Math.abs(side) > 0) continue;
          dot(
            x + bend + side,
            y + down,
            f > 0.88 ? "throat" : "petal",
            0.5 + 0.34 * hash(down, side + 9) - 0.1 * side,
            side * 0.4,
            0.2,
          );
        }
      }
    });
  for (const [x, y, long] of [
    [484, 34, 30],
    [494, 44, 46],
    [508, 52, 36],
    [462, 36, 24],
    [446, 46, 30],
    [428, 44, 18],
    [530, 62, 42],
    [568, 128, 34],
    [556, 126, 26],
    [410, 32, 16],
    [372, 40, 17],
    [444, 314, 22],
    [392, 322, 16],
    [210, 272, 17],
    [218, 300, 12],
  ] as const)
    strand(...at(x, y), long);
  {
    const [x, y] = under(lower, 0.56);
    const [half, long] = [7 * u, 26 * u];
    hang(x, y, half + 1, long + 3, 0.9, ({ dot }) => {
      for (let down = 0; down < long; down++)
        for (const side of [-1, 1]) dot(x + side * half * 0.8, y + down, "straw", 0.6);
      for (let dx = -half; dx <= half; dx++) {
        dot(x + dx, y + long, "wood", 0.9, 0, 0.9);
        dot(x + dx, y + long + 1, "wood", 0.45);
      }
    });
  }

  yield;
  // The two of them, under the hole. Their lamp hangs on its staff beside them.
  const seat = lower(small ? 0.74 : 0.71);
  const size = Math.max(1, Math.round(u));
  const [left, base] = [Math.round(seat.x) - 10 * size, Math.round(seat.y - seat.r) + size];
  const place = (drawing: readonly string[], x: number, up: number, when: Pose["at"]) => {
    const piece = layerOf(
      left + x * size,
      base - (up + drawing.length) * size,
      22 * size,
      drawing.length * size,
    );
    stamp(piece, drawing, piece.left, base - up * size, size);
    poses.push({ layer: piece, at: when });
  };
  // What is nearer comes first.
  place(CAT.up, 0, 0, watching);
  place(CAT.lying, -4, 0, basking);
  place(CAT.curled, 9, 4, (hour) => !upAndAbout(hour));
  place(SITTING, 8, 0, upAndAbout);
  place(ASLEEP, 0, 0, (hour) => !upAndAbout(hour));
  const staff = left + 22 * size;
  for (let up = 0; up < 23 * size; up++) dot(staff + up * 0.1, base - up, "wood", 0.7, -0.3, 0);
  ball(staff + 2 * size, base - 24 * size, 1.4 * size, 1.8 * size, "lamp", 0.95);
  lamps.push({ x: staff + 2 * size, y: base - 24 * size, reach: 36 * u, strong: 0.95 });

  return { layer, hanging, poses, lamps, tail: [left + 2 * size, base], chimney };
}

/** Draws marks on a layer from their left and the row they stand on, `size` pixels each. */
function stamp(layer: Layer, drawing: readonly string[], left: number, foot: number, size: number) {
  const { dot } = brush(layer);
  const px = Math.max(1, Math.round(size));
  drawing.forEach((line, row) => {
    for (let column = 0; column < line.length; column++) {
      const mark = MARKS[line[column] as string];
      if (!mark) continue;
      for (let n = 0; n < px * px; n++)
        dot(
          Math.round(left) + column * px + (n % px),
          Math.round(foot) - (drawing.length - row) * px + Math.floor(n / px),
          mark[0],
          mark[1],
          mark[2],
          0.3,
        );
    }
  });
}
