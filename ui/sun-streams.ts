import { pixelArt } from "@matter/ui";
import { smooth } from "./noise.ts";
import { isThere, KNOT, posed, type Sheet } from "./sun-cool.ts";
import { roundOf } from "./sun-cycle.ts";
import type { Over } from "./sun-over.ts";
import type { Place } from "./sun-place.ts";
import { ORDINARY } from "./sun-view.ts";

const { hash } = pixelArt;

/** Gas that streams along a prominence's threads: how many threads at most carry some, how
 * many ticks lie between two streams, from and to, how often one comes at all, and how many
 * knots it goes a tick. */
const STREAMS = { most: 130, every: [70, 320], often: 0.6, speed: [0.35, 1] } as const;

/** The gas that moves within the prominences. */
export function streamsOf({ view, face, sheets }: Pick<Place, "view" | "face" | "sheets">) {
  const { width, height, cx, cy, radius } = view;
  /** As wide as the threads themselves, so none parts into stitches. */
  const wide = Math.max(1, (1.15 * radius) / ORDINARY);
  const drop = (over: Over, x: number, y: number, z: number, much: number) => {
    if (z < 0 && x * x + y * y < 1) return;
    const px = cx + x * radius;
    const py = cy - y * radius;
    if (px < 0 || py < 0 || px >= width || py >= height) return;
    // Before the face the gas is dark, and only just glows.
    const dark = face[Math.floor(py) * width + Math.floor(px)] === 1;
    over.soft(px - 0.5, py - 0.5, wide, (dark ? 0.2 : 0.6) * much, (dark ? 0.1 : 0.9) * much);
  };
  const flow = (over: Over, sheet: Sheet, tick: number, hour: number, sway: number) => {
    const { much, place, spot } = posed(sheet, hour, sway);
    if (much < 0.05) return;
    const all = sheet.threads.length / 2;
    const many = Math.min(STREAMS.most, all);
    for (let own = 0; own < many; own++) {
      const thread = Math.floor(((own + hash(own, 71)) / many) * all) * 2;
      const [first, end] = [sheet.threads[thread], sheet.threads[thread + 1]] as [number, number];
      const long = end - first;
      const takes =
        (long * sheet.sparse * 1.6) /
        (STREAMS.speed[0] + (STREAMS.speed[1] - STREAMS.speed[0]) * hash(own, 72));
      const every =
        takes + STREAMS.every[0] + (STREAMS.every[1] - STREAMS.every[0]) * hash(own, 73);
      const [n, turn] = roundOf(tick, every, hash(own, 74));
      const t = (turn * every) / takes;
      if (t >= 1 || hash(own + 2, n) > STREAMS.often) continue;
      const bright = sheet.sparse * much * (0.14 + 0.76 * hash(own, n) ** 2.5) * smooth(0, 0.25, t);
      const half = long * 0.3;
      const head = -half + t * (long + 2 * half);
      const back = hash(own + 1, n) < 0.25;
      for (let k = Math.max(0, Math.ceil(head - half)); k < Math.min(long, head + half); k++) {
        const near = 1 - Math.abs(k - head) / half;
        const knot = (back ? end - 1 - k : first + k) * KNOT;
        place(knot);
        const whole = sheet.knots[knot + 6] as number;
        const lit = bright * whole * near * smooth(1, 0.8, k / long);
        drop(over, spot[0] as number, spot[1] as number, spot[2] as number, lit);
      }
    }
  };
  return (over: Over, tick: number, hour: number, sway: number) => {
    for (const sheet of sheets) if (isThere(sheet, hour)) flow(over, sheet, tick, hour, sway);
  };
}
