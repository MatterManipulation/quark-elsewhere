import { pixelArt } from "@matter/ui";
import { evened } from "./cloudsea-shade.ts";
import { layered, smooth, sweep } from "./noise.ts";

const { seeded } = pixelArt;

type Vector = readonly [number, number, number];
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (from: number, to: number, by: number) => from + (to - from) * by;

/** What a cloud is made of, from the top down: ammonia ice, ammonium
 * hydrosulphide or water, as Saturn's three decks are. 0 is open air. */
export const KINDS = ["none", "ice", "rose", "water"] as const;
type Kind = 1 | 2 | 3;

/** Something so broad and soft that one value for every 2 × 2 pixels will do: that of
 * pixel `x`, `y` is at `(y >> 1) * across + (x >> 1)`. */
export interface Broad {
  across: number;
  values: Float32Array;
}

/** One depth of the clouds as the eye meets it, without its light. It is wider
 * than the stage by `margin` on each side, as it slides behind what is nearer. */
export interface Bank {
  width: number;
  height: number;
  margin: number;
  /** The first row with any cloud in it. */
  top: number;
  kind: Uint8Array;
  /** How far off, as art pixels: `FOCAL` times the logarithm of its kilometres, so
   * near any cloud a pixel deeper is as long as a pixel across. */
  deep: Float32Array;
  /** Which way it faces, −127 to 127 each: right, up, and to the eye. */
  nx: Int8Array;
  ny: Int8Array;
  nz: Int8Array;
  /** Which way the great swell round each pixel faces: right, and up. */
  sx: Broad;
  sy: Broad;
  /** How open it lies to the sky, 0–255: little in the folds. */
  open: Uint8Array;
  /** How thick the cloud is behind it, in pixels. */
  thick: Uint8Array;
  /** How much of what lies behind it it hides, 0–255: little where it frays, and
   * nothing where nearer clouds always hide it. */
  solid: Uint8Array;
}

export const FOCAL = 270;
const EMPTY = 1e6;
/** How far the noise pushes a puff's edge, as a share of its size. */
const BENT = 0.35;

/** A heap of cloud: where its middle stands as a share of the stage's width, and its
 * distance in kilometres; how high its top stands over the eye's level, how deep its
 * foot lies under it, and its width, in heights of 360. */
export interface Tower {
  x: number;
  away: number;
  up: number;
  down: number;
  wide: number;
  seed: number;
  kind?: Kind;
}

/** A great cloud placed swell by swell: where its middle stands as a share of the
 * stage's width, its distance in kilometres, and each swell's place right of there and
 * over the eye's level and its size, in pixels of a 360-high stage. */
export interface Heap {
  x: number;
  away: number;
  seed: number;
  kind?: Kind;
  swells: readonly (readonly [right: number, up: number, r: number])[];
}

/** A deck of cloud: kilometres under the eye, how wide it lies open either side of the
 * gulf, the size of its lumps as a share of its depth, and how flat they are. */
export interface Sea {
  level: number;
  kind: Kind;
  left: number;
  right: number;
  lump: number;
  flat: number;
  seed: number;
  /** How far off it begins and ends, in kilometres, when that isn't at the horizon and
   * under our feet. */
  from?: number;
  to?: number;
}

/** How far the gulf has wound aside from straight ahead, in kilometres, where it is
 * `away` from the eye. Right under us it is straight ahead. */
export const winding = (away: number) =>
  Math.min(1, away / 100) ** 2 * (Math.sin(away / 210 + 0.9) * 44 + Math.sin(away / 83 + 2) * 18);

/** A breaking wave: where its foot is, as shares of the stage, and its height, in heights of 360. */
export interface Wave {
  x: number;
  y: number;
  away: number;
  high: number;
  seed: number;
}

/** A small cloud adrift in the gulf, in kilometres: right of straight ahead, under
 * the eye, away from it, and across. */
export interface Isle {
  right: number;
  under: number;
  away: number;
  wide: number;
  seed: number;
}

interface Puff {
  x: number;
  y: number;
  deep: number;
  r: number;
  /** Its height over its width. */
  flat: number;
  kind: Kind;
  /** The way the whole it belongs to faces here, and how much of its own way it keeps. */
  form: Vector;
  own: number;
  thick: number;
}

/** Noise that pushes puffs about, as wide as they are, so none shows a circle: a
 * tile for each size of puff, turned over at its foot so that no seam shows. */
const TILE = 128;
const BENDS = [
  [4, 48],
  [10, 20],
  [24, 9],
  [1e9, 4],
].map(([under, cells], index) => {
  const tile = (seed: number) => {
    const noise = new Float32Array(TILE * TILE);
    for (let i = 0; i < noise.length; i++)
      noise[i] =
        layered(
          ((i % TILE) / TILE) * (cells as number),
          (Math.floor(i / TILE) / TILE) * (cells as number),
          cells as number,
          2,
          seed + index * 7,
        ) - 0.5;
    return noise;
  };
  return { under: under as number, x: tile(11), y: tile(14) };
});
type Bend = (typeof BENDS)[number];

/** Where two puffs melt into each other, how much the one behind counts and how much nearer
 * than the one before they lie, for each 256th of the melt that they are apart, up to 4. */
const LESSER = Float64Array.from({ length: 1025 }, (_, n) => 1 / (1 + Math.exp(n / 256)));
const NEARER = Float64Array.from({ length: 1025 }, (_, n) => Math.log(1 + Math.exp(-n / 256)));
/** Puffs are held against what is already heaped a tile of 8 × 8 pixels at a time. */
const [TILED, SPAN] = [3, 8];
/** How many numbers a puff is, and more puffs than any bank has. */
const [FIELDS, MOST] = [11, 2 ** 22];
/** Nearer than any cloud: nothing is heaped here, as nearer banks always hide it. */
const SHUT = -1e6;

/** Starts a bank `margin` wider than the stage on either side. `hidden` is what nearer
 * banks hide of it however they slide; `reach` pixels into that it is still heaped, as
 * the folds and the tatters of what shows are shaped by what is round them. */
export function bankOf(
  width: number,
  height: number,
  margin: number,
  unit: number,
  hidden: Uint8Array,
  reach: number,
) {
  const wide = width + margin * 2;
  const count = wide * height;
  const bank: Bank = {
    width: wide,
    height,
    margin,
    top: 0,
    kind: new Uint8Array(count),
    deep: new Float32Array(count).fill(EMPTY),
    nx: new Int8Array(count),
    ny: new Int8Array(count),
    nz: new Int8Array(count),
    sx: { across: 0, values: new Float32Array() },
    sy: { across: 0, values: new Float32Array() },
    open: new Uint8Array(count),
    thick: new Uint8Array(count),
    solid: new Uint8Array(count).fill(255),
  };
  const { kind, deep, nx, ny, nz, thick, solid } = bank;
  const lens = FOCAL * unit;
  const depthOf = (away: number) => lens * Math.log(away);

  const inward = insetOf(hidden, wide, height);
  for (let i = 0; i < count; i++) if ((inward[i] as number) > reach) deep[i] = SHUT;
  /** Nothing in each tile is farther than this. It is looked up again once a few more
   * puffs have been heaped there. */
  const across = Math.ceil(wide / SPAN);
  const farthest = new Float32Array(across * Math.ceil(height / SPAN));
  const heaped = new Uint8Array(farthest.length);
  const lookUp = (tile: number) => {
    const x0 = (tile % across) * SPAN;
    const y0 = Math.floor(tile / across) * SPAN;
    const x1 = Math.min(wide, x0 + SPAN);
    const y1 = Math.min(height, y0 + SPAN);
    let far = SHUT;
    for (let y = y0; y < y1; y++)
      for (let i = y * wide + x0, end = y * wide + x1; i < end; i++)
        if ((deep[i] as number) > far) far = deep[i] as number;
    farthest[tile] = far;
    heaped[tile] = 0;
  };
  for (let tile = 0; tile < farthest.length; tile++) lookUp(tile);

  /** Every puff that may show, a row of numbers each, heaped once all are known, the
   * nearest first: what they hide then costs little. */
  let puffs = new Float64Array(FIELDS * 8192);
  let many = 0;
  const put = (
    x: number,
    y: number,
    deep: number,
    r: number,
    flat: number,
    { kind: own, own: self, thick: t }: Puff,
    right: number,
    up: number,
    near: number,
  ) => {
    let at = many++ * FIELDS;
    if (at === puffs.length) {
      const more = new Float64Array(at * 2);
      more.set(puffs);
      puffs = more;
    }
    puffs[at++] = x;
    puffs[at++] = y;
    puffs[at++] = deep;
    puffs[at++] = r;
    puffs[at++] = flat;
    puffs[at++] = own;
    puffs[at++] = self;
    puffs[at++] = t;
    puffs[at++] = right;
    puffs[at++] = up;
    puffs[at] = near;
  };
  const nearestFirst = () => {
    // The order and the puff in one number, which sorts many times faster than objects do.
    const order = new Float64Array(many);
    for (let n = 0; n < many; n++) {
      const near = (puffs[n * FIELDS + 2] as number) - (puffs[n * FIELDS + 3] as number);
      order[n] = Math.round(near * 4096) * MOST + n;
    }
    return order.sort().map((key) => key - Math.floor(key / MOST) * MOST);
  };
  /** Whether any of a puff can show: it is on the stage, and not all behind nearer banks. */
  const shows = (x: number, y: number, r: number, flat: number) => {
    const rx = r * (1 + BENT);
    const ry = r * (flat + BENT);
    const x0 = Math.max(0, x + margin - rx);
    const x1 = Math.min(wide - 1, x + margin + rx);
    const y0 = Math.max(0, y - ry);
    const y1 = Math.min(height - 1, y + ry);
    if (x0 > x1 || y0 > y1) return false;
    for (let ty = y0 >> TILED; ty <= y1 >> TILED; ty++)
      for (let tx = x0 >> TILED; tx <= x1 >> TILED; tx++)
        if ((farthest[ty * across + tx] as number) > SHUT) return true;
    return false;
  };
  const heapUp = (n: number) => {
    const field = n * FIELDS;
    const cx = (puffs[field] as number) + margin;
    const cy = puffs[field + 1] as number;
    const at = puffs[field + 2] as number;
    const r = puffs[field + 3] as number;
    const flat = puffs[field + 4] as number;
    const own = puffs[field + 5] as number;
    const self = puffs[field + 6] as number;
    const thickly = Math.min(255, puffs[field + 7] as number);
    const rx = r;
    const ry = r * flat;
    let size = 0;
    while (r >= (BENDS[size] as Bend).under * unit) size++;
    const { x: bendX, y: bendY } = BENDS[size] as Bend;
    const overX = 1 / rx;
    const overY = 1 / ry;
    const push = r * BENT * 2;
    const reach = r * BENT;
    // Puffs melt into each other over a depth as great as this.
    const melt = Math.max(0.6, r * 0.2);
    const fa = (puffs[field + 8] as number) * (1 - self);
    const fb = (puffs[field + 9] as number) * (1 - self);
    const fc = (puffs[field + 10] as number) * (1 - self);
    const x0 = Math.max(0, Math.floor(cx - rx - reach));
    const x1 = Math.min(wide - 1, Math.floor(cx + rx + reach));
    const y0 = Math.max(0, Math.floor(cy - ry - reach));
    const y1 = Math.min(height - 1, Math.floor(cy + ry + reach));
    for (let ty = y0 >> TILED; ty <= y1 >> TILED; ty++) {
      const top = Math.max(y0, ty * SPAN);
      const foot = Math.min(y1, ty * SPAN + SPAN - 1);
      const dy = Math.max(0, top - cy - reach, cy - reach - foot) / ry;
      for (let tx = x0 >> TILED; tx <= x1 >> TILED; tx++) {
        const tile = ty * across + tx;
        const left = Math.max(x0, tx * SPAN);
        const right = Math.min(x1, tx * SPAN + SPAN - 1);
        const dx = Math.max(0, left - cx - reach, cx - reach - right) / rx;
        const out = dx * dx + dy * dy;
        if (out >= 1) continue;
        // Nothing of the puff in this tile is nearer than this.
        const nearest = at - r * Math.sqrt(1 - out) - 4 * melt;
        if ((farthest[tile] as number) < nearest) continue;
        if ((heaped[tile] as number) >= 4) {
          lookUp(tile);
          if ((farthest[tile] as number) < nearest) continue;
        }
        for (let py = top; py <= foot; py++) {
          const turned = py & (TILE * 2 - 1);
          const row = (turned < TILE ? turned : TILE * 2 - 1 - turned) * TILE;
          for (let px = left, i = py * wide + left; px <= right; px++, i++) {
            const was = deep[i] as number;
            if (was < nearest) continue;
            const j = row + (px & (TILE - 1));
            const dx = (px - cx + (bendX[j] as number) * push) * overX;
            const dy = (py - cy + (bendY[j] as number) * push) * overY;
            const out = dx * dx + dy * dy;
            if (out >= 1) continue;
            const dz = Math.sqrt(1 - out);
            const here = at - dz * r;
            const behind = (here - was) / melt;
            if (behind > 4) continue;
            const a = fa + dx * self;
            const b = fb - dy * self;
            const c = fc + dz * self;
            const long = 127 / Math.sqrt(a * a + b * b + c * c);
            if (behind < -4) {
              deep[i] = here;
              kind[i] = own;
              nx[i] = a * long;
              ny[i] = b * long;
              nz[i] = c * long;
              thick[i] = thickly;
              continue;
            }
            const apart = Math.abs(behind);
            const less = LESSER[Math.round(apart * 256)] as number;
            const share = behind > 0 ? less : 1 - less;
            deep[i] =
              (behind > 0 ? was : here) - melt * (NEARER[Math.round(apart * 256)] as number);
            nx[i] = (nx[i] as number) * (1 - share) + a * long * share;
            ny[i] = (ny[i] as number) * (1 - share) + b * long * share;
            nz[i] = (nz[i] as number) * (1 - share) + c * long * share;
            if (share > 0.5) {
              kind[i] = own;
              thick[i] = thickly;
            }
          }
        }
        heaped[tile] = (heaped[tile] as number) + 1;
      }
    }
  };
  /** A puff with lesser ones budding all over the side that shows, and lesser on those. */
  const bud = (p: Puff, levels: number, next: () => number) => {
    const { kind, own, thick, form, flat } = p;
    if (shows(p.x, p.y, p.r, flat)) put(p.x, p.y, p.deep, p.r, flat, p, form[0], form[1], form[2]);
    if (levels === 0 || p.r < 4 * unit) return;
    const lesser = 4 + Math.round(Math.min(8, (p.r / unit) * 0.25));
    const rounder = lerp(flat, 1, 0.4);
    for (let n = 0; n < lesser; n++) {
      const turn = next() * Math.PI * 2;
      const rise = next();
      const flatOut = Math.sqrt(1 - rise * rise * 0.8);
      // Clouds boil upward, so their tops bud most.
      const aside = Math.cos(turn) * flatOut;
      const over = Math.sin(turn) * flatOut * 0.8 + 0.28;
      const x = p.x + aside * p.r * 0.8;
      const y = p.y - over * p.r * 0.8 * flat;
      const deep = p.deep - rise * p.r * 0.8;
      const r = p.r * (0.24 + 0.3 * next());
      const right = lerp(form[0], aside, 0.4);
      const up = lerp(form[1], over, 0.4);
      const near = lerp(form[2], rise, 0.4);
      if (levels > 1 && r >= 4 * unit)
        bud(
          { x, y, deep, r, flat: rounder, kind, form: [right, up, near], own, thick },
          levels - 1,
          next,
        );
      else if (shows(x, y, r, rounder)) put(x, y, deep, r, rounder, p, right, up, near);
    }
  };

  return {
    bank,
    /** A deck of cloud `level` kilometres down, rolling, and open where the gulf falls
     * through it. It ends there in a lip of round heads with its own shade under it. */
    sea(
      horizon: number,
      { level, kind: own, left, right, lump, flat, seed, from = 3600, to = 0 }: Sea,
    ) {
      const next = seeded(seed * 104729);
      const middle = width / 2;
      const nearest = Math.max(to, (level * lens) / (height + 40 * unit - horizon));
      for (let away = nearest; away < from; away *= 1 + 0.36 * lump) {
        const scale = lens / away;
        const y = horizon + level * scale;
        const size = Math.max(1.5 * unit, level * lump * scale);
        const bend = winding(away);
        for (let x = -margin - size; x < width + margin + size; x += size * 1.35) {
          const across = (x - middle) / scale - bend;
          const gap = across < 0 ? left : right;
          const jag = sweep(away / 55, (across > 0 ? 3 : 9) + seed, 3, 61);
          const shore = Math.abs(across) - gap * (0.5 + jag);
          if (shore < 0) continue;
          const lip = shore < (1.4 * size) / scale;
          const heave = sweep(across / (level * 1.1) + seed, away / (level * 0.75), 3, 71) - 0.5;
          // Heads crowd on the swells, a few of them great, and are lost in the troughs.
          const crowd = 0.75 + 0.65 * clamp(heave * 3 + 0.5);
          const r = size * (0.7 + 1.4 * next() ** 3) * crowd * (lip ? 1.4 : 1);
          const place = {
            x: x + (next() - 0.5) * size,
            deep: depthOf(away) + (next() - 0.5) * size,
            kind: own,
            own: 0.45,
            thick: size * 2,
          };
          const top = y - heave * size * 5 + r * 0.2;
          const outward = across < 0 ? 1 : -1;
          bud(
            { ...place, y: top, r, flat, form: [heave * 2 + (lip ? outward * 0.4 : 0), 0.9, 0.4] },
            r > 13 * unit ? 2 : 1,
            next,
          );
          // Its cliff, which draws back as it goes down.
          if (lip)
            for (let down = 1; down < 7; down++) {
              const wall = size * (0.8 + 0.7 * next()) * (1 - 0.06 * down);
              bud(
                {
                  ...place,
                  x: place.x + (next() - 0.5 - outward * down * 0.3) * size,
                  y: top + (down * 0.42 + 0.3 * next()) * size,
                  deep: place.deep + down * size * 0.3,
                  r: wall,
                  flat: flat * 1.6,
                  form: [outward * 0.7, 0.1 - 0.16 * down, 0.6],
                  own: 0.3,
                },
                wall > 16 * unit ? 2 : wall > 9 * unit ? 1 : 0,
                next,
              );
            }
        }
      }
    },
    /** A great cloud, its swells already placed, with lesser ones budding all over them. */
    heap({ x, away, seed, kind: own = 1, swells }: Heap, horizon: number) {
      const grow = seeded(seed * 5557);
      const at = depthOf(away);
      const reach = Math.max(...swells.map(([right, , r]) => Math.abs(right) + r));
      for (const [right, up, r] of swells) {
        const aside = right / reach;
        bud(
          {
            x: x * width + right * unit,
            y: horizon - up * unit,
            // Its foot stands out toward us, so that the light from above finds it.
            deep: at + (Math.abs(aside) * 20 + up * 0.2 - grow() * 8) * unit,
            r: r * unit,
            flat: 0.94,
            kind: own,
            form: [aside * 1.1, 0.35, 0.62],
            own: 0.62,
            thick: r * unit * 1.3,
          },
          3,
          grow,
        );
      }
    },
    /** Turrets heaped shoulder to shoulder, widest low down. */
    tower(tower: Tower, horizon: number) {
      const grow = seeded(tower.seed * 7919);
      const size = 360 * unit;
      const own = tower.kind ?? 1;
      const [tall, wideOf] = [(tower.up + tower.down) * size, tower.wide * size];
      const foot = horizon + tower.down * size;
      const x0 = tower.x * width;
      const at = depthOf(tower.away);
      const turrets = Array.from({ length: 5 + Math.round((wideOf / tall) * 4) }, (_, n) => {
        const off = n === 0 ? 0 : (0.25 + 0.75 * grow()) * (n % 2 ? 1 : -1);
        return {
          off,
          high: n === 0 ? 1 : (1 - Math.abs(off) * 0.4) * (0.3 + 0.62 * grow()),
          wide: n === 0 ? 0.36 : 0.2 + 0.17 * grow(),
        };
      });
      for (const turret of turrets.sort((a, b) => b.high - a.high)) {
        const half = wideOf * turret.wide;
        const rise = tall * turret.high;
        const many = Math.round(4 + (rise / half) * 3.4);
        for (let n = 0; n <= many; n++) {
          const g = n / many;
          // Each swells and draws in on its way up, and ends in one round head.
          const girth =
            half *
            (1 - 0.4 * g) *
            (0.62 + 0.76 * sweep(g * 3.4, turret.off * 9, 2, tower.seed & 63));
          const off = n === many ? 0 : (grow() * 2 - 1) * 0.8;
          const r = girth * (n === many ? 1 : 0.62 + 0.26 * grow());
          bud(
            {
              x: x0 + turret.off * wideOf * 0.5 * (1.1 - 0.35 * g) + off * girth * 0.7,
              y: foot - g * rise + r * 0.7,
              deep: at - Math.sqrt(1 - off * off) * girth * 0.5 - (1 - turret.high) * wideOf * 0.4,
              r,
              flat: 0.94,
              kind: own,
              form: [turret.off * 0.5 + off * 0.8, 0.1 + 0.5 * g, 0.62],
              own: 0.52,
              thick: girth * 1.3,
            },
            3,
            grow,
          );
        }
      }
    },
    /** A wave of cloud where a fast wind runs over a slow one: a long back climbs from
     * the right, and its crest leans out to the left and curls in over its hollow face. */
    wave({ x, away, y, high, seed }: Wave) {
      const grow = seeded(seed * 6007);
      const size = high * 360 * unit;
      const [x0, y0, at] = [x * width, y * height, depthOf(away)];
      const heap = (
        px: number,
        up: number,
        r: number,
        form: Vector,
        deeper: number,
        levels: number,
      ) =>
        bud(
          {
            x: x0 + px * size,
            y: y0 - up * size,
            deep: at + deeper * size,
            r: r * size,
            flat: 0.86,
            kind: 1,
            form,
            own: 0.45,
            thick: r * size * 2,
          },
          levels,
          grow,
        );
      const front = (up: number) => 0.2 - 0.62 * (1 - up) ** 3;
      const back = (up: number) => 0.24 + 1.5 * (1 - up) ** 1.7;
      for (let n = 0; n < 90; n++) {
        const up = 0.9 * grow() ** 1.25 - 0.05;
        const f = grow();
        const [from, to] = [front(Math.max(0, up)), back(Math.max(0, up))];
        const r = Math.min(0.17, 0.09 + (to - from) * 0.1);
        heap(
          lerp(from, to, f),
          up,
          r,
          [f * 1.5 - 0.8, 0.35 + f * 0.4, 0.55],
          -0.12 * Math.sin(f * 3),
          2,
        );
      }
      // The crest, thinning as it comes round.
      const many = 34;
      for (let n = 0; n <= many; n++) {
        const f = n / many;
        const turn = f * Math.PI * 1.3;
        const reach = 0.33 * (1 - 0.34 * f);
        const r = lerp(0.13, 0.035, f ** 0.8) * (0.85 + 0.4 * grow());
        const [aside, up] = [-Math.sin(turn), Math.cos(turn)];
        heap(
          0.14 + aside * reach * 1.25,
          0.66 + up * reach,
          r,
          [aside * 0.8, up, 0.5],
          -0.06 - 0.05 * grow(),
          f > 0.7 ? 1 : 2,
        );
      }
    },
    /** Heads crowded on a flat foot, tallest in the middle, with a tail downwind. */
    isle(horizon: number, { right, under, away, wide: across, seed }: Isle) {
      const grow = seeded(seed * 3571);
      const scale = lens / away;
      const [x, y] = [width / 2 + right * scale, horizon + under * scale];
      const size = across * scale;
      const many = 9;
      for (let n = 0; n < many; n++) {
        const f = (n + 0.5) / many;
        const hump = Math.sin(Math.PI * f ** 0.8) ** 1.3;
        const r = size * (0.06 + 0.15 * hump * (0.5 + 0.8 * grow()));
        bud(
          {
            x: x + (f - 0.42) * size,
            y: y - r * 0.6 - hump * size * 0.07 * grow(),
            deep: depthOf(away) - grow() * r,
            r,
            flat: 0.8,
            kind: 3,
            form: [f - 0.5, 0.6, 0.5],
            own: 0.6,
            thick: r * 1.5,
          },
          2,
          grow,
        );
      }
    },
    /** Lets every fold find how deep it lies, once all has been heaped, and lets what
     * hangs in the gulf fray over `melt` pixels at its edge, and what breaks against the
     * sky over `spray`. */
    settle(horizon: number, melt = 0, spray = 0) {
      for (const puff of nearestFirst()) heapUp(puff);
      for (let i = 0; i < count; i++) {
        if (deep[i] === SHUT) deep[i] = EMPTY;
        if (hidden[i]) solid[i] = 0;
      }
      let first = 0;
      while (first < count && kind[first] === 0) first++;
      bank.top = Math.floor(first / wide);
      openUp(bank, unit);
      bank.sx = evened(nx, bank, 9 * unit);
      bank.sy = evened(ny, bank, 9 * unit);
      if (melt + spray > 0)
        fray(bank, hidden, (y) =>
          y < horizon
            ? Math.max(spray, melt * 0.25) * unit
            : melt * unit * (0.25 + (0.75 * (y - horizon)) / (height - horizon)),
        );
      return bank;
    },
  };
}

/** How open each pixel that shows lies: less the deeper it is under the middle of those
 * a little way round it, and of those farther round. */
function openUp({ deep, open, solid, kind, width, height, top }: Bank, unit: number) {
  const SPOTS = 8;
  const [near, far] = [Math.max(2, Math.round(3 * unit)), Math.max(4, Math.round(13 * unit))];
  const ring = (way: (turn: number) => number) =>
    Int32Array.from({ length: SPOTS * 2 }, (_, n) => {
      const [own, reach] = [n % SPOTS, n < SPOTS ? near : far];
      return Math.round(way(own * 2.4) * Math.sqrt((own + 0.5) / SPOTS) * reach);
    });
  const [right, down] = [ring(Math.cos), ring(Math.sin)];
  const steps = right.map((dx, n) => (down[n] as number) * width + dx);
  /** How much deeper than its neighbours a pixel is, none counting for more than `most`. */
  const under = (x: number, y: number, i: number, from: number, most: number, clear: boolean) => {
    const here = deep[i] as number;
    let sum = 0;
    for (let n = from; n < from + SPOTS; n++) {
      let j = i + (steps[n] as number);
      if (!clear) {
        const px = Math.min(width - 1, Math.max(0, x + (right[n] as number)));
        j = Math.min(height - 1, Math.max(0, y + (down[n] as number))) * width + px;
      }
      sum += Math.max(-most, Math.min(most, here - (deep[j] as number)));
    }
    return sum / SPOTS;
  };
  for (let y = top; y < height; y++) {
    const inside = y >= far && y < height - far;
    for (let x = 0, i = y * width; x < width; x++, i++) {
      if (kind[i] === 0 || solid[i] === 0) continue;
      const clear = inside && x >= far && x < width - far;
      const shut =
        under(x, y, i, 0, near * 1.6, clear) / (26 * unit) +
        under(x, y, i, SPOTS, far * 1.6, clear) / (44 * unit);
      open[i] = 255 * clamp(0.72 - shut);
    }
  }
}

/** How many pixels each lies inside what `inside` marks, 99 at the most; past the edges
 * of the picture it goes on. */
function insetOf(inside: Uint8Array, width: number, height: number): Float32Array {
  const FAR = 99;
  // Room all round, so that no pixel has to ask whether it has a neighbour.
  const wide = width + 2;
  const room = new Float32Array(wide * (height + 2)).fill(FAR);
  for (let y = 0; y < height; y++)
    for (let x = 0, i = y * width, j = (y + 1) * wide + 1; x < width; x++, i++, j++)
      room[j] = inside[i]
        ? Math.min(
            FAR,
            (room[j - 1] as number) + 1,
            (room[j - wide] as number) + 1,
            (room[j - wide - 1] as number) + 1.4,
            (room[j - wide + 1] as number) + 1.4,
          )
        : 0;
  const out = new Float32Array(width * height);
  for (let y = height - 1; y >= 0; y--)
    for (let x = width - 1, i = y * width + x, j = (y + 1) * wide + x + 1; x >= 0; x--, i--, j--) {
      if (!inside[i]) continue;
      out[i] = room[j] = Math.min(
        room[j] as number,
        (room[j + 1] as number) + 1,
        (room[j + wide] as number) + 1,
        (room[j + wide + 1] as number) + 1.4,
        (room[j + wide - 1] as number) + 1.4,
      );
    }
  return out;
}

/** How many times its melt a bank's edge frays over. */
export const FRAYS = 1.8;

/** Thins a bank toward its edges, over as many pixels as `reachAt` gives each row, in
 * tatters rather than evenly. Where nearer banks hide it, it is as good as whole. */
function fray(
  { kind, solid, width, height }: Bank,
  hidden: Uint8Array,
  reachAt: (y: number) => number,
) {
  const whole = new Uint8Array(kind.length);
  for (let i = 0; i < whole.length; i++) whole[i] = (kind[i] as number) | (hidden[i] as number);
  const inward = insetOf(whole, width, height);
  for (let y = 0; y < height; y++) {
    const reach = reachAt(y);
    if (reach === 0) continue;
    for (let x = 0, i = y * width; x < width; x++, i++) {
      const own = inward[i] as number;
      if (kind[i] === 0 || solid[i] === 0 || own > reach * FRAYS) continue;
      const tatter = sweep(x / (reach * 2.2), y / (reach * 1.1), 3, 83);
      solid[i] = 255 * smooth(0, 1, own / reach - 1.3 * (tatter - 0.42));
    }
  }
}

/** Adds to `hidden` what a bank hides of all behind it, wherever they and it have slid,
 * up to `slides` pixels apart. */
export function hideBehind(
  { kind, solid, width, height }: Bank,
  slides: number,
  hidden: Uint8Array,
) {
  for (let y = 0; y < height; y++) {
    const start = y * width;
    for (let x = 0, from = 0; x <= width; x++) {
      if (x < width && kind[start + x] && solid[start + x] === 255) continue;
      if (x - from > slides * 2) hidden.fill(1, start + from + slides, start + x - slides);
      from = x + 1;
    }
  }
}
