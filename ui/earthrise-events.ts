import { pixelArt } from "@matter/ui";
import type { createGround, Laid } from "./earthrise-ground.ts";
import type { Inks } from "./earthrise-inks.ts";
import type { Layer } from "./earthrise-life.ts";
import type { Light } from "./earthrise-light.ts";
import type { Stage } from "./earthrise-stage.ts";
import { smooth } from "./noise.ts";

const { hash } = pixelArt;
const TICK = 0.125;

/** A stone strikes the ground once in so many ticks, and what it throws up is down again within
 * so many. */
const STRIKES = 2_100;
const FALLS = 120;
/** How hard the Moon pulls, in metres a second for every second. */
const PULL = 1.62;
/** The strike's place: so far off that the fan is small, near enough to be seen. */
const NEAREST = 420;
const FARTHEST = 2_400;
const DUST = 110;

/** A satellite comes round the Earth once in so many ticks, and is before the eye for so many. */
const PASSES = 2_700;
const PASS = 480;

/** Which one of many it is at a tick, when it began, and how long ago. */
function eventAt(tick: number, every: number, lasts: number, seed: number) {
  const turn = Math.floor(tick / every);
  const from = hash(turn, seed) * (every - lasts);
  return { turn, since: tick - turn * every - from };
}

/** What happens here now and then, minutes apart. */
export function createEvents(
  { width, height, focal, horizon, earth }: Stage,
  inks: Inks,
  laid: Laid,
  ground: ReturnType<typeof createGround>,
) {
  const { pixels, normals, zs } = laid;
  const { lights } = inks;
  const strongest = (color: pixelArt.Rgb) =>
    inks.ink(color[0] * 4, color[1] * 4, color[2] * 4, 0.5);
  const [pale, cool, hot] = [lights.white, lights.air, lights.gold].map(strongest) as [
    number,
    number,
    number,
  ];
  const depths = new Float32Array(width * height).fill(Number.POSITIVE_INFINITY);
  const targets: number[] = [];
  for (let i = 0; i < pixels.length; i++) {
    const pixel = pixels[i] as number;
    const z = zs[i] as number;
    depths[pixel] = z;
    const x = (pixel % width) / width;
    if (z > NEAREST && z < FARTHEST && x > 0.06 && x < 0.94 && (normals[i * 3 + 1] as number) > 0.8)
      targets.push(i);
  }

  /** A stone no larger than a fist strikes: in the dark it is a spark that dies away, and at
   * any hour the dust it throws up rises and falls in clean arcs, for no air holds it. */
  const strike = (layer: Layer, light: Light, tick: number) => {
    const { turn, since } = eventAt(tick, STRIKES, FALLS, 5);
    if (since < 0 || since >= FALLS || targets.length === 0) return;
    const target = targets[Math.floor(hash(turn, 6) * targets.length)] as number;
    const pixel = pixels[target] as number;
    const z = zs[target] as number;
    const [cx, cy] = [(pixel % width) + 0.5, Math.floor(pixel / width) + 0.5];
    const scale = focal / z;
    const day = ground.sunOn(target);
    const free = (x: number, y: number) =>
      x >= 0 && x < width && y >= 0 && y < height && (depths[y * width + x] as number) > z * 0.96;

    const spark =
      1.5 * smooth(0, 3, since) * Math.exp(-since / 6) * (1 - 0.75 * smooth(0.1, 0.5, day));
    if (spark > 0.03)
      for (let y = -4; y <= 3; y++)
        for (let x = -9; x <= 9; x++) {
          const [px, py] = [Math.floor(cx) + x, Math.floor(cy) + y];
          const from = Math.hypot(x, y * 2.4);
          const share = spark * (from < 0.5 ? 1.6 : 0.7 * Math.exp(-from / 2.6));
          if (free(px, py)) layer.lay(py * width + px, hot, share);
        }

    const shows = 0.85 * Math.max(smooth(0, 0.35, day), 0.55 * light.earthlight);
    const seconds = since * TICK;
    // It came in at a slant, and most of the dust goes on the way it was going.
    const onward = hash(turn, 7) * Math.PI * 2;
    for (let n = 0; n < DUST; n++) {
      const seed = turn * 128 + n;
      const speed = 0.8 + 10.5 * hash(seed, 11) ** 1.25;
      const steep = 0.75 + 0.7 * hash(seed, 12);
      const round = onward + 1.6 * (hash(seed, 13) + hash(seed, 15) - 1);
      const rises = speed * Math.sin(steep);
      const high = rises * seconds - (PULL / 2) * seconds ** 2;
      if (high < 0) continue;
      const out = speed * Math.cos(steep) * seconds;
      const away = out * Math.sin(round);
      const x = Math.floor(cx + out * Math.cos(round) * scale);
      const y = Math.floor(cy - high * scale - ((cy - horizon) * away) / (z + away));
      if (!free(x, y)) continue;
      const life = seconds / ((2 * rises) / PULL);
      const share = shows * (0.2 + 0.6 * hash(seed, 14)) * smooth(0, 7, since) * (1 - life ** 3);
      layer.lay(y * width + x, day > 0.1 ? pale : cool, share);
    }
  };

  /** A satellite goes round, a point of light that flares when a flat side of it turns the Sun
   * our way. It is lost against the day side, and dark in the Earth's shadow. */
  const pass = (layer: Layer, { onEarth, copper }: Light, tick: number) => {
    const { turn, since } = eventAt(tick, PASSES, PASS, 21);
    if (since < 0 || since >= PASS) return;
    const { toward } = onEarth;
    const lean = (hash(turn, 22) - 0.5) * 2.2;
    const far = 1.1 + 0.28 * hash(turn, 23);
    const angle = hash(turn, 24) * Math.PI * 2 + (since / PASS) * 1.5;
    const tilt = 0.25 + 0.5 * hash(turn, 25);
    const [a, b] = [far * Math.cos(angle), far * Math.sin(angle)];
    const [x, y, near] = [
      a * Math.cos(lean) - b * tilt * Math.sin(lean),
      a * Math.sin(lean) + b * tilt * Math.cos(lean),
      b * Math.sqrt(1 - tilt * tilt),
    ];
    const out = Math.hypot(x, y);
    if (near < 0 && out < 1.02) return;
    const sunward = x * toward[0] + y * toward[1] + near * toward[2];
    const shaded = sunward < 0 && Math.sqrt(far * far - sunward * sunward) < 1;
    if (shaded || copper > 0.4) return;
    // Over the day side it would be a mote on bright cloud.
    const onDisc = Math.sqrt(Math.max(0, 1 - out * out));
    const lit = x * toward[0] + y * toward[1] + onDisc * toward[2];
    const clear = out > 1 ? 1 : 1 - smooth(-0.15, 0.05, lit);
    let share = 0.4;
    for (const n of [0, 1]) {
      const at = PASS * (0.2 + 0.32 * n + 0.24 * hash(turn, 26 + n));
      share += (0.7 - 0.25 * n) * Math.exp(-(((since - at) / 9) ** 2));
    }
    share *= clear * smooth(0, 24, since) * smooth(PASS, PASS - 24, since);
    // It lies on four pixels by shares, so that it glides.
    const [px, py] = [earth.x + x * earth.radius - 0.5, earth.y - y * earth.radius - 0.5];
    const [left, top] = [Math.floor(px), Math.floor(py)];
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const) {
      const [qx, qy] = [left + dx, top + dy];
      if (qx < 0 || qx >= width || qy < 0 || qy >= height || ground.covers(qy * width + qx))
        continue;
      const covers = (1 - Math.abs(px - qx)) * (1 - Math.abs(py - qy));
      layer.lay(qy * width + qx, pale, share * covers ** 0.7);
    }
  };

  return (layer: Layer, light: Light, tick: number) => {
    strike(layer, light, tick);
    pass(layer, light, tick);
  };
}
