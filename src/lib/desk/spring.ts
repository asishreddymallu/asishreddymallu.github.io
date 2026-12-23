/**
 * The hover lift, and the phone's sheet let go of after a drag (desk-sheet.ts),
 * which keeps the finger's speed: a critically damped spring, stepped with its exact solution,
 * so it never overshoots (no bounce on everyday UI), keeps its speed when the
 * target changes mid-flight, and moves the same at 30 or 144 frames a second.
 */

export interface Spring {
  readonly value: number;
  /** Units per second. */
  readonly velocity: number;
}

export const REST: Spring = { value: 0, velocity: 0 };

/** Radians per second: half way in 56 ms, within 1% of the target in 221 ms. */
const ANGULAR_FREQUENCY = 30;
/** CLAUDE.md keeps UI motion under 300 ms; the lift is at rest by then. */
export const SPRING_SETTLE_MS = 240;
/** Within 1% of the travel: a twentieth of a pixel on a 5 px lift. */
const SETTLED_DISTANCE = 0.01;

/** The spring `seconds` later, pulled toward `target`. */
export function stepSpring({ value, velocity }: Spring, target: number, seconds: number): Spring {
  if (seconds <= 0) return { value, velocity };
  const offset = value - target;
  const pull = velocity + ANGULAR_FREQUENCY * offset;
  const decay = Math.exp(-ANGULAR_FREQUENCY * seconds);
  return {
    value: target + (offset + pull * seconds) * decay,
    velocity: (velocity - ANGULAR_FREQUENCY * pull * seconds) * decay,
  };
}

/**
 * Close enough to `target`, and slow enough to stay there, to stop drawing frames: `within`
 * the spring's own units, which a spring measured in pixels, as the phone's sheet is, sets.
 */
export function isSettled({ value, velocity }: Spring, target: number, within = SETTLED_DISTANCE): boolean {
  return Math.abs(value - target) <= within && Math.abs(velocity) <= within * ANGULAR_FREQUENCY;
}

/** The longest step one frame takes. The scene draws only when something changes, so the
 *  first frame after a pause would otherwise see the whole pause go by at once. */
export const MAX_FRAME_SECONDS = 1 / 30;

/** One frame of the spring toward `target`, landing on it exactly once it has settled (`within`, as isSettled). */
export function springFrame(spring: Spring, target: number, seconds: number, within = SETTLED_DISTANCE): Spring {
  const stepped = stepSpring(spring, target, Math.min(seconds, MAX_FRAME_SECONDS));
  return isSettled(stepped, target, within) ? { value: target, velocity: 0 } : stepped;
}

/** On the target and still: no more frames needed. */
export function atRest({ value, velocity }: Spring, target: number): boolean {
  return value === target && velocity === 0;
}
