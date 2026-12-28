import type { Steps } from "./steps.ts";

/** How far off the eye is, in units of the hole's mass (its horizon is at 2). The nearer,
 * the larger the dark disc is within the ring: from here the ring is four times it. */
const EYE = 88;
/** Pixels to a radian, at a unit of 1, which puts the ring some 96 pixels out. */
const FOCAL = 410;
const TURN = 0.02;
/** Samples a pixel along the hole's radius. */
export const FINE = 4;

export interface Lens {
  /** For every quarter pixel out from the middle of the hole, how far from straight behind
   * it the light seen there set out, in pixels: below 0 across the hole, NaN where none comes. */
  from: Float32Array;
  /** The radius of the dark disc, in pixels. */
  dark: number;
  /** Where light from `far` from straight behind is seen: past the ring, or with `far`
   * below 0 as the second image inside it. */
  seen(far: number): number;
}

/** Follows light back from the eye past a black hole that doesn't turn, along null
 * geodesics of the Schwarzschild metric, out to `reach` pixels from its middle. */
export function* makeLens(unit: number, reach: number): Steps<Lens> {
  const focal = FOCAL * unit;
  const bend = (u: number) => 3 * u * u - u;
  const follow = (n: number) => {
    const slope = Math.atan(Math.max(0.01, n / FINE) / focal);
    const b = (EYE * Math.sin(slope)) / Math.sqrt(1 - 2 / EYE);
    // u is one over the distance from the hole, v its change with the angle gone round.
    let u = 1 / EYE;
    let v = Math.sqrt(Math.max(0, 1 / (b * b) - u * u * (1 - 2 * u)));
    let round = 0;
    for (;;) {
      const [k1, l1] = [v, bend(u)];
      const [k2, l2] = [v + (TURN / 2) * l1, bend(u + (TURN / 2) * k1)];
      const [k3, l3] = [v + (TURN / 2) * l2, bend(u + (TURN / 2) * k2)];
      const [k4, l4] = [v + TURN * l3, bend(u + TURN * k3)];
      const next = u + (TURN / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
      if (next > 0.5) return Number.NaN;
      if (next < 0) return focal * (Math.PI - round - (TURN * u) / (u - next));
      u = next;
      v += (TURN / 6) * (l1 + 2 * l2 + 2 * l3 + l4);
      round += TURN;
    }
  };
  const from = new Float32Array(Math.ceil(reach * FINE) + 2);
  for (let n = 0; n < from.length; n++) {
    if (n % 32 === 0) yield;
    from[n] = follow(n);
  }
  const first = from.findIndex((value) => !Number.isNaN(value));
  return {
    from,
    dark: first / FINE,
    seen(far) {
      let [low, high] = [first, from.length - 1];
      while (high - low > 1) {
        const middle = (low + high) >> 1;
        if ((from[middle] as number) < far) low = middle;
        else high = middle;
      }
      return high / FINE;
    },
  };
}
