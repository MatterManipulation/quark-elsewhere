import { noise, smooth } from "./noise.ts";
import type { Over } from "./sun-over.ts";
import { KINDS, WARM } from "./sun-plates.ts";
import type { View } from "./sun-view.ts";

/** Kindles the gas round a place on the Sun's face, `wide` pixels to each side: by `gain`
 * times the light it has, and by `ember` where it has little. */
export type Kindle = (
  over: Over,
  x: number,
  y: number,
  wide: number,
  gain: number,
  ember: number,
) => void;

/** How many times smaller an ember is than what kindles round it, by its area. */
const EMBER = 2.8;
/** How ragged the gas is from pixel to pixel, on a square of so many that repeats. */
const TILE = 128;
const raggedOf = () =>
  Float32Array.from({ length: TILE * TILE }, (_, k) => {
    const [x, y] = [k % TILE, Math.floor(k / TILE)];
    return smooth(0.25, 0.75, noise((x * 54) / TILE, (y * 54) / TILE, 54, 77));
  });

export function kindleOf({ width, height }: View, face: Uint8Array): Kindle {
  const tile = raggedOf();
  return (over, x, y, wide, gain, ember) => {
    const reach = Math.ceil(wide);
    for (let j = Math.max(0, y - reach); j <= Math.min(height - 1, y + reach); j++)
      for (let i = Math.max(0, x - reach); i <= Math.min(width - 1, x + reach); i++) {
        const at = j * width + i;
        const far = ((i - x) ** 2 + (j - y) ** 2) / (wide * wide);
        if (far >= 1 || face[at] === 0) continue;
        const there = over.under[at * KINDS + WARM] as number;
        const much = gain * Math.min(0.5, there) * Math.min(1, 0.25 + 3 * there);
        if (much + ember < 0.015) continue;
        // It lights up what is there, in ragged tongues, so it has the shape of the gas and
        // is never a round spot. An ember is a small point, hottest at its heart.
        const ragged = tile[(j % TILE) * TILE + (i % TILE)] as number;
        const near = Math.max(0, 1 - far * (1 + 1.8 * (1 - ragged)));
        const heart = Math.max(0, 1 - far * EMBER) ** 2 * Math.min(1, 0.5 + 26 * there);
        const lit = near * (0.35 + 0.65 * ragged) * much + ember * heart * (0.5 + 0.5 * ragged);
        if (lit > 0.008) over.lay(at, 0, lit);
      }
  };
}
