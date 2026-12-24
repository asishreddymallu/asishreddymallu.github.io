import { describe, expect, it } from 'vitest';
import { add, rotateEuler, rotateY, type Vec3 } from '../../../src/lib/desk/geometry';
import { PAPER_BALL_RADIUS as R } from '../../../src/lib/desk/models';
import { HOME } from '../../../src/lib/desk/paper-ball';
import {
  CRUMPLE_MS,
  crumpleAt,
  NO_SPIN,
  rolled,
  SHRINK_MS,
  shrinkAt,
  spinOf,
  spun,
  type Quat,
} from '../../../src/lib/desk/paper-ball-pose';

/** `v` turned by `q`: spun, which the first tests hold to geometry.ts's own turns. */
const turn = (q: Quat, v: Vec3): Vec3 => spun(q, v);

function closeTo(a: Vec3, b: Vec3): void {
  a.forEach((value, axis) => expect(value).toBeCloseTo(b[axis] ?? Number.NaN, 6));
}

describe('spinOf and spun', () => {
  const vectors: readonly Vec3[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [0.3, -0.7, 0.2],
    [-0.05, 0.12, -0.4],
  ];
  const turns: readonly Vec3[] = [
    [0, 0, 0],
    [0.4, 0, 0],
    [0, 1.1, 0],
    [0, 0, -0.6],
    [0.35, -1.2, 2.4],
    [-2.9, 0.8, 0.15],
  ];

  it('turns a vector as an object with that rotation is turned (geometry.ts rotateEuler)', () => {
    for (const turn of turns) for (const v of vectors) closeTo(spun(spinOf(turn), v), rotateEuler(v, turn));
  });

  it('then turns it about the vertical, as an object placed with a yaw is (rotateY)', () => {
    for (const yaw of [-0.44, 0.1, 3]) {
      for (const turn of turns) for (const v of vectors) closeTo(spun(spinOf(turn, yaw), v), rotateY(rotateEuler(v, turn), yaw));
    }
  });

  it('is a unit turn, and no turn at all for none', () => {
    expect(spinOf([0, 0, 0])).toEqual(NO_SPIN);
    for (const turn of turns) expect(Math.hypot(...spinOf(turn, 0.7))).toBeCloseTo(1, 12);
  });
});

describe('rolled', () => {
  it('turns the ball the way it rolls: its top goes forward', () => {
    const spin = rolled(NO_SPIN, HOME, add(HOME, [0.01, 0, 0]));
    const top = turn(spin, [0, R, 0]);
    expect(top[0]).toBeGreaterThan(0);
    expect(top[1]).toBeLessThan(R);
  });

  it('turns it once round for a roll of its own circumference, and not at all when it stays put', () => {
    const once = rolled(NO_SPIN, HOME, add(HOME, [0, 0, 2 * Math.PI * R]));
    closeTo(turn(once, [0, R, 0]), [0, R, 0]);
    closeTo(turn(once, [R, 0, 0]), [R, 0, 0]);
    expect(rolled(NO_SPIN, HOME, HOME)).toEqual(NO_SPIN);
  });

  it('turns only for the way it moves along the desk, not up or down, and stays a unit turn', () => {
    expect(rolled(NO_SPIN, HOME, add(HOME, [0, 0.2, 0]))).toEqual(NO_SPIN);
    let spin = NO_SPIN;
    let at = HOME;
    for (let roll = 0; roll < 500; roll += 1) {
      const next = add(at, [Math.cos(roll) * 0.013, 0, Math.sin(roll * 1.7) * 0.009]);
      spin = rolled(spin, at, next);
      at = next;
    }
    expect(Math.hypot(...spin)).toBeCloseTo(1, 9);
  });
});

describe('crumpleAt', () => {
  it('starts a new ball at 97% of its size, squashed and twisted 30 degrees, and ends it at rest', () => {
    const start = crumpleAt(0);
    expect(start.size).toBeCloseTo(0.97, 6);
    expect(start.squash).toBeLessThan(1);
    expect(start.twist).toBeCloseTo((30 * Math.PI) / 180, 6);
    for (const ms of [CRUMPLE_MS, CRUMPLE_MS + 1000]) expect(crumpleAt(ms)).toEqual({ size: 1, squash: 1, twist: 0, done: true });
    expect(crumpleAt(CRUMPLE_MS - 1).done).toBe(false);
  });

  it('eases out, under 300 ms: most of the way there by half its time', () => {
    expect(CRUMPLE_MS).toBeLessThan(300);
    const half = crumpleAt(CRUMPLE_MS / 2);
    expect((half.size - 0.97) / 0.03).toBeGreaterThan(0.75);
    expect(half.twist).toBeLessThan(((30 * Math.PI) / 180) * 0.25);
  });
});

describe('shrinkAt', () => {
  it('takes a missed ball away about a fifth faster than a new one comes', () => {
    expect(SHRINK_MS).toBeCloseTo(CRUMPLE_MS * 0.8, 0);
    expect(shrinkAt(0)).toBe(1);
    expect(shrinkAt(SHRINK_MS)).toBe(0);
    expect(shrinkAt(SHRINK_MS * 2)).toBe(0);
  });

  it('leaves slowly, then quickly (ease-in)', () => {
    expect(shrinkAt(SHRINK_MS / 2)).toBeGreaterThan(0.5);
    expect(shrinkAt(SHRINK_MS / 4) - shrinkAt(SHRINK_MS / 2)).toBeLessThan(shrinkAt(SHRINK_MS / 2) - shrinkAt((SHRINK_MS * 3) / 4));
  });
});
