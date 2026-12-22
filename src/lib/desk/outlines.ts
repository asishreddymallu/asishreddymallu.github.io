/**
 * Outlines in a plane for the desk's extrusions (parts.ts): points that wind
 * counterclockwise, metres and degrees, angles from +x toward +y.
 */
import type { Vec2 } from './geometry.ts';

const DEGREE = Math.PI / 180;

/** Points round a circular arc about `centre`, from `from` to `to` degrees in `steps` steps, both ends included. */
export function arc(centre: Vec2, radius: number, from: number, to: number, steps: number): Vec2[] {
  return Array.from({ length: steps + 1 }, (_, index): Vec2 => {
    const angle = (from + ((to - from) * index) / steps) * DEGREE;
    return [centre[0] + radius * Math.cos(angle), centre[1] + radius * Math.sin(angle)];
  });
}

/** A rectangle `width` by `height` centred on the origin, each corner rounded `radius` in `steps` steps. */
export function roundedRect(width: number, height: number, radius: number, steps: number): Vec2[] {
  if (!(radius > 0) || 2 * radius > Math.min(width, height)) {
    throw new Error('A rounded corner’s radius must be more than nothing and at most half the shorter side.');
  }
  const [x, y] = [width / 2 - radius, height / 2 - radius];
  return [
    ...arc([x, -y], radius, -90, 0, steps),
    ...arc([x, y], radius, 0, 90, steps),
    ...arc([-x, y], radius, 90, 180, steps),
    ...arc([-x, -y], radius, 180, 270, steps),
  ];
}

/** A flat C: the band between radii `inner` and `outer` from `from` to `to` degrees round the origin. */
export function ringArc(outer: number, inner: number, from: number, to: number, steps: number): Vec2[] {
  return [...arc([0, 0], outer, from, to, steps), ...arc([0, 0], inner, to, from, steps)];
}
