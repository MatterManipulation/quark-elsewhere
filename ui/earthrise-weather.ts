import { pixelArt } from "@matter/ui";
import { layered, noise, smooth } from "./noise.ts";

const { hash } = pixelArt;
const RADIANS = Math.PI / 180;

/** The clouds' map: half a degree a place, from the north pole down, from 180° west. */
export const WIDE = 720;
export const TALL = 360;

/** A low the winds turn about: where it is, how far it reaches, how far it has wound the
 * air up, which way, and how much cloud it holds. Degrees and radians. */
interface Low {
  east: number;
  north: number;
  reach: number;
  wound: number;
  strength: number;
  /** Its own ragged edge. */
  seed: number;
  /** A tropical storm, round and tight about its eye. */
  tropical: boolean;
}

/** Where lows are born, how long they live in days, and how far they travel east meanwhile. */
const NURSERIES: readonly (readonly [east: number, north: number, reach: number])[] = [
  [-175, -47, 15],
  [-128, -54, 13],
  [-84, -49, 15],
  [-52, -45, 12],
  [-8, -51, 15],
  [36, -47, 13],
  [78, -53, 15],
  [124, -46, 14],
  [-62, 42, 13],
  [-28, 54, 12],
  [146, 41, 14],
  [-168, 50, 14],
  [-140, 46, 11],
  [58, 57, 10],
  [-104, 50, 9],
];
const TRAVEL = 38;
/** How many lows each nursery sends out in one of our days, one after another. The weather goes
 * round with the hour, so a day can be played, and changes with the date. */
const LIVES = 2;
const TROPICS: readonly (readonly [east: number, north: number])[] = [
  [138, 17],
  [-52, 17],
  [-112, 15],
  [76, -14],
  [168, -16],
];

/** When the weather is: how much of the day has gone, 0 to 1, days since 2000, and the season,
 * 1 at the north's midsummer and −1 at the south's. */
export interface Moment {
  day: number;
  date: number;
  summer: number;
}

/** The lows of a moment. */
function lowsAt({ day, date, summer }: Moment): Low[] {
  const lows: Low[] = [];
  /** Chance that turns slowly with the date, so that today's low isn't quite yesterday's. */
  const luckOf = (low: number, k: number) => noise(date * 0.37 + low * 11, k, 256, low) - 0.5;
  for (const [i, [east, north, reach]] of NURSERIES.entries()) {
    const lives = day * LIVES + hash(i, 7);
    const [life, age] = [Math.floor(lives) % LIVES, lives % 1];
    const luck = (k: number) => luckOf(life * 16 + i, k);
    lows.push({
      east: east + 26 * luck(1) + TRAVEL * (age - 0.5),
      north: north + 9 * luck(2) + Math.sign(north) * 9 * (age - 0.4) + 4 * summer,
      reach: reach * (0.8 + 0.5 * luck(3) + 0.35 * age),
      wound: Math.sign(north) * (1.2 + 4.2 * age ** 0.8),
      strength: Math.sin(Math.PI * age) ** 0.6 * (0.85 + 0.4 * luck(4)),
      seed: Math.floor(200 * hash(life * 16 + i, 6)),
      tropical: false,
    });
  }
  for (const [i, [east, north]] of TROPICS.entries()) {
    const age = (day + hash(i, 9)) % 1;
    const luck = luckOf(i + 40, 5);
    const warm = smooth(-0.35, 0.5, summer * Math.sign(north));
    const strength = Math.sin(Math.PI * age) ** 0.5 * warm * smooth(0.3, 0.1, luck - 0.4 * warm);
    if (strength === 0) continue;
    lows.push({
      east: east + 40 * luck - 30 * age,
      north: north + Math.sign(north) * 9 * age ** 2,
      reach: 5.5,
      wound: Math.sign(north) * 5.2,
      strength,
      seed: i,
      tropical: true,
    });
  }
  return lows;
}

/** Low, closed cloud off the coasts where cold water wells up. */
const DECKS: readonly (readonly [east: number, north: number, wide: number, tall: number])[] = [
  [-128, 28, 13, 8],
  [-84, -19, 12, 11],
  [2, -17, 11, 10],
  [-24, 27, 9, 7],
  [101, -29, 12, 7],
];

const between = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** How dry the ground keeps the air over it, for each place of the clouds' map. */
export type Dryness = (row: number, column: number) => number;

/** How far apart the clouds' places are worked out. */
export type Apart = 1 | 2 | 4;

/** So thick a cloud, and thicker, is the most the map holds. */
export const THICKEST = 2.4;

/** Fills `row` of the clouds' map with how thick the cloud is, 0 to 255. Where they are
 * worked out some places `apart`, for as few of the rows, what is between is laid evenly: enough
 * for a moment, or while the day flies by. */
export function weatherRow(
  clouds: Uint8Array,
  row: number,
  moment: Moment,
  dry: Dryness,
  apart: Apart,
) {
  const { day, date, summer } = moment;
  const north = 90 - (row + 0.5) / 2;
  // The air wanders round and comes back, and drifts east with the date.
  const round = day * Math.PI * 2;
  const drift = 18 * Math.sin(round) + date * 9;
  const lean = 4 * Math.cos(round);
  const trade = 14 * Math.cos(round) - date * 5;
  const level = Math.cos(north * RADIANS);
  const lows = lowsAt(moment).filter(
    (low) => Math.abs(low.north - north) < low.reach * 2.6 && low.strength > 0.02,
  );
  const belt = 5 + 5 * summer;
  for (let column = 0; column < WIDE; column += apart) {
    const east = (column + 0.5) / 2 - 180;
    // The air here came from elsewhere: each low has carried it round.
    let [x, y] = [east, north];
    let front = 0;
    let slot = 0;
    let eye = 0;
    for (const low of lows) {
      const near = Math.max(0.25, Math.cos(low.north * RADIANS));
      const dx = between(east - low.east) * near;
      const dy = north - low.north;
      const r = Math.hypot(dx, dy);
      if (r > low.reach * 2.6) continue;
      const out = r / low.reach;
      const turned = low.wound * low.strength * Math.exp(-out * (low.tropical ? 1.1 : 1.7));
      const [cos, sin] = [Math.cos(turned), Math.sin(turned)];
      const sx = dx * cos + dy * sin;
      const sy = dy * cos - dx * sin;
      const fade = 1 - smooth(1.7, 2.6, out);
      x += ((sx - dx) / near) * fade;
      y += (sy - dy) * fade;
      const pole = Math.sign(low.north);
      if (low.tropical) {
        eye +=
          low.strength * (1.5 * Math.exp(-((out / 0.75) ** 2)) - 2 * Math.exp(-((r / 0.7) ** 2)));
        front +=
          low.strength * Math.exp(-out / 0.8) * (0.5 + 0.5 * Math.sin(2 * Math.atan2(sy, sx)));
        continue;
      }
      // One long front trails from it toward the equator, wrapped round its heart; the
      // cold dry air behind follows it in.
      const along = (sx * 0.5 - sy * pole * 0.86) / low.reach;
      const [tx, ty] = [sx / low.reach + 9, sy / low.reach + 9];
      const torn = layered(tx * 2.6, ty * 2.6, 256, 4, low.seed) - 0.5;
      const across =
        (sx * 0.86 + sy * pole * 0.5) / low.reach - 0.24 + 0.24 * along * along + 0.34 * torn;
      const body = smooth(-0.7, 0.1, along) * (1 - smooth(1.1, 2.3, out));
      const thick =
        0.1 + 0.13 * smooth(0.9, 0, along) * (0.6 + 1.2 * noise(tx * 5, ty * 5, 256, 61));
      // Sharp where the cold air undercuts it, feathered where the warm air slides up.
      const side = across > 0 ? across / (thick * 1.9) : across / (thick * 0.7);
      front += low.strength * Math.exp(-side * side) * body * (1.05 + 1.1 * torn);
      slot += low.strength * smooth(-0.04, -0.35, across) * (1 - smooth(0.5, 1.5, out)) * 0.5;
    }
    const u = (x - drift) / 360 + 2;
    const v = (y + 90 + lean) / 180;
    // Weather as wide as a country, then torn finer and finer along the wind.
    const broad = layered(u * 12, v * 13, 12, 3, 11);
    const torn = layered(u * 60, v * 84, 60, 3, 17);
    const fine = noise(u * 256, v * 250, 256, 23);
    const grain = 0.6 * torn + 0.4 * fine;
    const from = Math.abs(y);
    const stormy = smooth(27, 47, from + 9 * (broad - 0.5));
    const polar = smooth(54, 66, from);
    let cloud =
      stormy *
      (1.5 * (broad - 0.47) + 1.25 * (torn - 0.5) + 0.5 * (fine - 0.5) + 0.3 * polar + 0.16);
    cloud += front * (0.6 + 0.8 * grain) - slot * 0.8 + eye;
    // Behind the fronts cold air boils into small open cells over the sea.
    if (slot > 0.05)
      cloud +=
        slot *
        1.6 *
        smooth(
          0.5,
          0.78,
          0.75 * noise(east * 1.3 + north * 0.6, north * 1.6 + 200, 256, 71) + 0.3 * fine,
        );

    if (Math.abs(north) < 40) {
      const t = (east + trade) / 360 + 2;
      const bend = noise(t * 40, v * 60 + 7, 40, 35) - 0.5;
      const wide = layered(t * 14 + v * 5, v * 17 + 3 + bend * 0.7, 14, 3, 31);
      const heaps = layered(t * 80 - v * 30 + bend * 2, v * 58 + 5 + bend * 2, 80, 4, 37);
      const small = noise(t * 512 + v * 210, v * 400 + 9, 256, 41);
      // Where the trade winds meet, towers of cloud in clusters, spread at their tops.
      const middle = belt + 8 * (noise(t * 7, 3.5, 7, 43) - 0.5) + 5 * bend;
      const meeting = Math.exp(-(((north - middle) / (4 + 7 * wide)) ** 2));
      const towers = smooth(0.45, 0.6, wide * 0.5 + heaps * 0.5);
      cloud +=
        meeting *
        towers *
        (0.25 + 1.1 * heaps + 1.2 * smooth(0.5, 0.75, heaps * 0.6 + small * 0.4));
      // The trades themselves carry small clouds in rows, in some places and not in others.
      const trades = smooth(3, 12, Math.abs(north - belt)) * (1 - smooth(24, 38, Math.abs(north)));
      const rows = noise(t * 90 + v * 60, v * 170 + bend * 3, 90, 47);
      const some = smooth(0.4, 0.62, wide);
      cloud +=
        trades *
        0.7 *
        smooth(0.5, 0.82, 0.38 * small + 0.36 * rows + 0.42 * heaps - 0.12 + 0.12 * some) *
        (0.35 + 0.65 * some);
      for (const [at, high, wideness, tallness] of DECKS) {
        const dx = between(east - at) / wideness;
        const dy = (north - high) / tallness;
        const deck = Math.exp(-((dx * dx + dy * dy) ** 1.5)) * smooth(0.25, 0.5, wide + 0.12);
        if (deck > 0.02) cloud += deck * (0.4 + 0.25 * small + 0.5 * (heaps - 0.5));
      }
    }
    // Ice cloud drawn out along the jets, thin enough to see through.
    const jet = Math.exp(-(((from - 31 - 14 * (broad - 0.5)) / 7) ** 2));
    cloud += jet * 0.5 * smooth(0.52, 0.8, noise(u * 20, v * 110, 20, 53) * 0.7 + torn * 0.3);
    cloud *= 1 - 0.85 * dry(row, column) * (1 - Math.min(1, front));
    // The thick of it is heaped: towers with dents between them, never a sheet.
    const heaped = smooth(0.35, 1.1, cloud);
    const heap = noise(u * 180 + 7, v * 176 + 31, 180, 29);
    cloud *= 1 + heaped * (0.75 * (heap - 0.5) + 0.7 * (fine - 0.5) + 0.8 * (torn - 0.5));
    const thick = Math.max(0, Math.min(THICKEST, cloud)) * (level > 0.05 ? 1 : 0.7);
    clouds[row * WIDE + column] = (255 / THICKEST) * thick;
  }
  if (apart > 1) fillBetween(clouds, row, apart);
}

/** Lays what is between the places of a rough row, and between it and the one before. */
function fillBetween(clouds: Uint8Array, row: number, apart: number) {
  const from = row * WIDE;
  const blend = (a: number, b: number, share: number) =>
    (clouds[a] as number) * (1 - share) + (clouds[b] as number) * share;
  for (let c = 0; c < WIDE; c += apart)
    for (let k = 1; k < apart; k++)
      clouds[from + c + k] = blend(from + c, from + ((c + apart) % WIDE), k / apart);
  for (let i = from; i < from + WIDE; i++)
    for (let k = 1; k < apart; k++) {
      if (row > 0) clouds[i - k * WIDE] = blend(i, i - apart * WIDE, k / apart);
      if (row + apart === TALL) clouds[i + k * WIDE] = clouds[i] as number;
    }
}
