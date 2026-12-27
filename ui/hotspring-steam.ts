import { pixelArt } from "@matter/ui";
import { blend, type Color, type Stuffs, times } from "./hotspring-colors.ts";
import { POOL } from "./hotspring-land.ts";
import type { Day } from "./hotspring-light.ts";
import type { View } from "./hotspring-view.ts";
import { layered, smooth } from "./noise.ts";
import { keep } from "./steps.ts";

const { hash } = pixelArt;
const RADIANS = Math.PI / 180;

/** Steam's own shapes, on a tile that comes round both ways. */
const TILE = 256;
const puffs = keep(function* () {
  const tile = new Float32Array(TILE * TILE);
  for (let y = 0; y < TILE; y++) {
    yield;
    for (let x = 0; x < TILE; x++) {
      const [u, v] = [(x / TILE) * 8, (y / TILE) * 8];
      const bend = 1.5 * (wrapped(u, v, 8, 2, 11) - 0.5);
      const lift = 1.5 * (wrapped(u, v, 8, 2, 17) - 0.5);
      const soft = wrapped(u + bend, v + lift, 8, 5, 23);
      // Rounded where it swells, and drawn out thin between.
      const swell = 1 - Math.abs(wrapped(u + 0.5 * bend, v + 0.5 * lift, 8, 3, 31) * 2 - 1) ** 0.8;
      tile[y * TILE + x] = 0.7 * soft + 0.3 * swell;
    }
  }
  return tile;
});
export const puffsInSteps = puffs.steps;
/** `layered`, but it comes round down the tile as well as across. */
function wrapped(x: number, y: number, period: number, octaves: number, seed: number): number {
  const by = (((y % period) + period) % period) / period;
  const upper = layered(x, by * period, period, octaves, seed);
  const lower = layered(x, by * period - period + 256, period, octaves, seed);
  const mixed = smooth(0.7, 1, by);
  return upper + (lower - upper) * mixed;
}

/** A place steam rises from: how far away, from where to where across, in metres,
 * how much, and how high it goes in the coldest air. */
interface Source {
  z: number;
  from: number;
  to: number;
  much: number;
  high: number;
  seed: number;
  /** How unevenly it leaves the water and how much it draws together as it climbs. */
  torn?: number;
  /** What colours the light under it: the water's blue, or the mats' gold. */
  under: "water" | "mats";
}
const SOURCES: readonly Source[] = [
  { z: 372, from: 108, to: 118, much: 0.7, high: 34, seed: 1, under: "mats" },
  { z: 340, from: -214, to: -203, much: 0.6, high: 30, seed: 2, under: "mats" },
  { z: 274, from: -122, to: -72, much: 1.25, high: 78, seed: 3, torn: 1, under: "water" },
  { z: 252, from: -118, to: -78, much: 0.8, high: 40, seed: 11, torn: 0.8, under: "water" },
  { z: 214, from: -48, to: -40, much: 0.45, high: 12, seed: 4, under: "water" },
  {
    z: POOL.z + 34,
    from: POOL.x - 34,
    to: POOL.x + 34,
    much: 0.9,
    high: 40,
    seed: 5,
    under: "water",
  },
  {
    z: POOL.z + 18,
    from: POOL.x - 54,
    to: POOL.x + 52,
    much: 0.85,
    high: 36,
    seed: 6,
    under: "water",
  },
  { z: POOL.z, from: POOL.x - 60, to: POOL.x + 58, much: 0.7, high: 30, seed: 7, under: "water" },
  {
    z: POOL.z - 17,
    from: POOL.x - 56,
    to: POOL.x + 50,
    much: 0.46,
    high: 24,
    seed: 8,
    under: "water",
  },
  {
    z: POOL.z - 36,
    from: POOL.x - 50,
    to: POOL.x + 40,
    much: 0.3,
    high: 13,
    seed: 9,
    under: "mats",
  },
  {
    z: POOL.z - 58,
    from: POOL.x - 74,
    to: POOL.x + 46,
    much: 0.24,
    high: 8,
    seed: 10,
    under: "mats",
  },
];

/** The geyser beyond the trees: where it stands, how high it throws water and how
 * long, in metres and ticks, and how long there is between two, on the whole. */
const GEYSER = { x: -34, z: 398, tall: 94, lasts: 8 * 230, every: 8 * 60 * 19 } as const;
/** How fast steam is carried off to the right, in metres a tick. */
const WIND = 0.16;

/** How hard the geyser goes at a tick, 0–1. */
function eruptsAt(tick: number): number {
  const turn = Math.floor(tick / GEYSER.every);
  const starts = turn * GEYSER.every + hash(turn % 65536, 7) * GEYSER.every * 0.42;
  const age = (tick - starts) / GEYSER.lasts;
  if (age <= 0 || age >= 1) return 0;
  return smooth(0, 0.1, age) * (1 - smooth(0.6, 1, age));
}

/** `exp(-n)`, which every pixel of steam asks for twice. */
const FADES = Float32Array.from({ length: 1025 }, (_, n) => Math.exp(-n / 128));
const fades = (by: number) => FADES[by >= 8 ? 1024 : (by * 128) | 0] as number;

/** The steam of one tick over one row of the stage. */
export function makeSteam(view: View, stuffs: Stuffs) {
  const { width, height, eye, far } = view;
  const tile = puffs.get();
  let day: Day;
  let sun: Color = [0, 0, 0];
  let sky: Color = [0, 0, 0];
  let through = 0;
  let calm = 1;
  let bow = false;
  let [aheadX, aheadY] = [0, 0];

  /** Takes on the light of the day: the sun's colour on steam and the sky's. */
  const light = (coming: Day, direct: Color, open: Color) => {
    day = coming;
    sun = direct;
    sky = open;
    const [right, up, away] = day.dark > 0 ? day.glow : day.lamp.toward;
    // Light passes on through steam far more than it turns back, so with the sun
    // behind it steam shines.
    through = smooth(-0.1, 0.9, away);
    aheadX = Math.round(right * 14);
    aheadY = Math.round(up * 14 + 2);
    calm = 0.55 + 0.45 * smooth(20, 4, day.sun.up);
    bow = day.sun.up > 2 && day.sun.up < 40 && away < -0.1;
  };

  /** How a source's steam stands over a row in this light: nothing where it is too thin
   * to see. */
  const standing = (y: number, source: Source) => {
    const scale = eye.length / source.z;
    const over = (eye.horizon + eye.up * scale - y) / scale;
    if (over < -2 - 4 * (source.torn ?? 0)) return;
    const { cold } = day;
    const tall = source.high * (0.24 + 0.9 * cold * cold);
    const strong = source.much * (0.34 + 1.3 * cold * cold);
    const high = Math.max(0, over);
    // A plume by itself has thinned to nothing before the top of the picture.
    const fade = Math.exp(-high / tall) * (1 - (source.torn ?? 0) * smooth(62, 104, high));
    if (strong * fade < 0.03) return;
    // It climbs faster in still, cold air and leans with the wind as it goes.
    const { torn = 0 } = source;
    // A plume by itself goes nearly straight up at first, and bends over as it cools.
    const straight = 1 - 0.55 * torn * smooth(40, 0, over);
    const lean = ((over * 0.5) / (0.4 + cold)) * straight + 0.003 * over * over;
    const spread = 2 + 0.3 * high + 5 * torn;
    return {
      torn,
      scale,
      over,
      high,
      fade,
      strong,
      lean,
      spread,
      left: Math.max(0, Math.floor(eye.middle + (source.from + lean - spread) * scale)),
      right: Math.min(width, Math.ceil(eye.middle + (source.to + lean + spread) * scale)),
    };
  };

  const lay = (row: Float32Array, y: number, tick: number, source: Source) => {
    const stands = standing(y, source);
    if (!stands) return;
    const { torn, scale, over, high, fade, strong, lean, spread, left, right } = stands;
    // It gathers off the water in wisps rather than from a line, and is torn as it climbs.
    const cut = 0.37 + 0.17 * (1 - fade) + 0.34 * (1 - torn) * smooth(7, -2, over);
    // Puffs grow as they rise: the fine tile gives way to the coarse one.
    const coarse = 0.4 + 0.35 * smooth(0, 40, high);
    // Low down it takes on the colour of what shines beneath it.
    const tint = 0.5 * Math.exp(-high / 8) * day.day;
    const glow = stuffs[source.under === "water" ? "glow" : "ember"];
    const shade = smooth(0, 1, 0.5 + (over - shadeAt(day)) / 16);
    const [vr, vg, vb] = blend(sky, times(glow, 0.4 + 0.4 * day.day), tint);
    const [sr, sg, sb] = times(sun, shade * (0.92 + 0.75 * through));
    // Each comes round where all it moves has gone a whole number of tiles.
    const [climbs, drifts] = [(tick * 0.17) % (TILE * 64), (tick * WIND * 1.9) % (TILE * 50)];
    const row1 = (((Math.floor(over * 2.9 - climbs) + source.seed * 61) % TILE) + TILE) % TILE;
    const row2 =
      (((Math.floor(over * 1.15 - climbs * 0.5) + source.seed * 37) % TILE) + TILE) % TILE;
    const row3 =
      (((Math.floor(over * 1.15 - climbs * 0.5 + aheadY) + source.seed * 37) % TILE) + TILE) % TILE;
    const own = y * width;
    const pinch = torn * 0.17 * Math.min(high, 70);
    const puff = ((source.seed * 29) % TILE) * TILE;
    for (let px = left; px < right; px++) {
      if ((far[own + px] as number) < source.z) continue;
      const x = (px + 0.5 - eye.middle) / scale - lean;
      const edge = Math.min(x - source.from, source.to - x) - pinch;
      if (edge < -spread) continue;
      const ends = edge > spread ? 1 : smooth(-spread, spread, edge);
      const along = x + lean * 0.7;
      const u1 = (along * 2.9 - drifts + source.seed * 97 + 65536) & 255;
      const u2 = (along * 1.15 - drifts * 0.42 + source.seed * 53 + 65536) | 0;
      const a = tile[row1 * TILE + u1] as number;
      const b = tile[row2 * TILE + (u2 & 255)] as number;
      let body = a * (1 - coarse) + b * coarse - cut - 0.34 * (1 - ends);
      if (torn > 0) {
        // It comes off the water here and not there, so its foot has no edge.
        const foot =
          26 * ((tile[puff + (((x + 4096) * 1.7 + tick * 0.02) & 255)] as number) - 0.68);
        body -= torn * 0.3 * smooth(foot + 7, foot - 4, over);
      }
      if (body <= 0) continue;
      const thick = body * 7 * strong * fade;
      const veil = 1 - fades(thick);
      // What stands between here and the sun takes some of its light.
      const before = (tile[row3 * TILE + ((u2 + aheadX) & 255)] as number) - b * 0.6 - 0.16;
      const lit = fades(Math.max(0, before) * 5.5 * calm + thick * 0.3);
      const at = px * 3;
      row[at] = (row[at] as number) * (1 - veil) + (vr + sr * lit) * veil;
      row[at + 1] = (row[at + 1] as number) * (1 - veil) + (vg + sg * lit) * veil;
      row[at + 2] = (row[at + 2] as number) * (1 - veil) + (vb + sb * lit) * veil;
    }
  };

  /** The geyser: a column of thrown water, and the steam that peels off it downwind. */
  const spout = (row: Float32Array, y: number, tick: number) => {
    const scale = eye.length / GEYSER.z;
    const over = (eye.horizon + eye.up * scale - y) / scale;
    if (over < 0 || over > 260) return;
    const now = eruptsAt(tick);
    const surge =
      0.84 + 0.1 * Math.sin((tick % 100003) * 0.31) + 0.06 * Math.sin((tick % 100003) * 0.127 + 1);
    const tall = GEYSER.tall * now * surge;
    const middle = eye.middle + GEYSER.x * scale;
    const own = y * width;
    const shade = smooth(0, 1, 0.5 + (over - shadeAt(day)) / 14);
    const [sr, sg, sb] = times(sun, shade * (1.05 + 0.6 * through));
    const right = Math.min(width, middle + 340 * scale);
    const drifts = (tick * WIND * 1.6) % (TILE * 64);
    const rows = (by: number, step: number) =>
      (((Math.floor(over * by - ((tick * step) % (TILE * 64))) % TILE) + TILE) % TILE) * TILE;
    const [cloud, jet] = [rows(1.6, 0.16), rows(1.1, 2.6)];
    const beyond = (((cloud / TILE + aheadY) % TILE) + TILE) % TILE;
    for (let px = Math.max(0, Math.floor(middle - 34 * scale)); px < right; px++) {
      if ((far[own + px] as number) < GEYSER.z) continue;
      const x = (px + 0.5 - middle) / scale;
      // Steam that left the column a while ago stands farther off, higher and wider.
      const age = Math.max(0, x) / WIND;
      const made = eruptsAt(tick - age);
      let thick = 0;
      let before = 0;
      if (made > 0.01) {
        const climbed = GEYSER.tall * (0.62 + 1.05 * (1 - Math.exp(-age / 520)));
        const wide = 24 + age * 0.03;
        const off = (over - climbed) / (over < climbed ? wide * 1.15 : wide);
        const side = x < 0 ? Math.exp(-((x / 11) ** 2)) : 1;
        const body = Math.exp(-off * off) * made * side * Math.exp(-age / 1300);
        const u = (x * 1.6 - drifts + 65536) | 0;
        const a = tile[cloud + (u & 255)] as number;
        thick = Math.max(0, 0.72 * body + a - 0.8) * 9 * smooth(0, 0.35, body);
        before = Math.max(
          0,
          (tile[beyond * TILE + ((u + aheadX) & 255)] as number) - 0.6 * a - 0.16,
        );
      }
      if (tall > 1 && over < tall * 1.2) {
        // Many jets go up together, some falling short, and what falls back hangs beside them.
        const high = over / GEYSER.tall;
        const wide = 2.2 + 7.5 * high ** 1.3;
        const jets = tile[jet + ((Math.floor(x * 5) + 4096) & 255)] as number;
        const lean = x - 0.0011 * over * over;
        const top = smooth(
          tall * 1.15,
          tall * 0.55,
          over + 62 * (0.57 - jets) + 2.6 * Math.abs(lean),
        );
        const fall = 0.7 * Math.exp(-(((lean - 4) / (wide * 2.1)) ** 2)) * smooth(0.36, 0.62, jets);
        thick += (Math.exp(-((lean / wide) ** 2)) * (0.8 + 2.2 * jets) * 1.9 + fall) * top;
      }
      if (thick >= 0.01) {
        const veil = 1 - fades(thick);
        const lit = fades(before * 5 + thick * 0.06);
        const at = px * 3;
        row[at] = (row[at] as number) * (1 - veil) + (sky[0] + sr * lit) * veil;
        row[at + 1] = (row[at + 1] as number) * (1 - veil) + (sky[1] + sg * lit) * veil;
        row[at + 2] = (row[at + 2] as number) * (1 - veil) + (sky[2] + sb * lit) * veil;
      }
      // It hangs in the drops, whether or not there is steam among them.
      if (bow && tall > 6) arch(row, px, y, x, over, tall, shade);
    }
  };

  /** A bow stands 42° round from the place opposite the sun, wherever drops fall. */
  const arch = (
    row: Float32Array,
    px: number,
    y: number,
    x: number,
    over: number,
    tall: number,
    shade: number,
  ) => {
    const drops = smooth(-6, 4, x) * smooth(46, 12, x) * smooth(tall * 1.05, tall * 0.5, over);
    if (drops < 0.02) return;
    const [right, up, away] = day.lamp.toward;
    const [dx, dy] = [(px + 0.5 - eye.middle) / eye.length, (eye.horizon - y) / eye.length];
    const round = Math.acos(-(dx * right + dy * up + away) / Math.hypot(dx, dy, 1)) / RADIANS;
    const tone = (round - 39.6) / 3.4;
    if (tone < 0 || tone > 1) return;
    const [r, g, b] = stuffs.bow(tone);
    const own = 1.1 * drops * shade * Math.sin(tone * Math.PI);
    const at = px * 3;
    row[at] = (row[at] as number) + r * own;
    row[at + 1] = (row[at + 1] as number) + g * own;
    row[at + 2] = (row[at + 2] as number) + b * own;
  };

  /** The part of each row steam may show in, by this light. */
  const from = new Int32Array(height).fill(width);
  const to = new Int32Array(height);
  const reach = () => {
    for (let y = 0; y < height; y++) {
      let [first, last] = [width, 0];
      for (const source of SOURCES) {
        const stands = standing(y, source);
        if (!stands) continue;
        first = Math.min(first, stands.left);
        last = Math.max(last, stands.right);
      }
      from[y] = first;
      to[y] = last;
    }
  };

  return {
    from,
    to,
    light(coming: Day, direct: Color, open: Color) {
      light(coming, direct, open);
      reach();
    },
    /** Whether the geyser goes, or its cloud is still about. */
    geyserShows: (tick: number) =>
      eruptsAt(tick) > 0 || eruptsAt(tick - 1050) > 0 || eruptsAt(tick - 2100) > 0,
    /** Lays all steam over a row of light, the farthest first. */
    over(row: Float32Array, y: number, tick: number, geyser: boolean) {
      if (geyser) spout(row, y, tick);
      for (const source of SOURCES) lay(row, y, tick, source);
    },
  };
}

/** How high over the basin the shadow of the hills reaches, in metres: at either end
 * of the day the steam's top is lit while its foot isn't. */
export function shadeAt(day: Day): number {
  if (day.dark > 0) return -60;
  return 46 * smooth(9, 0.5, day.sun.up) + 60 * smooth(1.5, -3, day.sun.up);
}
export type Steam = ReturnType<typeof makeSteam>;
