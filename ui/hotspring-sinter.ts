import { pixelArt } from "@matter/ui";
import { layered, noise, smooth } from "./noise.ts";

const { hash } = pixelArt;

/** How much of the finest detail shows so far away: none of it past the pool's near side. */
export const closeness = (z: number) => smooth(122, 76, z);

/** The small relief of dried silica, 0–1: water that ran over it in thin sheets left rims,
 * each a step, that follow one another like the lines of a map. */
export function ripplesAt(x: number, z: number): number {
  const lines = 13 * layered(x / 8 + 130, z / 6 + 130, 256, 4, 101);
  const part = lines - Math.floor(lines);
  const fine = 9 * layered(x / 2.4 + 30, z / 1.9 + 30, 256, 2, 102);
  const scale = fine - Math.floor(fine);
  return 0.7 * smooth(0, 0.22, part) * (1 - 0.8 * part) + 0.3 * smooth(0, 0.3, scale) * (1 - scale);
}

/** How near a place is to a crack, 0–1: silica that dries draws together into plates. */
function crackAt(x: number, z: number): number {
  const [u, v] = [
    x / 2.3 + 0.5 * noise(x / 1.1 + 20, z / 1.1 + 20, 256, 105),
    z / 1.9 + 0.5 * noise(x / 1.1 + 60, z / 1.1 + 60, 256, 106),
  ];
  const [cx, cz] = [Math.floor(u), Math.floor(v)];
  let [first, second] = [9, 9];
  for (let a = cx - 1; a <= cx + 1; a++)
    for (let b = cz - 1; b <= cz + 1; b++) {
      const own = Math.hypot(u - a - hash(a + 700, b), v - b - hash(a, b + 700));
      if (own < first) [first, second] = [own, first];
      else if (own < second) second = own;
    }
  return smooth(0.11, 0.03, second - first);
}

/** Dry ground close by: how much lighter or darker it is than its own tone, and how
 * much of a pan of shallow water it is. */
export function sinterAt(x: number, z: number): { tone: number; pan: number } {
  const lie = layered(x / 6.5 + 110, z / 4.2 + 110, 256, 3, 103);
  const pan = smooth(0.675, 0.71, lie);
  // Water that stands leaves a white rim round itself.
  const rim = smooth(0.63, 0.67, lie) * (1 - pan);
  const plates = smooth(0.47, 0.57, noise(x / 11 + 50, z / 8 + 50, 256, 104)) * (1 - rim);
  const crack = plates > 0.02 ? crackAt(x, z) * plates : 0;
  const cast = 0.5 * (layered(x / 3.2 + 9, z / 2.4 + 9, 256, 3, 107) - 0.5);
  // Needles blow about under the near pines, and a few get everywhere.
  const under = Math.exp(-(((x + 49) / 13) ** 2) - ((z - 66) / 15) ** 2);
  const needle = hash(Math.floor(x * 5.5), Math.floor(z * 3.4) + 4000) < 0.004 + 0.13 * under;
  return {
    tone: 0.62 * (ripplesAt(x, z) - 0.42) + cast + 0.3 * rim - 0.85 * crack - (needle ? 0.75 : 0),
    pan,
  };
}

/** What a mat's own threads and bubbles add to its warmth, in °C, which is its colour.
 * `bank` is how far in the stream a place is, and `out` how far down it. */
export function threadsAt(x: number, z: number, bank: number, out: number): number {
  const threads = layered(
    bank * 34 + 1.4 * noise(x / 2 + 40, z / 2 + 40, 256, 108),
    out / 2.6,
    256,
    3,
    109,
  );
  // Gas the mat breathes out lifts its skin in pale blisters, a crowd here and none there.
  const crowd = smooth(0.5, 0.7, noise(x / 4 + 80, z / 3 + 80, 256, 110));
  const bubble = hash(Math.floor(x * 3.6), Math.floor(z * 2.6) + 8000) < 0.09 * crowd;
  return 34 * (threads - 0.5) + (bubble ? 17 : 0);
}
