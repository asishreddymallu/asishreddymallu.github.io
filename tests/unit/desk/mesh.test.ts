import { describe, expect, it } from 'vitest';
import type { Vec2, Vec3 } from '../../../src/lib/desk/geometry';
import {
  bevelledBox,
  extrusionMesh,
  insetPolygon,
  latheMesh,
  signedArea,
  triangleCount,
  triangulate,
  type Mesh,
} from '../../../src/lib/desk/mesh';

// ---- Helpers: read a mesh back as triangles ----

type Triangle = readonly [Vec3, Vec3, Vec3];

function corners(values: Float32Array, triangle: number): Triangle {
  const at = (corner: number): Vec3 => {
    const start = triangle * 9 + corner * 3;
    return [values[start] ?? Number.NaN, values[start + 1] ?? Number.NaN, values[start + 2] ?? Number.NaN];
  };
  return [at(0), at(1), at(2)];
}

const triangles = (mesh: Mesh): Triangle[] =>
  Array.from({ length: triangleCount(mesh) }, (_, index) => corners(mesh.positions, index));
const normalsOf = (mesh: Mesh): Triangle[] =>
  Array.from({ length: triangleCount(mesh) }, (_, index) => corners(mesh.normals, index));

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crossOf = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dotOf = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The volume a closed mesh holds: positive when every face winds outward. */
const volumeOf = (mesh: Mesh): number =>
  triangles(mesh).reduce((sum, [a, b, c]) => sum + dotOf(a, crossOf(b, c)) / 6, 0);

function boundsOf(mesh: Mesh): { min: Vec3; max: Vec3 } {
  const points = triangles(mesh).flat();
  const pick = (axis: 0 | 1 | 2, choose: (...values: number[]) => number) => choose(...points.map((p) => p[axis]));
  return {
    min: [pick(0, Math.min), pick(1, Math.min), pick(2, Math.min)],
    max: [pick(0, Math.max), pick(1, Math.max), pick(2, Math.max)],
  };
}

/** Every edge is shared by exactly two triangles that run along it in opposite directions: no holes, no flipped faces. */
function expectClosed(mesh: Mesh): void {
  // Rounded to a micrometre; adding 0 turns −0 into 0, so a corner on the axis has one key.
  const key = (p: Vec3) => p.map((value) => String(Math.round(value * 1e6) + 0)).join(',');
  const edges = new Map<string, number>();
  for (const triangle of triangles(mesh)) {
    for (let i = 0; i < 3; i += 1) {
      const from = key(triangle[i] ?? [0, 0, 0]);
      const to = key(triangle[(i + 1) % 3] ?? [0, 0, 0]);
      edges.set(`${from}>${to}`, (edges.get(`${from}>${to}`) ?? 0) + 1);
    }
  }
  for (const [edge, count] of edges) {
    const [from, to] = edge.split('>');
    expect(count, edge).toBe(1);
    expect(edges.get(`${to}>${from}`), `the edge back along ${edge}`).toBe(1);
  }
}

/** Each corner's normal is a unit vector on the side its triangle faces, so lighting and culling agree. */
function expectNormalsFaceOut(mesh: Mesh): void {
  const normals = normalsOf(mesh);
  triangles(mesh).forEach(([a, b, c], index) => {
    const face = crossOf(minus(b, a), minus(c, a));
    for (const normal of normals[index] ?? []) {
      expect(Math.hypot(...normal)).toBeCloseTo(1, 5);
      expect(dotOf(face, normal), `triangle ${index}`).toBeGreaterThan(0);
    }
  });
}

const expectNear = (actual: Vec3, expected: Vec3, digits = 6) => {
  for (const axis of [0, 1, 2] as const) expect(actual[axis]).toBeCloseTo(expected[axis], digits);
};

// ---- Outlines ----

const SQUARE: Vec2[] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];
/** Three unit squares in an L: concave at (1, 1). */
const ELL: Vec2[] = [
  [0, 0],
  [2, 0],
  [2, 1],
  [1, 1],
  [1, 2],
  [0, 2],
];

describe('outlines', () => {
  it('measures signed area: positive counterclockwise', () => {
    expect(signedArea(SQUARE)).toBeCloseTo(4, 9);
    expect(signedArea([...SQUARE].reverse())).toBeCloseTo(-4, 9);
  });

  it('splits a convex outline into triangles that cover it', () => {
    const found = triangulate(SQUARE);
    expect(found).toHaveLength(2);
    const area = found.reduce((sum, [a, b, c]) => sum + signedArea([SQUARE[a], SQUARE[b], SQUARE[c]] as Vec2[]), 0);
    expect(area).toBeCloseTo(4, 9);
  });

  it('splits a concave outline without covering the notch', () => {
    const found = triangulate(ELL);
    expect(found).toHaveLength(4);
    for (const [a, b, c] of found) expect(signedArea([ELL[a], ELL[b], ELL[c]] as Vec2[])).toBeGreaterThan(0);
    const area = found.reduce((sum, [a, b, c]) => sum + signedArea([ELL[a], ELL[b], ELL[c]] as Vec2[]), 0);
    expect(area).toBeCloseTo(3, 9);
  });

  it('skips points that sit on a straight edge', () => {
    const withMiddles: Vec2[] = [
      [-1, -1],
      [0, -1],
      [1, -1],
      [1, 1],
      [0, 1],
      [-1, 1],
    ];
    const found = triangulate(withMiddles);
    const area = found.reduce(
      (sum, [a, b, c]) => sum + signedArea([withMiddles[a], withMiddles[b], withMiddles[c]] as Vec2[]),
      0,
    );
    expect(area).toBeCloseTo(4, 9);
  });

  it('refuses an outline that winds clockwise', () => {
    expect(() => triangulate([...ELL].reverse())).toThrow(/counterclockwise/);
  });

  it('insets an outline evenly, corners mitred', () => {
    const inset = insetPolygon(SQUARE, 0.1);
    expect(inset).toHaveLength(4);
    inset.forEach((point, index) => {
      const [x, y] = SQUARE[index] ?? [0, 0];
      expect(point[0]).toBeCloseTo(x * 0.9, 9);
      expect(point[1]).toBeCloseTo(y * 0.9, 9);
    });
  });
});

// ---- Bevelled box ----

describe('bevelled box', () => {
  const mesh = bevelledBox([2, 2, 2], 0.1);

  it('has six faces, twelve bevelled edges and eight cut corners', () => {
    expect(triangleCount(mesh)).toBe(6 * 2 + 12 * 2 + 8);
  });

  it('fills exactly its box', () => {
    const { min, max } = boundsOf(mesh);
    expectNear(min, [-1, -1, -1]);
    expectNear(max, [1, 1, 1]);
  });

  it('is closed, wound outward, and holds a cube less its bevels', () => {
    expectClosed(mesh);
    expectNormalsFaceOut(mesh);
    // Faces, edges and corners as pyramids from the centre (side 2, bevel b = 0.1).
    const b = 0.1;
    const expected = 2 * (2 - 2 * b) ** 2 + 4 * b * (2 - 2 * b) * (2 - b) + (4 / 3) * b * b * (3 - 2 * b);
    expect(volumeOf(mesh)).toBeCloseTo(expected, 5);
  });

  it('refuses a bevel that would meet itself', () => {
    expect(() => bevelledBox([0.1, 1, 1], 0.05)).toThrow(/bevel/);
    expect(() => bevelledBox([1, 1, 1], 0)).toThrow(/bevel/);
  });
});

// ---- Lathe ----

describe('lathe', () => {
  /** A solid cylinder: in along the bottom, up the side, back along the top. */
  const CYLINDER: Vec2[] = [
    [0, 0],
    [1, 0],
    [1, 2],
    [0, 2],
  ];
  const SEGMENTS = 16;

  it('spins a profile round the vertical axis into a closed solid', () => {
    const mesh = latheMesh(CYLINDER, SEGMENTS);
    expect(triangleCount(mesh)).toBe(4 * SEGMENTS);
    expectClosed(mesh);
    expectNormalsFaceOut(mesh);
    const polygonArea = (SEGMENTS / 2) * Math.sin((2 * Math.PI) / SEGMENTS);
    expect(volumeOf(mesh)).toBeCloseTo(polygonArea * 2, 5);
    const { min, max } = boundsOf(mesh);
    expectNear(min, [-1, 0, -1]);
    expectNear(max, [1, 2, 1]);
  });

  it('winds the same way whichever way round the profile is given', () => {
    expect(volumeOf(latheMesh([...CYLINDER].reverse(), SEGMENTS))).toBeCloseTo(
      volumeOf(latheMesh(CYLINDER, SEGMENTS)),
      9,
    );
  });

  it('shades smoothly round the axis and keeps sharp corners in the profile sharp', () => {
    const mesh = latheMesh(CYLINDER, SEGMENTS);
    const normals = normalsOf(mesh);
    triangles(mesh).forEach(([a, b, c], index) => {
      const face = crossOf(minus(b, a), minus(c, a));
      const onSide = Math.abs(face[1]) < 1e-3 * Math.hypot(...face);
      [a, b, c].forEach(([x, , z], corner) => {
        const normal = normals[index]?.[corner] ?? [0, 0, 0];
        // The side's normals point straight out from the axis; the ends' straight up or down.
        expectNear(normal, onSide ? [x, 0, z] : [0, Math.sign(face[1]), 0], 5);
      });
    });
  });

  it('shades a curved profile smoothly where its steps turn gently', () => {
    const STEPS = 8;
    const dome: Vec2[] = [
      [0, 0],
      ...Array.from({ length: STEPS + 1 }, (_, i): Vec2 => {
        const angle = (Math.PI / 2) * (i / STEPS);
        return [Math.cos(angle), Math.sin(angle)];
      }),
    ];
    const mesh = latheMesh(dome, SEGMENTS);
    expectClosed(mesh);
    expectNormalsFaceOut(mesh);
    const normals = normalsOf(mesh);
    // On the dome every corner's normal points away from the centre, as on a sphere.
    triangles(mesh).forEach((triangle, index) => {
      triangle.forEach((corner, which) => {
        if (corner[1] <= 0) return;
        const length = Math.hypot(...corner);
        expect(dotOf(normals[index]?.[which] ?? [0, 0, 0], [corner[0] / length, corner[1] / length, corner[2] / length])).toBeGreaterThan(0.99);
      });
    });
  });

  it('spins a thin wall, up the outside and down the inside, into a closed shell', () => {
    const bin: Vec2[] = [
      [0, 0],
      [1, 0],
      [1.2, 2],
      [1.1, 2],
      [0.9, 0.1],
      [0, 0.1],
    ];
    const mesh = latheMesh(bin, SEGMENTS);
    expectClosed(mesh);
    expectNormalsFaceOut(mesh);
    expect(volumeOf(mesh)).toBeGreaterThan(0);
  });

  it('refuses a profile with too few points, segments or a negative radius', () => {
    expect(() => latheMesh([[1, 0]], SEGMENTS)).toThrow(/profile/);
    expect(() => latheMesh(CYLINDER, 2)).toThrow(/segments/);
    expect(() => latheMesh([[0, 0], [-1, 0], [0, 1]], SEGMENTS)).toThrow(/radius/);
  });
});

// ---- Extrusion ----

describe('extrusion', () => {
  it('pushes an outline along z into a closed slab', () => {
    const mesh = extrusionMesh(ELL, 0.5);
    expect(triangleCount(mesh)).toBe(ELL.length * 2 + 2 * (ELL.length - 2));
    expectClosed(mesh);
    expectNormalsFaceOut(mesh);
    expect(volumeOf(mesh)).toBeCloseTo(3 * 0.5, 6);
    const { min, max } = boundsOf(mesh);
    expectNear(min, [0, 0, -0.25]);
    expectNear(max, [2, 2, 0.25]);
  });

  it('cuts its front and back edges at 45° when chamfered, staying inside its box', () => {
    const chamfer = 0.1;
    const mesh = extrusionMesh(SQUARE, 1, chamfer);
    expect(triangleCount(mesh)).toBe(4 * 2 + 2 * 4 * 2 + 2 * 2);
    expectClosed(mesh);
    expectNormalsFaceOut(mesh);
    const [full, inner] = [4, (2 - 2 * chamfer) ** 2];
    const frustum = (chamfer / 3) * (full + inner + Math.sqrt(full * inner));
    expect(volumeOf(mesh)).toBeCloseTo(full * (1 - 2 * chamfer) + 2 * frustum, 6);
    const { min, max } = boundsOf(mesh);
    expectNear(min, [-1, -1, -0.5]);
    expectNear(max, [1, 1, 0.5]);
  });

  it('winds the same way whichever way round the outline is given', () => {
    expect(volumeOf(extrusionMesh([...ELL].reverse(), 0.5, 0.05))).toBeCloseTo(
      volumeOf(extrusionMesh(ELL, 0.5, 0.05)),
      9,
    );
  });

  it('shades rounded corners smoothly and square corners sharply', () => {
    const STEPS = 6;
    // A square with its top right corner rounded.
    const rounded: Vec2[] = [
      [-1, -1],
      [1, -1],
      ...Array.from({ length: STEPS + 1 }, (_, i): Vec2 => {
        const angle = (Math.PI / 2) * (i / STEPS);
        return [0.5 + 0.5 * Math.cos(angle), 0.5 + 0.5 * Math.sin(angle)];
      }),
      [-1, 1],
    ];
    const mesh = extrusionMesh(rounded, 1);
    expectClosed(mesh);
    expectNormalsFaceOut(mesh);
    const normals = normalsOf(mesh);
    const wallNormalsAt = (x: number, y: number): Vec3[] =>
      triangles(mesh).flatMap((triangle, index) =>
        triangle.flatMap((corner, which): Vec3[] => {
          const normal = normals[index]?.[which] ?? [0, 0, 0];
          const onWall = Math.abs(normal[2]) < 1e-6;
          return onWall && Math.abs(corner[0] - x) < 1e-6 && Math.abs(corner[1] - y) < 1e-6 ? [normal] : [];
        }),
      );
    // At the square corner (-1, -1) the two walls keep their own normals.
    const square = wallNormalsAt(-1, -1);
    expect(square.some(([x]) => x < -0.99)).toBe(true);
    expect(square.some(([, y]) => y < -0.99)).toBe(true);
    // Round the curve, the walls meeting at each step share one normal.
    const angle = Math.PI / 4;
    const middle = wallNormalsAt(0.5 + 0.5 * Math.cos(angle), 0.5 + 0.5 * Math.sin(angle));
    expect(middle.length).toBeGreaterThan(0);
    for (const normal of middle) expectNear(normal, [Math.cos(angle), Math.sin(angle), 0], 5);
  });

  it('refuses a chamfer too deep for its depth', () => {
    expect(() => extrusionMesh(SQUARE, 0.1, 0.05)).toThrow(/chamfer/);
  });
});
