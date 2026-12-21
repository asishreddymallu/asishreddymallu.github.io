/** Small conversions between the desk's plain data and three.js. */
import type { Vec3 } from '../../../lib/desk/geometry';

export const DEGREE = Math.PI / 180;

/** A position as three.js props take it. */
export function tuple([x, y, z]: Vec3): [number, number, number] {
  return [x, y, z];
}

/** Degrees about x, y and z as a three.js rotation, in radians. */
export function radians([x, y, z]: Vec3): [number, number, number] {
  return [x * DEGREE, y * DEGREE, z * DEGREE];
}
