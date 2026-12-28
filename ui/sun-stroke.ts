import type { View } from "./sun-view.ts";

/** How finely the way along a rope is told apart. */
export const ALONG = 64;

/** How a soft spot fades from its middle, by its distance squared over its width squared. */
const SOFT = {
  ends: 1.8,
  by: Float32Array.from({ length: 65 }, (_, k) => Math.exp((-1.7 * 1.8 * k) / 64)),
};

/** Light too faint to see is left out, of one spot, and of a rope once all its spots are in. */
const FAINT = 0.003;
const FAINTEST = 0.008;

/** The pixels one rope lights. */
export interface Lit {
  place: Uint32Array;
  light: Float32Array;
  /** How far along the rope each pixel is, 0 to `ALONG`. */
  along: Uint8Array;
}

/** Gathers the light of one rope after another. */
export function gather({ width, height, cx, cy, radius }: View) {
  let place = new Uint32Array(1 << 12);
  let light = new Float32Array(1 << 12);
  let along = new Uint8Array(1 << 12);
  let size = 0;
  /** Where in the rope each pixel is, counted on from all ropes before it. */
  const seen = new Int32Array(width * height).fill(-1);
  let before = 0;
  const grow = () => {
    const [p, l, a] = [place, light, along];
    [place, light, along] = [
      new Uint32Array(size * 2),
      new Float32Array(size * 2),
      new Uint8Array(size * 2),
    ];
    place.set(p);
    light.set(l);
    along.set(a);
  };
  const add = (x: number, y: number, amount: number, way: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height || amount < FAINT) return;
    const at = y * width + x;
    const known = (seen[at] as number) - before;
    if (known >= 0) {
      light[known] = (light[known] as number) + amount;
      return;
    }
    if (size === place.length) grow();
    seen[at] = before + size;
    place[size] = at;
    along[size] = way;
    light[size++] = amount;
  };
  return {
    /** Lights a spot `wide` pixels across at a place on or over the Sun, `u` of the way
     * along its rope. */
    spot(x: number, y: number, z: number, amount: number, wide: number, u: number) {
      if (amount < FAINT || (z < 0 && x * x + y * y < 1)) return;
      const way = Math.min(ALONG - 1, Math.floor(u * ALONG));
      const [sx, sy] = [cx + x * radius - 0.5, cy - y * radius - 0.5];
      const [x0, y0] = [Math.floor(sx), Math.floor(sy)];
      const [fx, fy] = [sx - x0, sy - y0];
      if (wide < 1.5) {
        add(x0, y0, amount * (1 - fx) * (1 - fy), way);
        add(x0 + 1, y0, amount * fx * (1 - fy), way);
        add(x0, y0 + 1, amount * (1 - fx) * fy, way);
        add(x0 + 1, y0 + 1, amount * fx * fy, way);
        return;
      }
      const reach = Math.ceil(wide * Math.sqrt(SOFT.ends));
      const each = 64 / (SOFT.ends * wide * wide);
      for (let j = 1 - reach; j <= reach; j++)
        for (let i = 1 - reach; i <= reach; i++) {
          const far = ((i - fx) ** 2 + (j - fy) ** 2) * each;
          if (far < 64) add(x0 + i, y0 + j, amount * (SOFT.by[far | 0] as number), way);
        }
    },
    /** The rope's light, done; the next spot begins another. Many of its pixels are so faint
     * that they cost more than they show: the others take on the little they gave. A rope with
     * none but those is left out. */
    rope(): Lit {
      let [all, kept, many] = [0, 0, 0];
      for (let k = 0; k < size; k++) {
        const own = light[k] as number;
        all += own;
        if (own < FAINTEST) continue;
        kept += own;
        place[many] = place[k] as number;
        along[many] = along[k] as number;
        light[many++] = own;
      }
      const lit = {
        place: place.slice(0, many),
        light: light.slice(0, many).map((own) => (own * all) / kept),
        along: along.slice(0, many),
      };
      before += size;
      size = 0;
      return lit;
    },
  };
}
