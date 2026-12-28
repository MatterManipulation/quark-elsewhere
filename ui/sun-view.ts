import type { Point } from "./sun-field.ts";

const RADIANS = Math.PI / 180;

/** Where we hang over the Sun: its centre and radius on the stage in art pixels, how far
 * its north pole leans to the left, and how far toward us, in degrees. */
export interface View {
  width: number;
  height: number;
  cx: number;
  cy: number;
  radius: number;
  lean: number;
  nod: number;
}

/** The Sun's radius on a stage of ordinary size, 576 by 360. */
export const ORDINARY = 402;

export function viewOf(width: number, height: number, small: boolean): View {
  if (small) {
    const scale = Math.max(width / 195, height / 422);
    return {
      width,
      height,
      cx: -30 * scale,
      cy: height + 28 * scale,
      radius: 292 * scale,
      lean: 36,
      nod: 14,
    };
  }
  const [across, down] = [width / 576, height / 360];
  // On a squarer stage it is a little smaller, so what stands beyond its edge still fits.
  const radius = ORDINARY * (across > down ? across : Math.sqrt(across * down));
  return {
    width,
    height,
    cx: width - 1.06 * radius,
    cy: 0.194 * height + radius,
    radius,
    lean: 28,
    nod: 13,
  };
}

/** A place on the Sun, `longitude` from the middle of the face we see and `latitude`, in
 * degrees, at `r` from its centre, as we see it. */
export function onSun(view: View, longitude: number, latitude: number, r = 1): Point {
  const [lon, lat] = [longitude * RADIANS, latitude * RADIANS];
  const [nod, lean] = [view.nod * RADIANS, view.lean * RADIANS];
  const x = Math.cos(lat) * Math.sin(lon);
  const y = Math.sin(lat);
  const z = Math.cos(lat) * Math.cos(lon);
  const up = y * Math.cos(nod) - z * Math.sin(nod);
  const near = y * Math.sin(nod) + z * Math.cos(nod);
  return [
    (x * Math.cos(lean) - up * Math.sin(lean)) * r,
    (x * Math.sin(lean) + up * Math.cos(lean)) * r,
    near * r,
  ];
}

/** The latitude, as a sine, of a direction we see. */
export function sineOfLatitude(view: View, x: number, y: number, z: number): number {
  const [nod, lean] = [view.nod * RADIANS, view.lean * RADIANS];
  const up = -x * Math.sin(lean) + y * Math.cos(lean);
  return up * Math.cos(nod) + z * Math.sin(nod);
}
