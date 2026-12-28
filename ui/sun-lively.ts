import { flaresOf } from "./sun-flares.ts";
import { jetsOf } from "./sun-jets.ts";
import { kindleOf } from "./sun-kindle.ts";
import { type Ink, overOf } from "./sun-over.ts";
import type { Place } from "./sun-place.ts";
import { runsOf } from "./sun-runs.ts";
import { sparksOf } from "./sun-sparks.ts";
import { streamsOf } from "./sun-streams.ts";

/** All that moves fast enough to see. Each thing keeps its own time and strength, told by
 * the tick alone, so the clock may jump anywhere. */
export function livelyOf(place: Place, edge: readonly number[]) {
  const { view, ropes } = place;
  const kindle = kindleOf(view, place.face);
  const over = overOf(view.width, view.height);
  const sparks = sparksOf(place, kindle);
  const jets = jetsOf(view, edge);
  const streams = streamsOf(place);
  const runs = runsOf(view, ropes, kindle);
  const flares = flaresOf(view, ropes, kindle);
  /** Paints what moves over `light` into `words`, `sway` turns through the slow breath of
   * the prominences. */
  return (
    tick: number,
    hour: number,
    sway: number,
    light: Float32Array,
    words: Uint32Array,
    ink: Ink,
  ) => {
    over.under = light;
    sparks(over, tick);
    jets(over, tick);
    streams(over, tick, hour, sway);
    runs(over, tick, hour);
    flares(over, tick, hour);
    over.paint(words, ink);
  };
}
