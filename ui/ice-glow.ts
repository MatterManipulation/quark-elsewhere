import { GLOWS, STUFFS } from "./ice-inks.ts";
import { cell, type Sea, type View } from "./ice-sea.ts";
import { smooth, sweep } from "./noise.ts";

/** Something alive that shines: where it is seen, how far off, how strongly, in which of
 * the living lights, 0 to 1 round their ring, and how far it lights what is near it. */
export interface Lamp {
  x: number;
  y: number;
  z: number;
  strong: number;
  hue: number;
  reach: number;
}

/** How far off the banks of lit water stand that lie over the gardens. */
const BANKS = [3.2, 4.4, 6.4, 9] as const;
const ICE = STUFFS.indexOf("ice");
const SALT = STUFFS.indexOf("salt");
const BRINE = STUFFS.indexOf("pool");

/** What the lights of the living fall on, once for every hour: how strongly they light what
 * stands at each pixel and the water before it, 0 to 255, with which light, and when the
 * slow swell that runs out from the vents comes by there, in 256ths of its round. */
export function castGlow(
  view: View,
  sea: Sea,
  lamps: readonly Lamp[],
  swellAt: (x: number, z: number) => number,
  { depth, stuff, base }: { depth: Float32Array; stuff: Uint8Array; base: Uint8Array },
) {
  const { width, height, eye } = view;
  const count = width * height;
  const sums = new Float32Array(count);
  const weights = new Float32Array(count);
  const turns = new Float32Array(count);
  const add = (i: number, own: number, hue: number) => {
    sums[i] = (sums[i] as number) + own;
    // The nearest light wins, so each stand keeps its own colour.
    const weight = own * own;
    weights[i] = (weights[i] as number) + weight;
    turns[i] = (turns[i] as number) + weight * hue;
  };
  for (const { x, y, z, strong, hue, reach } of lamps) {
    const wide = (reach * eye) / z;
    const [top, low] = [Math.max(0, Math.ceil(y - wide)), Math.min(height - 1, y + wide)];
    for (let py = top; py <= low; py++) {
      const half = Math.sqrt(Math.max(0, wide * wide - (py - y) ** 2));
      const last = Math.min(width - 1, x + half);
      for (let px = Math.max(0, Math.ceil(x - half)); px <= last; px++) {
        const i = py * width + px;
        const kind = stuff[i] as number;
        if (kind === 0 || kind === BRINE) continue;
        const off = ((depth[i] as number) - z) / reach;
        const far = ((px - x) ** 2 + (py - y) ** 2) / (wide * wide) + off * off;
        if (far < 1) add(i, strong * (1 - far) ** 2 * (0.3 + 0.7 * Math.exp(-far * 9)), hue);
      }
    }
  }

  // Over the gardens the water itself is lit, low down, in banks that lie along the ground.
  const banks = BANKS.map((z) => {
    const thick = new Float32Array(width);
    const colour = new Float32Array(width);
    const foot = Float32Array.from({ length: width }, (_, x) => {
      const place = ((x - view.x) / eye) * z;
      return view.y - (eye * Math.max(sea.pool.level, sea.stands(place, z))) / z;
    });
    return { z, high: (0.13 * eye) / z, thick, colour, foot };
  });
  for (const { x, y, z, strong, hue } of lamps) {
    if (y < view.y) continue;
    const bank = banks.reduce((best, own) =>
      Math.abs(own.z - z) < Math.abs(best.z - z) ? own : best,
    );
    const wide = (0.3 * eye) / z;
    const last = Math.min(width - 1, x + wide * 2);
    for (let px = Math.max(0, Math.ceil(x - wide * 2)); px <= last; px++) {
      const own = strong * Math.exp(-(((px - x) / wide) ** 2) * 1.5);
      bank.thick[px] = (bank.thick[px] as number) + own;
      bank.colour[px] = (bank.colour[px] as number) + own * hue;
    }
  }

  const gleam = new Uint8Array(count);
  const mist = new Uint8Array(count);
  const hue = new Uint8Array(count);
  const phase = new Uint8Array(count);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const z = depth[i] as number;
      const kind = stuff[i] as number;
      const place = ((x + 0.5 - view.x) / eye) * Math.min(z, 9);
      let [hangs, most, turned] = [0, weights[i] as number, turns[i] as number];
      for (const bank of banks) {
        if (bank.z > z + 0.3) break;
        const over = (bank.foot[x] as number) - y;
        const thick = bank.thick[x] as number;
        if (thick < 0.02 || over < -bank.high || over > bank.high * 5) continue;
        // It lies in long wisps, and thins out upward.
        const wisp = sweep(x * 0.011 * bank.z, over * 0.045 * bank.z + bank.z * 9, 3, 97);
        const own =
          Math.min(1, thick * 0.4) *
          Math.exp(-Math.max(0, over) / bank.high) *
          smooth(-bank.high, 0, over) *
          (0.15 + 1.5 * smooth(0.32, 0.72, wisp));
        hangs += own * (1 - hangs);
        most += own * own;
        turned += (own * own * (bank.colour[x] as number)) / thick;
      }
      let lit = 1 - Math.exp(-(sums[i] as number) * 1.9);
      if (kind === ICE) {
        // The lake throws all of it up again, as a net of light on the ice.
        const bend = sweep(place * 1.6, z * 1.6, 2, 51) * 1.5;
        const net = smooth(0.3, 0.02, cell(place * 2.6 + bend, z * 2 - bend, 11).edge);
        const off = Math.exp(
          -(((place - sea.pool.x) / 2.3) ** 2) - ((z - sea.pool.z - 0.6) / 3.4) ** 2,
        );
        const own = off * (0.3 + 0.7 * net);
        lit += own * (1 - lit);
        most += own * own;
        turned += own * own * (0.93 - 0.35 * smooth(0.6, 1.9, Math.abs(place - sea.pool.x)));
      }
      // Bare ground takes it unevenly: every small thing on it has a lit side.
      if (kind > ICE && kind !== SALT) lit *= 0.35 + 1.3 * sweep(place * 11, z * 9, 2, 99);
      if (kind === SALT) {
        // Small life feeds along the rims, where the brine meets the sea.
        const lip = base[i] === 255 ? 1 : 0.62;
        const own = lip * smooth(0.2, 0.55, sweep(place * 2.4, z * 2.4, 2, 55));
        lit += own * (1 - lit);
        most += own * own;
        turned += own * own * 0.95;
      }
      const form = ((base[i] as number) / 255) * 2 - 0.5;
      gleam[i] = Math.round(
        255 *
          Math.min(1, lit * (kind === ICE ? 0.75 + 0.5 * form : 0.35 + 0.85 * Math.max(0, form))),
      );
      mist[i] = Math.round(255 * Math.min(1, hangs));
      hue[i] = Math.round((most > 0 ? turned / most : 0) * (GLOWS - 1));
      phase[i] = swellAt(place, Math.min(z, 9)) & 255;
    }
  return { gleam, mist, hue, phase };
}
