import { pixelArt } from "@matter/ui";
import type { Body } from "./hotspring-light.ts";
import type { Pine } from "./hotspring-pines.ts";
import type { View } from "./hotspring-view.ts";
import { noise, smooth } from "./noise.ts";

const { hash } = pixelArt;
const RADIANS = Math.PI / 180;

/** The basin's middle, which the wood stands round, and the wood's first rows of trees:
 * how far one is behind another and how far apart its trees are, in metres. */
const MIDDLE = 150;
const ROWS = [
  { back: 0, apart: 8 },
  { back: 13, apart: 10 },
  { back: 31, apart: 13 },
] as const;

/** Half as wide as a pine is at `high` of its height, in metres, whorl by whorl. */
const halfAt = (high: number, tall: number, n: number) =>
  (1 - high / tall) * tall * 0.17 * (0.65 + 0.7 * hash(Math.floor(high * 0.9), n)) + 0.15;

/** Which places on the basin the sun or the moon reaches past the trees: the ones that
 * are seen to stand on it, and the wood's edge on the light's side of it. */
export function makeShade({ eye, pines }: View) {
  let [rightward, away] = [0, 1];
  let slope = 1;
  let edge = 0;
  let hill = 0;
  let near: { tree: Pine; n: number }[] = [];

  const take = ({ toward, up }: Body) => {
    const flat = Math.hypot(toward[0], toward[2]);
    [rightward, away] = [toward[0] / flat, toward[2] / flat];
    slope = Math.tan(Math.max(0.4, up) * RADIANS);
    // Behind us the ground goes up, and before us it hardly does.
    edge = 185 - 25 * away;
    hill = 9 - 8 * away;
  };

  /** Finds the pines whose shadows may cross a row. */
  const row = (y: number) => {
    const z = (eye.up * eye.length) / Math.max(1, y + 0.5 - eye.horizon);
    const slack = 5 + z * 0.06;
    near = [];
    for (const [n, tree] of pines.entries()) {
      const tip = tree.z - (away * tree.tall) / slope;
      if (z > Math.min(tree.z, tip) - slack && z < Math.max(tree.z, tip) + slack)
        near.push({ tree, n });
    }
  };

  /** How much of the light comes past the wood's edge, 0–1. */
  const pastWood = (x: number, z: number): number => {
    const ahead = edge - (x * rightward + (z - MIDDLE) * away);
    if (ahead < 0) return 1;
    const across = (z - MIDDLE) * rightward - x * away;
    let share = smooth(-2.5, 2.5, ahead * slope - hill - 5 * noise(across / 23 + 90, 3, 256, 55));
    for (const [k, { back, apart }] of ROWS.entries()) {
      if (share <= 0) return 0;
      const far = ahead + back;
      const high = far * slope - hill - back * 0.12;
      if (high <= 0 || high > 27) continue;
      const soft = 0.25 + far * 0.006;
      const cell = Math.floor(across / apart);
      for (let c = cell - 1; c <= cell + 1; c++) {
        const own = hash(c + 5000, k + 31);
        const tall = 9 + 18 * own;
        if (high >= tall || hash(c + 5000, k + 41) < 0.22) continue;
        const off = Math.abs(across - (c + 0.2 + 0.6 * hash(c + 5000, k + 51)) * apart);
        const half = halfAt(high, tall, c + 5000);
        share *= 1 - smooth(half + soft, half - soft, off);
      }
    }
    return share;
  };

  /** How much of the light comes past the pines out on the basin, 0–1. */
  const pastPines = (x: number, z: number): number => {
    let share = 1;
    for (const { tree, n } of near) {
      const [dx, dz] = [x - tree.x, z - tree.z];
      const down = -(dx * rightward + dz * away);
      const high = down * slope;
      if (down < 0 || high >= tree.tall) continue;
      const off = Math.abs(dz * rightward - dx * away);
      const half = tree.bare ? 0.35 : halfAt(high, tree.tall, n);
      const soft = 0.18 + down * 0.006;
      if (off < half + soft) share *= 1 - smooth(half + soft, half - soft, off);
    }
    return share;
  };

  return { take, row, at: (x: number, z: number) => pastWood(x, z) * pastPines(x, z) };
}
