import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { objectMeshes } from '../../../src/components/desk/scene/shapes';
import { boundsOf, sub, type Vec2, type Vec3 } from '../../../src/lib/desk/geometry';
import { DESK_OBJECTS } from '../../../src/lib/desk/layout';
import { box, cylinder, extrusion, lathe, partPoints, sphere, type Part } from '../../../src/lib/desk/parts';

const triangles = (geometry: BufferGeometry): number =>
  (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;

function drawnBounds(geometry: BufferGeometry): { min: Vec3; max: Vec3 } {
  geometry.computeBoundingBox();
  const drawn = geometry.boundingBox;
  if (drawn === null) throw new Error('No bounding box.');
  return { min: [drawn.min.x, drawn.min.y, drawn.min.z], max: [drawn.max.x, drawn.max.y, drawn.max.z] };
}

function only<T>(items: readonly T[]): T {
  expect(items).toHaveLength(1);
  const [item] = items;
  if (item === undefined) throw new Error('Nothing there.');
  return item;
}

const CUP: Vec2[] = [
  [0, 0],
  [0.03, 0],
  [0.028, 0.006],
  [0.008, 0.012],
  [0.007, 0.03],
  [0.026, 0.06],
  [0.024, 0.06],
  [0.002, 0.035],
  [0, 0.035],
];
const BLADE: Vec2[] = [
  [-0.04, 0],
  [0.04, 0],
  [0.043, 0.16],
  [0.03, 0.2],
  [-0.03, 0.2],
  [-0.043, 0.16],
];

const SAMPLES: readonly (readonly [string, Part])[] = [
  ['box', box('paper', [0.2, 0.1, 0.05], [0.1, 0.2, 0], { turn: [10, 20, 30] })],
  ['bevelled box', box('laptopBody', [0.3, 0.015, 0.2], [0, 0.0075, 0], { bevel: 0.003, turn: [0, 15, 0] })],
  ['cylinder', cylinder('lampBody', { radiusTop: 0.01, radiusBottom: 0.02, height: 0.1 }, [0, 0.05, 0], { turn: [0, 0, 40] })],
  ['sphere', sphere('ball', 0.037, [0, 0.037, 0])],
  ['lathe', lathe('trophy', CUP, [0.1, 0, 0], { turn: [0, 0, 25] })],
  ['extrusion', extrusion('batBlade', BLADE, 0.03, [0, 0.1, 0], { chamfer: 0.004, turn: [-12, 0, 0] })],
];

describe('shapes as the scene draws them', () => {
  it.each(SAMPLES)('draws a %s inside the outline the framing measures, and fills it', (_, part) => {
    const { geometry } = only(objectMeshes([part]));
    const drawn = drawnBounds(geometry);
    const { min, max } = boundsOf(partPoints(part));
    const slack = 0.01 * Math.max(...sub(max, min));
    for (const axis of [0, 1, 2] as const) {
      expect(drawn.min[axis]).toBeGreaterThanOrEqual(min[axis] - slack);
      expect(drawn.max[axis]).toBeLessThanOrEqual(max[axis] + slack);
      expect(drawn.min[axis]).toBeLessThanOrEqual(min[axis] + slack);
      expect(drawn.max[axis]).toBeGreaterThanOrEqual(max[axis] - slack);
    }
  });

  it('draws a crumpled ball inside its outline, dented in and never out', () => {
    const part = sphere('paperBall', 0.03, [0, 0.03, 0], { crumpled: true, turn: [20, 35, 0] });
    const drawn = drawnBounds(only(objectMeshes([part])).geometry);
    const { min, max } = boundsOf(partPoints(part));
    for (const axis of [0, 1, 2] as const) {
      expect(drawn.min[axis]).toBeGreaterThanOrEqual(min[axis] - 1e-6);
      expect(drawn.max[axis]).toBeLessThanOrEqual(max[axis] + 1e-6);
    }
  });

  it('gives every shape a normal at every corner', () => {
    for (const [, part] of SAMPLES) {
      const { geometry } = only(objectMeshes([part]));
      expect(geometry.getAttribute('normal').count).toBe(geometry.getAttribute('position').count);
    }
  });
});

describe('merged objects', () => {
  const parts = [
    box('paper', [1, 1, 1], [0, 0.5, 0]),
    cylinder('ink', { radiusTop: 0.1, radiusBottom: 0.1, height: 0.2 }, [5, 0.1, 0]),
    box('paper', [1, 1, 1], [2, 0.5, 0], { turn: [0, 90, 0] }),
  ];

  it('draws an object as one mesh per material, in the order the materials first appear', () => {
    const meshes = objectMeshes(parts);
    expect(meshes.map(({ material }) => material)).toEqual(['paper', 'ink']);
    const paper = meshes[0]?.geometry;
    if (paper === undefined) throw new Error('No paper mesh.');
    expect(triangles(paper)).toBe(24);
  });

  it('moves and turns each part into place before merging', () => {
    const paper = objectMeshes(parts)[0]?.geometry;
    if (paper === undefined) throw new Error('No paper mesh.');
    const { min, max } = drawnBounds(paper);
    const expected = boundsOf(parts.filter(({ material }) => material === 'paper').flatMap(partPoints));
    for (const axis of [0, 1, 2] as const) {
      expect(min[axis]).toBeCloseTo(expected.min[axis], 6);
      expect(max[axis]).toBeCloseTo(expected.max[axis], 6);
    }
  });

  it('draws the whole desk in 5,000 triangles or fewer (DESIGN.md §7)', () => {
    const total = DESK_OBJECTS.reduce(
      (sum, { parts }) => sum + objectMeshes(parts).reduce((inner, { geometry }) => inner + triangles(geometry), 0),
      0,
    );
    expect(total).toBeLessThanOrEqual(5000);
  });

  it('draws each object in a few meshes, one per material', () => {
    for (const { id, parts } of DESK_OBJECTS) {
      const meshes = objectMeshes(parts);
      expect(meshes.length, id).toBe(new Set(parts.map(({ material }) => material)).size);
      expect(meshes.length, id).toBeLessThanOrEqual(4);
    }
  });

  it('keeps texture coordinates only where every part of a material has them', () => {
    const screen = only(objectMeshes([box('laptopScreen', [0.26, 0.16, 0.001], [0, 0, 0], { glow: 'screen' })]));
    expect(screen.geometry.hasAttribute('uv')).toBe(true);
    const mixed = only(objectMeshes([box('paper', [1, 1, 1], [0, 0, 0]), lathe('paper', CUP, [2, 0, 0])]));
    expect(mixed.geometry.hasAttribute('uv')).toBe(false);
  });
});
