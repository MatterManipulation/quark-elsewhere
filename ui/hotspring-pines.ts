import { pixelArt } from "@matter/ui";
import { heightAt } from "./hotspring-land.ts";
import type { View } from "./hotspring-view.ts";

const { seeded } = pixelArt;
/** What a pixel of a pine is in `View.kind`, beside the kinds of `hotspring-view.ts`. */
export const PINE = 5;
/** In `View.snow`: wood that snow lies on whole, not only here and there. */
export const LADEN = -1;

/** Where a pine stands and how tall it is, in metres, and whether it has lost its needles. */
export interface Pine {
  x: number;
  z: number;
  tall: number;
  bare: boolean;
}

/** Draws one lodgepole pine: a trunk, and branches that go out, droop and turn up at
 * the tip, the ones behind it first. */
export function growPine(view: View, { x, z, tall, bare }: Pine, seed: number) {
  const { width, height, eye, kind, far, nx, ny, nz, open, tone, snow, mat, wet } = view;
  const scale = eye.length / z;
  const foot = eye.horizon + (eye.up - heightAt(x, z)) * scale;
  const middle = eye.middle + x * scale;
  const size = tall * scale;
  if (middle < -size || middle > width + size) return;
  const next = seeded(seed * 7919 + 13);
  const lean = (next() - 0.5) * 0.05;
  const dot = (
    px: number,
    py: number,
    fx: number,
    fy: number,
    fz: number,
    hue: number,
    light: number,
    lies: number,
  ) => {
    const [ix, iy] = [Math.floor(px), Math.floor(py)];
    if (ix < 0 || iy < 0 || ix >= width || iy >= height) return;
    const i = iy * width + ix;
    if ((far[i] as number) < z) return;
    const long = Math.hypot(fx, fy, fz) || 1;
    kind[i] = PINE;
    far[i] = z;
    nx[i] = fx / long;
    ny[i] = fy / long;
    nz[i] = fz / long;
    tone[i] = hue;
    open[i] = light;
    snow[i] = lies;
    mat[i] = 0;
    wet[i] = 0;
  };
  const trunk = (from: number, to: number) => {
    const thick = Math.max(0.5, size * 0.011);
    for (let y = from * size; y < to * size; y++) {
      const own = Math.max(0.5, thick * (0.35 + (0.9 * y) / size));
      for (let w = -own; w < own; w++)
        // Silica the tree drank whitens the foot of a dead one.
        dot(
          middle + lean * (size - y) + w,
          foot - size + y,
          w / own,
          0.1,
          -0.7,
          bare && y > size * 0.78 ? -3 : -2,
          0.8,
          2,
        );
    }
  };
  if (size < 46) {
    // Far off a pine is a jagged spire: whorls of branches, each with its shade below.
    const whorls = 3 + size * 0.34;
    const broad = 0.75 + 0.5 * next();
    for (let y = 0; y < size; y++) {
      const down = y / size;
      const part = (down * whorls + 0.3 * next()) % 1;
      const stem = down > 0.9;
      const half =
        bare || stem
          ? 0.5 + (bare && next() < 0.3 ? size * 0.07 : 0)
          : Math.max(0.5, broad * size * (0.02 + 0.15 * down) * (0.5 + 0.65 * part));
      const [l, r] = [half * (0.75 + 0.5 * next()), half * (0.75 + 0.5 * next())];
      for (let w = -l; w < r; w++) {
        const hue = bare ? (down > 0.72 ? -3 : -2) : stem ? -2 : 0.1 + 0.6 * next();
        dot(
          middle + lean * (size - y) + w,
          foot - size + y,
          w / (half + 0.5),
          0.55 - 0.5 * part,
          -0.55,
          hue,
          0.95 - 0.4 * part,
          bare ? 2 : part < 0.5 ? 0.3 + 0.5 * next() : 0.8 + 0.4 * next(),
        );
      }
    }
    return;
  }
  const branches = Math.min(210, Math.round(12 + size * (bare ? 0.35 : 1.35)));
  const crown = bare ? 0.7 : 0.8 + 0.14 * next();
  const drawn = Array.from({ length: branches }, (_, n) => {
    const down = (n + next()) / branches;
    return {
      down: down * crown,
      round: next() * Math.PI * 2,
      long: 0.62 + 0.62 * next(),
      hue: next(),
    };
  }).sort((a, b) => Math.sin(b.round) - Math.sin(a.round));
  let trunked = false;
  for (const { down, round, long, hue } of drawn) {
    if (!trunked && Math.sin(round) < 0) {
      trunk(bare ? 0 : 0.05, 1);
      trunked = true;
    }
    const reach =
      size *
      (0.035 + 0.155 * (down / crown) ** 0.75 * (1 - 0.35 * Math.max(0, down / crown - 0.75) * 4)) *
      long *
      (bare ? 0.6 : 1);
    const side = Math.cos(round);
    const front = -Math.sin(round);
    const [bx, by] = [middle + lean * size * (1 - down), foot - size + down * size];
    const steps = Math.max(1, Math.ceil(reach));
    for (let s = 0; s <= steps; s++) {
      const out = s / steps;
      // Down under its own weight, and up again to the light.
      const droop = reach * (0.55 * out - 0.24 * out * out * out) - front * -0.1 * reach * out;
      const px = bx + side * reach * out;
      const py = by + droop;
      if (bare) {
        dot(px, py - reach * 0.4 * out, side, 0.4, -front, -2, 0.75, 2);
        continue;
      }
      const thick = Math.max(1, size * 0.024 * (1.15 - out) * (0.6 + 0.8 * next()));
      for (let t = 0; t < thick; t++) {
        const under = t / thick;
        dot(
          px + (next() - 0.5) * thick * 0.7,
          py + t - 0.5,
          side * 0.8,
          0.75 - 0.9 * under,
          -0.25 - 0.55 * front,
          0.15 + 0.7 * hue,
          (0.3 + 0.7 * out) * (0.62 + 0.38 * front) * (1 - 0.4 * under),
          under < 0.45 ? 0.3 + 0.4 * next() : 2,
        );
      }
    }
  }
}

/** A branch that lay in hot water until it turned to stone, on the bare ground before us:
 * its forks, each from one place to another, in metres right and away, and how thick. */
const STONE = [
  [2.5, 63.5, 13, 67.5, 0.42],
  [6.4, 65, 8.4, 69.4, 0.2],
  [9.2, 66, 13.4, 65.2, 0.18],
  [11, 66.8, 12.6, 70, 0.14],
  [4.4, 64.2, 3.2, 66.6, 0.14],
] as const;
/** How much of the sky the ground sees from under it. */
const SHADED = 0.3;
export function dropBranch({
  width,
  height,
  eye,
  kind,
  far,
  nx,
  ny,
  nz,
  tone,
  open,
  snow,
  mat,
  wet,
}: View) {
  for (const [x0, z0, x1, z1, thick] of STONE) {
    const steps = 90;
    for (let n = 0; n <= steps; n++) {
      const along = n / steps;
      const bend = 0.5 * Math.sin(along * 5 + x0) * along;
      const [x, z] = [x0 + (x1 - x0) * along, z0 + (z1 - z0) * along + bend];
      const scale = eye.length / z;
      const px = Math.floor(eye.middle + x * scale);
      const foot = Math.floor(eye.horizon + (eye.up - heightAt(x, z)) * scale);
      const deep = Math.max(1, Math.round(thick * (1.5 - along) * scale));
      // It keeps the light off the ground before it, and snow lies along its top.
      for (let up = deep > 2 ? -2 : -1; up < deep; up++) {
        const y = foot - up;
        if (px < 0 || px >= width || y < 0 || y >= height) continue;
        const i = y * width + px;
        if (kind[i] === PINE) continue;
        if (up < 0) {
          open[i] = SHADED;
          continue;
        }
        kind[i] = PINE;
        far[i] = z;
        [nx[i], ny[i], nz[i]] = [0, up === deep - 1 ? 1 : 0.7, up === deep - 1 ? 0 : -0.7];
        tone[i] = -3;
        open[i] = 1;
        snow[i] = deep > 1 && up === deep - 1 ? LADEN : 2;
        mat[i] = 0;
        wet[i] = 0;
      }
    }
  }
}
