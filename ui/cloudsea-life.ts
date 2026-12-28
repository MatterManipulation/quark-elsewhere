import { pixelArt } from "@matter/ui";
import { sweep } from "./noise.ts";

const { hash, seeded } = pixelArt;

type Vector = readonly [number, number, number];
const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** What lives and floats here is made of. */
export const STUFFS = [
  "none",
  "cloth",
  "patch",
  "cream",
  "teal",
  "gold",
  "wood",
  "rope",
  "fur",
  "skin",
  "rib",
  "spot",
  "leaf",
  "window",
] as const;
export type Stuff = Exclude<(typeof STUFFS)[number], "none">;

/** A thing drawn by what it is made of and which way it faces, so any hour's light
 * can be laid on it. `x` and `y` are the pixel it hangs from. */
export interface Sprite {
  width: number;
  height: number;
  x: number;
  y: number;
  stuff: Uint8Array;
  /** Its own light, −1 to 1 as −127 to 127, before what falls on it. */
  own: Int8Array;
  /** The way it faces: right, up and to the eye. */
  nx: Int8Array;
  ny: Int8Array;
  nz: Int8Array;
  /** How much of a lamp inside it shows through at night, 0–255. */
  lamp: Uint8Array;
}

const EYE: Vector = [0, 0.2, 0.98];

function spriteOf(left: number, right: number, up: number, down: number) {
  const [x, y] = [Math.ceil(left), Math.ceil(up)];
  const [width, height] = [x + Math.ceil(right) + 1, y + Math.ceil(down) + 1];
  const count = width * height;
  const sprite: Sprite = {
    width,
    height,
    x,
    y,
    stuff: new Uint8Array(count),
    own: new Int8Array(count),
    nx: new Int8Array(count),
    ny: new Int8Array(count),
    nz: new Int8Array(count),
    lamp: new Uint8Array(count),
  };
  const put = (px: number, py: number, stuff: Stuff, own = 0, faces: Vector = EYE, lamp = 0) => {
    const [cx, cy] = [Math.round(px) + x, Math.round(py) + y];
    if (cx < 0 || cy < 0 || cx >= width || cy >= height) return;
    const i = cy * width + cx;
    sprite.stuff[i] = STUFFS.indexOf(stuff);
    sprite.own[i] = Math.max(-1, Math.min(1, own)) * 127;
    sprite.nx[i] = faces[0] * 127;
    sprite.ny[i] = faces[1] * 127;
    sprite.nz[i] = faces[2] * 127;
    sprite.lamp[i] = lamp * 255;
  };
  const line = (
    [x0, y0]: readonly [number, number],
    [x1, y1]: readonly [number, number],
    stuff: Stuff,
    sag = 0,
    own = 0,
  ) => {
    const long = Math.ceil(Math.hypot(x1 - x0, y1 - y0) + sag);
    for (let n = 0; n <= long; n++) {
      const f = n / long;
      put(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f + Math.sin(f * Math.PI) * sag, stuff, own);
    }
  };
  /** A balloon's envelope, sewn from gores and drawn in to its mouth. */
  const envelope = (
    cx: number,
    cy: number,
    r: number,
    gores: number,
    sewn: (gore: number, row: number) => readonly [Stuff, number],
  ) => {
    for (let dy = -Math.floor(r - 0.5); dy <= r * 1.42; dy++) {
      const v = dy / r;
      const half = v < 0.42 ? Math.sqrt(1 - v * v) : 0.907 - (v - 0.42) * 0.72;
      const wide = half * r - 0.4;
      for (let dx = -Math.floor(wide); dx <= wide; dx++) {
        const u = dx / Math.max(1, wide + 0.4);
        const round = Math.asin(Math.max(-1, Math.min(1, u))) / Math.PI + 0.5;
        const [stuff, own] = sewn(Math.floor(round * gores), Math.floor((v + 1) * 2.4));
        const up = Math.max(-0.5, -v * 0.9);
        const flat = Math.sqrt(Math.max(0.05, 1 - up * up));
        const faces: Vector = [u * flat, up, Math.sqrt(1 - u * u) * flat];
        // The burner at its mouth lights it from inside.
        put(cx + dx, cy + dy, stuff, own, faces, 0.3 + 0.24 * (v + 1) * (1 - 0.4 * u * u));
      }
    }
  };
  return { sprite, put, line, envelope };
}

/** The traveller, wrapped against the wind, and the cat on the basket's rim, one
 * letter a pixel: `#` cloak, `/` its lit edge, `h` hood, `+` cat, `*` its lit edge,
 * `w` wicker, `=` the rim. */
const CREW = [
  "..hh........",
  ".hhhh.......",
  ".####..+..+.",
  "/####..++++.",
  "//###..+*+*.",
  "//####.++++.",
  "//####.*+++.",
  "============",
  ".wwwwwwwwww.",
  ".wwwwwwwwww.",
  "..wwwwwwww..",
] as const;

/** The friends from Far shore under their patched balloon. */
export function balloonSprite(unit: number): Sprite {
  const size = Math.max(1, Math.round(unit * 0.9));
  const r = 13 * unit;
  const deep = r * 1.42 + 11 * unit;
  const { sprite, put, line, envelope } = spriteOf(r + 2, r + 2, r + 2, deep + 6 * size);
  envelope(0, 0, r, 7, (gore, row) => {
    const mended = hash(gore + 3, row + 40);
    if (mended > 0.93) return ["cream", -0.1];
    if (mended > 0.86) return ["gold", -0.1];
    if (mended < 0.07) return ["teal", 0];
    return ["cloth", gore % 2 ? 0.05 : -0.16];
  });
  for (const side of [-1, 1]) {
    line([side * r * 0.52, r * 0.9], [side * 5.5 * size, deep], "rope");
    line([side * r * 0.18, r * 1.42], [side * 5 * size, deep], "rope");
  }
  // What each is made of, its own light, and how much of the burner's falls on it.
  const marks: Record<string, readonly [Stuff, number, number]> = {
    "#": ["cloth", -0.1, 0.6],
    "/": ["cloth", 0.25, 0.8],
    h: ["cloth", -0.3, 0.75],
    "+": ["fur", 0, 0],
    "*": ["fur", 0.4, 0.5],
    "=": ["wood", 0.3, 0.7],
    w: ["wood", -0.1, 0.3],
  };
  CREW.forEach((letters, row) => {
    for (let column = 0; column < letters.length; column++) {
      const mark = marks[letters[column] as string];
      if (!mark) continue;
      for (let sy = 0; sy < size; sy++)
        for (let sx = 0; sx < size; sx++)
          put(
            (column - 6) * size + sx,
            deep - 7 * size + row * size + sy,
            mark[0],
            mark[1],
            EYE,
            mark[2],
          );
    }
  });
  return sprite;
}

/** Where the town's lanterns hang, from the point it hangs by. */
export interface Lantern {
  x: number;
  y: number;
  reach: number;
  beat: number;
}

/** Where the town's mill turns its sails, from the point it hangs by. */
export const MILL = { x: 27, y: -17, long: 8 } as const;

/** A town with nothing under it: a hull of houses, gardens and a lighthouse slung from
 * three great balloons, vines trailing, lanterns strung below, and someone fishing off
 * the end of the pier for what the wind brings. */
export function townSprite(unit: number): { sprite: Sprite; lanterns: Lantern[] } {
  const s = unit;
  const { sprite, put, line, envelope } = spriteOf(48 * s, 44 * s, 84 * s, 44 * s);
  const lanterns: Lantern[] = [];
  const hang = (x: number, y: number, reach: number) => {
    put(x, y, "window", 0.6);
    lanterns.push({
      x: Math.round(x),
      y: Math.round(y),
      reach: reach * s,
      beat: hash(Math.round(x * 7), 5),
    });
  };
  const next = seeded(0x70e1);
  const fill = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    of: (u: number, v: number) => readonly [Stuff, number, Vector?] | undefined,
  ) => {
    const [left, right] = [Math.round(x0 * s), Math.round(x1 * s)];
    const [top, foot] = [Math.round(y0 * s), Math.round(y1 * s)];
    for (let y = top; y < foot; y++)
      for (let x = left; x < right; x++) {
        const made = of((x - left + 0.5) / (right - left), (y - top + 0.5) / (foot - top));
        if (made) put(x, y, ...made);
      }
  };

  const balloons = [
    { x: -25, y: -44, r: 12, gores: 8, stuffs: ["teal", "cream"], to: [-31, -12] },
    { x: 25, y: -47, r: 12.5, gores: 8, stuffs: ["gold", "cream"], to: [14, 32] },
    { x: 0, y: -64, r: 17, gores: 10, stuffs: ["cloth", "cream"], to: [-14, 14] },
  ] as const;
  for (const { x, y, r, to } of balloons)
    for (const [n, foot] of to.entries())
      line([(x + (n - 0.5) * r * 0.7) * s, (y + r * 1.25) * s], [foot * s, 0], "rope", 0, 0.35);
  for (const { x, y, r, gores, stuffs } of balloons)
    envelope(x * s, y * s, r * s, gores, (gore, row) => {
      // A band of the other cloth round the middle, stitched above and below.
      if (row === 2) return [stuffs[1], gore % 2 ? 0.1 : -0.05];
      return [stuffs[gore % 2] as Stuff, row === 5 ? -0.3 : 0];
    });

  // The hull: planked, ribbed, and round underneath.
  fill(-34, 0, 34, 13, (u, v) => {
    const half = Math.sqrt(1 - v * v) * (1 - 0.1 * v);
    const side = (u - 0.5) * 2;
    if (Math.abs(side) > half) return;
    const lip = v < 0.14;
    const plank = Math.floor(v * 13 * s) % 3 === 2 ? -0.3 : 0;
    return ["wood", lip ? 0.45 : plank, [side * 0.7, 0.35 - v * 1.1, 0.7]];
  });
  for (const x of [-22, -13, -4, 5, 14, 23]) {
    fill(x, 4, x + 2, 6, () => ["window", 0.5]);
    lanterns.push({ x: Math.round((x + 1) * s), y: Math.round(5 * s), reach: 4 * s, beat: next() });
  }

  const pane = (x: number, y: number, reach = 5) => {
    const size = Math.max(1, Math.round(1.6 * s)) / s;
    fill(x, y, x + size, y + size, () => ["window", 0.5]);
    lanterns.push({
      x: Math.round((x + size / 2) * s),
      y: Math.round((y + size / 2) * s),
      reach: reach * s,
      beat: next(),
    });
  };
  const house = (x: number, foot: number, wide: number, high: number, roof: Stuff) => {
    fill(x, foot - high, x + wide, foot, (u) => ["cream", u < 0.25 ? 0.1 : -0.15]);
    const peak = wide * 0.62;
    fill(x - 1.4, foot - high - peak, x + wide + 1.4, foot - high, (u, v) =>
      Math.abs(u - 0.5) * 2 > v + 0.12
        ? undefined
        : [roof, v > 0.8 ? 0.35 : 0, [u < 0.5 ? -0.5 : 0.5, 0.6, 0.6]],
    );
    pane(x + wide / 2 - 0.8, foot - high * 0.72);
  };
  const tree = (x: number, foot: number, r: number, bloom: Stuff) => {
    line([x * s, foot * s], [x * s, (foot - r * 1.6) * s], "wood");
    fill(x - r, foot - r * 3, x + r, foot - r * 0.9, (u, v) => {
      const [dx, dy] = [(u - 0.5) * 2, (v - 0.5) * 2];
      const n = hash(Math.round(u * r * 9) + 7, Math.round(v * r * 9 + x));
      if (dx * dx + dy * dy > 0.75 + 0.4 * n) return;
      return [n > 0.72 ? bloom : "leaf", n * 0.4 - 0.2, [dx * 0.7, 0.2 - dy * 0.7, 0.6]];
    });
  };
  // The upper street, on a terrace held up behind the lower one.
  fill(-19, -12, 19, 0, (_, v) => ["wood", v < 0.15 ? 0.4 : -0.45]);
  house(-18, -12, 7, 7, "teal");
  house(9, -12, 8, 6, "cloth");
  tree(-20, -10, 3, "patch");
  // The lighthouse.
  fill(-4, -32, 4, -10, (u, v) => {
    const side = (u - 0.5) * 2;
    if (Math.abs(side) > 0.72 + 0.28 * v) return;
    return [Math.floor(v * 5) % 2 ? "cloth" : "cream", 0.05, [side * 0.8, 0.2, 0.6]];
  });
  fill(-3, -36, 3, -32, (u) => ["window", Math.abs(u - 0.5) < 0.3 ? 0.9 : 0.4]);
  fill(-4, -41, 4, -36, (u, v) =>
    Math.abs(u - 0.5) * 2 > v + 0.1 ? undefined : ["teal", 0.1, [u - 0.5, 0.6, 0.6]],
  );
  fill(-5, -32, 5, -31, () => ["wood", 0.3]);
  lanterns.push({ x: 0, y: Math.round(-34 * s), reach: 15 * s, beat: 0.3 });
  // The street along the rail.
  house(-31, 0, 7, 6, "cloth");
  house(-21, 0, 8, 8, "gold");
  house(-10, 0, 7, 5, "patch");
  house(1, 0, 8, 7, "teal");
  house(12, 0, 7, 5, "gold");
  tree(-1.5, 0, 2.6, "gold");
  tree(21, 0, 3, "patch");
  // The mill, whose sails turn.
  fill(MILL.x - 3, MILL.y, MILL.x + 3, 0, (u, v) =>
    Math.abs(u - 0.5) * 2 > 0.6 + 0.4 * v ? undefined : ["cream", u < 0.4 ? 0.1 : -0.2],
  );
  fill(MILL.x - 3, MILL.y - 3, MILL.x + 3, MILL.y, (u, v) =>
    Math.abs(u - 0.5) * 2 > v + 0.2 ? undefined : ["cloth", 0.1],
  );
  pane(MILL.x - 0.8, -7);

  // Vines let down over the side, in flower at their ends.
  for (let n = 0; n < 15; n++) {
    const x = (-32 + n * 4.6 + next() * 2) * s;
    const from = Math.round(13 * Math.sqrt(Math.max(0, 1 - (x / (34 * s)) ** 2)) * s * 0.9);
    const long = (4 + 13 * next() ** 1.6) * s;
    for (let down = -2; down < long; down++) {
      const wave = Math.round(Math.sin(down * 0.5 + n) * 0.7);
      put(x + wave, from + down, down > long - 2 ? "patch" : "leaf", 0.25 - (0.5 * down) / long);
      if (down < long * 0.4) put(x + wave + 1, from + down, "leaf", -0.2);
    }
  }
  // The pier, and whoever sits at its end with a line down into the wind.
  line([-46 * s, 1 * s], [-33 * s, 1 * s], "wood", 0, 0.4);
  line([-40 * s, 2 * s], [-33 * s, 7 * s], "wood");
  put(-45 * s, -1, "cloth", 0.3);
  put(-45 * s + 1, -1, "cloth", 0);
  put(-45 * s, -2, "cloth", 0.2);
  put(-45 * s, -3, "skin", 0.4);
  line([-44 * s, -2], [-47 * s, -5 * s], "wood", 0, 0.2);
  line([-47 * s, -5 * s], [-47 * s, 14 * s], "rope", 0, 0.9);
  // Lanterns from end to end under the keel, and one on a long line to nothing.
  line([-31 * s, 5 * s], [31 * s, 5 * s], "rope", 17 * s, 0.6);
  for (let n = 1; n < 9; n++) {
    const f = n / 9;
    hang((-31 + 62 * f) * s, 5 * s + Math.sin(f * Math.PI) * 17 * s + 1, 5);
  }
  line([4 * s, 13 * s], [4 * s, 40 * s], "rope", 0, 0.6);
  hang(4 * s, 41 * s, 9);
  return { sprite, lanterns };
}

/** A floater, a living balloon kilometres wide: a taut bell of warm gas, striped and
 * spotted, seen a little from below, with light of its own along its hem. */
export function floaterSprite(r: number, seed: number): Sprite {
  const { sprite, put } = spriteOf(r + 1, r + 1, r + 1, r + 1);
  const lobes = r > 14 ? 11 : r > 7 ? 7 : 5;
  const HEM = 0.36;
  for (let dy = -Math.floor(r * 0.9); dy <= r * 0.8; dy++) {
    const v = dy / (r * 0.92);
    for (let dx = -Math.floor(r); dx <= r; dx++) {
      const x = dx / r;
      const girth = v < 0 ? Math.sqrt(Math.max(0, 1 - v * v)) : 1 - 0.5 * v * v;
      const u = x / girth;
      // The hem hangs lowest in front, and scallops between the ribs.
      const front = HEM * Math.sqrt(Math.max(0, 1 - x * x));
      const round = Math.asin(Math.max(-1, Math.min(1, u))) / Math.PI + 0.5;
      const beside = Math.abs(((round * lobes) % 1) - 0.5) * 2;
      const hem = front * 0.7 + 0.1 - 0.09 * beside;
      if (Math.abs(u) > 1) continue;
      if (v > hem) {
        // Up inside, past the hem.
        const depth = (v - hem) / 0.26;
        const mouth = Math.abs(x) < 0.8 * Math.sqrt(Math.max(0, 1 - depth * depth));
        if (depth < 1 && mouth && r > 4) put(dx, dy, "rib", -0.5 - 0.3 * depth, [x, -0.7, 0.3]);
        continue;
      }
      const stripe = beside > 0.72 && v > -0.75 + 0.3 * hash(Math.floor(round * lobes + 0.5), seed);
      const freckle = sweep(round * 9 + seed, v * 6, 2, 151) > 0.58 && v < 0;
      const near = hem - v;
      const spot = r > 7 && near > 0.1 && near < 0.1 + Math.max(0.09, 1.1 / r) && beside < 0.4;
      const up = v < 0 ? -v : -0.5 * (v / 0.4);
      const flat = Math.sqrt(1 - up * up);
      put(
        dx,
        dy,
        spot ? "spot" : near < 0.07 || (stripe && r > 7) ? "rib" : "skin",
        freckle ? -0.4 : 0.15 * (1 - Math.abs(v)),
        [u * flat, up, Math.sqrt(1 - u * u) * flat],
      );
    }
  }
  return sprite;
}

/** How much light falls on each pixel of a sprite from `toward` (right, up, away from the eye). */
export const litAt = (sprite: Sprite, i: number, [lx, ly, lz]: Vector) => {
  const [nx, ny, nz] = [sprite.nx[i] as number, sprite.ny[i] as number, sprite.nz[i] as number];
  const facing = (nx * lx + ny * ly - nz * lz) / 127;
  return clamp(0.36 + 0.6 * facing + (0.5 * (sprite.own[i] as number)) / 127);
};
