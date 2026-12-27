import { COOL, HOT, KINDS, MILD, WARM } from "./sun-plates.ts";

/** Turns a pixel's four kinds of light, `at` its place in `kinds`, into its colour. */
export type Ink = (kinds: Float32Array, at: number, x: number, y: number) => number;

/** The kinds of light that are laid over: cool gas and warm gas. */
const LAID = 2;

/** Less light than this, laid over a pixel, is not seen. */
const UNSEEN = 0.01;

/** Light that moves too fast for the picture under it, laid over it and gone again: only
 * the pixels it falls on are worked out. */
export interface Over {
  /** The light of the picture under it. */
  under: Float32Array;
  /** Adds light to a pixel: of cool gas and of warm gas. */
  lay(i: number, cool: number, warm: number): void;
  /** The same, softly, to the pixels within `wide` of a place between them. */
  soft(x: number, y: number, wide: number, cool: number, warm: number): void;
  /** Paints all that was laid into `words`, and forgets it. */
  paint(words: Uint32Array, ink: Ink): void;
}

export function overOf(width: number, height: number): Over {
  /** Where in `sums` a pixel's light is, counted from 1. */
  const slot = new Int32Array(width * height);
  let places = new Uint32Array(1 << 13);
  let sums = new Float32Array(places.length * LAID);
  let many = 0;
  const mixed = new Float32Array(KINDS);
  const over: Over = {
    under: new Float32Array(0),
    lay(i, cool, warm) {
      let own = (slot[i] as number) - 1;
      if (own < 0) {
        if (many === places.length) {
          const [p, s] = [places, sums];
          places = new Uint32Array(many * 2);
          sums = new Float32Array(many * 2 * LAID);
          places.set(p);
          sums.set(s);
        }
        own = many++;
        slot[i] = many;
        places[own] = i;
        sums.fill(0, own * LAID, (own + 1) * LAID);
      }
      const at = own * LAID;
      sums[at] = (sums[at] as number) + cool;
      sums[at + 1] = (sums[at + 1] as number) + warm;
    },
    soft(x, y, wide, cool, warm) {
      const right = Math.min(width - 1, Math.floor(x + wide));
      const low = Math.min(height - 1, Math.floor(y + wide));
      for (let j = Math.max(0, Math.ceil(y - wide)); j <= low; j++) {
        const down = (1 - Math.abs(j - y) / wide) / wide;
        for (let i = Math.max(0, Math.ceil(x - wide)); i <= right; i++) {
          const near = down * (1 - Math.abs(i - x) / wide);
          if (near > 0) over.lay(j * width + i, cool * near, warm * near);
        }
      }
    },
    paint(words, ink) {
      const { under } = over;
      for (let own = 0; own < many; own++) {
        const i = places[own] as number;
        slot[i] = 0;
        const at = own * LAID;
        const cool = sums[at] as number;
        const warm = sums[at + 1] as number;
        if (cool + warm < UNSEEN) continue;
        const from = i * KINDS;
        mixed[COOL] = (under[from + COOL] as number) + cool;
        mixed[WARM] = (under[from + WARM] as number) + warm;
        mixed[MILD] = under[from + MILD] as number;
        mixed[HOT] = under[from + HOT] as number;
        words[i] = ink(mixed, 0, i % width, Math.floor(i / width));
      }
      many = 0;
    },
  };
  return over;
}
