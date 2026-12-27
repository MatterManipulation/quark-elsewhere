import { pixelArt } from "@matter/ui";

const { hash } = pixelArt;

/** Small lights laid over the picture for one tick. They are lifted off before the next, so
 * whatever is painted anew beneath them stays whole. */
export function createLayer(words: Uint32Array, width: number) {
  const pixels: number[] = [];
  const under: number[] = [];
  const lay = (pixel: number, color: number, share: number) => {
    if (share < 0.02) return;
    const by = Math.min(1, share);
    const word = words[pixel] as number;
    pixels.push(pixel);
    under.push(word);
    let mixed = 0xff000000;
    for (let shift = 0; shift < 24; shift += 8) {
      const from = (word >>> shift) & 255;
      mixed |= Math.round(from + (((color >>> shift) & 255) - from) * by) << shift;
    }
    words[pixel] = mixed >>> 0;
  };
  return {
    lay,
    /** Lays a light that spills a little over its neighbours when it is strong. `free` tells
     * where it may. */
    shine(pixel: number, color: number, share: number, free: (pixel: number) => boolean) {
      lay(pixel, color, share);
      const spill = 0.42 * (share - 0.45);
      if (spill <= 0) return;
      const x = pixel % width;
      if (x > 0 && free(pixel - 1)) lay(pixel - 1, color, spill);
      if (x < width - 1 && free(pixel + 1)) lay(pixel + 1, color, spill);
      if (pixel >= width && free(pixel - width)) lay(pixel - width, color, spill);
      if (pixel + width < words.length && free(pixel + width)) lay(pixel + width, color, spill);
    },
    /** Takes all of them off, and tells whether there were any. */
    lift(): boolean {
      const any = pixels.length > 0;
      // The last laid comes off first, where two lie on one pixel.
      for (let k = pixels.length - 1; k >= 0; k--) words[pixels[k] as number] = under[k] as number;
      pixels.length = 0;
      under.length = 0;
      return any;
    },
  };
}
export type Layer = ReturnType<typeof createLayer>;

/** How strongly each of `count` things glows at a tick, 0 to 1. Each swells and fades once in
 * about `rest` ticks, over about `long`, never twice at the same pace or strength: most are
 * faint. The tick alone decides it, so any tick can be asked for. */
export function createGlows(count: number, rest: number, long: number) {
  const pace = Float64Array.from({ length: count }, (_, k) => rest * (0.6 + 0.8 * hash(k, 1)));
  // What each does next, held until that is over: most of them rest at any time.
  const begins = new Float64Array(count).fill(Number.NaN);
  const ends = new Float64Array(count);
  const starts = new Float64Array(count);
  const lasts = new Float32Array(count);
  const strong = new Float32Array(count);
  const plan = (k: number, tick: number) => {
    const wide = pace[k] as number;
    const turn = Math.floor(tick / wide + hash(k, 2));
    const from = (turn - hash(k, 2)) * wide;
    const glows = long * (0.6 + 1.2 * hash(k, turn));
    begins[k] = from;
    ends[k] = from + wide;
    lasts[k] = glows;
    starts[k] = from + hash(turn, k) * (wide - glows);
    strong[k] = 0.25 + 0.75 * hash(k + 7, turn) ** 2;
  };
  return (k: number, tick: number): number => {
    if (!(tick >= (begins[k] as number) && tick < (ends[k] as number))) plan(k, tick);
    const into = (tick - (starts[k] as number)) / (lasts[k] as number);
    if (into <= 0 || into >= 1) return 0;
    // It comes a little sooner than it goes.
    return (strong[k] as number) * Math.sin(Math.PI * into ** 0.75) ** 2;
  };
}
