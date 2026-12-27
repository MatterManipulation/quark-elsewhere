import { pixelArt } from "@matter/ui";
import { smooth } from "./noise.ts";

const { hash, seeded } = pixelArt;

/** What living things, and the bell among them, are made of. */
export const FLESH = [
  "tube",
  "plume",
  "fan",
  "glass",
  "stalk",
  "bulb",
  "ribbon",
  "bead",
  "plate",
  "hide",
  "sail",
  "spot",
  "rose",
  "gold",
  "cyan",
  "kite",
  "brass",
  "cloak",
  "fur",
  "lamplight",
  "hair",
] as const;
export type Flesh = (typeof FLESH)[number];
/** Where each stands in that list. */
export const FLESH_AT = Object.fromEntries(FLESH.map((name, index) => [name, index])) as Record<
  Flesh,
  number
>;

/** Paints one pixel of a living thing: how lit it is and how much it shines, both 0 to
 * 1, and how solid it is. */
export type Dot = (
  x: number,
  y: number,
  kind: Flesh,
  lit: number,
  shine: number,
  solid?: number,
) => void;

const TURN = Math.PI * 2;

// ---- What grows on the floor.

/** A thing that grows, as its pixels: how far each is aside and above its root. */
export interface Growth {
  aside: Int16Array;
  up: Int16Array;
  kind: Uint8Array;
  lit: Float32Array;
  /** What it gains when lit from the left. */
  turn: Float32Array;
  shine: Float32Array;
  tall: number;
}
type Add = (
  aside: number,
  up: number,
  kind: Flesh,
  lit: number,
  turn?: number,
  shine?: number,
) => void;

/** A curved stem, from its root to its tip; says where the tip is. */
function stem(
  add: Add,
  kind: Flesh,
  from: number,
  tall: number,
  lean: number,
  thick: number,
  light = 0.5,
  shine = 0,
) {
  for (let up = 0; up <= tall; up += 0.5) {
    const f = up / tall;
    const x = from + lean * f ** 1.7;
    const half = (thick * (1.15 - 0.4 * f)) / 2;
    for (let dx = Math.round(x - half); dx <= Math.max(Math.round(x - half), x + half - 0.5); dx++)
      add(
        dx,
        up,
        kind,
        light + 0.25 * f + (Math.floor(up / 2.5) % 3 === 0 ? 0.12 : 0),
        thick > 1.5 ? -(dx - x) / thick : 0,
        shine * f,
      );
  }
  return [from + lean, tall] as const;
}

const PLANTS = {
  /** Worms in tubes of their own making, each with a red plume that drinks the vent's water. */
  worms(add: Add, tall: number, next: () => number) {
    const many = Math.max(3, Math.round(4 + tall * 0.22));
    for (let worm = 0; worm < many; worm++) {
      const place = (worm + 0.5) / many - 0.5;
      const own = tall * (0.45 + 0.55 * next()) * (1 - Math.abs(place) * 0.7);
      const long = own * (0.24 + 0.1 * next());
      const thick = Math.max(1, tall * 0.055);
      const [x, y] = stem(
        add,
        "tube",
        place * tall * 0.5,
        own - long * 0.6,
        place * tall * (0.5 + 0.6 * next()),
        thick,
        0.45,
      );
      // The plume: fine gills that open like a feather duster.
      const gills = Math.max(3, Math.round(long * 0.6));
      for (let gill = 0; gill <= gills; gill++) {
        const q = (gill / gills - 0.5) * 2;
        const own = long * (1 - 0.3 * q * q);
        for (let out = 0; out <= own; out += 0.6) {
          const f = out / own;
          add(
            x + place * out * 0.6 + q * (f * 0.55 + f ** 3 * 0.35) * long * 0.62,
            y + out * (1 - 0.32 * f * Math.abs(q)),
            "plume",
            0.12 + f * 0.62 + (gill % 2 ? 0.16 : 0),
            -q * 0.35,
            0.15 + 0.85 * f,
          );
        }
      }
    }
  },
  /** A lace fan, held across the current. */
  fan(add: Add, tall: number, next: () => number) {
    const foot = tall * 0.2;
    const open = 0.85 + 0.35 * next();
    const ribs = Math.round(5 + tall * 0.1);
    const tilt = (next() - 0.5) * 0.5;
    stem(add, "stalk", 0, foot + 2, tilt * foot, Math.max(1, tall * 0.05));
    const long = tall - foot;
    for (let up = -long * 0.3; up <= long; up++)
      for (let dx = -Math.ceil(long); dx <= long; dx++) {
        const far = Math.hypot(dx, up);
        const angle = Math.atan2(dx, up) - tilt;
        if (Math.abs(angle) > open || far < 1) continue;
        const rib = Math.cos((angle / open) * Math.PI * ribs);
        const edge = long * (0.9 + 0.1 * rib) * (1 - 0.22 * (angle / open) ** 2);
        if (far > edge) continue;
        const f = far / edge;
        const band = Math.abs(((far / Math.max(3, tall * 0.085)) % 1) - 0.5) * 2;
        // Holes between the ribs, where the water goes through.
        if (f < 0.93 && rib < -0.25 && band < 0.62 && tall > 14) continue;
        add(
          tilt * foot + dx,
          foot + up,
          "fan",
          0.3 + 0.28 * rib + 0.4 * f,
          -Math.sin(angle) * 0.5,
          f > 0.88 ? 1 : 0.25 * f + (rib > 0.8 ? 0.25 : 0),
        );
      }
  },
  /** A sponge of spun glass, a goblet one can see through. */
  glass(add: Add, tall: number, next: () => number) {
    for (const [share, aside] of [
      [0.62, 0.17],
      [0.8, -0.2],
      [1, 0],
    ] as const) {
      const own = tall * share;
      const from = aside * tall;
      const lean = (aside === 0 ? (next() - 0.5) * 0.2 : from / tall) * tall;
      const wide = Math.max(1, own * (0.1 + 0.05 * next()));
      for (let up = 0; up <= own; up++) {
        const f = up / own;
        const half = wide * (0.42 + 0.62 * Math.sin(f * 2.1) + 0.75 * smooth(0.82, 1, f));
        const x = from * 0.4 + lean * f ** 1.4;
        for (let dx = -Math.round(half); dx <= half; dx++) {
          const q = dx / (half + 0.5);
          // Spun glass, wound both ways round it.
          const wound = Math.asin(q) * 1.9;
          const net = Math.max(Math.cos(up * 0.8 + wound * 2), Math.cos(up * 0.8 - wound * 2));
          const rim = up > own - 1.2;
          add(
            x + dx,
            up,
            "glass",
            rim ? 1 : 0.24 + 0.3 * f + (net > 0.8 ? 0.36 : 0),
            -q * 0.5,
            rim ? 1 : (net > 0.8 ? 0.95 : 0.36) * (0.55 + 0.45 * f),
          );
        }
      }
    }
  },
  /** Lamps on stalks, that bow under what they carry. */
  lamps(add: Add, tall: number, next: () => number) {
    const many = Math.max(2, Math.round(2 + tall * 0.09));
    for (let lamp = 0; lamp < many; lamp++) {
      const place = (lamp + 0.5) / many - 0.5;
      const own = tall * (0.5 + 0.5 * next());
      const lean = (place * 1.3 + (next() - 0.5) * 0.4) * tall * 0.6;
      const [x, y] = stem(
        add,
        "stalk",
        place * tall * 0.2,
        own,
        lean,
        Math.max(1, tall * 0.028),
        0.5,
        0.7,
      );
      const r = Math.max(1, tall * (0.05 + 0.045 * next()));
      for (let up = -Math.ceil(r * 1.25); up <= r * 1.25; up++)
        for (let dx = -Math.ceil(r); dx <= r; dx++) {
          const far = Math.hypot(dx / (r + 0.3), up / (r * 1.25 + 0.3));
          if (far > 1) continue;
          add(
            x + dx,
            y + up,
            "bulb",
            0.6 + (up / r) * 0.3 - far * 0.2,
            -dx / (r + 1) / 2,
            1.15 - far * far * 0.85,
          );
        }
    }
  },
  /** Long straps that stand in the water, with a row of small lights along each. */
  ribbons(add: Add, tall: number, next: () => number) {
    const many = 2 + Math.floor(next() * 3);
    for (let strap = 0; strap < many; strap++) {
      const own = tall * (0.55 + 0.45 * next());
      const from = (strap - many / 2) * tall * 0.05;
      const [bend, phase] = [tall * (0.03 + 0.03 * next()), next() * TURN];
      const lean = (next() - 0.4) * tall * 0.14;
      const wide = Math.max(1, tall * 0.028);
      for (let up = 0; up <= own; up++) {
        const f = up / own;
        const x = from + lean * f * f + Math.sin(f * 5 + phase) * bend * f;
        const frill = 0.65 + 0.35 * Math.sin(up * 0.55 + phase);
        const half = wide * Math.sin(Math.min(1, f * 0.93 + 0.07) * Math.PI) ** 0.5 * frill;
        const turned = Math.cos(f * 5 + phase);
        // Each is lit from inside along its middle, and one more than the next.
        const inside = (strap % 2 ? 0.5 : 0.85) * (0.55 + 0.45 * f);
        for (let dx = -Math.round(half); dx <= half; dx++)
          add(
            x + dx,
            up,
            "ribbon",
            0.35 + 0.3 * f + (dx === 0 && half > 1 ? 0.3 : 0) + turned * 0.15,
            -turned * 0.3,
            inside * (1 - 0.6 * Math.abs(dx / (half + 0.5))),
          );
        if (up % Math.max(5, Math.round(tall * 0.07)) === 3) add(x, up, "bead", 0.85, 0, 1);
      }
    }
  },
  /** Broad caps on short feet, crowded like mushrooms on a log. */
  plates(add: Add, tall: number, next: () => number) {
    const many = Math.max(2, Math.round(2 + tall * 0.09));
    for (let cap = 0; cap < many; cap++) {
      const place = (cap + 0.5) / many - 0.5;
      const own = tall * (0.45 + 0.55 * next());
      const [x, y] = stem(
        add,
        "tube",
        place * tall,
        own,
        place * tall * 0.5,
        Math.max(1, tall * 0.08),
        0.2,
      );
      const wide = tall * (0.2 + 0.16 * next());
      const high = Math.max(1, wide * 0.6);
      for (let up = 0; up <= high; up++) {
        const f = up / (high + 0.5);
        const half = wide * Math.sqrt(1 - f * f);
        for (let dx = -Math.round(half); dx <= half; dx++) {
          const q = dx / (wide + 0.5);
          add(
            x + dx,
            y + up,
            "plate",
            0.3 + f * 0.6 - q * q * 0.2,
            -q * 0.5,
            up < 1 ? 0.95 : 0.25 + 0.2 * f,
          );
        }
      }
    }
  },
  /** A tuft of short arms, of the kind that carpets the ground. */
  tuft(add: Add, tall: number, next: () => number) {
    const kind = (["plume", "bulb", "bead", "fan"] as const)[Math.floor(next() * 4)] as Flesh;
    const arms = 3 + Math.floor(next() * 3);
    for (let arm = 0; arm < arms; arm++) {
      const place = arm / (arms - 1) - 0.5;
      const [x, y] = stem(add, "stalk", 0, tall * (0.7 + 0.3 * next()), place * tall, 1, 0.4);
      add(x, y, kind, 0.95, 0, 1);
      if (tall > 5) add(x, y - 1, kind, 0.6, 0, 0.6);
    }
  },
} as const;
export type Plant = keyof typeof PLANTS;

/** Grows a plant `tall` pixels high. */
export function grow(plant: Plant, tall: number, seed: number): Growth {
  const pixels = new Map<number, [number, number, number, number, number, number]>();
  PLANTS[plant](
    (aside, up, kind, lit, turn = 0, shine = 0) => {
      const [x, y] = [Math.round(aside), Math.round(up)];
      pixels.set((y + 200) * 4096 + x + 2048, [x, y, FLESH_AT[kind], lit, turn, shine]);
    },
    tall,
    seeded(seed),
  );
  const all = [...pixels.values()];
  const column = (index: number) => all.map((pixel) => pixel[index] as number);
  return {
    aside: Int16Array.from(column(0)),
    up: Int16Array.from(column(1)),
    kind: Uint8Array.from(column(2)),
    lit: Float32Array.from(column(3)),
    turn: Float32Array.from(column(4)),
    shine: Float32Array.from(column(5)),
    tall,
  };
}

// ---- What swims. Each is painted anew at every step, as its whole body moves.

/** A lantern jelly: three bells in a row like paper lanterns, closing one after the
 * other, with a light in each and long arms under the last. */
export function lantern(
  dot: Dot,
  kind: Flesh,
  x: number,
  y: number,
  r: number,
  time: number,
  seed: number,
) {
  const sway = Math.sin(time * 0.021 + seed * 5) * 0.16;
  let top = y;
  let [endX, endW] = [x, r];
  for (const [tier, share] of [1, 0.72, 0.46].entries()) {
    const size = r * share;
    const squeeze = 0.5 + 0.5 * Math.sin(time * 0.075 + seed * TURN - tier * 0.9);
    const wide = size * (1.04 - 0.16 * squeeze);
    const high = size * (0.7 + 0.13 * squeeze);
    const middle = top + high;
    const x0 = x + sway * (middle - y);
    for (let py = Math.floor(middle - high); py <= middle + high; py++) {
      const v = (py - middle) / (high + 0.2);
      const half = wide * Math.sqrt(Math.max(0, 1 - v * v * Math.sqrt(Math.abs(v))));
      for (let px = Math.ceil(x0 - half); px <= x0 + half; px++) {
        const q = (px - x0) / (half + 0.4);
        // Seams from crown to skirt, closer together toward the sides.
        const seam = r > 3.5 && Math.cos(Math.asin(q) * 8 + 0.4) > 0.72;
        const heart = 1 - (((px - x0) / wide) ** 2 + v * v);
        const cap = v < -0.72 && r > 3;
        dot(
          px,
          py,
          kind,
          0.62 - v * 0.34 - q * 0.12 + (seam ? 0.28 : 0) - (cap ? 0.3 : 0),
          cap ? 0.2 : 0.35 + 0.65 * heart + (seam ? 0.1 : 0),
          seam || Math.abs(q) > 0.8 || cap ? 0.95 : 0.72,
        );
      }
    }
    [endX, endW] = [x0, wide];
    top = middle + high * 0.86;
  }
  const arms = r > 5 ? 5 : 3;
  for (let arm = 0; arm < arms; arm++) {
    const place = arm / (arms - 1) - 0.5;
    const long = r * (2.6 + 1.7 * hash(arm, Math.round(seed * 97)));
    for (let down = 0; down < long; down++) {
      const f = down / long;
      const wave = Math.sin(down * (1.1 / r) - time * 0.045 + arm * 1.3 + seed * 9) * f * r * 0.42;
      dot(
        Math.round(endX + place * endW * 1.4 + wave + sway * down),
        Math.round(top + down),
        kind,
        0.7 - 0.4 * f,
        (1 - f) * 0.7 + (down % 5 === 0 ? 0.3 : 0),
        0.8 * (1 - f * 0.75),
      );
    }
  }
}

/** A shoal of small bright things that swim as one: a band that bends as it goes, every one
 * of them turned the way the band goes there, so a turn runs down it as a gleam. */
export function shoal(
  dot: Dot,
  x: number,
  y: number,
  size: number,
  many: number,
  time: number,
  seed: number,
) {
  const path = (at: number) => ({
    x: Math.sin(at * 0.0043 + seed) * 3.2 + Math.sin(at * 0.0101) * 0.9,
    y: Math.sin(at * 0.0067 + seed * 2) * 0.75 + Math.sin(at * 0.0029) * 0.5,
  });
  for (let fish = 0; fish < many; fish++) {
    const [a, b, c] = [hash(fish, seed), hash(fish, seed + 1), hash(fish, seed + 2)];
    // Each follows the one before it along the same way through the water.
    const late = time - a * 330;
    const here = path(late);
    const next = path(late + 12);
    const across = (next.x - here.x) * 12;
    const full = Math.sin(Math.PI * Math.min(1, a * 1.15 + 0.06)) ** 0.7;
    const cx = Math.round(x + (here.x + (a - 0.5) * 1.8 + (c - 0.5) * 0.7 * full) * size);
    const drift = Math.sin(time * 0.021 + c * TURN) * 0.05;
    const cy = Math.round(y + (here.y + (b - 0.5) * 1.15 * full + drift) * size);
    // Broad from the side and thin from before: it gleams just as it comes round.
    const broad = Math.min(1, Math.abs(across));
    const to = across < 0 ? -1 : 1;
    const gleam = Math.exp(-(((broad - 0.62) / 0.2) ** 2));
    const long = broad > 0.55 ? 3 : broad > 0.2 ? 2 : 1;
    for (let n = 0; n < long; n++)
      dot(cx - to * n, cy, "kite", 0.62 + gleam * 0.4 - n * 0.16, 0.55 + 0.45 * gleam - n * 0.2);
    if (long > 1) dot(cx - to, cy + 1, "kite", 0.3 + gleam * 0.3, 0.25, 0.75);
    if (long > 2) dot(cx - to * 3, cy, "kite", 0.35, 0.15, 0.5);
  }
}

/** A walker that goes about under a shell with a garden on it, six slow legs at a time.
 * `way` is 1 on the floor and −1 on the underside of the ice, where the same kind walks
 * head down; `to` is where it is going, and `gone` how far it has come. */
export function walker(
  dot: Dot,
  x: number,
  y: number,
  size: number,
  way: 1 | -1,
  to: number,
  gone: number,
  time: number,
) {
  const high = size * 0.62;
  const from = y - way * size * 0.55;
  for (let leg = 0; leg < 6; leg++) {
    const place = (leg / 5 - 0.5) * 1.5 * size;
    const stride = Math.sin(gone * 0.9 + leg * 1.9);
    for (let down = 0; down <= size * 0.6; down++) {
      const f = down / (size * 0.6);
      const bow = Math.sin(f * Math.PI) * size * 0.12 * Math.sign(place);
      dot(
        Math.round(x + place + bow + stride * f * size * 0.16),
        Math.round(from + way * (down - Math.max(0, stride) * f * 1.2)),
        "hide",
        0.35 + 0.3 * f,
        0.1,
      );
    }
  }
  for (let up = 0; up <= high; up++) {
    const f = up / (high + 0.4);
    const half = size * Math.sqrt(1 - f * f);
    for (let dx = -Math.round(half); dx <= half; dx++) {
      const q = dx / (size + 0.4);
      const plate = (Math.round(dx + up * 0.6 + 40) % 4 === 0 ? -0.2 : 0) + (up < 1 ? -0.2 : 0);
      dot(
        Math.round(x + dx),
        Math.round(from - way * up),
        "plate",
        0.4 + f * 0.5 + plate,
        0.15 + 0.1 * q,
      );
    }
  }
  for (let stalk = 0; stalk < 5; stalk++) {
    const place = (stalk / 4 - 0.5) * 1.3 * size;
    const root = high * Math.sqrt(Math.max(0, 1 - (place / size) ** 2));
    const tall = size * (0.45 + 0.7 * hash(stalk, 53));
    for (let up = 0; up < tall; up++) {
      const sway = Math.sin(time * 0.02 + stalk) * (up / tall) * 1.2;
      const tip = up >= tall - 1.6;
      dot(
        Math.round(x + place + sway),
        Math.round(from - way * (root + up)),
        tip ? (stalk % 2 ? "bulb" : "plume") : "ribbon",
        0.4 + (0.5 * up) / tall,
        tip ? 1 : 0.1,
      );
    }
  }
  // Two eyes on stalks, that look where it goes.
  for (const eye of [0.72, 1.02])
    for (let up = 0; up <= size * 0.42; up++) {
      const tip = up > size * 0.42 - 1;
      dot(
        Math.round(x + to * size * (eye + up * 0.05)),
        Math.round(from - way * (up + size * 0.1)),
        tip ? "bead" : "hide",
        0.7,
        tip ? 0.8 : 0,
      );
    }
}

/** Who looks out of the bell: `h` hair, `f` a face, `#` the red cloak, `/` its lit
 * edge, `*` the cat, `+` its lit fur, `=` the deck they stand on. */
const ABOARD = [
  "......hhhh.............",
  ".....hhhhhh............",
  ".....hhhhff............",
  ".....hhhhff.....*...*..",
  ".....hhhhf......**.**..",
  ".....##//.......*****..",
  "....####//......+***+..",
  "....####//......*****..",
  "...######//......***+..",
  "...######//.....****+..",
  "...######//....*****+..",
  "=======================",
  "=======================",
  "=======================",
] as const;
/** From the bell's middle to its rim, in its own pixels. */
export const BELL = 16;
const WINDOW = 11.6;

/** The diving bell, round, with a lamp inside, and the two friends at its great window. */
export function bell(dot: Dot, x: number, y: number, size: number, turn: number) {
  const block = (dx: number, dy: number, kind: Flesh, lit: number, shine: number) => {
    for (let sy = 0; sy < size; sy++)
      for (let sx = 0; sx < size; sx++)
        dot(x + dx * size + sx, y + dy * size + sy, kind, lit, shine);
  };
  for (let dy = -BELL - 7; dy <= BELL + 5; dy++)
    for (let dx = -BELL - 5; dx <= BELL + 5; dx++) {
      const out = Math.hypot(dx, dy);
      const round = (-dy * 0.75 - dx * turn * 0.6) / BELL;
      if (out < WINDOW) {
        // The lamp hangs at the top of the room and fills it; the walls are in shade.
        const near = Math.hypot(dx - 3, dy + 8) / 19;
        const lamp = Math.hypot(dx - 3, dy + 7.5) < 1.8;
        const glint = Math.abs(dx - dy * 0.4 + 8.6) < 0.7 && dy < 0 ? 0.3 : 0;
        block(
          dx,
          dy,
          "lamplight",
          lamp ? 1 : 0.78 - near * 0.8 + glint,
          lamp ? 1 : 0.95 - near * 0.6,
        );
      } else if (out < BELL) {
        const ring = out < WINDOW + 1.8;
        const bolt = !ring && out < 14.6 && Math.cos(Math.atan2(dy, dx) * 9) > 0.93;
        const light = ring ? 0.72 + round * 0.5 : 0.4 + round * 0.62 + (bolt ? 0.4 : 0);
        block(dx, dy, "brass", light, 0);
      } else if (dy < -14 && dy >= -21) {
        // The hatch, and the ring the cable holds it by.
        const wide = dy > -18 ? 5 : dy > -19 ? 6 : 1;
        if (Math.abs(dx) <= wide)
          block(dx, dy, "brass", 0.5 - (dx * turn) / 14 + (dy === -18 ? 0.4 : 0), 0);
      } else if (dy > 14 && dy < 20 && Math.abs(dx) < 11 - (dy - 14))
        block(dx, dy, "brass", dy === 15 ? 0.62 : 0.2, 0);
      else if (dy >= -2 && dy <= 1 && Math.abs(dx) >= BELL && Math.abs(dx) < BELL + 4)
        block(dx, dy, Math.abs(dx) > BELL + 1 ? "lamplight" : "brass", 1, 1);
    }
  const marks: Record<string, readonly [Flesh, number, number]> = {
    h: ["hair", 0.12, 0],
    f: ["hair", 0.72, 0],
    "#": ["cloak", 0.35, 0.3],
    "/": ["cloak", 1, 0.7],
    "*": ["fur", 0.05, 0],
    "+": ["fur", 1, 0.3],
    "=": ["brass", 0.25, 0],
  };
  ABOARD.forEach((line, row) => {
    for (let column = 0; column < line.length; column++) {
      const mark = marks[line[column] as string];
      const [dx, dy] = [column - 11, row - 4];
      if (mark && Math.hypot(dx, dy) < WINDOW) block(dx, dy, ...mark);
    }
  });
}
