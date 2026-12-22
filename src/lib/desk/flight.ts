/**
 * The camera's flight to an object and back. Hand-written rather than GSAP, so
 * the island stays small: an ease-in-out along an arc, 700 ms out and 20%
 * faster back (DESIGN.md §5), stepped by the scene's frames. A flight turned
 * back mid-air sets off from wherever the camera is.
 */
import type { CameraPose } from './framing.ts';
import { add, scale, sub, type Vec3 } from './geometry.ts';

/** How long the camera takes to fly to an object, in milliseconds. */
export const FLIGHT_OUT_MS = 700;
/** How long it takes back: 20% faster, so it leaves faster than it came. */
export const FLIGHT_BACK_MS = FLIGHT_OUT_MS * 0.8;

/** How far the eye's path bows up from the straight line, as a share of the distance flown. */
const ARC_LIFT = 0.2;
const UP: Vec3 = [0, 1, 0];
/** Poses closer than this, in metres and degrees, are the same. */
const SAME_POSE = 1e-9;
/** How close the easing solves its curve, as a share of the time. */
const SOLVED = 1e-9;
const NEWTON_STEPS = 8;
const BISECTION_STEPS = 60;

export type Easing = (progress: number) => number;

/** A flight from one pose to another, and how far into it the camera is. */
export interface Flight {
  readonly from: CameraPose;
  readonly to: CameraPose;
  /** How long it takes, in milliseconds. */
  readonly ms: number;
  readonly elapsed: number;
}

/** The easing that CSS's `cubic-bezier(x1, y1, x2, y2)` describes. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): Easing {
  // The curve's x and y as polynomials in its parameter, from (0, 0) to (1, 1).
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const xAt = (t: number) => ((ax * t + bx) * t + cx) * t;
  const yAt = (t: number) => ((ay * t + by) * t + cy) * t;
  const slopeAt = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

  /** The parameter at which the curve reaches `x`: Newton's method, or halving where that strays. */
  function parameterAt(x: number): number {
    let t = x;
    for (let step = 0; step < NEWTON_STEPS; step += 1) {
      const error = xAt(t) - x;
      if (Math.abs(error) < SOLVED) return t;
      const slope = slopeAt(t);
      if (Math.abs(slope) < SOLVED) break;
      t -= error / slope;
    }
    let [low, high] = [0, 1];
    t = x;
    for (let step = 0; step < BISECTION_STEPS && Math.abs(xAt(t) - x) >= SOLVED; step += 1) {
      if (xAt(t) < x) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return t;
  }

  return (progress) => (progress <= 0 ? 0 : progress >= 1 ? 1 : yAt(parameterAt(progress)));
}

/** DESIGN.md's ease-in-out (`--ease-in-out`): for things that move on screen. */
export const easeInOut = cubicBezier(0.77, 0, 0.175, 1);

const lerp = (a: Vec3, b: Vec3, share: number): Vec3 => add(a, scale(sub(b, a), share));

function samePose(a: CameraPose, b: CameraPose): boolean {
  return (
    Math.hypot(...sub(a.eye, b.eye)) < SAME_POSE &&
    Math.hypot(...sub(a.target, b.target)) < SAME_POSE &&
    Math.abs(a.fov - b.fov) < SAME_POSE
  );
}

/** A camera at rest at `pose`. */
export function restingAt(pose: CameraPose): Flight {
  return { from: pose, to: pose, ms: 0, elapsed: 0 };
}

export const landed = ({ ms, elapsed }: Flight): boolean => elapsed >= ms;

/** How much of the way the camera has come, eased. */
function eased({ ms, elapsed }: Flight): number {
  return easeInOut(ms > 0 ? Math.min(elapsed / ms, 1) : 1);
}

/** Where the camera is: the eye on an arc that bows up, the target and field of view straight between. */
export function flightPose(flight: Flight): CameraPose {
  const { from, to } = flight;
  const share = eased(flight);
  const bow = scale(UP, 2 * share * (1 - share) * ARC_LIFT * Math.hypot(...sub(to.eye, from.eye)));
  return {
    eye: add(lerp(from.eye, to.eye, share), bow),
    target: lerp(from.target, to.target, share),
    fov: from.fov + (to.fov - from.fov) * share,
  };
}

/** The flight `ms` milliseconds on, stopping where it lands. */
export function stepFlight(flight: Flight, ms: number): Flight {
  return { ...flight, elapsed: Math.min(flight.ms, flight.elapsed + Math.max(0, ms)) };
}

/**
 * A flight from wherever the camera is to `to`, taking `ms`. Turned back before
 * it landed, it takes only the share of `ms` that the camera had come.
 */
export function flyTo(current: Flight, to: CameraPose, ms: number): Flight {
  const from = flightPose(current);
  if (samePose(from, to)) return restingAt(to);
  const turningBack = !landed(current) && samePose(to, current.from);
  return { from, to, ms: turningBack ? ms * eased(current) : ms, elapsed: 0 };
}
