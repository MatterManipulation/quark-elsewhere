import { layered, noise, once, smooth } from "./noise.ts";

type Vector = readonly [number, number, number];

const RADIANS = Math.PI / 180;

/** How the planet stands: x runs right, y up and z toward the viewer, in the
 * planet's radii. It is seen from 15° above its rings, leaning to the left. */
export const VIEW = (() => {
  const [above, lean] = [15 * RADIANS, 21 * RADIANS];
  return {
    axis: [-Math.sin(lean) * Math.cos(above), Math.cos(lean) * Math.cos(above), Math.sin(above)],
    /** Its height over its width: Saturn's, which spins that fast. */
    flat: 0.902,
    /** The radius in art pixels the moons are sized for. */
    drawnAt: 84,
  } as const satisfies { axis: Vector; [key: string]: unknown };
})();

/** Ticks a turn takes, at 8 a second. */
export const TURN = { planet: 2400, haze: 3100, ring: 1500 } as const;

/** The planet's and the rings' maps: `columns` round, a power of two. */
export const MAP = { columns: 1024, rows: 360 } as const;

/** The hue at each latitude, on the picture's one ramp: violet 0, blue 0.1,
 * cyan 0.3, cream 0.5, gold 0.7, orange 0.8, red 0.9. */
const BANDS: readonly (readonly [latitude: number, tone: number])[] = [
  [90, 0.02],
  [83, 0.04],
  [80, 0.2],
  [77, 0.24],
  [74, 0.08],
  [67, 0.14],
  [62, 0.3],
  [58, 0.2],
  [53, 0.36],
  [48, 0.5],
  [44, 0.58],
  [40, 0.74],
  [36, 0.88],
  [31, 0.96],
  [27, 0.8],
  [24, 0.6],
  [19, 0.5],
  [15, 0.68],
  [12, 0.82],
  [9, 0.7],
  [5, 0.54],
  [0, 0.48],
  [-5, 0.56],
  [-9, 0.8],
  [-15, 0.94],
  [-21, 0.78],
  [-26, 0.52],
  [-33, 0.62],
  [-39, 0.44],
  [-46, 0.3],
  [-54, 0.38],
  [-62, 0.18],
  [-72, 0.1],
  [-90, 0.02],
];
function bandTone(latitude: number): number {
  let index = 1;
  while (index < BANDS.length - 1 && latitude < (BANDS[index] as readonly [number, number])[0])
    index++;
  const [above, from] = BANDS[index - 1] as readonly [number, number];
  const [below, to] = BANDS[index] as readonly [number, number];
  return from + (to - from) * smooth(0, 1, (above - latitude) / (above - below));
}

/** Storms, in degrees: the great red oval where the cream zone meets the red
 * belt, its lesser kin, and a string of pearls. `spin` is how hard each turns
 * the clouds round it, `heart` its own hue. */
const STORMS: readonly {
  longitude: number;
  latitude: number;
  across: number;
  high: number;
  spin: number;
  heart: number;
}[] = [
  { longitude: 70, latitude: 23, across: 12.5, high: 6.6, spin: 1, heart: 0.93 },
  { longitude: 205, latitude: 38, across: 8, high: 4.4, spin: -0.8, heart: 0.46 },
  { longitude: 318, latitude: 56, across: 8.5, high: 4.6, spin: 0.9, heart: 0.06 },
  { longitude: 262, latitude: 17, across: 5.5, high: 3.2, spin: 0.8, heart: 0.96 },
  { longitude: 150, latitude: -30, across: 10, high: 5, spin: 0.9, heart: 0.9 },
  ...Array.from({ length: 9 }, (_, pearl) => ({
    longitude: 118 + pearl * 14 + (pearl % 3) * 3,
    latitude: 47 + (pearl % 2) * 1.4,
    across: 3 + (pearl % 3) * 0.8,
    high: 2 + (pearl % 3) * 0.4,
    spin: 0.6,
    heart: 0.49,
  })),
];

/** How churned each latitude is, 0–1: wild belts between calm zones. */
const churned = (latitude: number) => {
  const belt = (at: number, wide: number) => Math.exp(-(((latitude - at) / wide) ** 2));
  return Math.min(
    1,
    0.1 +
      belt(33, 7) +
      0.75 * belt(11, 4) +
      0.7 * belt(56, 7) +
      0.9 * belt(-14, 7) +
      belt(-45, 9) * 0.5,
  );
};

interface Clouds {
  /** Each cell's hue, its own light, how it leans to the sun, and the haze above it, 0–255. */
  tone: Uint8Array;
  light: Uint8Array;
  relief: Uint8Array;
  wisps: Uint8Array;
}

/** How long the winds have blown when the clouds are drawn, and how far each step carries. */
const WINDS = 24;
const GUST = 1.5;

/** The planet's clouds, drawn once for every theme and size. The bands are
 * laid out flat, then every cell is followed back along the winds to where its
 * cloud came from: jets shear them, eddies fold them and storms wind them up,
 * which is how the real ones get their shapes. */
export const cloudMap = once((): Clouds => {
  const { columns, rows } = MAP;
  const size = columns * rows;
  const byte = (value: number) => Math.max(0, Math.min(255, Math.round(value * 255)));
  const latitudeOf = (row: number) => 90 - ((row + 0.5) / rows) * 180;
  const [wide, tall] = [360 / columns, 180 / rows];

  // The winds run along this field's contours, so they never pile clouds up.
  const field = new Float32Array(size);
  for (let row = 0; row < rows; row++) {
    const latitude = latitudeOf(row);
    const churn = churned(latitude);
    for (let column = 0; column < columns; column++) {
      const x = column / columns;
      field[row * columns + column] =
        churn *
        (6.4 * (layered(x * 15, latitude / 10, 15, 2, 1) - 0.5) +
          1.5 * (noise(x * 38, latitude / 4.4, 38, 5) - 0.5));
    }
  }
  const storms = STORMS.map((storm) => ({
    ...storm,
    row: ((90 - storm.latitude) / 180) * rows,
    column: (storm.longitude / 360) * columns,
  }));
  /** Every cell within `reach` of a storm: its place, and how far out and which way it lies. */
  const around = (
    storm: (typeof storms)[number],
    reach: number,
    each: (cell: number, out: number, dx: number, dy: number) => void,
  ) => {
    const [w, h] = [(storm.across / wide) * reach, (storm.high / tall) * reach];
    for (
      let row = Math.max(0, Math.floor(storm.row - h));
      row < Math.min(rows, storm.row + h);
      row++
    )
      for (let c = Math.floor(storm.column - w); c < storm.column + w; c++) {
        const dx = ((c - storm.column) / w) * reach;
        const dy = ((storm.row - row) / h) * reach;
        const out = Math.hypot(dx, dy);
        if (out < reach) each(row * columns + ((c + columns) % columns), out, dx, dy);
      }
  };
  for (const storm of storms)
    around(storm, 2, (cell, out) => {
      // Its own turning takes over from the eddies inside it.
      const own = 1 - smooth(0.7, 1.7, out);
      field[cell] =
        (field[cell] as number) * (1 - own) +
        storm.spin * storm.high * 0.42 * Math.exp(-out * out * 1.1);
    });
  const east = new Float32Array(size);
  const north = new Float32Array(size);
  for (let row = 0; row < rows; row++) {
    const latitude = latitudeOf(row);
    // Jets blow east and west by turns, and the six-sided one rings the pole.
    const jet = 0.5 * Math.sin(latitude * 0.5) * (1 - smooth(60, 72, latitude));
    const up = Math.max(0, row - 1) * columns;
    const down = Math.min(rows - 1, row + 1) * columns;
    for (let column = 0; column < columns; column++) {
      const cell = row * columns + column;
      const left = row * columns + ((column + columns - 1) & (columns - 1));
      const right = row * columns + ((column + 1) & (columns - 1));
      east[cell] =
        (((field[up + column] as number) - (field[down + column] as number)) / (2 * tall) + jet) /
        wide;
      north[cell] = ((field[right] as number) - (field[left] as number)) / (2 * wide) / tall;
    }
  }

  const tone = new Uint8Array(size);
  const height = new Float32Array(size);
  const light = new Uint8Array(size);
  const relief = new Uint8Array(size);
  const wisps = new Uint8Array(size);
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const cell = row * columns + column;
      let [x, y] = [column, row];
      for (let step = 0; step < WINDS; step++) {
        const at =
          Math.max(0, Math.min(rows - 1, Math.round(y))) * columns +
          (Math.round(x) & (columns - 1));
        x -= GUST * (east[at] as number);
        y -= GUST * (north[at] as number);
      }
      let latitude = latitudeOf(y);
      const around360 = x / columns;
      const polar = smooth(66, 76, latitude);
      latitude += polar * 1.6 * Math.cos(around360 * 12 * Math.PI);
      const churn = churned(latitude);
      // What the winds then drew out: broad patches, and threads between them.
      const patch = layered(around360 * 16, latitude / 3.2, 16, 2, 11) - 0.5;
      const thread = 1 - Math.abs(2 * layered(around360 * 20, latitude / 2.1, 20, 2, 15) - 1);
      const jets = layered(0.5, latitude / 1.3, 256, 2, 31) - 0.5;
      // Blue-grey plumes trail off the equator's northern edge.
      const plume =
        Math.exp(-(((latitude - 5.5) / 2.6) ** 2)) *
        smooth(0.5, 0.68, noise(around360 * 14, 0.5, 14, 37));
      tone[cell] = byte(
        bandTone(latitude) + jets * 0.14 + patch * (0.12 + 0.34 * churn) - plume * 0.24,
      );
      height[cell] =
        0.5 +
        jets * 0.5 +
        patch * (0.35 + 0.6 * churn) +
        (thread ** 4 - 0.2) * (0.12 + 0.5 * churn);
      wisps[cell] = byte(layered(column / 64, latitudeOf(row) / 2.6, 16, 3, 21));
    }
  for (const storm of storms)
    around(storm, 1.3, (cell, out, dx, dy) => {
      // Threads wound tight into it, uneven the way the clouds that made them are.
      const angle = (Math.atan2(dy, dx) / Math.PI + 1) / 2;
      const spiral = layered(angle * 6 + out * 5 * Math.sign(storm.spin) + 6, out * 3.4, 6, 3, 61);
      // Its edge wavers as the belt drags past it.
      const edge = out + (noise(angle * 9, 0.5, 9, 67) - 0.5) * 0.2 * (storm.across > 5 ? 1 : 0);
      const inside = 1 - smooth(0.74, 0.98, edge);
      const collar = Math.exp(-(((edge - 1.05) / 0.12) ** 2));
      const own = (tone[cell] as number) / 255;
      // A deep-hued heart with threads wound into it, in a pale collar.
      const big = storm.across > 5 ? 1 : 0;
      const heart =
        storm.heart +
        (spiral - 0.5) * 0.3 * big +
        0.05 * big * (1 - smooth(0, 0.3, out)) -
        0.1 * out * big;
      tone[cell] = byte(own + (heart - own) * inside + (0.52 - own) * collar * 0.62 * (1 - inside));
      height[cell] =
        (height[cell] as number) * (1 - 0.8 * inside) +
        inside * (0.02 + 0.2 * out * big + 0.62 * spiral * big + (1 - big) * 0.8) +
        collar * 0.28;
    });
  // Highlights and steep slopes ease off toward their limits, so none goes flat or black.
  const eased = (value: number) => 0.5 + 0.5 * Math.tanh(value);
  for (let cell = 0; cell < size; cell++) {
    tone[cell] = Math.min(tone[cell] as number, 242);
    light[cell] = byte(eased(((height[cell] as number) - 0.5) * 1.5));
    // Cloud tops rise toward the sun, which stands west of every one we see
    // lit. The slope is taken over three rows, or a thread's edge comes out dotted.
    const row = cell - (cell % columns);
    let slope = 0;
    for (const beside of [Math.max(0, row - columns), row, Math.min(size - columns, row + columns)])
      slope +=
        (height[beside + ((cell + 2) & (columns - 1))] as number) -
        (height[beside + ((cell - 2) & (columns - 1))] as number);
    relief[cell] = byte(0.5 + 0.2 * Math.tanh(slope * 1.5));
  }
  return { tone, light, relief, wisps };
});

/** The rings' edges in planet radii, Saturn's own: C, B, the Cassini Division,
 * A with the Encke gap in it, and the thin F ring. */
export const RINGS = {
  c: 1.239,
  b: 1.527,
  division: 1.951,
  a: 2.027,
  encke: 2.214,
  keeler: 2.265,
  edge: 2.27,
  f: 2.326,
  /** The E ring, a wide mist of the ice moon's geysers, thickest along its orbit. */
  e: 2.85,
} as const;
/** Narrow gaps in the rings: where, and how wide. */
const GAPS = [
  [1.291, 0.004],
  [1.452, 0.006],
  [1.496, 0.003],
  [RINGS.division + 0.003, 0.006],
  [RINGS.encke, 0.007],
  [RINGS.keeler, 0.002],
] as const;
/** How thick the E ring's mist is at a radius, 0–1. */
export const mistAt = (r: number) =>
  smooth(2.36, 2.6, r) * Math.exp(-(((r - RINGS.e) / (r < RINGS.e ? 0.3 : 0.62)) ** 2));
const INNER = 1.1;
const OUTER = 2.345;
const SAMPLES = 2048;
/** How many rows of streaks run round the rings, each at its own pace. */
const TRACKS = 160;

/** The rings from the inside out: how much of what is behind them each
 * radius hides, how it is lit from `sun`, its hue, and the sun it lets through. */
export const ringProfile = (sun: Vector) => {
  const opacity = new Float32Array(SAMPLES);
  const light = new Float32Array(SAMPLES);
  const tone = new Float32Array(SAMPLES);
  const through = new Float32Array(SAMPLES);
  const seen = VIEW.axis[2];
  const lit = VIEW.axis.reduce((sum, part, index) => sum + part * (sun[index] as number), 0);
  const { c, b, division, a, encke, edge, f } = RINGS;
  for (let index = 0; index < SAMPLES; index++) {
    const r = INNER + ((index + 0.5) / SAMPLES) * (OUTER - INNER);
    const broad = layered(0.5, r * 17, 256, 2, 51);
    const ringlets = layered(0.5, r * 62, 256, 3, 61);
    // How deep the ice lies: its optical depth, by region.
    let depth = 0;
    if (r < c) depth = 0.025 * smooth(INNER, c, r);
    else if (r < b) depth = 0.06 + 0.1 * smooth(c, b, r) + 0.24 * smooth(0.6, 0.72, ringlets);
    else if (r < division) depth = 0.5 + 2.6 * smooth(0.25, 0.75, broad * 0.5 + ringlets * 0.5);
    else if (r < a) depth = 0.05 + 0.2 * smooth(0.55, 0.7, ringlets);
    else if (r < edge) {
      // Waves the moons raise in it, each train tightening as it runs outward.
      const wave = (from: number, long: number) =>
        r < from ? 0 : Math.sin(((r - from) / long) ** 1.6 * 40) * Math.exp(-(r - from) / long);
      depth = 0.5 + 0.4 * ringlets + 0.3 * wave(2.08, 0.06) + 0.3 * wave(2.16, 0.045);
    }
    if (GAPS.some(([at, half]) => Math.abs(r - at) < half)) depth = 0.01;
    if (Math.abs(r - f) < 0.007) depth = 0.13;
    opacity[index] = 1 - Math.exp(-depth / seen);
    through[index] = Math.exp(-depth / lit);
    // Sunlight scattered once in the ice, as much as the depth catches.
    const caught = 1 - Math.exp(-depth * (1 / seen + 1 / lit));
    light[index] =
      (0.3 + 0.7 * caught) *
      (0.42 + 0.95 * (0.35 * broad + 0.65 * ringlets)) *
      (r > encke ? 1.12 : 1);
    // From embers inside, through gold and cream, to ice blue outside.
    tone[index] =
      0.95 -
      0.16 * smooth(c, b, r) -
      0.29 * smooth(b, b + 0.24, r) -
      0.18 * smooth(division - 0.04, a + 0.06, r) -
      0.1 * smooth(a, edge, r) +
      (ringlets - 0.5) * 0.2 +
      (broad - 0.5) * 0.14;
  }
  return {
    opacity,
    light,
    tone,
    through,
    outer: OUTER,
    /** The sample at radius `r`, −1 where there is no ring. */
    at: (r: number) =>
      r <= INNER || r >= OUTER ? -1 : Math.floor(((r - INNER) / (OUTER - INNER)) * SAMPLES),
    /** The track of streaks at radius `r`. */
    streak: (r: number) =>
      Math.min(TRACKS - 1, Math.floor(((r - INNER) / (OUTER - INNER)) * TRACKS)),
  };
};

/** Clumps drawn out along each ringlet, and the ticks each takes to come
 * round: Kepler's, so the inner ones overtake the outer. */
export const streakMap = once(() => {
  const { columns } = MAP;
  const light = new Uint8Array(TRACKS * columns);
  const periods: number[] = [];
  for (let track = 0; track < TRACKS; track++) {
    const r = INNER + ((track + 0.5) / TRACKS) * (OUTER - INNER);
    periods.push(TURN.ring * r ** 1.5);
    for (let column = 0; column < columns; column++) {
      const long = layered(column / 32, track * 3 + 0.5, 32, 3, 71);
      const knot = smooth(0.7, 0.9, layered(column / 8, track * 5 + 0.5, 128, 2, 81));
      light[track * columns + column] = Math.min(255, Math.round((long * 0.8 + knot * 0.5) * 255));
    }
  }
  return { light, periods };
});

/** The B ring's spokes: smudges of fine dust that turn with the planet's
 * magnetic field, bunched on one side of it. */
export const SPOKES = Float32Array.from({ length: MAP.columns }, (_, column) => {
  const bunch = smooth(0.42, 0.7, layered(column / 128, 0.5, 8, 2, 91));
  return bunch * smooth(0.46, 0.72, layered(column / 14, 3.5, 256, 2, 95));
});

/** The moons, inside out, each its own world. `out` is its orbit in planet
 * radii, `rise` its tilt to the rings, `at` where it starts round it, `radius`
 * its size in art pixels at `VIEW.drawnAt`, and `tone` its hue; the rest is
 * what sets it apart. */
export const MOONS: readonly {
  out: number;
  rise: number;
  at: number;
  radius: number;
  tone: number;
  bright: number;
  seed: number;
  /** How far its ground's hue wanders, in patches. */
  mottled?: number;
  craters?: number;
  /** The hue of its other face. */
  far?: number;
  /** Wrapped in smog, under a haze of its own. */
  smog?: boolean;
  /** Cracked ice, with geysers at its south. */
  geysers?: boolean;
  /** Lakes of lava, which glow in its night. */
  lava?: number;
}[] = [
  // The shepherd that keeps the Encke gap open.
  { out: RINGS.encke, rise: 0, at: 200, radius: 0.6, tone: 0.5, bright: 1, seed: 1 },
  // Small and battered: one crater is a third as wide as it is.
  { out: 2.55, rise: 1.5, at: 325, radius: 3.8, tone: 0.45, bright: 0.8, craters: 7, seed: 12 },
  // White ice, whose geysers feed the mist it moves through.
  { out: RINGS.e, rise: 0, at: 226, radius: 5, tone: 0.4, bright: 0.98, geysers: true, seed: 23 },
  // The great one, under orange smog.
  { out: 3.3, rise: 0.5, at: 286, radius: 12, tone: 0.74, bright: 0.86, smog: true, seed: 34 },
  // Sulphur plains and lava.
  {
    out: 3.85,
    rise: 3,
    at: 146,
    radius: 6.4,
    tone: 0.78,
    bright: 0.84,
    mottled: 0.42,
    lava: 7,
    seed: 45,
  },
  // One face dark, one bright, on an orbit well out of the rings' plane.
  {
    out: 4.4,
    rise: 9,
    at: 176,
    radius: 7.2,
    tone: 0.5,
    bright: 0.82,
    far: 0.06,
    craters: 11,
    mottled: 0.08,
    seed: 56,
  },
];

/** The ticks a moon takes to go round: Kepler's pace again, slower the farther out. */
export const monthOf = (out: number) => TURN.ring * out ** 1.5;

/** How far round a moon is at a tick, in radians. */
export const roundAt = ({ out, at }: Pick<(typeof MOONS)[number], "out" | "at">, tick: number) =>
  at * RADIANS + (tick / monthOf(out)) * Math.PI * 2;

/** Where a moon is at a tick, in planet radii, on an orbit whose plane runs
 * along `east` and `north`. */
export function moonAt(
  moon: Pick<(typeof MOONS)[number], "out" | "rise" | "at">,
  tick: number,
  east: Vector,
  north: Vector,
): Vector {
  const { out, rise } = moon;
  const angle = roundAt(moon, tick);
  const [along, across] = [Math.cos(angle) * out, Math.sin(angle) * out * Math.cos(rise * RADIANS)];
  const up = Math.sin(angle) * out * Math.sin(rise * RADIANS);
  return [0, 1, 2].map(
    (i) =>
      along * (east[i] as number) + across * (north[i] as number) + up * (VIEW.axis[i] as number),
  ) as unknown as Vector;
}
