import { ORDINARY, type View } from "./sun-view.ts";

/** How far the corona's streamers sway to either side, in pixels of an ordinary stage, and
 * how far beyond the Sun's edge they are free to, in solar radii. */
const SWAY = { wide: 4.2, free: 0.3 } as const;

/** The corona in a slow wind. `turn` is how far through it is, in radians; it gives how many
 * pixels on the light was that has come to a place and to those right of it, `together` of
 * them, or 0 where that would be off the stage. */
export function swayOf({ width, height, cx, cy, radius }: View, together: number) {
  const wide = (SWAY.wide * radius) / ORDINARY;
  return (x: number, y: number, turn: number): number => {
    const [u, v] = [(x + 0.5 - cx) / radius, (cy - y - 0.5) / radius];
    const far = Math.sqrt(u * u + v * v);
    if (far <= 1) return 0;
    // Held at the edge, freer the farther out, and each part of it in its own time.
    const free = Math.min(1, (far - 1) / SWAY.free);
    const own = 2.9 * u - 1.7 * v;
    const off =
      wide * free * (0.65 * Math.sin(turn + own * 2) + 0.35 * Math.sin(2 * turn - own * 3.7 + 1));
    const [right, down] = [Math.round((off * v) / far), Math.round((off * u) / far)];
    const inside =
      x + right >= 0 && x + right + together <= width && y + down >= 0 && y + down < height;
    return inside ? down * width + right : 0;
  };
}
