import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../../src/lib/desk/geometry';
import { signedArea, triangulate } from '../../../src/lib/desk/mesh';
import { arc, ringArc, roundedRect } from '../../../src/lib/desk/outlines';

function extents(points: readonly Vec2[]): { min: Vec2; max: Vec2 } {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return { min: [Math.min(...xs), Math.min(...ys)], max: [Math.max(...xs), Math.max(...ys)] };
}

describe('outline helpers', () => {
  it('steps round an arc, both ends included', () => {
    const points = arc([1, 2], 0.5, 0, 90, 3);
    expect(points).toHaveLength(4);
    expect(points[0]?.[0]).toBeCloseTo(1.5, 12);
    expect(points[0]?.[1]).toBeCloseTo(2, 12);
    expect(points[3]?.[0]).toBeCloseTo(1, 12);
    expect(points[3]?.[1]).toBeCloseTo(2.5, 12);
    for (const [x, y] of points) expect(Math.hypot(x - 1, y - 2)).toBeCloseTo(0.5, 12);
  });

  it('rounds a rectangle’s corners, keeping its width and height exactly', () => {
    const outline = roundedRect(0.29, 0.2, 0.012, 4);
    expect(outline).toHaveLength(4 * 5);
    expect(signedArea(outline)).toBeGreaterThan(0);
    const { min, max } = extents(outline);
    expect(min[0]).toBeCloseTo(-0.145, 12);
    expect(max[0]).toBeCloseTo(0.145, 12);
    expect(min[1]).toBeCloseTo(-0.1, 12);
    expect(max[1]).toBeCloseTo(0.1, 12);
    // The full rectangle less four corners, each a square of the radius less four thin wedges of a quarter circle.
    const corner = 0.012 ** 2 - 4 * (0.5 * 0.012 ** 2 * Math.sin(Math.PI / 8));
    expect(signedArea(outline)).toBeCloseTo(0.29 * 0.2 - 4 * corner, 12);
    expect(triangulate(outline).length).toBeGreaterThan(0);
  });

  it('refuses corners rounder than the rectangle allows', () => {
    expect(() => roundedRect(0.1, 0.05, 0.03, 4)).toThrow(/radius/);
    expect(() => roundedRect(0.1, 0.05, 0, 4)).toThrow(/radius/);
  });

  it('draws a flat C between two radii: a handle that can be split into triangles', () => {
    const handle = ringArc(0.012, 0.008, -80, 80, 6);
    expect(handle).toHaveLength(2 * 7);
    expect(signedArea(handle)).toBeGreaterThan(0);
    for (const [x, y] of handle) {
      const radius = Math.hypot(x, y);
      expect(radius).toBeGreaterThanOrEqual(0.008 - 1e-12);
      expect(radius).toBeLessThanOrEqual(0.012 + 1e-12);
    }
    const area = ((0.012 ** 2 - 0.008 ** 2) / 2) * ((160 * Math.PI) / 180);
    expect(signedArea(handle)).toBeLessThan(area);
    expect(signedArea(handle)).toBeGreaterThan(area * 0.95);
    expect(triangulate(handle)).toHaveLength(handle.length - 2);
  });
});
