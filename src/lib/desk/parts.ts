/**
 * The primitives the desk is built from, as plain data. The scene draws them
 * and the framing measures them, so what the camera fits and the link layer
 * covers is what is drawn. Metres and degrees; frames as in geometry.ts.
 */
import { add, rotateEuler, rotateY, type Vec3 } from './geometry.ts';
import type { DeskMaterial } from './palette.ts';

export type Shape =
  | { readonly kind: 'box'; readonly size: Vec3 }
  | {
      readonly kind: 'cylinder';
      readonly radiusTop: number;
      readonly radiusBottom: number;
      readonly height: number;
      /** No end caps, seen from inside too: the lamp's shade, the bin. */
      readonly open?: boolean;
    }
  | {
      readonly kind: 'sphere';
      readonly radius: number;
      /** Faceted, as screwed-up paper: drawn inside the sphere, never outside it. */
      readonly crumpled?: boolean;
    };

export type CylinderShape = Omit<Extract<Shape, { kind: 'cylinder' }>, 'kind'>;

/** What lights up: the laptop's screen, and the lamp's bulb at night. */
export type Glow = 'screen' | 'bulb';

export interface Part {
  readonly shape: Shape;
  /** The shape's centre in its object's frame. */
  readonly at: Vec3;
  /** Degrees about x, y and z, applied as three.js applies `rotation` (order XYZ). */
  readonly turn: Vec3;
  readonly material: DeskMaterial;
  readonly glow?: Glow;
}

const DEGREE = Math.PI / 180;
const NO_TURN: Vec3 = [0, 0, 0];
/** How far in a crumpled ball's corners may sit, as a share of its radius. */
export const CRUMPLE_DEPTH = 0.2;
/** Directions are rounded this finely before hashing, so corners shared by faces dent alike. */
const CRUMPLE_GRID = 1e4;

/**
 * How far out a crumpled ball's surface sits along the unit vector
 * `direction`, as a share of its radius: from 1 - CRUMPLE_DEPTH to 1, the
 * same every time for the same direction (an integer hash, not a random number).
 */
export function crumpleScale(direction: Vec3): number {
  const grid = (c: number) => Math.round(c * CRUMPLE_GRID);
  const seed = Math.imul(grid(direction[0]), 73_856_093) ^ Math.imul(grid(direction[1]), 19_349_663) ^ Math.imul(grid(direction[2]), 83_492_791);
  const mixed = Math.imul(seed ^ (seed >>> 15), 0x2c_1b_3c_6d);
  const hash = Math.imul(mixed ^ (mixed >>> 12), 0x29_7a_2d_39);
  return 1 - CRUMPLE_DEPTH * (((hash ^ (hash >>> 15)) >>> 0) / 2 ** 32);
}

/** Points around each end of a cylinder; a multiple of 4, so upright ones measure exactly. */
const RIM_POINTS = 48;
/** Points spread over a sphere; its outline is measured within 1% of the radius. */
const SPHERE_POINTS = 200;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export function box(material: DeskMaterial, size: Vec3, at: Vec3, turn: Vec3 = NO_TURN, glow?: Glow): Part {
  const shape: Shape = { kind: 'box', size };
  return glow === undefined ? { shape, at, turn, material } : { shape, at, turn, material, glow };
}

export function cylinder(material: DeskMaterial, shape: CylinderShape, at: Vec3, turn: Vec3 = NO_TURN): Part {
  return { shape: { kind: 'cylinder', ...shape }, at, turn, material };
}

export function sphere(
  material: DeskMaterial,
  radius: number,
  at: Vec3,
  { turn = NO_TURN, crumpled = false, glow }: { turn?: Vec3; crumpled?: boolean; glow?: Glow } = {},
): Part {
  const shape: Shape = crumpled ? { kind: 'sphere', radius, crumpled } : { kind: 'sphere', radius };
  return glow === undefined ? { shape, at, turn, material } : { shape, at, turn, material, glow };
}

function rim(radius: number, y: number): Vec3[] {
  return Array.from({ length: RIM_POINTS }, (_, i): Vec3 => {
    const angle = (2 * Math.PI * i) / RIM_POINTS;
    return [radius * Math.cos(angle), y, radius * Math.sin(angle)];
  });
}

/** Points on a sphere: an even spread, plus its six extremes so its box is exact. */
function spherePoints(radius: number): Vec3[] {
  const spread = Array.from({ length: SPHERE_POINTS }, (_, i): Vec3 => {
    const y = 1 - (2 * (i + 0.5)) / SPHERE_POINTS;
    const across = Math.sqrt(1 - y * y);
    const angle = GOLDEN_ANGLE * i;
    return [radius * across * Math.cos(angle), radius * y, radius * across * Math.sin(angle)];
  });
  const extremes: Vec3[] = [
    [radius, 0, 0],
    [-radius, 0, 0],
    [0, radius, 0],
    [0, -radius, 0],
    [0, 0, radius],
    [0, 0, -radius],
  ];
  return [...extremes, ...spread];
}

/** Points on a shape's outline, centred on the origin: enough to measure it from any side. */
function shapePoints(shape: Shape): Vec3[] {
  switch (shape.kind) {
    case 'box': {
      const [x, y, z] = [shape.size[0] / 2, shape.size[1] / 2, shape.size[2] / 2];
      return [-x, x].flatMap((px) => [-y, y].flatMap((py) => [-z, z].map((pz): Vec3 => [px, py, pz])));
    }
    case 'cylinder':
      return [...rim(shape.radiusTop, shape.height / 2), ...rim(shape.radiusBottom, -shape.height / 2)];
    case 'sphere':
      return spherePoints(shape.radius);
  }
}

/** A part's outline points in its object's frame. A sphere looks the same however it is turned. */
export function partPoints({ shape, at, turn }: Part): Vec3[] {
  const radians: Vec3 = [turn[0] * DEGREE, turn[1] * DEGREE, turn[2] * DEGREE];
  const points = shapePoints(shape);
  const turned = shape.kind === 'sphere' ? points : points.map((point) => rotateEuler(point, radians));
  return turned.map((point) => add(point, at));
}

/** Points in an object's frame, placed on the desk: turned `yaw` degrees about the vertical, then moved to `at`. */
export function placePoints(points: readonly Vec3[], at: Vec3, yaw: number): Vec3[] {
  return points.map((point) => add(rotateY(point, yaw * DEGREE), at));
}

/**
 * Parts tilted together `degrees` about the x axis through their frame's
 * origin, as one rigid piece: a bat leaning on the wall. Only parts turned
 * about x alone (or not at all) can be tilted this way.
 */
export function tiltX(parts: readonly Part[], degrees: number): Part[] {
  return parts.map((piece) => {
    const [x, y, z] = piece.turn;
    if (y !== 0 || z !== 0) throw new Error('tiltX only tilts parts turned about the x axis alone.');
    const at = rotateEuler(piece.at, [degrees * DEGREE, 0, 0]);
    return { ...piece, at, turn: [x + degrees, 0, 0] };
  });
}
