// Each scene is a whole stage painted as one picture that follows the clock.
import { expect, test } from "vitest";
import { createBlackHole } from "../ui/blackhole-art.ts";
import { createCloudSea } from "../ui/cloudsea-art.ts";
import { createEarthrise } from "../ui/earthrise-art.ts";
import { createFarShore } from "../ui/farshore-art.ts";
import { createHotSpring } from "../ui/hotspring-art.ts";
import { createUnderIce } from "../ui/ice-art.ts";
import { quietScene } from "../ui/quiet-scene.ts";
import { SMALL_PIXEL } from "../ui/small-stage.ts";
import { createSun } from "../ui/sun-art.ts";
import { leastContrast } from "./fixtures/glass.ts";
import { catppuccinLatte, tokyoNight } from "./fixtures/palettes.ts";

const SCENES = [
  ["Far shore", createFarShore],
  ["Cloud sea", createCloudSea],
  ["Under the ice", createUnderIce],
  ["Black hole", createBlackHole],
  ["Earthrise", createEarthrise],
  ["Hot spring", createHotSpring],
  ["Sun", createSun],
] as const;
/** Phones upright and on their side, in CSS pixels. */
const PHONES = [
  [360, 780],
  [780, 360],
] as const;
const TICKS = 8 * 3600;
const hourAt = (tick: number) => (tick / TICKS) % 24;

test.each(
  SCENES.flatMap(([title, make]) =>
    ([tokyoNight, catppuccinLatte] as const).map(
      (palette) => [title, palette.mode, make, palette] as const,
    ),
  ),
)(
  "%s fills a phone all day, and words read over it through Matter's glass (%s)",
  (_, __, make, palette) => {
    for (const [wide, high] of PHONES) {
      const [width, height] = [Math.ceil(wide / SMALL_PIXEL), Math.ceil(high / SMALL_PIXEL)];
      const scene = quietScene(make(palette, width, height, true, hourAt), palette);
      while (scene.prepare?.(0));
      for (let hour = 0; hour < 24; hour += 2) {
        scene.draw(hour * TICKS, true);
        const { data } = scene.pixels;
        expect(data).toHaveLength(width * height * 4);
        expect(data.every((value, at) => at % 4 !== 3 || value === 255)).toBe(true);
        const least = leastContrast(palette, data, width, SMALL_PIXEL);
        expect(least, `${wide} × ${high} at ${hour} h`).toBeGreaterThanOrEqual(4.5);
      }
    }
  },
);
