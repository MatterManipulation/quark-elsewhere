import { pixelArt } from "@matter/ui";
import { smooth } from "./noise.ts";
import { roundOf } from "./sun-cycle.ts";
import type { Kindle } from "./sun-kindle.ts";
import type { Over } from "./sun-over.ts";
import type { Place } from "./sun-place.ts";
import { ORDINARY } from "./sun-view.ts";

const { hash } = pixelArt;

/** Small brightenings on the Sun's face: one to each square of so many pixels of an
 * ordinary stage, one after another. How many ticks lie between two and how many one
 * lasts, from and to. */
const SPARKS = { apart: 25, every: [70, 300], lasts: [16, 60] } as const;

/** Lights up the knots of the Sun's face, each for a few seconds. */
export function sparksOf({ view, face }: Pick<Place, "view" | "face">, kindle: Kindle) {
  const { width, height, radius } = view;
  const scale = radius / ORDINARY;
  const apart = SPARKS.apart * scale;
  const [across, down] = [Math.ceil(width / apart), Math.ceil(height / apart)];
  const [soonest, latest] = SPARKS.every;
  const [least, most] = SPARKS.lasts;
  return (over: Over, tick: number) => {
    for (let own = 0; own < across * down; own++) {
      const every = soonest + (latest - soonest) * hash(own, 31);
      const [n, turn] = roundOf(tick, every, hash(own, 32));
      const lasts = least + (most - least) * hash(own, n) ** 2;
      const t = (turn * every) / lasts;
      if (t >= 1) continue;
      const x = Math.floor(((own % across) + hash(own + 1, n)) * apart);
      const y = Math.floor((Math.floor(own / across) + hash(own + 2, n)) * apart);
      if (x >= width || y >= height || face[y * width + x] === 0) continue;
      // It swells faster than it fades. Many are faint and a few are strong.
      const lit = smooth(0, 0.35, t) * (1 - smooth(0.4, 1, t));
      const strong = hash(own + 3, n) ** 2;
      const gain = lit * (0.5 + 3.2 * strong);
      // Where the Sun sleeps, now and then a single ember.
      const ember = lit * (hash(own + 4, n) < 0.3 ? 0.22 + 0.7 * strong : 0.02);
      const wide = (3 + 6 * hash(own + 5, n) ** 2) * scale;
      kindle(over, x, y, wide, gain, ember);
    }
  };
}
