import { noise } from "./noise.ts";
import { isThere, PROMINENCES, type Sheet, sheetOf } from "./sun-cool.ts";
import { BATCHES, batchShines, type Rope, ropesOf } from "./sun-loops.ts";
import { type Job, type Making, workOf } from "./sun-making.ts";
import { faceOf, type Patterns, patternsOf } from "./sun-patterns.ts";
import { between, HOURS, plateOf } from "./sun-plates.ts";
import { gather } from "./sun-stroke.ts";
import { type View, viewOf } from "./sun-view.ts";

/** How much brighter and dimmer the Sun's face gets as it seethes, and its corona. */
const SEETHES = { face: 1.25, corona: 0.4 } as const;

/** All there is at one size of stage, whatever the theme and the hour. It is
 * made by `work`, what an hour needs first. */
export interface Place {
  view: View;
  /** Which pixels are on the Sun's face, and not beyond its edge. */
  face: Uint8Array;
  /** One for each of `HOURS`. */
  plates: Float32Array[];
  ropes: Rope[];
  sheets: Sheet[];
  /** The two patterns its light seethes between, two numbers a pixel. */
  seethe: Float32Array;
  work: ReturnType<typeof workOf>;
}

function* fillSeethe({ width, height, cx, cy, radius }: View, seethe: Float32Array): Making<void> {
  for (let y = 0; y < height; y++) {
    yield;
    for (let x = 0; x < width; x++) {
      const [u, v] = [(x + 0.5 - cx) / radius, (cy - y - 0.5) / radius];
      const far = Math.hypot(u, v);
      const face = far < 1;
      const wide = face ? Math.asin(far) / Math.max(far, 0.01) : 1;
      // Cells on its face; in the corona, waves along the rays.
      const a = face ? u * wide * 52 + 90 : Math.atan2(u, v) * 40 + 130;
      const b = face ? v * wide * 52 + 90 : far * 12;
      const by = face ? SEETHES.face : SEETHES.corona;
      const at = (y * width + x) * 2;
      for (let k = 0; k < 2; k++)
        seethe[at + k] =
          by * (0.6 * noise(a, b, 256, 71 + k) + 0.4 * noise(a * 2.3, b * 2.3, 256, 73 + k) - 0.5);
    }
  }
}

function makePlace(width: number, height: number, small: boolean): Place {
  const view = viewOf(width, height, small);
  const face = faceOf(view);
  const plates: Float32Array[] = [];
  const ropes: Rope[] = [];
  const sheets: Sheet[] = [];
  const seethe = new Float32Array(width * height * 2);
  const canvas = gather(view);
  const ages: Patterns[] = [];
  const always = () => true;
  const jobs: Job[] = [
    ...[0, 1].map((age) => ({
      needed: always,
      making: (function* () {
        ages[age] = yield* patternsOf(view, age);
      })(),
    })),
    { needed: always, making: fillSeethe(view, seethe) },
    ...HOURS.map((_, n) => ({
      needed: (hour: number) => between(hour).slice(0, 2).includes(n),
      making: (function* () {
        plates[n] = yield* plateOf(view, face, ages as [Patterns, Patterns], n);
      })(),
    })),
    ...BATCHES.map((batch) => ({
      needed: (hour: number) => batchShines(batch, hour),
      making: ropesOf(view, canvas, ropes, batch),
    })),
    ...PROMINENCES.map((prominence) => ({
      needed: (hour: number) => isThere(prominence, hour),
      making: (function* (): Making<void> {
        sheets.push(yield* sheetOf(view, prominence));
      })(),
    })),
  ];
  return { view, face, plates, ropes, sheets, seethe, work: workOf(jobs) };
}

/** The place last made, for as long as a scene holds it: a new theme finds it there, and
 * once another background hangs, nothing holds its megabytes. */
let last: { key: string; place: WeakRef<Place> } | undefined;

export function placeOf(width: number, height: number, small: boolean): Place {
  const key = JSON.stringify([width, height, small]);
  const kept = last?.key === key ? last.place.deref() : undefined;
  if (kept) return kept;
  const place = makePlace(width, height, small);
  last = { key, place: new WeakRef(place) };
  return place;
}
