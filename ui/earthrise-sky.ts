/** Where everything stands in the Moon's sky, from the northwest shore of Sinus Roris, the Bay
 * of Dew: 54° north and 57° west, where the Earth hangs 19° over the southeast for ever. */

export type Vector = readonly [number, number, number];
/** Three directions square to each other. */
export type Frame = readonly [Vector, Vector, Vector];

const TURN = Math.PI * 2;
const RADIANS = Math.PI / 180;
export const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/** `a` by `x` and `b` by `y`, added. */
export const sum = (a: Vector, x: number, b: Vector, y: number): Vector => [
  a[0] * x + b[0] * y,
  a[1] * x + b[1] * y,
  a[2] * x + b[2] * y,
];
export const unit = (a: Vector): Vector => {
  const size = Math.hypot(...a);
  return [a[0] / size, a[1] / size, a[2] / size];
};

/** The hour the Earth stands squarely before the Sun, which hides all of it from eight
 * minutes to five until almost half past. */
export const ECLIPSE = 17.17;
/** How far the Sun has gone from behind the Earth by an hour, in degrees, counted from one
 * eclipse to the next. The hours run unevenly, so that people see the best of a lunar day: the
 * Earth is bright over sunlit ground until noon, the whole night passes in the early
 * afternoon, and the Sun comes up again half an hour before it goes behind the Earth. */
const PASSAGE = [
  [ECLIPSE, 0],
  [17.7, 17],
  [18.7, 45],
  [20, 70],
  [22, 92],
  [25, 104],
  [32, 117],
  [34, 126],
  [35.5, 135],
  [36.4, 141],
  [37, 147],
  [37.6, 180],
  [38.3, 225],
  [38.88, 262],
  [39.4, 296],
  [39.86, 318],
  [40.32, 332],
  [ECLIPSE + 24, 360],
] as const;
const LATITUDE = 54 * RADIANS;
const WEST = 56.6 * RADIANS;
/** How far left of the Earth the eye looks. */
const ASIDE = 8.4 * RADIANS;
/** How far the Earth's axis leans. */
const LEAN = 23.44 * RADIANS;
/** The Sun and the Earth are drawn larger than life, by as much: they keep these sizes. */
export const SUN_SIZE = 1 / 3.67;
/** How often the Earth turns in one of the Moon's days, seen from the Moon: whole turns go with
 * the hour, so midnight joins, and what is left over with the date. */
const TURNS = 28;
const LEFT_OVER = 0.53;
/** The Sun's place among the stars late in January. */
const JANUARY = 300 * RADIANS;

// The sky's own axes in the eye's terms (right, up, toward the eye): the pole it turns about, the
// highest point of its equator, and the east.
const south = Math.atan2(Math.sin(WEST), Math.cos(WEST) * Math.sin(LATITUDE)) + ASIDE;
const SOUTH: Vector = [Math.sin(south), 0, -Math.cos(south)];
const EAST: Vector = [-Math.cos(south), 0, -Math.sin(south)];
const UP: Vector = [0, 1, 0];
const POLE = sum(UP, Math.sin(LATITUDE), SOUTH, -Math.cos(LATITUDE));
const HIGH = sum(UP, Math.cos(LATITUDE), SOUTH, Math.sin(LATITUDE));

/** A place on the sky's equator, `angle` past its highest point, and `north` of it. */
const placeAt = (angle: number, north = 0): Vector => {
  const level = sum(HIGH, Math.cos(angle), EAST, -Math.sin(angle));
  return sum(level, Math.cos(north), POLE, Math.sin(north));
};

/** Toward the Earth, which never moves. */
export const EARTH = placeAt(-WEST);
/** The Earth's disc as the eye sees it: right, up, and toward the eye. */
export const DISC: Frame = (() => {
  const near: Vector = [-EARTH[0], -EARTH[1], -EARTH[2]];
  const right = unit(cross(UP, near));
  return [right, cross(near, right), near];
})();

/** How fast the Sun goes over each stretch of its passage, and through each of its hours: never
 * faster than the stretches on either side allow, so it neither stops nor turns back. */
const PACES = PASSAGE.slice(1).map(([hour, angle], k) => {
  const [before, from] = PASSAGE[k] as (typeof PASSAGE)[number];
  return (angle - from) / (hour - before);
});
const SPEEDS = PASSAGE.map((_, k) => {
  const before = PACES[k === 0 ? PACES.length - 1 : k - 1] as number;
  const after = PACES[k === PACES.length ? 0 : k] as number;
  return (2 * before * after) / (before + after);
});
/** How far the Sun is past the highest point of the equator at `hour`. */
function sunAngle(hour: number): number {
  const at = ((((hour - ECLIPSE) % 24) + 24) % 24) + ECLIPSE;
  const k = Math.max(
    1,
    PASSAGE.findIndex(([until]) => at <= until),
  );
  const [[from, low], [to, high]] = [PASSAGE[k - 1], PASSAGE[k]] as [
    (typeof PASSAGE)[number],
    (typeof PASSAGE)[number],
  ];
  const wide = to - from;
  const t = (at - from) / wide;
  const s = 1 - t;
  const angle =
    low * s * s * (1 + 2 * t) +
    high * t * t * (3 - 2 * t) +
    wide * t * s * (s * (SPEEDS[k - 1] as number) - t * (SPEEDS[k] as number));
  return angle * RADIANS - WEST;
}
/** Toward the Sun. */
export const sunAt = (hour: number) => placeAt(sunAngle(hour));

/** Days since the year 2000 began, at noon. */
export const daysAt = (tick: number) => (tick * 0.125) / 86_400 - 10_957.5;
/** The Sun's place among the stars, in radians, as the Earth has it on the day. */
export const season = (tick: number) => ((280.46 + 0.985_647 * daysAt(tick)) % 360) * RADIANS;

/** A place among the stars, with the Sun at `sun` among them. */
const amongStars = (hour: number, sun: number, longitude: number, latitude: number) =>
  placeAt(sunAngle(hour) - longitude + sun, latitude);
/** Toward a star. The sky is always late January's, when the heart of the Milky Way rises well
 * before the Sun. */
export const starAt = (hour: number, longitude: number, latitude: number) =>
  amongStars(hour, JANUARY, longitude, latitude);

/** How many times the Earth has turned. */
export const turnsAt = (hour: number, tick: number) =>
  (TURNS * hour) / 24 + ((daysAt(tick) * LEFT_OVER) % 1);
/** The Earth's own axes, `turns` into its turning: through Greenwich, 90° east of it, and the
 * north pole, which nods over the day as the Moon goes round its leaning axis. */
export function globeAt(hour: number, tick: number, turns: number): Frame {
  const sun = season(tick);
  const spring = amongStars(hour, sun, 0, 0);
  const north = sum(POLE, Math.cos(LEAN), amongStars(hour, sun, Math.PI / 2, 0), Math.sin(LEAN));
  const along = cross(north, spring);
  const near = DISC[2];
  const facing = Math.atan2(dot(near, along), dot(near, spring));
  const angle = facing + (turns % 1) * TURN;
  const greenwich = sum(spring, Math.cos(angle), along, Math.sin(angle));
  return [greenwich, cross(north, greenwich), north];
}
