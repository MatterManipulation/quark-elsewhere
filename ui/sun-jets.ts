import { pixelArt } from "@matter/ui";
import { noise, smooth } from "./noise.ts";
import { roundOf } from "./sun-cycle.ts";
import type { Over } from "./sun-over.ts";
import { ORDINARY, type View } from "./sun-view.ts";

const { hash } = pixelArt;

/** Jets of cool gas along the Sun's edge, its spicules: how many to a pixel of it, how
 * many ticks one takes to leap and sink and how many it may wait, and how far one reaches,
 * in solar radii. */
const JETS = { dense: 1.7, leaps: [70, 190], waits: 260, long: 0.018 } as const;
/** Now and then the edge throws up a surge: once in so many ticks, for so many, and how
 * high, in solar radii. */
const SURGE = { every: 1900, lasts: 330, high: [0.05, 0.115], threads: 120 } as const;

interface Jet {
  /** Its foot on the stage, and the way it leans. */
  x: number;
  y: number;
  dx: number;
  dy: number;
  long: number;
  bright: number;
  leaps: number;
  waits: number;
  seed: number;
}

/** The angles round the Sun, from its top, at which its edge is on the stage. */
export function edgeIn({ width, height, cx, cy, radius }: View): number[] {
  const around = Math.round(Math.PI * 2 * radius);
  return Array.from({ length: around }, (_, k) => (k / around) * Math.PI * 2).filter((a) => {
    const [x, y] = [cx + Math.sin(a) * radius, cy - Math.cos(a) * radius];
    return x >= 0 && y >= 0 && x < width && y < height;
  });
}

/** The gas the Sun's edge throws up, which falls back. */
export function jetsOf({ width, height, cx, cy, radius }: View, edge: readonly number[]) {
  const jets: Jet[] = [];
  const around = Math.round(Math.PI * 2 * radius * JETS.dense);
  for (let k = 0; k < around; k++) {
    const a = ((k + hash(k, 1)) / around) * Math.PI * 2;
    const [x, y] = [cx + Math.sin(a) * radius, cy - Math.cos(a) * radius];
    if (x < -8 || y < -8 || x > width + 8 || y > height + 8) continue;
    const lean = a + (hash(k, 6) - 0.5) * 0.9;
    const patch = 0.5 + noise(a * 14 + 90, 1, 256, 75);
    jets.push({
      x,
      y,
      dx: Math.sin(lean),
      dy: -Math.cos(lean),
      long: JETS.long * radius * (0.2 + 0.8 * hash(k, 4) ** 3) * patch,
      bright: 0.08 + 0.36 * hash(k, 7) ** 2,
      leaps: JETS.leaps[0] + (JETS.leaps[1] - JETS.leaps[0]) * hash(k, 2),
      waits: JETS.waits * hash(k, 5),
      seed: k,
    });
  }

  const leap = (over: Over, jet: Jet, tick: number) => {
    const { x, y, dx, dy, long, bright, leaps, waits, seed } = jet;
    const [n, turn] = roundOf(tick, leaps + waits, hash(seed, 3));
    const t = (turn * (leaps + waits)) / leaps;
    if (t >= 1) return;
    const own = 0.45 + 0.75 * hash(seed, n);
    const up = 4 * t * (1 - t) * own;
    const reach = long * up;
    for (let s = 0; s < reach; s++) {
      const [px, py] = [Math.floor(x + dx * s), Math.floor(y + dy * s)];
      if (px < 0 || py < 0 || px >= width || py >= height) continue;
      const much = bright * Math.sqrt(up) * (1 - (0.8 * s) / reach);
      over.lay(py * width + px, much, 0.25 * much);
    }
  };

  const surge = (over: Over, tick: number) => {
    const [n, turn] = roundOf(tick, SURGE.every, 0.37);
    const since = turn * SURGE.every - hash(n, 51) * (SURGE.every - SURGE.lasts);
    if (since < 0 || since > SURGE.lasts || edge.length === 0) return;
    const a = edge[Math.floor(edge.length * hash(n, 52))] as number;
    const high = radius * (SURGE.high[0] + (SURGE.high[1] - SURGE.high[0]) * hash(n, 53));
    // It follows the field, so it bends over to one side as it climbs.
    const bends = (hash(n, 54) < 0.5 ? -1 : 1) * (0.35 + 0.5 * hash(n, 56));
    const wide = (1.1 * radius) / ORDINARY;
    for (let k = 0; k < SURGE.threads; k++) {
      const seed = n * 128 + k;
      // Thrown up one after another, they rise fast, hang, and fall back.
      const t = (since / SURGE.lasts - 0.55 * hash(seed, 55)) / (0.3 + 0.15 * hash(seed, 57));
      if (t <= 0 || t >= 1) continue;
      const own = high * (0.25 + 0.75 * hash(seed, 58) ** 1.5);
      const [starts, spreads] = [hash(seed, 59) - 0.5, hash(seed, 60) - 0.5];
      const bright = (0.05 + 0.34 * hash(seed, 61) ** 2) * smooth(0, 0.15, t) * smooth(1, 0.7, t);
      const trail = 0.1 + 0.16 * hash(seed, 62);
      const steps = Math.ceil((own * trail * 3) / wide) + 2;
      let [lastX, lastY] = [0, 0];
      for (let s = 0; s < steps; s++) {
        const u = Math.max(0, t - (trail * s) / steps);
        const up = own * 4 * u * (1 - u);
        const climbed = up / high;
        // Narrow at its foot, it opens out, and comes down farther over than it went up.
        const side =
          high *
          (0.07 * starts + 0.32 * spreads * climbed + bends * (climbed ** 2 * 0.6 + 0.35 * u * u));
        const x = cx + Math.sin(a) * (radius + up) + Math.cos(a) * side;
        const y = cy - Math.cos(a) * (radius + up) + Math.sin(a) * side;
        // Where it hangs its places crowd together, and each gives less.
        const apart = s === 0 ? 0 : Math.hypot(x - lastX, y - lastY) / wide;
        [lastX, lastY] = [x, y];
        const much =
          1.6 * bright * Math.min(1, 0.08 + apart) * Math.min(1, s / 4) * (1 - s / steps);
        over.soft(x - 0.5, y - 0.5, wide, much, 0.7 * much);
      }
    }
  };

  return (over: Over, tick: number) => {
    for (const one of jets) leap(over, one, tick);
    surge(over, tick);
  };
}
