/**
 * The camera's flight to an object and back: an eased arc, 700 ms out and 20%
 * faster back (DESIGN.md §5), that turns back from wherever it is.
 */
import { describe, expect, it } from 'vitest';
import type { CameraPose } from '../../../src/lib/desk/framing';
import { add, dot, scale, sub, type Vec3 } from '../../../src/lib/desk/geometry';
import {
  cubicBezier,
  easeInOut,
  FLIGHT_BACK_MS,
  FLIGHT_OUT_MS,
  flightPose,
  flyTo,
  landed,
  restingAt,
  stepFlight,
} from '../../../src/lib/desk/flight';

const HOME: CameraPose = { eye: [0, 0.9, 1.6], target: [0, 0.2, 0], fov: 30 };
const CLOSE: CameraPose = { eye: [0.3, 0.5, 0.7], target: [0.3, 0.1, -0.1], fov: 30 };
/** DESIGN.md's ease-in-out (tokens.css): cubic-bezier(0.77, 0, 0.175, 1). */
const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;
/** DESIGN.md's ease-out, a curve of another shape. */
const EASE_OUT = [0.23, 1, 0.32, 1] as const;
/** A curve whose x stops moving halfway (its slope there is 0): Newton's method strays near it, and halving takes over. */
const STALLING = [1, 0, 0, 1] as const;
const STEPS = 20;
const AXES = [0, 1, 2] as const;
const CLOSE_ENOUGH = 1e-6;

type Curve = readonly [x1: number, y1: number, x2: number, y2: number];

/** A point on a cubic Bézier from (0, 0) to (1, 1), at parameter `u`. */
function bezierPoint(u: number, [x1, y1, x2, y2]: Curve): [x: number, y: number] {
  const along = (a: number, b: number) => 3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u ** 2 * b + u ** 3;
  return [along(x1, x2), along(y1, y2)];
}

function expectPose(actual: CameraPose, expected: CameraPose): void {
  for (const axis of AXES) {
    expect(actual.eye[axis]).toBeCloseTo(expected.eye[axis], 9);
    expect(actual.target[axis]).toBeCloseTo(expected.target[axis], 9);
  }
  expect(actual.fov).toBeCloseTo(expected.fov, 9);
}

/** How far `point` sits above the nearest point of the straight line through `a` and `b`, in metres. */
function aboveLine(point: Vec3, a: Vec3, b: Vec3): number {
  const line = sub(b, a);
  const nearest = add(a, scale(line, dot(sub(point, a), line) / dot(line, line)));
  return point[1] - nearest[1];
}

/** How much of the way from HOME's target to CLOSE's the camera's target has come. */
function shareCome(pose: CameraPose): number {
  return Math.hypot(...sub(pose.target, HOME.target)) / Math.hypot(...sub(CLOSE.target, HOME.target));
}

describe('how long a flight takes', () => {
  it('is 700 ms out to an object and 20% less back', () => {
    expect(FLIGHT_OUT_MS).toBe(700);
    expect(FLIGHT_BACK_MS).toBe(FLIGHT_OUT_MS * 0.8);
  });
});

describe('easing', () => {
  it('starts at 0, ends at 1 and never goes back', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    let last = 0;
    for (let step = 1; step <= STEPS; step += 1) {
      const eased = easeInOut(step / STEPS);
      expect(eased).toBeGreaterThanOrEqual(last);
      last = eased;
    }
  });

  it.each([
    ['DESIGN.md’s ease-in-out', EASE_IN_OUT, easeInOut],
    ['DESIGN.md’s ease-out', EASE_OUT, cubicBezier(...EASE_OUT)],
    ['a stalling', STALLING, cubicBezier(...STALLING)],
  ] as const)('follows %s curve', (_name, curve, ease) => {
    for (let step = 1; step < STEPS; step += 1) {
      const [x, y] = bezierPoint(step / STEPS, curve);
      expect(Math.abs(ease(x) - y)).toBeLessThan(CLOSE_ENOUGH);
    }
  });
});

describe('a flight', () => {
  const out = flyTo(restingAt(HOME), CLOSE, FLIGHT_OUT_MS);

  it('starts where the camera is and lands on its destination', () => {
    expectPose(flightPose(out), HOME);
    expect(landed(out)).toBe(false);
    const done = stepFlight(out, FLIGHT_OUT_MS);
    expectPose(flightPose(done), CLOSE);
    expect(landed(done)).toBe(true);
  });

  it('stays landed however long it is stepped past its end', () => {
    expectPose(flightPose(stepFlight(stepFlight(out, FLIGHT_OUT_MS), 5000)), CLOSE);
  });

  it('carries the eye along an arc above the straight line, the target straight between the two', () => {
    for (let step = 1; step < STEPS; step += 1) {
      const pose = flightPose(stepFlight(out, (FLIGHT_OUT_MS * step) / STEPS));
      expect(aboveLine(pose.eye, HOME.eye, CLOSE.eye)).toBeGreaterThan(0);
      expect(Math.abs(aboveLine(pose.target, HOME.target, CLOSE.target))).toBeLessThan(CLOSE_ENOUGH);
    }
  });

  it('eases in and out: slow at both ends, fast in the middle', () => {
    expect(shareCome(flightPose(stepFlight(out, FLIGHT_OUT_MS * 0.1)))).toBeLessThan(0.05);
    expect(shareCome(flightPose(stepFlight(out, FLIGHT_OUT_MS * 0.9)))).toBeGreaterThan(0.95);
  });

  it('does not move a camera already resting where it is sent', () => {
    expect(landed(flyTo(restingAt(HOME), HOME, FLIGHT_OUT_MS))).toBe(true);
  });
});

describe('turning back', () => {
  const out = flyTo(restingAt(HOME), CLOSE, FLIGHT_OUT_MS);

  it('sets off from wherever the camera is', () => {
    const midway = stepFlight(out, FLIGHT_OUT_MS / 3);
    expectPose(flightPose(flyTo(midway, HOME, FLIGHT_BACK_MS)), flightPose(midway));
  });

  it('takes the share of the return that the camera had come, and lands home', () => {
    const midway = stepFlight(out, FLIGHT_OUT_MS / 2);
    const back = flyTo(midway, HOME, FLIGHT_BACK_MS);
    expect(back.ms).toBeCloseTo(FLIGHT_BACK_MS * shareCome(flightPose(midway)), 9);
    expectPose(flightPose(stepFlight(back, back.ms)), HOME);
  });

  it('takes the whole return once the camera has landed', () => {
    expect(flyTo(stepFlight(out, FLIGHT_OUT_MS), HOME, FLIGHT_BACK_MS).ms).toBe(FLIGHT_BACK_MS);
  });

  it('takes the whole time to somewhere new', () => {
    const elsewhere: CameraPose = { eye: [-0.4, 0.5, 0.7], target: [-0.4, 0.1, -0.1], fov: 30 };
    expect(flyTo(stepFlight(out, FLIGHT_OUT_MS / 2), elsewhere, FLIGHT_OUT_MS).ms).toBe(FLIGHT_OUT_MS);
  });
});
