import { along, blend, type Color, type Stuffs, times } from "./hotspring-colors.ts";
import type { Day } from "./hotspring-light.ts";
import { LADEN, PINE } from "./hotspring-pines.ts";
import { makeShade } from "./hotspring-shade.ts";
import { cloudAt, galaxyOf, moonAt, moonColor, skyOf } from "./hotspring-sky.ts";
import type { Steam } from "./hotspring-steam.ts";
import { GROUND, PEAK, POOLS, SKY, type View, WOOD } from "./hotspring-view.ts";
import { layered, noise, smooth } from "./noise.ts";
import type { Steps } from "./steps.ts";

const RADIANS = Math.PI / 180;
/** How far across the sun is drawn, in degrees from its middle: seven times its own
 * size, as a long lens would show it. */
const DISC = 1.9;
/** What the Milky Way adds at its brightest; moonlight drowns half of it. */
const GALAXY = 1.05;

interface Dyes {
  summer: Float32Array;
  winter: Float32Array;
}

/** What each pixel is coloured in summer and in winter, before light: life changes its
 * colour with the year, and nothing else does. */
export function* dye(view: View, stuffs: Stuffs): Steps<Dyes> {
  const { kind, heat, mat, tone, width, height } = view;
  const summer = new Float32Array(width * height * 3);
  const winter = new Float32Array(width * height * 3);
  const bareGround = (own: number): Color => {
    if (own <= -2) return times(stuffs.grass, 0.6 + 0.8 * (-2 - own));
    if (own > 1) return blend(stuffs.sinter, along(stuffs.water, 1.3), 0.6 * (own - 1));
    return own > 0
      ? blend(stuffs.clay, stuffs.sinter, Math.min(1, own))
      : blend(stuffs.clay, stuffs.char, Math.min(1, -own));
  };
  const tree = (own: number): Color => blend(stuffs.needles, stuffs.sunny, own);
  const colorOf = (i: number): Color => {
    const own = tone[i] as number;
    switch (kind[i]) {
      case GROUND:
        return bareGround(own);
      case POOLS:
        return blend(along(stuffs.water, heat[i] as number), stuffs.light.star, 0.2 * own);
      case PEAK:
        return times(stuffs.rock, 0.8 + 0.4 * own);
      case WOOD:
        if (own < 0) return stuffs.grass;
        return own > 1.5 ? stuffs.bark : tree(own);
      default:
        // Wood that turned to stone, and has weathered since.
        if (own < -2.5) return blend(stuffs.bark, stuffs.sinter, 0.22);
        return own < 0 ? stuffs.bark : tree(own);
    }
  };
  for (let i = 0; i < width * height; i++) {
    if (i % width === 0) yield;
    if (kind[i] === SKY) continue;
    const color = colorOf(i);
    const life = kind[i] === GROUND ? (mat[i] as number) : 0;
    const warm = heat[i] as number;
    summer.set(life > 0.01 ? blend(color, along(stuffs.mats.summer, warm), life) : color, i * 3);
    winter.set(life > 0.01 ? blend(color, along(stuffs.mats.winter, warm), life) : color, i * 3);
  }
  return { summer, winter };
}

/** The scene in the light of a day, a row at a time: `lit` holds what reaches the eye
 * from each pixel through air with no steam in it. */
export function makePainter(view: View, stuffs: Stuffs, steam: Steam, { summer, winter }: Dyes) {
  const { width, height, eye, kind, far, nx, ny, nz, open, wet, snow, heat, mat, tone } = view;
  const { light } = stuffs;
  const lit = new Float32Array(width * height * 3);
  const horizon = Math.round(eye.horizon);
  const galaxy = galaxyOf(stuffs);
  const shade = makeShade(view);

  let day: Day;
  let sky: (aside: number, up: number) => Color;
  /** What the sun or the moon sends, what the sky does, and what the far air is full of. */
  let sun: Color = [0, 0, 0];
  /** The same light where it falls on steam or water, which keep the dawn's rose longer. */
  let soft: Color = [0, 0, 0];
  let shine: Color = [0, 0, 0];
  let haze: Color = [0, 0, 0];
  /** What the sky sends into snow and into the mats: snow gives back every blue there is,
   * and life keeps its own colour in any shade. */
  let frost: Color = [0, 0, 0];
  let mellow: Color = [0, 0, 0];
  /** What snow gets where it turns to the rose half of a dawn sky, and how much of it does. */
  let blush: Color = [0, 0, 0];
  let rosy = 0;
  /** How brightly the stars show, and how much those two stand in for `shine`, 0–1. */
  let stars = 0;
  let cool = 0;
  let silver: Color = [0, 0, 0];
  /** How far light on snow drives the sky's blue out of it. */
  let strength = 0;
  // The pixel being worked out.
  let [r, g, b] = [0, 0, 0];

  const toward = (color: Color, by: number) => {
    r += (color[0] - r) * by;
    g += (color[1] - g) * by;
    b += (color[2] - b) * by;
  };
  const add = (color: Color, by: number) => {
    r += color[0] * by;
    g += color[1] * by;
    b += color[2] * by;
  };

  const take = (coming: Day) => {
    day = coming;
    const { up, aside } = day.sun;
    sky = skyOf(stuffs, day);
    stars = smooth(-7, -14, up);
    if (stars > 0) galaxy.turn(day.hour);
    shade.take(day.lamp);
    silver = moonColor(stuffs, day.moon);
    const dawn = blend(light.ember, light.rose, 0.62 * smooth(12, 10, day.hour));
    const tint = (gold: number, golden = light.gold): Color =>
      times(
        blend(blend(dawn, golden, gold), light.noon, smooth(9, 30, up)),
        1.36 * smooth(-1.2, 7, up),
      );
    // In the morning the ground's first sun is gold while the steam over it is still rose.
    const morning = day.hour < 12;
    const moon = times(silver, 0.92 * day.moonlight);
    soft = day.dark > 0 ? moon : tint(smooth(3, 20, up));
    sun =
      day.dark > 0
        ? moon
        : morning
          ? tint(smooth(0, 6, up), blend(light.amber, light.gold, smooth(7, 17, up)))
          : soft;
    const noon = times(blend(blend(light.sky, light.night, 0.4), light.star, 0.42), 0.44);
    const dusk = times(blend(light.violet, light.rose, 0.14), 0.8);
    const dark = times(blend(light.night, light.star, 0.2), 0.34 - 0.13 * day.moonlight);
    shine = blend(dark, blend(noon, dusk, 0.75 * day.twilight), day.day);
    cool = morning
      ? Math.max(day.dark, smooth(10.2, 8.6, day.hour))
      : Math.max(day.dark, smooth(18.8, 19.6, day.hour));
    rosy = smooth(-13, -6, up) * smooth(21, 9, up);
    frost = times(
      blend(
        blend(light.night, light.violet, 0.5 * day.twilight),
        light.star,
        0.14 + 0.08 * day.day + 0.13 * rosy,
      ),
      0.42 + 0.2 * day.day - 0.14 * day.moonlight,
    );
    blush = times(blend(light.rose, light.star, 0.45), 0.3 + 0.3 * day.day);
    strength = 1.6 * Math.min(1, 1.3 * Math.max(...sun));
    const mean = (shine[0] + shine[1] + shine[2]) / 3;
    mellow = blend(shine, times(light.star, mean * 1.5), 0.7);
    haze = blend(sky(0, 1.5), sky(aside > 0 ? 35 : -35, 1.5), 0.3);
    // Steam takes in all the sky there is, and little of it stays dark.
    // Before sunrise the rose of the sky's far side is what lights it.
    const early = morning ? 0.5 * smooth(-12, -4, up) * smooth(6, -1, up) : 0;
    const open = blend(
      times(shine, 1.12 + 0.25 * (day.dark - day.moonlight)),
      times(light.star, 0.5 * Math.max(day.day, 0.5 * (day.dark - day.moonlight))),
      0.3,
    );
    // With no moon, what light there is comes from the Milky Way.
    const glimmer = times(blend(light.star, light.night, 0.45), 0.27 * (day.dark - day.moonlight));
    const beam = times(soft, 0.8 + 0.25 * day.moonlight);
    steam.light(
      day,
      [beam[0] + glimmer[0], beam[1] + glimmer[1], beam[2] + glimmer[2]],
      blend(open, times(light.rose, 0.8), early),
    );
  };

  /** How much light comes past the hills and trees to a place on the basin: in the morning
   * from behind us, in the evening over the wood, and by night from round where the moon is. */
  const lampAt = (x: number, z: number, water: boolean): number => {
    const { up } = day.lamp;
    if (up < 0.4) return 0;
    if (day.dark > 0 && water) return smooth(2, 7, up);
    const slope = Math.tan(up * RADIANS);
    if (day.hour < 12 && water) return smooth(-13, 13, z + 60 - 38 / slope);
    if (day.dark > 0) return shade.at(x, z);
    // The pines' shadows are gone by noon, when the sun goes over to the other side.
    if (day.hour < 12) return 1 - (1 - shade.at(x, z)) * smooth(11.7, 9.8, day.hour);
    // Trees' long shadows make a ragged edge; over water they would look like something
    // in it.
    const jag = water
      ? 7
      : 9 * noise(x / 11 + 90, 3, 256, 55) + 5 * noise(x / 3.1 + 90, 5, 256, 56);
    return smooth(-13, 13, 330 - (7 + jag) / slope - z);
  };
  const directAt = (what: number, x: number, z: number): number => {
    const { up, toward } = day.lamp;
    if (day.dark > 0) return what === GROUND || what === POOLS ? lampAt(x, z, what === POOLS) : 1;
    if (what === PEAK) return smooth(-1.6, 1.5, up);
    if (what === WOOD) return smooth(0.5, 5, up);
    if (what === PINE && z < 100) return toward[2] > 0 ? smooth(3, 8, up) : smooth(12, 20, up);
    return lampAt(x, z, what === POOLS);
  };

  /** How much of the Milky Way is seen so many degrees up: thick air dims it low down. */
  const milkiness = (high: number) =>
    GALAXY * stars * (1 - 0.5 * day.moonlight) * (0.45 + 0.55 * smooth(0, 5, high));

  const paintSky = (right: number, up: number) => {
    const aside = Math.atan(right) / RADIANS;
    const high = Math.atan(up) / RADIANS;
    [r, g, b] = sky(aside, high);
    if (stars > 0) add(galaxy.tint(right, up), galaxy.at(right, up) * milkiness(high));
    const { sun: disc, moon } = day;
    const from = Math.hypot(aside - disc.aside, high - disc.up);
    const cloud = cloudAt(day, right, up);
    if (cloud > 0) {
      const near = Math.exp(-from / 26) * smooth(-4, 3, disc.up);
      const own = 0.84 - 0.225 * cloud + 0.7 * near;
      const veil = cloud * (0.62 + 0.2 * day.twilight);
      toward([0, 0, 0], veil);
      add(shine, 0.7 * veil);
      add(sun, own * veil);
      add(light.rose, 0.3 * day.twilight * veil);
    }
    if (from < DISC && disc.up > -2) {
      // Low down it burns: hot in its middle and the colour of embers at its edge.
      const heart = smooth(DISC, 1, from);
      const rim = times(blend(light.ember, light.gold, 0.5), 1.75);
      toward(blend(rim, times(light.amber, 3.2), heart), smooth(DISC, 1.25, from));
    }
    if (day.moonlight > 0) {
      const lit = moonAt(aside - moon.aside, high - moon.up);
      if (lit >= 0) {
        [r, g, b] = sky(aside, high);
        add(silver, 2.8 * lit * day.moonlight);
      }
    }
  };

  /** What still water or a wet floor shows of what stands over it, and of the sun. */
  const mirror = (
    i: number,
    x: number,
    y: number,
    right: number,
    direct: number,
    shines: number,
  ) => {
    const z = far[i] as number;
    const pool = kind[i] === POOLS;
    const down = Math.atan((y + 0.5 - eye.horizon) / eye.length);
    const up = down / RADIANS;
    const fine = pool ? 0.55 : 1.4;
    const waves = noise(right * z * fine + 90, z * (pool ? 0.9 : 1.2), 256, 71) - 0.5;
    const glass = 0.03 + 0.97 * (1 - Math.sin(down)) ** 5;
    let share = Math.min(0.9, shines * glass * (pool ? 1.5 : 1.7) * (1 + 0.9 * (1 - day.day)));
    // A pan's still, dark-floored water shows more of the sky than its depth would.
    if (shines > 1) share = Math.max(share, 0.15 * shines);
    const over = Math.min(horizon * 2, Math.round(eye.horizon * 2 - y + waves * (pool ? 5 : 12)));
    if (over > 0 && over < height) {
      const seen = (over * width + Math.max(0, Math.min(width - 1, x + Math.round(waves * 4)))) * 3;
      r += ((lit[seen] as number) - r) * share;
      g += ((lit[seen + 1] as number) - g) * share;
      b += ((lit[seen + 2] as number) - b) * share;
    } else {
      toward(sky(Math.atan(right) / RADIANS, up), share);
      const high = Math.tan(down);
      if (stars > 0)
        add(
          galaxy.tint(right, high),
          galaxy.at(right, high) * milkiness(up) * share * (pool ? 1.5 : 0.35),
        );
    }
    const { lamp } = day;
    if (lamp.toward[2] <= 0 || lamp.up < 0.3) return;
    const off = Math.atan(right) / RADIANS - lamp.aside;
    const rough = pool ? 1 : 1.6;
    const path = Math.exp(-((off / (4.4 * rough)) ** 2) - ((up - lamp.up) / (6.5 * rough)) ** 2);
    // The sun lies on it in short level strokes, thicker the nearer the middle of its path.
    const strokes =
      0.6 * noise(x * 0.31 + 90, y * 1.7, 256, 78) + 0.4 * noise(x * 0.83 + 90, y * 2.9, 256, 79);
    const spark = smooth(0.74 - 0.34 * path, 0.8 - 0.3 * path, strokes);
    add(
      sun,
      direct *
        Math.min(1, shines) *
        path *
        (0.2 + (pool ? 1.5 : 0.75) * spark) *
        (1 + 0.9 * day.dark),
    );
  };

  /** How much of a dawn's rose snow in shade takes, 0–1: far off it shows the low sky
   * before us, near by the blue overhead, and the crests of its drifts a little of both. */
  const pinkAt = (what: number, x: number, z: number): number => {
    if (what !== GROUND) return 0.34;
    const crests = layered(x / 13 + z / 7 + 90, z / (1.5 + z / 60) + 40, 256, 3, 73);
    return 0.1 + 0.34 * smooth(60, 290, z) + 0.42 * smooth(0.36, 0.72, crests);
  };

  const paintLand = (i: number, x: number, y: number, right: number) => {
    const at = i * 3;
    const what = kind[i] as number;
    const z = far[i] as number;
    const wooded = what === WOOD || what === PINE;
    r = winter[at] as number;
    g = winter[at + 1] as number;
    b = winter[at + 2] as number;
    r += ((summer[at] as number) - r) * day.summer;
    g += ((summer[at + 1] as number) - g) * day.summer;
    b += ((summer[at + 2] as number) - b) * day.summer;
    // The peaks keep some snow all year. A tree is white on top and green beneath, never
    // one or the other.
    const cover = what === PEAK ? 0.5 + 0.5 * day.winter : day.winter;
    const needs = snow[i] as number;
    const white =
      cover <= 0
        ? 0
        : needs === LADEN
          ? cover
          : wooded
            ? cover * Math.max(0, Math.min(0.52, 0.8 - 0.95 * needs))
            : smooth(-0.035, 0.035, cover * 1.04 - needs);
    if (white > 0) toward(stuffs.snow, white);

    const cold = white * cool;
    const [tx, ty, tz] = day.lamp.toward;
    // Snow fills the small relief of what it lies on.
    const relief = what === GROUND ? 1 - 0.6 * white : 1;
    const [fx, fy, fz] = [(nx[i] as number) * relief, ny[i] as number, (nz[i] as number) * relief];
    const direct = directAt(what, right * z, z);
    const sees = open[i] as number;
    let own = Math.max(0, fx * tx + fy * ty + fz * tz) * (0.45 + 0.55 * sees) * 1.12;
    // Needles let some light through.
    if (wooded) own = own * 0.95 + 0.26 * smooth(0, 1, tz) * sees;
    if (what === POOLS) {
      // Light goes about in deep water; over a shoal it falls on the floor as on land.
      const height = Math.max(0, ty);
      own = 1.05 * height + (0.32 - 0.49 * height) * smooth(0.3, 2, heat[i] as number);
    }
    // Low light goes on from grain to grain in snow, so even level snow shines in it.
    if (cold > 0 && what === GROUND) {
      // The wind has laid it in long low drifts.
      const drift = noise((right * z) / 9 + 90, z / (2.2 + z / 45) + 40, 256, 72);
      own = 0.85 * own + (0.17 + 0.36 * drift) * cold;
    }
    own *= direct;
    // The sky is brighter on the sun's side, so even shade has form.
    const lean = fx * day.glow[0] + fz * day.glow[2];
    const above =
      what === PEAK ? 1.5 * Math.max(0.45, 1 + 1.7 * lean) : Math.max(0.62, 1 + 1.1 * lean);
    const round = sees * (0.62 + 0.38 * fy) * above;
    // Fresh snow has no colour but its light's.
    if (cold > 0) toward([0.95, 0.95, 0.95], cold * (0.45 + 0.35 * day.dark));
    const life =
      what === GROUND
        ? (mat[i] as number)
        : what === POOLS
          ? smooth(1.6, 0.2, heat[i] as number)
          : 0;
    const alive = life * cool * (1 - white);
    const beam = what === POOLS ? soft : sun;
    // White silica takes the sky's blue in shade nearly as snow does.
    const bare =
      what === GROUND ? 0.6 * cool * (1 - white) * (1 - life) * smooth(0, 1, tone[i] as number) : 0;
    const around = round * (1 - cold - bare);
    r *= beam[0] * own + (shine[0] + (mellow[0] - shine[0]) * alive) * around;
    g *= beam[1] * own + (shine[1] + (mellow[1] - shine[1]) * alive) * around;
    b *= beam[2] * own + (shine[2] + (mellow[2] - shine[2]) * alive) * around;
    if (cold + bare > 0) {
      const under =
        (cold + 0.8 * bare) * round * (1 - (0.75 - 0.4 * day.dark) * Math.min(1, own * strength));
      const pink = rosy > 0 ? rosy * pinkAt(what, right * z, z) : 0;
      add(frost, under * (1 - pink));
      add(blush, under * pink);
    }
    // Nothing shines through the snow that lies on it.
    const shines = (wet[i] as number) * (1 - white);
    if (shines > 0.02) mirror(i, x, y, right, direct, shines);
    toward(haze, what === PEAK ? 0.36 : 0.7 * (1 - Math.exp(-Math.max(0, z - 160) / 3300)));
  };

  return {
    lit,
    take,
    row(y: number) {
      shade.row(y);
      const up = (eye.horizon - y - 0.5) / eye.length;
      for (let x = 0, i = y * width; x < width; x++, i++) {
        const right = (x + 0.5 - eye.middle) / eye.length;
        if (kind[i] === SKY) paintSky(right, up);
        else paintLand(i, x, y, right);
        lit[i * 3] = r;
        lit[i * 3 + 1] = g;
        lit[i * 3 + 2] = b;
      }
    },
    /** All the light there is on open ground. */
    glare: (): Color => [sun[0] + shine[0], sun[1] + shine[1], sun[2] + shine[2]],
    stars: () => stars,
    galaxy,
  };
}
