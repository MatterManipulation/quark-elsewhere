import { pixelArt } from "@matter/ui";
import { heightAt, type Land, rowOf } from "./earthrise-land.ts";
import type { Stage } from "./earthrise-stage.ts";
import { layered, noise, smooth } from "./noise.ts";
import type { Steps } from "./steps.ts";

const { seeded } = pixelArt;

/** A piece of a boulder, in its boulder's radii: its middle, right, up and toward the eye, how
 * far it reaches each way, how it is turned about, and how it leans. */
interface Block {
  at: readonly [number, number, number];
  size: readonly [number, number, number];
  turn: number;
  lean: number;
}
/** The great boulder, as Apollo 17 found one at Station 6: a tall prow, and a slab that split
 * from its side and leans away from it, with one dark cleft between. */
const BROKEN: readonly Block[] = [
  { at: [0.3, 0.46, 0], size: [0.78, 0.76, 0.66], turn: 0.55, lean: 0.12 },
  { at: [-0.72, 0.2, 0.2], size: [0.5, 0.44, 0.56], turn: 0.5, lean: 0.42 },
  { at: [0.98, 0.1, 0.34], size: [0.26, 0.24, 0.3], turn: 1, lean: -0.5 },
];

/** Which of the ways it might have broken is the great one's: into a few broad faces. */
const BREAK = 124;

/** A boulder, in metres: where it lies, half its width, and its shape. */
export interface Rock {
  x: number;
  z: number;
  /** The ground it lies on. */
  ground: number;
  radius: number;
  tall: number;
  seed: number;
  /** What it is made of: one block, or the pieces the great one broke into. */
  blocks: readonly Block[];
}

/** Rocks this many art pixels across and up are drawn stone by stone; the rest are bumps. */
export const DRAWN = 3.2;

/** The boulders, far to near. They lie in families, where something struck. */
export function rocksOf(land: Land, stage: Stage): Rock[] {
  const next = seeded(0xb01d);
  const rocks: Rock[] = [];
  const { focal, middle } = stage;
  const lay = (x: number, z: number, radius: number, tall: number, blocks?: Rock["blocks"]) => {
    const column = middle + land.aside + (x / z) * focal;
    const row = rowOf(z);
    if (z < 3 || column < 2 || column > land.columns - 3 || row > land.rows - 3) return;
    const ground = heightAt(land, column, row);
    const seed = rocks.length * 3 + 1;
    const one: Block = {
      at: [0, tall * 0.6, 0],
      size: [0.92, tall * 0.86, 0.8],
      turn: (seed * 0.618) % 1.57,
      lean: ((seed * 0.367) % 1) * 0.7 - 0.35,
    };
    rocks.push({ x, z, ground, radius, tall, seed, blocks: blocks ?? [one] });
  };
  /** `count` of them about a place, thinning outward to `reach`, the most of them small. */
  const family = (
    x: number,
    z: number,
    reach: number,
    count: number,
    least: number,
    most: number,
  ) => {
    for (let i = 0; i < count; i++) {
      const angle = next() * Math.PI * 2;
      const out = reach * next() ** 0.8;
      const radius = least * (most / least) ** (next() ** 4.5);
      lay(x + Math.cos(angle) * out, z + Math.sin(angle) * out, radius, 0.5 + 0.35 * next());
    }
  };
  const { boulder, crater } = stage;
  const { x, z, radius } = boulder;
  // One great stone, split when it came to rest, and what broke from it.
  lay(x, z, radius, 0.8, BROKEN);
  lay(x - radius * 1.95, z - radius * 0.35, radius * 0.24, 0.7);
  family(x - radius, z - radius, radius * 3.6, 60, 0.03, 0.26);
  family(crater.x, crater.z, crater.radius * 2.6, 70, 0.03, 0.3);
  family(stage.width * 0.1 * (30 / focal), 36, 30, 45, 0.04, 0.62);
  family(-0.2 * 70, 80, 74, 70, 0.08, 1);
  family(0.2 * 170, 180, 120, 70, 0.2, 2);
  for (let i = 0; i < 260; i++) {
    const depth = 3.2 * 90 ** next();
    lay(
      (next() * 2 - 1) * 0.8 * depth,
      depth,
      depth * 0.0022 * 5 ** (next() ** 3),
      0.5 + 0.3 * next(),
    );
  }
  return rocks.sort((a, b) => b.z - a.z);
}

/** Raises each rock in the land, so it throws a shadow and hides what is behind it. */
export function raise(land: Land, stage: Stage, rocks: readonly Rock[]) {
  const { heights, pale, columns, aside, depths } = land;
  for (const rock of rocks) {
    const scale = stage.focal / rock.z;
    // A drawn stone's own face must stand clear of the bump inside it.
    const drawn = rock.radius * scale > DRAWN;
    const broken = rock.blocks.length > 1;
    const size = rock.radius * (broken ? 0.42 : drawn ? 0.6 : 1);
    const high = rock.radius * rock.tall * (broken ? 1.3 : drawn ? 1.4 : 1.35);
    // The great one's bump stands inside its prow.
    const x = rock.x + (broken ? 0.36 * rock.radius : 0);
    const first = Math.max(0, Math.floor(rowOf(Math.max(2.7, rock.z - size))));
    const last = Math.min(land.rows - 1, Math.ceil(rowOf(rock.z + size)));
    for (let row = first; row <= last; row++) {
      const depth = depths[row] as number;
      const dz = (depth - rock.z) / size;
      const middle = stage.middle + aside + (x / depth) * stage.focal;
      const wide = (size / depth) * stage.focal;
      for (let column = Math.ceil(middle - wide); column <= middle + wide; column++) {
        if (column < 0 || column >= columns) continue;
        const dx = (column - middle) / wide;
        const r = dx * dx + dz * dz;
        if (r >= 1) continue;
        const i = row * columns + column;
        const top =
          rock.ground +
          high * (1 - r * r) * (0.8 + 0.4 * noise(dx * 2 + 9, dz * 2 + 9, 256, rock.seed));
        if (top > (heights[i] as number)) {
          heights[i] = top;
          pale[i] = 1.3;
        }
      }
    }
  }
}

/** One pixel of a drawn stone: how far it stands out toward the eye, in radii, and which way
 * it faces. */
export interface Face {
  px: number;
  py: number;
  out: number;
  normal: readonly [number, number, number];
  pale: number;
  /** How much dust lies on it. */
  dust: number;
}

/** The flat sides of a block as planes, whose directions are right, up and toward the eye:
 * six it broke along, and its corners, knocked off unevenly. */
function planesOf({ size, turn, lean }: Block, seed: number) {
  const next = seeded(seed * 7919 + 13);
  const jolt = () => (next() - 0.5) * 0.42;
  const [c, s, cl, sl] = [Math.cos(turn), Math.sin(turn), Math.cos(lean), Math.sin(lean)];
  const plane = (a: number, b: number, d: number, off: number) => {
    const [x, y, z] = [a / size[0], b / size[1], d / size[2]];
    // Turned about the upright, then leaning in the picture.
    const [tx, tz] = [x * c + z * s, z * c - x * s];
    const [lx, ly] = [tx * cl - y * sl, y * cl + tx * sl];
    const long = Math.hypot(lx, ly, tz);
    return { x: lx / long, y: ly / long, z: tz / long, off: off / long };
  };
  const planes = [];
  for (const way of [-1, 1]) {
    planes.push(plane(way, jolt(), jolt(), 0.86 + 0.14 * next()));
    planes.push(plane(jolt(), way, jolt(), 0.86 + 0.14 * next()));
    planes.push(plane(jolt(), jolt(), way, 0.86 + 0.14 * next()));
  }
  // Some corners are whole; where one went, it left a broad flat face.
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      for (const d of [-1, 1])
        if (next() < 0.85)
          planes.push(plane(a + jolt(), b + jolt(), d + jolt(), 1.02 + 0.5 * next()));
  return planes;
}

/** Draws a stone as the eye sees it, about the place where its middle meets the ground. */
export function* facesOf(rock: Rock, scale: number): Steps<Face[]> {
  const { seed, blocks } = rock;
  const radius = rock.radius * scale;
  const pieces = blocks.map((block, k) => ({
    block,
    planes: planesOf(block, seed + (blocks.length > 1 ? BREAK : 0) + k * 5),
  }));
  // Finer breaks than a pixel would only be noise on a small one.
  const rough = smooth(3, 26, radius);
  const wide = Math.ceil(radius * 1.55);
  const high = Math.ceil(radius * 1.65);
  // Its near side meets the ground lower in the picture than its middle does.
  const low = Math.ceil(radius * 0.3) + 2;
  const size = wide * 2 + 3;
  const outs = new Float32Array(size * (high + low)).fill(Number.NaN);
  const depthAt = (px: number, py: number) => {
    const [u, v] = [px / radius, py / radius];
    let nearest = Number.NaN;
    for (const [k, { block, planes }] of pieces.entries()) {
      const [x, y] = [u - block.at[0], v - block.at[1]];
      if (Math.abs(x) > 1.3 || Math.abs(y) > 1.3) continue;
      const own = seed + k * 17;
      // It broke in layers, each a little farther in or out than the last.
      const torn = layered(u * 1.9 + 40, v * 1.9 + 40, 256, 3, own) - 0.5;
      const layer = (x * 0.42 + y * 0.9 + 0.22 * torn) * 5 + 20;
      const ledge = noise(layer * 1.7, 3.5, 256, own + 3) - 0.5;
      const chips = Math.abs(layered(u * 5 + 70, v * 5 + 70, 256, 3, own + 7) - 0.5);
      const worn = rough * (0.07 * torn + 0.04 * ledge - 0.05 * chips) + 0.02;
      let [front, second, back] = [9, 9, -9];
      for (const { x: nx, y: ny, z: nz, off } of planes) {
        const left = off + worn * (0.55 + 0.45 * Math.abs(nz)) - nx * x - ny * y;
        if (Math.abs(nz) < 0.04) {
          if (left < 0) front = -99;
        } else if (nz < 0) back = Math.max(back, left / nz);
        else {
          const at = left / nz;
          if (at < front) [front, second] = [at, front];
          else if (at < second) second = at;
        }
      }
      if (front < back) continue;
      // Edges are the first to go.
      const blunt = Math.max(0, 1 - (second - front) / 0.07) ** 2;
      const out = block.at[2] + front - blunt * (0.015 + 0.16 * chips * rough);
      if (!(out <= nearest)) nearest = out;
    }
    const grain = noise(px / 1.7 + 30, py / 1.7 + 30, 256, seed + 29) - 0.5;
    return nearest + (0.24 * grain * rough) / Math.max(12, radius);
  };
  for (let y = 0; y < high + low; y++) {
    for (let x = 0; x < size; x++) outs[y * size + x] = depthAt(x - wide - 1, y - low);
    yield;
  }
  const faces: Face[] = [];
  const hollow = Math.max(2, Math.round(radius / 12));
  for (let y = hollow; y < high + low - hollow; y++) {
    yield;
    for (let x = hollow; x < size - hollow; x++) {
      const i = y * size + x;
      const out = outs[i] as number;
      if (Number.isNaN(out)) continue;
      // Past an edge, whether of the stone or of one piece before another, there is no slope.
      const slope = (o: number) => {
        const [ahead, behind] = [outs[i + o] as number, outs[i - o] as number];
        const a = Math.abs(ahead - out) < 0.3 ? ahead - out : Number.NaN;
        const b = Math.abs(out - behind) < 0.3 ? out - behind : Number.NaN;
        if (Number.isNaN(a)) return Number.isNaN(b) ? 0 : b * radius;
        return (Number.isNaN(b) ? a : (a + b) / 2) * radius;
      };
      const [slopeX, slopeY] = [slope(1), slope(size)];
      const length = Math.hypot(slopeX, slopeY, 1);
      // Little light finds its way into a hollow.
      let around = 0;
      for (const o of [hollow, -hollow, hollow * size, -hollow * size]) {
        const beside = outs[i + o] as number;
        around += Number.isNaN(beside) ? 0 : Math.max(-0.3, Math.min(0.3, beside - out));
      }
      const lies = slopeY / length;
      const stain = noise(x / 6 + 7, y / 4 + 7, 256, seed + 13) - 0.5;
      // Dust settles where it is flat enough to lie.
      const dust = smooth(0.62, 0.86, -lies) * rough;
      // Pitted by dust that struck it, each pit dark or glassy.
      const pits = smooth(0.56, 0.74, noise(x / 1.9 + 3, y / 1.9 + 3, 256, seed + 41)) * rough;
      const bare = 1.18 + 0.34 * stain - 0.2 * pits;
      faces.push({
        px: x - wide - 1,
        py: y - low,
        out,
        normal: [-slopeX / length, -slopeY / length, 1 / length],
        pale: (bare + (0.95 - bare) * dust) * Math.max(0.45, 1 - 1.1 * Math.max(0, around)),
        dust,
      });
    }
  }
  return faces;
}
