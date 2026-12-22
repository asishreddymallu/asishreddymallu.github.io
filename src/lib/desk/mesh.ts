/**
 * Meshes for the desk's code-built shapes, as plain arrays: a box with
 * bevelled edges, a lathe (a profile spun round the vertical axis) and an
 * extrusion (an outline pushed along z, its front and back edges chamfered).
 * No three.js, so Node and the tests build and measure them as the scene does;
 * src/components/desk/scene/shapes.ts turns them into BufferGeometry.
 *
 * Shading is low-poly but not faceted everywhere: where a profile or outline
 * turns gently its steps share one normal, a smooth curve; where it turns
 * sharply each side keeps its own, a crisp edge.
 */
import { add, cross, dot, normalize, scale, sub, type Vec2, type Vec3 } from './geometry.ts';

/** Unindexed triangles: three corners of three numbers each, and a normal for every corner. */
export interface Mesh {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
}

type Three<T> = readonly [T, T, T];
interface Triangle {
  readonly corners: Three<Vec3>;
  readonly normals: Three<Vec3>;
}

/** Turns gentler than this are shaded as one smooth curve; sharper ones keep a crisp edge. */
const CREASE_DEGREES = 35;
const CREASE_COS = Math.cos((CREASE_DEGREES * Math.PI) / 180);
/** Twice a triangle's area, in square metres, below which it is a sliver at the axis and is dropped. */
const SLIVER = 1e-14;
/** Twice a triangle's area below which three outline points count as one straight line. */
const STRAIGHT = 1e-12;

export const triangleCount = (mesh: Mesh): number => mesh.positions.length / 9;

/** Triangles as a mesh, each wound to face the way its normals point; slivers dropped. */
function meshOf(triangles: readonly Triangle[]): Mesh {
  const kept = triangles.flatMap(({ corners: [a, b, c], normals: [na, nb, nc] }): Triangle[] => {
    const face = cross(sub(b, a), sub(c, a));
    if (Math.hypot(...face) < SLIVER) return [];
    return dot(face, add(add(na, nb), nc)) >= 0
      ? [{ corners: [a, b, c], normals: [na, nb, nc] }]
      : [{ corners: [a, c, b], normals: [na, nc, nb] }];
  });
  return {
    positions: Float32Array.from(kept.flatMap(({ corners }) => corners.flat())),
    normals: Float32Array.from(kept.flatMap(({ normals }) => normals.flat())),
  };
}

/** Two triangles over four corners in turn round a quad, each corner with its own normal. */
function quad(corners: readonly [Vec3, Vec3, Vec3, Vec3], normals: readonly [Vec3, Vec3, Vec3, Vec3]): Triangle[] {
  const [a, b, c, d] = corners;
  const [na, nb, nc, nd] = normals;
  return [
    { corners: [a, b, c], normals: [na, nb, nc] },
    { corners: [a, c, d], normals: [na, nc, nd] },
  ];
}

const flatQuad = (corners: readonly [Vec3, Vec3, Vec3, Vec3], normal: Vec3): Triangle[] =>
  quad(corners, [normal, normal, normal, normal]);

// ---- Outlines in a plane ----

/** Twice the signed area of the triangle o, a, b: positive when it turns counterclockwise. */
const turn = (o: Vec2, a: Vec2, b: Vec2): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** The area an outline encloses: positive when it winds counterclockwise. */
export function signedArea(points: readonly Vec2[]): number {
  const twice = points.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = points[(index + 1) % points.length] ?? [x, y];
    return sum + x * nextY - nextX * y;
  }, 0);
  return twice / 2;
}

function pointAt<T>(points: readonly T[], index: number): T {
  const point = points[((index % points.length) + points.length) % points.length];
  if (point === undefined) throw new Error('No points.');
  return point;
}

/** The unit normal on the right of the step from a to b: outward for an outline that winds counterclockwise. */
function stepNormal(a: Vec2, b: Vec2): Vec2 {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = Math.hypot(dx, dy);
  if (length === 0) throw new Error('An outline or profile has the same point twice in a row.');
  return [dy / length, -dx / length];
}

/**
 * For each step along a path, its outward normal at its start and at its
 * end: shared with the neighbouring step where the path turns gently, its own
 * where it turns sharply.
 */
function stepEnds(path: readonly Vec2[], closed: boolean): [Vec2, Vec2][] {
  const count = closed ? path.length : path.length - 1;
  const normals = Array.from({ length: count }, (_, index) => stepNormal(pointAt(path, index), pointAt(path, index + 1)));
  const blend = (other: Vec2 | undefined, own: Vec2): Vec2 => {
    if (other === undefined || other[0] * own[0] + other[1] * own[1] < CREASE_COS) return own;
    const [x, y] = [other[0] + own[0], other[1] + own[1]];
    const length = Math.hypot(x, y);
    return [x / length, y / length];
  };
  return normals.map((own, index): [Vec2, Vec2] => {
    const before = closed || index > 0 ? pointAt(normals, index - 1) : undefined;
    const after = closed || index < count - 1 ? pointAt(normals, index + 1) : undefined;
    return [blend(before, own), blend(after, own)];
  });
}

/** An outline moved `distance` inward along its sides, its corners mitred. It must wind counterclockwise. */
export function insetPolygon(polygon: readonly Vec2[], distance: number): Vec2[] {
  const normals = polygon.map((point, index) => stepNormal(point, pointAt(polygon, index + 1)));
  return polygon.map(([x, y], index): Vec2 => {
    const before = pointAt(normals, index - 1);
    const after = pointAt(normals, index);
    const mitre = distance / (1 + before[0] * after[0] + before[1] * after[1]);
    return [x - mitre * (before[0] + after[0]), y - mitre * (before[1] + after[1])];
  });
}

function isInside(point: Vec2, a: Vec2, b: Vec2, c: Vec2): boolean {
  return turn(a, b, point) >= 0 && turn(b, c, point) >= 0 && turn(c, a, point) >= 0;
}

/** Of the points left, one whose corner can be cut off: convex with nothing inside it, or else one on a straight line. */
function findEar(polygon: readonly Vec2[], left: readonly number[]): number {
  const corner = (k: number): Three<Vec2> => [
    pointAt(polygon, pointAt(left, k - 1)),
    pointAt(polygon, pointAt(left, k)),
    pointAt(polygon, pointAt(left, k + 1)),
  ];
  const ear = left.findIndex((_, k) => {
    const [a, b, c] = corner(k);
    if (turn(a, b, c) <= STRAIGHT) return false;
    return left.every((index, j) => Math.abs(j - k) <= 1 || Math.abs(j - k) === left.length - 1 || !isInside(pointAt(polygon, index), a, b, c));
  });
  if (ear !== -1) return ear;
  return left.findIndex((_, k) => Math.abs(turn(...corner(k))) <= STRAIGHT);
}

/**
 * Splits an outline that winds counterclockwise into triangles, as indexes
 * into it, by cutting off one ear at a time. Points on a straight edge are
 * cut off with no triangle of their own.
 */
export function triangulate(polygon: readonly Vec2[]): [number, number, number][] {
  if (polygon.length < 3) throw new Error('An outline needs three points or more.');
  if (signedArea(polygon) <= 0) throw new Error('Only outlines that wind counterclockwise can be split.');
  const found: [number, number, number][] = [];
  let left = polygon.map((_, index) => index);
  while (left.length > 3) {
    const ear = findEar(polygon, left);
    if (ear === -1) throw new Error('An outline crosses itself, so it cannot be split; it must wind counterclockwise.');
    const [a, b, c] = [pointAt(left, ear - 1), pointAt(left, ear), pointAt(left, ear + 1)];
    if (turn(pointAt(polygon, a), pointAt(polygon, b), pointAt(polygon, c)) > STRAIGHT) found.push([a, b, c]);
    left = left.filter((_, k) => k !== ear);
  }
  const [a, b, c] = [pointAt(left, 0), pointAt(left, 1), pointAt(left, 2)];
  if (turn(pointAt(polygon, a), pointAt(polygon, b), pointAt(polygon, c)) > STRAIGHT) found.push([a, b, c]);
  return found;
}

// ---- Bevelled box ----

const AXES = [0, 1, 2] as const;
const SIGNS = [-1, 1] as const;
const axisUnit = (axis: number, sign: number): Vec3 => [axis === 0 ? sign : 0, axis === 1 ? sign : 0, axis === 2 ? sign : 0];

/**
 * A box `size` across, centred on the origin, every edge cut back `bevel` on
 * both faces at 45°: six faces, twelve bevels and eight corner triangles.
 */
export function bevelledBox(size: Vec3, bevel: number): Mesh {
  if (!(bevel > 0) || 2 * bevel >= Math.min(...size)) {
    throw new Error('A bevel must be wider than nothing and narrower than half the box’s smallest side.');
  }
  const half = scale(size, 0.5);
  /** The box's corner on the side `signs`, cut back onto its face across `axis`. */
  const point = (signs: Vec3, axis: number): Vec3 => [
    signs[0] * (axis === 0 ? half[0] : half[0] - bevel),
    signs[1] * (axis === 1 ? half[1] : half[1] - bevel),
    signs[2] * (axis === 2 ? half[2] : half[2] - bevel),
  ];
  /** Signs with `first` on axis u, `second` on axis v and `third` on the remaining axis. */
  const signsOn = (u: number, first: number, v: number, second: number, third: number): Vec3 =>
    [0, 1, 2].map((axis) => (axis === u ? first : axis === v ? second : third)) as unknown as Vec3;

  const faces = AXES.flatMap((axis) => {
    const [u, v] = AXES.filter((other) => other !== axis) as unknown as [number, number];
    return SIGNS.flatMap((sign) => {
      const corner = (a: number, b: number) => point(signsOn(u, a, v, b, sign), axis);
      return flatQuad([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], axisUnit(axis, sign));
    });
  });
  const edges = AXES.flatMap((along) => {
    const [u, v] = AXES.filter((other) => other !== along) as unknown as [number, number];
    return SIGNS.flatMap((su) =>
      SIGNS.flatMap((sv) => {
        const at = (end: number, face: number) => point(signsOn(u, su, v, sv, end), face);
        const normal = normalize(add(axisUnit(u, su), axisUnit(v, sv)));
        return flatQuad([at(-1, u), at(-1, v), at(1, v), at(1, u)], normal);
      }),
    );
  });
  const corners = SIGNS.flatMap((sx) =>
    SIGNS.flatMap((sy) =>
      SIGNS.map((sz): Triangle => {
        const signs: Vec3 = [sx, sy, sz];
        const normal = normalize(signs);
        return { corners: [point(signs, 0), point(signs, 1), point(signs, 2)], normals: [normal, normal, normal] };
      }),
    ),
  );
  return meshOf([...faces, ...edges, ...corners]);
}

// ---- Lathe ----

/** The profile walked counterclockwise round its cross-section (closed along the axis), so outward is on its right. */
function outwardProfile(profile: readonly Vec2[]): readonly Vec2[] {
  const first = pointAt(profile, 0);
  const last = pointAt(profile, -1);
  const closed: Vec2[] = [...profile, [0, last[1]], [0, first[1]]];
  return signedArea(closed) >= 0 ? profile : [...profile].reverse();
}

/**
 * A profile of [radius, height] points spun round the vertical axis in
 * `segments` steps: a cup, a bin, a lamp's base. A profile that starts or
 * ends on the axis closes there; a wall walks up one side and down the other.
 * Either direction round the profile gives the same solid.
 */
export function latheMesh(profile: readonly Vec2[], segments: number): Mesh {
  if (profile.length < 2) throw new Error('A lathe profile needs two points or more.');
  if (!Number.isInteger(segments) || segments < 3) throw new Error('A lathe needs three segments or more round its axis.');
  if (profile.some(([radius]) => radius < 0)) throw new Error('A lathe profile stays on one side of its axis: no negative radius.');
  const path = outwardProfile(profile);
  const angles = Array.from({ length: segments + 1 }, (_, index) => (2 * Math.PI * (index % segments)) / segments);
  const spin = ([radius, height]: Vec2, angle: number): Vec3 => [radius * Math.cos(angle), height, radius * Math.sin(angle)];

  const triangles = stepEnds(path, false).flatMap(([start, end], step) => {
    const [from, to] = [pointAt(path, step), pointAt(path, step + 1)];
    return angles.slice(0, -1).flatMap((angle, index) => {
      const next = pointAt(angles, index + 1);
      return quad(
        [spin(from, angle), spin(from, next), spin(to, next), spin(to, angle)],
        [spin(start, angle), spin(start, next), spin(end, next), spin(end, angle)],
      );
    });
  });
  return meshOf(triangles);
}

// ---- Extrusion ----

/**
 * An outline in the x-y plane pushed `depth` along z, centred on the origin.
 * With a chamfer, its front and back edges are cut back that far at 45°.
 * Either winding gives the same solid.
 */
export function extrusionMesh(outline: readonly Vec2[], depth: number, chamfer = 0): Mesh {
  if (outline.length < 3) throw new Error('An outline needs three points or more.');
  if (chamfer < 0 || 2 * chamfer >= depth) throw new Error('A chamfer must be less than half the extrusion’s depth.');
  const ring = signedArea(outline) > 0 ? outline : [...outline].reverse();
  const face = chamfer > 0 ? insetPolygon(ring, chamfer) : ring;
  const half = depth / 2;
  const wall = half - chamfer;
  const ends = stepEnds(ring, true);
  const at = ([x, y]: Vec2, z: number): Vec3 => [x, y, z];
  /** A wall's normal, leant toward the front (1) or back (−1) by 45° on a chamfer. */
  const lean = ([x, y]: Vec2, toward: number): Vec3 => normalize([x, y, toward]);

  const walls = ends.flatMap(([start, end], index) => {
    const [from, to] = [pointAt(ring, index), pointAt(ring, index + 1)];
    return quad(
      [at(from, -wall), at(to, -wall), at(to, wall), at(from, wall)],
      [lean(start, 0), lean(end, 0), lean(end, 0), lean(start, 0)],
    );
  });
  const bevels =
    chamfer > 0
      ? SIGNS.flatMap((side) =>
          ends.flatMap(([start, end], index) =>
            quad(
              [
                at(pointAt(ring, index), side * wall),
                at(pointAt(ring, index + 1), side * wall),
                at(pointAt(face, index + 1), side * half),
                at(pointAt(face, index), side * half),
              ],
              [lean(start, side), lean(end, side), lean(end, side), lean(start, side)],
            ),
          ),
        )
      : [];
  const pieces = triangulate(face);
  const caps = SIGNS.flatMap((side) =>
    pieces.map(([a, b, c]): Triangle => {
      const normal: Vec3 = [0, 0, side];
      return {
        corners: [at(pointAt(face, a), side * half), at(pointAt(face, b), side * half), at(pointAt(face, c), side * half)],
        normals: [normal, normal, normal],
      };
    }),
  );
  return meshOf([...walls, ...bevels, ...caps]);
}
