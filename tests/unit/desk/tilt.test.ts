import { describe, expect, it } from 'vitest';
import {
  nudgeOffset,
  screenTilt,
  stillOffset,
  TILT_MAX_PX,
  towards,
  upOf,
  upTowards,
  type Tilt,
  type Up,
} from '../../../src/lib/desk/tilt';

/** How far a still moves for each degree of tilt: 20 degrees take it the whole way. */
const PX_PER_DEGREE = TILT_MAX_PX / 20;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

const offsetFor = (now: Tilt, rest: Tilt, angle = 0) => stillOffset(upOf(now), upOf(rest), angle);

function expectUp(actual: Up, expected: Up): void {
  expect(actual.x).toBeCloseTo(expected.x);
  expect(actual.y).toBeCloseTo(expected.y);
  expect(actual.z).toBeCloseTo(expected.z);
}

describe('upOf', () => {
  it('points out of the screen with the phone flat, and up the screen with the phone upright', () => {
    expectUp(upOf({ beta: 0, gamma: 0 }), { x: 0, y: 0, z: 1 });
    expectUp(upOf({ beta: 90, gamma: 0 }), { x: 0, y: 1, z: 0 });
  });

  it('points to the left edge with the right edge down', () => {
    expect(upOf({ beta: 0, gamma: 30 }).x).toBeCloseTo(-Math.sin(radians(30)));
  });

  it('is the same for both readings the sensor gives either side of its turn-over', () => {
    // Turned 95 degrees right, past upright on its side: gamma stops short of 90, so it reads beta -180, gamma -85.
    expectUp(upOf({ beta: -180, gamma: -85 }), { x: -Math.sin(radians(95)), y: 0, z: Math.cos(radians(95)) });
  });
});

describe('upTowards', () => {
  it('moves a share of the way, and stays a direction', () => {
    const flat = upOf({ beta: 0, gamma: 0 });
    const upright = upOf({ beta: 90, gamma: 0 });
    expectUp(upTowards(flat, upright, 0), flat);
    expectUp(upTowards(flat, upright, 1), upright);
    const halfway = upTowards(flat, upright, 0.5);
    expect(Math.hypot(halfway.x, halfway.y, halfway.z)).toBeCloseTo(1);
    expect(halfway.y).toBeCloseTo(halfway.z);
  });
});

describe('screenTilt', () => {
  it('reads a phone held upright as it is: the right edge down across, the top up down', () => {
    const lifted = screenTilt(upOf({ beta: 10, gamma: 0 }), 0);
    expect(lifted.across).toBeCloseTo(0);
    expect(lifted.down).toBeCloseTo(10);
    expect(screenTilt(upOf({ beta: 0, gamma: 20 }), 0).across).toBeCloseTo(20);
  });

  it('turns with the screen on its side: there the top of the phone is an edge of the screen', () => {
    const left = screenTilt(upOf({ beta: 10, gamma: 0 }), 90);
    expect(left.across).toBeCloseTo(10);
    expect(left.down).toBeCloseTo(0);
    expect(screenTilt(upOf({ beta: 10, gamma: 0 }), 270).across).toBeCloseTo(-10);
    expect(screenTilt(upOf({ beta: 10, gamma: 0 }), 180).down).toBeCloseTo(-10);
  });

  it('comes back round a full turn, and takes angles the way the screen reports them', () => {
    const up = upOf({ beta: 10, gamma: 20 });
    for (const [angle, same] of [
      [360, 0],
      [-90, 270],
    ] as const) {
      expect(screenTilt(up, angle).across).toBeCloseTo(screenTilt(up, same).across);
      expect(screenTilt(up, angle).down).toBeCloseTo(screenTilt(up, same).down);
    }
  });
});

describe('stillOffset', () => {
  it('keeps the still where it is while the phone is held as it was', () => {
    expect(offsetFor({ beta: 40, gamma: 0 }, { beta: 40, gamma: 0 })).toEqual({ x: 0, y: 0 });
  });

  it('moves the still with the tilt, a little', () => {
    const { x, y } = offsetFor({ beta: 45, gamma: 5 }, { beta: 40, gamma: 0 });
    expect(x).toBeGreaterThan(0);
    expect(y).toBeGreaterThan(0);
    expect(x).toBeLessThan(TILT_MAX_PX);
  });

  it('keeps moving it the same way as the phone tilts back past upright', () => {
    const { x, y } = offsetFor({ beta: 100, gamma: 0 }, { beta: 80, gamma: 0 });
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(20 * PX_PER_DEGREE, 0);
  });

  it('moves it smoothly as a phone on its side passes upright, where the sensor turns over', () => {
    const { x, y } = offsetFor({ beta: -180, gamma: -85 }, { beta: 0, gamma: 85 }, 90);
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(-10 * PX_PER_DEGREE, 0);
  });

  it('follows a phone held upright as it rolls, the way it rolls', () => {
    // Upright, then rolled 10 degrees with its right edge down: the sensor reads that as beta 100, gamma -90.
    const { x, y } = offsetFor({ beta: 100, gamma: -90 }, { beta: 90, gamma: 0 });
    expect(x).toBeCloseTo(10 * PX_PER_DEGREE, 0);
    expect(y).toBeCloseTo(0);
  });

  it('never moves it more than TILT_MAX_PX either way, however far the phone turns', () => {
    for (const now of [
      { beta: 179, gamma: 89 },
      { beta: -179, gamma: -89 },
      { beta: -100, gamma: 10 },
    ]) {
      const { x, y } = offsetFor(now, { beta: 40, gamma: 0 });
      expect(Math.abs(x)).toBeLessThanOrEqual(TILT_MAX_PX);
      expect(Math.abs(y)).toBeLessThanOrEqual(TILT_MAX_PX);
    }
    expect(TILT_MAX_PX).toBeLessThanOrEqual(8);
  });
});

describe('towards', () => {
  it('moves a share of the way to the target', () => {
    expect(towards(0, 10, 0.2)).toBeCloseTo(2);
    expect(towards(10, 10, 0.2)).toBe(10);
  });
});

describe('nudgeOffset', () => {
  it('follows a finger sideways less and less, never past TILT_MAX_PX, either way', () => {
    expect(nudgeOffset(0)).toBe(0);
    const small = nudgeOffset(10);
    const large = nudgeOffset(400);
    expect(small).toBeGreaterThan(0);
    expect(large).toBeGreaterThan(small);
    expect(large).toBeLessThan(TILT_MAX_PX);
    expect(nudgeOffset(-400)).toBe(-large);
  });
});
