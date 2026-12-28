/** The Sun's magnetic field, worked out as astronomers do: a potential field from poles
 * just under the surface, made to run straight outward at a height of its own, the source
 * surface (Schatten, Wilcox & Ness 1969). Lengths are in solar radii, from its centre,
 * x to the right, y up and z toward us. */

/** Where the field lets go into the solar wind. Usually put at 2.5; lower fits quiet years. */
export const SOURCE_SURFACE = 1.9;

export type Point = [x: number, y: number, z: number];
export interface Pole {
  at: Point;
  /** Its strength, north or south. */
  flux: number;
}

export interface Field {
  /** Writes the field at a place into `out`. */
  at(x: number, y: number, z: number, out: Float64Array): void;
}

/** The field of some poles, each with the mirror image beyond the source surface that makes
 * the field straight there. */
export function fieldOf(poles: readonly Pole[]): Field {
  const live = poles.filter(({ flux }) => flux !== 0);
  const count = live.length * 2;
  const [px, py, pz, q] = [0, 1, 2, 3].map(() => new Float64Array(count)) as [
    Float64Array,
    Float64Array,
    Float64Array,
    Float64Array,
  ];
  live.forEach(({ at: [x, y, z], flux }, i) => {
    const r = Math.hypot(x, y, z);
    const away = (SOURCE_SURFACE / r) ** 2;
    px.set([x, x * away], i * 2);
    py.set([y, y * away], i * 2);
    pz.set([z, z * away], i * 2);
    q.set([flux, (-flux * SOURCE_SURFACE) / r], i * 2);
  });
  return {
    at(x, y, z, out) {
      let bx = 0;
      let by = 0;
      let bz = 0;
      for (let i = 0; i < count; i++) {
        const dx = x - (px[i] as number);
        const dy = y - (py[i] as number);
        const dz = z - (pz[i] as number);
        const d2 = dx * dx + dy * dy + dz * dz + 1e-7;
        const k = (q[i] as number) / (d2 * Math.sqrt(d2));
        bx += dx * k;
        by += dy * k;
        bz += dz * k;
      }
      out[0] = bx;
      out[1] = by;
      out[2] = bz;
    },
  };
}

export interface Line {
  /** Its places from one end to the other: x, y, z, and so on. */
  path: Float32Array;
  /** Both ends are in the Sun. */
  closed: boolean;
  /** How high it rises over the surface. */
  height: number;
}

const near = new Float64Array(3);
const mid = new Float64Array(3);
const MOST_STEPS = 150;
const track = new Float32Array(MOST_STEPS * 3);

/** Follows the field from a place on the surface, up and away, until it comes down or
 * leaves. Its steps are short near the surface, where the field turns fast. */
export function trace(field: Field, from: Point, reach: number): Line | undefined {
  let [x, y, z] = from;
  field.at(x, y, z, near);
  const outward =
    (near[0] as number) * x + (near[1] as number) * y + (near[2] as number) * z > 0 ? 1 : -1;
  let height = 0;
  let steps = 0;
  let closed = false;
  while (steps < MOST_STEPS) {
    track[steps * 3] = x;
    track[steps * 3 + 1] = y;
    track[steps * 3 + 2] = z;
    steps++;
    const up = Math.hypot(x, y, z) - 1;
    if (steps > 2 && up < 0) {
      closed = true;
      break;
    }
    if (up > reach) break;
    height = Math.max(height, up);
    const step = (0.0045 + 0.09 * Math.max(0, up)) * outward;
    field.at(x, y, z, near);
    const a = step / 2 / Math.hypot(near[0] as number, near[1] as number, near[2] as number);
    field.at(
      x + (near[0] as number) * a,
      y + (near[1] as number) * a,
      z + (near[2] as number) * a,
      mid,
    );
    const b = step / Math.hypot(mid[0] as number, mid[1] as number, mid[2] as number);
    x += (mid[0] as number) * b;
    y += (mid[1] as number) * b;
    z += (mid[2] as number) * b;
  }
  if (steps < 4) return;
  return { path: track.slice(0, steps * 3), closed, height };
}
