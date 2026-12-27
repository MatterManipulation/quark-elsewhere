import { pixelArt } from "@matter/ui";
import type { Bank, Broad } from "./cloudsea-clouds.ts";
import { smooth } from "./noise.ts";

const { threshold } = pixelArt;

type Vector = readonly [number, number, number];
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** The mean of `values` within `within` pixels of each, along its row and then its column,
 * over what is cloud. */
export function evened(
  values: ArrayLike<number>,
  { kind, width, height, top }: Bank,
  within: number,
): Broad {
  const [across, down] = [Math.ceil(width / 2), Math.ceil(height / 2)];
  // As wide in cells of two, 2 × reach + 1 of them, as it would be in pixels.
  const reach = Math.max(1, Math.round(within / 2 - 0.25));
  const first = top >> 1;
  // What each 2 × 2 pixels add up to, and how many of them are cloud.
  const cells = new Float32Array(across * down);
  const shares = new Uint8Array(across * down);
  for (let y = top; y < height; y++)
    for (let x = 0, i = y * width; x < width; x++, i++) {
      if (kind[i] === 0) continue;
      const cell = (y >> 1) * across + (x >> 1);
      cells[cell] = (cells[cell] as number) + (values[i] as number);
      shares[cell] = (shares[cell] as number) + 1;
    }
  const along = new Float32Array(across * down);
  for (let y = first; y < down; y++) {
    const start = y * across;
    let [sum, all] = [0, 0];
    for (let x = -reach; x < across; x++) {
      if (x + reach < across) {
        sum += cells[start + x + reach] as number;
        all += shares[start + x + reach] as number;
      }
      if (x > reach) {
        sum -= cells[start + x - reach - 1] as number;
        all -= shares[start + x - reach - 1] as number;
      }
      if (x >= 0 && all > 0) along[start + x] = sum / all;
    }
  }
  // Down all columns at once, a row at a time, as memory lies.
  const out = new Float32Array(across * down);
  const sums = new Float64Array(across);
  const alls = new Int32Array(across);
  const count = (y: number, by: number) => {
    for (let x = 0, i = y * across; x < across; x++, i++) {
      const share = by * (shares[i] as number);
      sums[x] = (sums[x] as number) + share * (along[i] as number);
      alls[x] = (alls[x] as number) + share;
    }
  };
  for (let y = first - reach; y < down; y++) {
    if (y + reach < down) count(y + reach, 1);
    if (y - reach > first) count(y - reach - 1, -1);
    if (y >= first)
      for (let x = 0, i = y * across; x < across; x++, i++)
        if (alls[x]) out[i] = (sums[x] as number) / (alls[x] as number);
  }
  return { across, values: out };
}

/** What stands in the light's way: the nearest cloud at each pixel, of every bank. */
export interface Screen {
  deep: Float32Array;
  thick: Uint8Array;
}
export function screenOf(banks: readonly Bank[]): Screen {
  const [first] = banks as [Bank];
  const deep = first.deep.slice();
  const thick = first.thick.slice();
  for (const bank of banks)
    for (let i = bank.top * bank.width; i < deep.length; i++)
      if ((bank.deep[i] as number) < (deep[i] as number)) {
        deep[i] = bank.deep[i] as number;
        thick[i] = bank.thick[i] as number;
      }
  return { deep, thick };
}

/** Evens out the grain the light's strides leave, within the cloud's own edges. */
export function settleLight({ width, height, kind, top }: Bank, direct: Uint8Array) {
  const was = direct.slice();
  // Those beside count half as much as the pixel itself, and those at its corners a quarter.
  const [beside, corners] = [
    [-1, 1, -width, width],
    [-width - 1, -width + 1, width - 1, width + 1],
  ].map((steps) => Int32Array.from(steps)) as [Int32Array, Int32Array];
  for (let y = Math.max(1, top); y < height - 1; y++)
    for (let x = 1, i = y * width + 1; x < width - 1; x++, i++) {
      if (kind[i] === 0) continue;
      let sum = 4 * (was[i] as number);
      let all = 4;
      for (let n = 0; n < 4; n++) {
        const side = i + (beside[n] as number);
        if (kind[side]) {
          sum += 2 * (was[side] as number);
          all += 2;
        }
        const corner = i + (corners[n] as number);
        if (kind[corner]) {
          sum += was[corner] as number;
          all++;
        }
      }
      direct[i] = sum / all;
    }
}

/** Puts out sunlight that falls on a patch of cloud alone in a wide shade, which would
 * look like a lamp. `broad`, 0–1, is how large a patch counts: edges lit from behind are
 * thin and must stay. */
export function quellSpecks(bank: Bank, direct: Uint8Array, reach: number, broad: number) {
  const { width, height, kind, top } = bank;
  const { across, values: around } = evened(direct, bank, reach);
  const wider = broad > 0 ? evened(direct, bank, reach * 2).values : around;
  for (let y = top; y < height; y++)
    for (let x = 0, i = y * width; x < width; x++, i++) {
      if (kind[i] === 0 || direct[i] === 0) continue;
      const at = (y >> 1) * across + (x >> 1);
      direct[i] =
        (direct[i] as number) *
        smooth(24, 64, around[at] as number) *
        lerp(1, smooth(24, 72, wider[at] as number), broad);
    }
}

/** How far along its way each step toward the light looks, in pixels. */
const STRIDES = [1.5, 3, 5, 8, 13, 20, 31, 48, 74, 110];

/** Lights rows `from` to `to` of a bank from `toward` (right, up, away from the eye):
 * into `direct` goes what is left of the light, 0–255, once it has come through
 * whatever cloud stands in its way. */
export function lightRows(
  bank: Bank,
  screen: Screen,
  toward: Vector,
  from: number,
  to: number,
  direct: Uint8Array,
) {
  const { width, height, kind, deep, nx, ny, nz, top } = bank;
  const [lx, ly, lz] = toward;
  const back = Math.max(0, lz);
  for (let y = Math.max(top, from); y < to; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (kind[i] === 0) continue;
      const facing =
        ((nx[i] as number) * lx + (ny[i] as number) * ly - (nz[i] as number) * lz) / 127;
      const here = (deep[i] as number) - 1.5;
      const jitter = 0.75 + 0.5 * threshold(x, y);
      let through = 0;
      let before = 0;
      for (let n = 0; n < STRIDES.length; n++) {
        const way = (STRIDES[n] as number) * jitter;
        const px = Math.round(x + lx * way);
        const py = Math.round(y - ly * way);
        if (px < 0 || py < 0 || px >= width || py >= height) break;
        const j = py * width + px;
        // How far inside the cloud there the light would pass, from its front and its back.
        const into = here + lz * way - (screen.deep[j] as number);
        const out = 2 * (screen.thick[j] as number) - into;
        if (into > 0 && out > 0)
          through += (way - before) * Math.min(1, into / 5) * Math.min(1, out / 12);
        before = way;
        if (through > 50) break;
      }
      const left = Math.exp(-through / 8);
      const wrap = clamp((facing + 0.3) / 1.3);
      // Seen against the light, a thin edge passes it on and burns.
      const burn = back * left * left;
      direct[i] = 255 * clamp(left * wrap + burn * (1 - wrap));
    }
}
