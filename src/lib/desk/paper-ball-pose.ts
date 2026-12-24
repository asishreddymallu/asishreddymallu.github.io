/**
 * How the paper ball turns and moves, beyond where it is (paper-ball.ts): the
 * spin it picks up rolling, a new ball crumpling in at home and a missed one
 * shrinking away, and the turns the throw's boxes round the other objects are
 * set at. Pure maths, loaded with the throw's own code
 * (src/scripts/paper-ball-throw.ts), which keeps the pose the scene draws.
 * Turns are quaternions here: geometry.ts's turns are part of the page's own
 * script, which phones load too, and the tests hold the two to the same answers.
 */
import { cubicBezier } from './flight.ts';
import type { Vec3 } from './geometry.ts';
import { BALL_RADIUS } from './paper-ball-look.ts';

const R = BALL_RADIUS;
const DEGREE = Math.PI / 180;

/** A turn, as a unit quaternion. */
export type Quat = readonly [x: number, y: number, z: number, w: number];
export const NO_SPIN: Quat = [0, 0, 0, 1];

function multiply([ax, ay, az, aw]: Quat, [bx, by, bz, bw]: Quat): Quat {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/** A turn of `radians` about the unit `axis`. */
function about([x, y, z]: Vec3, radians: number): Quat {
  const half = radians / 2;
  const s = Math.sin(half);
  return [x * s, y * s, z * s, Math.cos(half)];
}

/**
 * The turn of a three.js object with `rotation` set to `turn` (radians, order
 * XYZ: z first), then placed `yaw` radians about the vertical, as the desk's
 * objects are (parts.ts placePoints).
 */
export function spinOf(turn: Vec3, yaw = 0): Quat {
  if (turn[0] === 0 && turn[1] === 0 && turn[2] === 0 && yaw === 0) return NO_SPIN;
  const placed = multiply(about([0, 1, 0], yaw), about([1, 0, 0], turn[0]));
  return multiply(multiply(placed, about([0, 1, 0], turn[1])), about([0, 0, 1], turn[2]));
}

/** `v` turned by `spin`. */
export function spun([x, y, z, w]: Quat, v: Vec3): Vec3 {
  // v + 2w(q × v) + 2q × (q × v), with q the spin's axis part.
  const t: Vec3 = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
  return [
    v[0] + w * t[0] + (y * t[2] - z * t[1]),
    v[1] + w * t[1] + (z * t[0] - x * t[2]),
    v[2] + w * t[2] + (x * t[1] - y * t[0]),
  ];
}

/**
 * `spin` after the ball moves from `from` to `to`, turned as if it rolled
 * that far along the desk: round the level axis across its path, a radian per
 * radius travelled. Rising and falling turn it not at all.
 */
export function rolled(spin: Quat, from: Vec3, to: Vec3): Quat {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const distance = Math.hypot(dx, dz);
  if (distance === 0) return spin;
  const half = distance / R / 2;
  const across = Math.sin(half) / distance;
  // Up crossed with the path: the axis a ball rolling along it turns round.
  const [x, y, z, w] = multiply([dz * across, 0, -dx * across, Math.cos(half)], spin);
  // Kept a unit turn however many small turns are added up.
  const length = Math.hypot(x, y, z, w);
  return [x / length, y / length, z / length, w / length];
}

/** How long a new ball takes to crumple in at home: an entrance, under 300 ms. */
export const CRUMPLE_MS = 240;
/** How long a missed ball takes to shrink away: about 20% shorter, as exits are. */
export const SHRINK_MS = CRUMPLE_MS * 0.8;
/** The site's ease-out (--ease-out in tokens.css), and an ease-in for leaving. */
const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);
const EASE_IN = cubicBezier(0.32, 0, 0.67, 0);
/** A new ball starts this size (CLAUDE.md: entrances from 0.97), this squashed and this twisted. */
const CRUMPLE_SIZE = 0.97;
const CRUMPLE_SQUASH = 0.88;
const CRUMPLE_TWIST = 30 * DEGREE;

export interface Crumple {
  /** Its size, as a share of its own. */
  readonly size: number;
  /** How tall it is, as a share of how wide. */
  readonly squash: number;
  /** How far it is still turned about the upright, in radians. */
  readonly twist: number;
  readonly done: boolean;
}

/** A new ball `ms` after it starts to crumple in at home. */
export function crumpleAt(ms: number): Crumple {
  if (ms >= CRUMPLE_MS) return { size: 1, squash: 1, twist: 0, done: true };
  const eased = EASE_OUT(Math.max(ms, 0) / CRUMPLE_MS);
  return {
    size: CRUMPLE_SIZE + (1 - CRUMPLE_SIZE) * eased,
    squash: CRUMPLE_SQUASH + (1 - CRUMPLE_SQUASH) * eased,
    twist: CRUMPLE_TWIST * (1 - eased),
    done: false,
  };
}

/** A missed ball's size `ms` after it starts to shrink away. */
export function shrinkAt(ms: number): number {
  if (ms >= SHRINK_MS) return 0;
  return 1 - EASE_IN(Math.max(ms, 0) / SHRINK_MS);
}
