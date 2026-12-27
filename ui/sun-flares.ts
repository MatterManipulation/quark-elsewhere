import { pixelArt } from "@matter/ui";
import { smooth } from "./noise.ts";
import { lifeAt, roundOf } from "./sun-cycle.ts";
import type { Kindle } from "./sun-kindle.ts";
import { HIDDEN, type Rope, shines, type Way, waysOf } from "./sun-loops.ts";
import type { Over } from "./sun-over.ts";
import { ALONG } from "./sun-stroke.ts";
import { ORDINARY, type View } from "./sun-view.ts";

const { hash } = pixelArt;

/** A small flare: once in so many ticks, how many it takes to come up and to fade, and how
 * many ropes of loops light up at most. */
const FLARE = { every: 1500, rises: 34, fades: 440, ropes: 12 } as const;

/** Every few minutes one row of loops flares: its feet light up in two ribbons, and hot gas
 * climbs from both until the loops shine, and cools. */
export function flaresOf({ radius }: View, ropes: readonly Rope[], kindle: Kindle) {
  const ways = waysOf(ropes, (way) => way);
  const wide = (9 * radius) / ORDINARY;
  return (over: Over, tick: number, hour: number) => {
    const [n, turn] = roundOf(tick, FLARE.every, 0.71);
    const lasts = FLARE.rises + FLARE.fades;
    const since = turn * FLARE.every - hash(n, 81) * (FLARE.every - lasts);
    if (since < 0 || since > lasts) return;
    let chosen: Way | undefined;
    let least = 1;
    for (const [region, own] of ways()) {
      const now = lifeAt(region, hour);
      if (Math.abs(now) >= 1) continue;
      for (const way of own) {
        const lot = hash(way.seed, n);
        if (lot >= least || shines(way.life, now) < 0.3) continue;
        [chosen, least] = [way, lot];
      }
    }
    if (!chosen) return;
    const { row } = chosen;
    let many = 0;
    for (const { row: own, seed, place, light, along, path } of ropes) {
      if (own !== row || many++ >= FLARE.ropes) continue;
      // Each rope has its own moment.
      const t = since - 60 * hash(seed, 82);
      if (t <= 0) continue;
      const much = smooth(0, FLARE.rises, t) * smooth(lasts - 60, FLARE.rises * 0.6, t) ** 1.6;
      const climbs = 1.25 * smooth(0, 90, t);
      for (let k = 0; k < place.length; k++) {
        const up = 1 - Math.abs((2 * (along[k] as number)) / ALONG - 1);
        const own = light[k] as number;
        const lit = ((1.2 * much * own) / (own + 0.15)) * smooth(up - 0.12, up + 0.12, climbs);
        if (lit > 0.012) over.lay(place[k] as number, 0, lit);
      }
      const flash = 0.75 * smooth(0, 14, t) * smooth(150, 20, t) * (0.4 + 0.6 * hash(seed, 83));
      if (!path || flash <= 0) continue;
      const seen = (x: number, k: number) => k % 2 === 0 && x !== HIDDEN;
      for (const foot of [path.findIndex(seen), path.findLastIndex(seen)]) {
        if (foot < 0) continue;
        const [x, y] = [path[foot] as number, path[foot + 1] as number];
        kindle(over, Math.round(x), Math.round(y), wide, 2.4 * flash, 0.5 * flash);
      }
    }
  };
}
