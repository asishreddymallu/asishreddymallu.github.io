import { Euler, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { boundsOf, rotateEuler, type Vec2, type Vec3 } from '../../../src/lib/desk/geometry';
import {
  box,
  CRUMPLE_DEPTH,
  crumpleScale,
  cylinder,
  extrusion,
  lathe,
  partPoints,
  placePoints,
  sphere,
  tiltX,
} from '../../../src/lib/desk/parts';

const RADIAN = Math.PI / 180;

function expectNear(actual: Vec3, expected: Vec3, digits = 9): void {
  for (const axis of [0, 1, 2] as const) expect(actual[axis]).toBeCloseTo(expected[axis], digits);
}

describe('rotateEuler', () => {
  it.each([
    [[1, 2, 3], [0.3, -1.1, 2.2]],
    [[-0.5, 0.25, 4], [-2.9, 0.4, -0.7]],
    [[0, 1, 0], [-28 * RADIAN, 0, 4 * RADIAN]],
  ] as const)('turns %j by %j as three.js does', (v, angles) => {
    const [x, y, z] = angles;
    const three = new Vector3(...v).applyEuler(new Euler(x, y, z, 'XYZ'));
    expectNear(rotateEuler(v, angles), [three.x, three.y, three.z]);
  });
});

describe('parts', () => {
  it('measures a box by its corners, turned and moved', () => {
    const part = box('paper', [2, 1, 0.5], [10, 0, 0], { turn: [0, 0, 90] });
    const { min, max } = boundsOf(partPoints(part));
    expectNear(min, [9.5, -1, -0.25]);
    expectNear(max, [10.5, 1, 0.25]);
  });

  it('measures an upright cylinder exactly, by the rims of its ends', () => {
    const part = cylinder('bin', { radiusTop: 0.5, radiusBottom: 0.25, height: 2 }, [0, 1, 0]);
    const { min, max } = boundsOf(partPoints(part));
    expectNear(min, [-0.5, 0, -0.5]);
    expectNear(max, [0.5, 2, 0.5]);
  });

  it('measures a sphere by points on it, however it is turned', () => {
    const part = sphere('ball', 0.5, [1, 0.5, 0], { turn: [30, 60, 90] });
    const points = partPoints(part);
    for (const [x, y, z] of points) expect(Math.hypot(x - 1, y - 0.5, z)).toBeCloseTo(0.5, 9);
    const { min, max } = boundsOf(points);
    expectNear(min, [0.5, 0, -0.5]);
    expectNear(max, [1.5, 1, 0.5]);
  });

  it('measures a bevelled box by the corners of the box it is cut from', () => {
    const part = box('laptopBody', [2, 1, 0.5], [0, 0, 0], { bevel: 0.05 });
    expect(part.shape).toEqual({ kind: 'box', size: [2, 1, 0.5], bevel: 0.05 });
    const { min, max } = boundsOf(partPoints(part));
    expectNear(min, [-1, -0.5, -0.25]);
    expectNear(max, [1, 0.5, 0.25]);
  });

  /** A cup: in along the foot, up a narrow stem, out to a wide rim and back to the axis. */
  const CUP: Vec2[] = [
    [0, 0],
    [0.5, 0],
    [0.2, 1],
    [0.6, 2],
    [0, 2],
  ];

  it('measures an upright lathe exactly, by the rims its profile spins', () => {
    const { min, max } = boundsOf(partPoints(lathe('trophy', CUP, [1, 0, 0])));
    expectNear(min, [0.4, 0, -0.6]);
    expectNear(max, [1.6, 2, 0.6]);
  });

  it('measures a lathe laid on its side', () => {
    const { min, max } = boundsOf(partPoints(lathe('trophy', CUP, [0, 0, 0], { turn: [0, 0, 90] })));
    expectNear(min, [-2, -0.6, -0.6]);
    expectNear(max, [0, 0.6, 0.6]);
  });

  it('measures an extrusion by its outline at the front and the back', () => {
    const outline: Vec2[] = [
      [0, 0],
      [2, 0],
      [2, 1],
      [1, 1],
      [1, 2],
      [0, 2],
    ];
    const part = extrusion('batBlade', outline, 0.4, [0, 0, 1], { chamfer: 0.05 });
    expect(part.shape).toEqual({ kind: 'extrusion', outline, depth: 0.4, chamfer: 0.05 });
    const { min, max } = boundsOf(partPoints(part));
    expectNear(min, [0, 0, 0.8]);
    expectNear(max, [2, 2, 1.2]);
  });

  it('marks the parts that glow', () => {
    expect(box('laptopScreen', [1, 1, 0.01], [0, 0, 0], { glow: 'screen' }).glow).toBe('screen');
    expect(box('paper', [1, 1, 0.01], [0, 0, 0])).not.toHaveProperty('glow');
  });

  it('places an object’s points on the desk: turned about the vertical, then moved', () => {
    expectNear(placePoints([[1, 0, 0]], [5, 0, 2], 90)[0] ?? [0, 0, 0], [5, 0, 1]);
  });

  it('tilts parts about the x axis as one rigid piece', () => {
    const upright = [
      box('batBlade', [0.1, 0.2, 0.04], [0, 0.1, 0]),
      cylinder('batGrip', { radiusTop: 0.01, radiusBottom: 0.01, height: 0.1 }, [0, 0.25, 0]),
    ];
    const tilted = tiltX(upright, -16);
    upright.forEach((part, index) => {
      const expected = partPoints(part).map((point) => rotateEuler(point, [-16 * RADIAN, 0, 0]));
      const actual = partPoints(tilted[index] ?? part);
      expected.forEach((point, i) => expectNear(actual[i] ?? [0, 0, 0], point));
    });
  });

  it('refuses to tilt a part already turned about another axis', () => {
    expect(() => tiltX([box('paper', [1, 1, 1], [0, 0, 0], { turn: [0, 10, 0] })], 5)).toThrow(/x axis/);
  });
});

describe('crumpled paper', () => {
  const directions: Vec3[] = Array.from({ length: 300 }, (_, i): Vec3 => {
    const y = 1 - (2 * (i + 0.5)) / 300;
    const across = Math.sqrt(1 - y * y);
    const angle = i * 2.399963;
    return [across * Math.cos(angle), y, across * Math.sin(angle)];
  });

  it('dents a ball inward only, never more than its crumple depth', () => {
    expect(CRUMPLE_DEPTH).toBeGreaterThan(0);
    expect(CRUMPLE_DEPTH).toBeLessThan(0.5);
    for (const direction of directions) {
      const dent = crumpleScale(direction);
      expect(dent).toBeLessThanOrEqual(1);
      expect(dent).toBeGreaterThanOrEqual(1 - CRUMPLE_DEPTH);
    }
  });

  it('dents a direction the same way each time, so shared corners stay joined', () => {
    for (const direction of directions.slice(0, 20)) {
      const nudged: Vec3 = [direction[0] + 1e-9, direction[1] - 1e-9, direction[2]];
      expect(crumpleScale(nudged)).toBe(crumpleScale(direction));
    }
  });

  it('dents different directions differently', () => {
    const dents = new Set(directions.map((direction) => crumpleScale(direction).toFixed(3)));
    expect(dents.size).toBeGreaterThan(directions.length / 2);
  });
});
