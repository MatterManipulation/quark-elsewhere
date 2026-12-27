import { EARTH } from "./earthrise-sky.ts";

/** How the picture is laid out on a stage, in art pixels. */
export interface Stage {
  width: number;
  height: number;
  small: boolean;
  /** Where the eye looks straight ahead, and how far the picture is from it. */
  middle: number;
  horizon: number;
  focal: number;
  earth: { x: number; y: number; radius: number };
  /** How far across, as a slope, the mountains are spread, and how high of their height. */
  spread: number;
  rise: number;
  /** The young crater before the eye, in metres. */
  crater: { x: number; z: number; radius: number };
  /** The great boulder, likewise. */
  boulder: { x: number; z: number; radius: number };
}

export function stageOf(width: number, height: number, small: boolean): Stage {
  const horizon = Math.round(height * (small ? 0.72 : 0.715));
  const earthY = height * (small ? 0.31 : 0.325);
  const ahead = -EARTH[2];
  const focal = ((horizon - earthY) * ahead) / EARTH[1];
  const earthX = width * (small ? 0.54 : 0.61);
  const middle = earthX - (EARTH[0] / ahead) * focal;
  const radius = small ? Math.min(width * 0.43, height * 0.24) : height * 0.29;
  return {
    width,
    height,
    small,
    middle,
    horizon,
    focal,
    earth: { x: earthX, y: earthY, radius },
    spread: small ? 0.36 : 0.65,
    rise: small ? 0.72 : 1,
    crater: small ? { x: -0.9, z: 11, radius: 1.5 } : { x: 1.1, z: 10.5, radius: 1.9 },
    boulder: {
      x: ((width * (small ? 0.84 : 0.87) - middle) / focal) * 15,
      z: 15,
      radius: small ? 1 : 1.75,
    },
  };
}
