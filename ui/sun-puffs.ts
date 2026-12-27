import { pixelArt } from "@matter/ui";
import { smooth } from "./noise.ts";
import { roundOf } from "./sun-cycle.ts";
import type { Place } from "./sun-place.ts";
import { HOT, KINDS, MILD } from "./sun-plates.ts";
import { ORDINARY } from "./sun-view.ts";

const { hash } = pixelArt;

/** Clouds of thin gas that the corona's streamers carry away: how many there are to 100
 * pixels of the Sun's edge on an ordinary stage, how many ticks one lives, and how many
 * pixels it goes in that time. */
const PUFFS = { dense: 5, lives: [480, 1100], goes: [50, 170] } as const;

/** Light that drifts outward along the streamers: how many clouds of it there are, and
 * what lays some of them, `from` one `to` another, into the light. */
export function puffsOf({ view, face }: Pick<Place, "view" | "face">, edge: readonly number[]) {
  const { width, height, cx, cy, radius } = view;
  const scale = radius / ORDINARY;
  const many = Math.round(((edge.length / scale) * PUFFS.dense) / 100);
  const carry = (from: number, to: number, tick: number, sum: Float32Array) => {
    for (let own = from; own < to; own++) {
      const lives = PUFFS.lives[0] + (PUFFS.lives[1] - PUFFS.lives[0]) * hash(own, 41);
      const [n, t] = roundOf(tick, lives, hash(own, 42));
      const a = edge[Math.floor(edge.length * hash(own + 1, n))] as number;
      const [dx, dy] = [Math.sin(a), -Math.cos(a)];
      const starts = (12 + 140 * hash(own + 2, n) ** 1.4) * scale;
      const goes = (PUFFS.goes[0] + (PUFFS.goes[1] - PUFFS.goes[0]) * hash(own + 3, n)) * scale;
      const out = radius + starts + goes * t;
      const [x, y] = [cx + dx * out, cy + dy * out];
      const long = (26 + 44 * hash(own + 4, n)) * scale * (0.8 + 0.5 * t);
      const wide = (5 + 8 * hash(own + 5, n)) * scale * (0.8 + 0.5 * t);
      const gain = (0.45 + 0.75 * hash(own + 6, n) ** 2) * smooth(0, 0.5, t) * smooth(1, 0.5, t);
      const high = Math.abs(dy) * long + Math.abs(dx) * wide;
      const broad = Math.abs(dx) * long + Math.abs(dy) * wide;
      for (let j = Math.max(0, Math.ceil(y - high)); j <= Math.min(height - 1, y + high); j++)
        for (let i = Math.max(0, Math.ceil(x - broad)); i <= Math.min(width - 1, x + broad); i++) {
          const along = ((i - x) * dx + (j - y) * dy) / long;
          const aside = ((i - x) * dy - (j - y) * dx) / wide;
          const at = j * width + i;
          if (Math.abs(along) >= 1 || Math.abs(aside) >= 1 || face[at] === 1) continue;
          // It makes the rays it passes through shine, and so has their shape.
          // Where the corona is bright already it adds less, so it never comes in as a stain.
          const near = ((1 - along * along) * (1 - aside * aside)) ** 2;
          const light = sum[at * KINDS + MILD] as number;
          const much = 1 + (gain * near) / (1 + 4 * light * light);
          sum[at * KINDS + MILD] = (sum[at * KINDS + MILD] as number) * much;
          sum[at * KINDS + HOT] = (sum[at * KINDS + HOT] as number) * much;
        }
    }
  };
  return { many, carry };
}
