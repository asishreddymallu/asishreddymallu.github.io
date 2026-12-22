/**
 * Vector and box helpers for the desk's layout and framing. Plain tuples, so
 * the page shell, scripts and tests can share them without three.js.
 * Axes match three.js: x right, y up from the desk top, z toward the viewer.
 */
export type Vec3 = readonly [x: number, y: number, z: number];
/** A point in a plane: on an outline, or [radius, height] on a lathe's profile. */
export type Vec2 = readonly [x: number, y: number];

/** An axis-aligned box, in metres. */
export interface Box {
  readonly min: Vec3;
  readonly max: Vec3;
}

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (v: Vec3, s: number): Vec3 => [v[0] * s, v[1] * s, v[2] * s];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export function normalize(v: Vec3): Vec3 {
  const length = Math.hypot(...v);
  if (length === 0) throw new Error('A zero vector has no direction.');
  return scale(v, 1 / length);
}

/** Turns `v` about the x axis, as three.js's `rotation.x` does. */
export function rotateX(v: Vec3, radians: number): Vec3 {
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
}

/** Turns `v` about the vertical axis, as three.js's `rotation.y` does. */
export function rotateY(v: Vec3, radians: number): Vec3 {
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}

/** Turns `v` about the z axis, as three.js's `rotation.z` does. */
export function rotateZ(v: Vec3, radians: number): Vec3 {
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}

/** Turns `v` as a three.js object with `rotation` set to these radians does (order XYZ: z first). */
export function rotateEuler(v: Vec3, [x, y, z]: Vec3): Vec3 {
  return rotateX(rotateY(rotateZ(v, z), y), x);
}

/** The smallest box around `points`. */
export function boundsOf(points: readonly Vec3[]): Box {
  if (points.length === 0) throw new Error('No points to bound.');
  const pick = (axis: 0 | 1 | 2, choose: (...values: number[]) => number) =>
    choose(...points.map((point) => point[axis]));
  return {
    min: [pick(0, Math.min), pick(1, Math.min), pick(2, Math.min)],
    max: [pick(0, Math.max), pick(1, Math.max), pick(2, Math.max)],
  };
}

export function boxCorners({ min, max }: Box): Vec3[] {
  const corners: Vec3[] = [];
  for (const x of [min[0], max[0]])
    for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) corners.push([x, y, z]);
  return corners;
}

export const boxCentre = ({ min, max }: Box): Vec3 => scale(add(min, max), 0.5);

/** Whether two boxes share some volume; boxes that only touch do not. */
export function boxesOverlap(a: Box, b: Box): boolean {
  return ([0, 1, 2] as const).every((axis) => a.min[axis] < b.max[axis] && b.min[axis] < a.max[axis]);
}
