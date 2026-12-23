/**
 * three.js geometry for the desk's shapes (src/lib/desk/parts.ts). Round
 * shapes are drawn with their corners on the outline the framing measures, so
 * nothing is drawn outside what the camera fits and the links cover. The
 * code-built shapes come from src/lib/desk/mesh.ts.
 */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Euler,
  IcosahedronGeometry,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import type { DeskObjectId } from '../../../lib/desk/layout';
import { bevelledBox, extrusionMesh, latheMesh, type Mesh } from '../../../lib/desk/mesh';
import type { DeskMaterial } from '../../../lib/desk/palette';
import { crumpleScale, CYLINDER_SEGMENTS, type Part, type Shape, type UvRect } from '../../../lib/desk/parts';
import { radians } from './units';

/** Sides round and rows down a sphere: only the cricket ball, smooth at the size it is drawn. */
const SPHERE_SEGMENTS = 20;
const SPHERE_ROWS = 10;
/**
 * three.js starts a cylinder's circle on +z and parts.ts measures it from
 * +x; starting a quarter turn round puts every drawn corner on a measured one.
 */
const FROM_X = Math.PI / 2;
/** A crumpled ball's facets: an icosahedron split once, 80 faces. */
const CRUMPLE_DETAIL = 1;

/** A faceted ball, each corner pushed in by its crumple, never out. */
function crumpled(radius: number): BufferGeometry {
  const geometry = new IcosahedronGeometry(1, CRUMPLE_DETAIL);
  const position = geometry.getAttribute('position');
  const corner = new Vector3();
  for (let index = 0; index < position.count; index += 1) {
    corner.fromBufferAttribute(position, index).normalize();
    corner.multiplyScalar(radius * crumpleScale([corner.x, corner.y, corner.z]));
    position.setXYZ(index, corner.x, corner.y, corner.z);
  }
  // Each face has its own corners, so this gives flat, papery facets.
  geometry.computeVertexNormals();
  return geometry;
}

function fromMesh({ positions, normals }: Mesh): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  return geometry;
}

export function shapeGeometry(shape: Shape): BufferGeometry {
  switch (shape.kind) {
    case 'box':
      return shape.bevel === undefined ? new BoxGeometry(...shape.size) : fromMesh(bevelledBox(shape.size, shape.bevel));
    case 'cylinder':
      return new CylinderGeometry(
        shape.radiusTop,
        shape.radiusBottom,
        shape.height,
        shape.segments ?? CYLINDER_SEGMENTS,
        1,
        false,
        FROM_X,
      );
    case 'sphere':
      return shape.crumpled === true
        ? crumpled(shape.radius)
        : new SphereGeometry(shape.radius, SPHERE_SEGMENTS, SPHERE_ROWS);
    case 'lathe':
      return fromMesh(latheMesh(shape.profile, shape.segments));
    case 'extrusion':
      return fromMesh(extrusionMesh(shape.outline, shape.depth, shape.chamfer));
  }
}

/** A face points out of the box's front when its normal's z is above this. */
const FRONT = 0.5;

/**
 * A printed box's texture coordinates (parts.ts): its region of the map on
 * its front face, and the region's first corner on every other face.
 */
function printOn(geometry: BufferGeometry, [u0, v0, u1, v1]: UvRect): void {
  const uv = geometry.getAttribute('uv');
  const normal = geometry.getAttribute('normal');
  for (let index = 0; index < uv.count; index += 1) {
    const front = normal.getZ(index) > FRONT;
    uv.setXY(index, front ? u0 + (u1 - u0) * uv.getX(index) : u0, front ? v0 + (v1 - v0) * uv.getY(index) : v0);
  }
}

/** A part's shape, moved and turned to where it sits in its object, as unindexed triangles. */
function placedGeometry({ shape, at, turn, print }: Part): BufferGeometry {
  const shaped = shapeGeometry(shape);
  const geometry = shaped.index === null ? shaped : shaped.toNonIndexed();
  if (geometry !== shaped) shaped.dispose();
  if (print !== undefined) printOn(geometry, print);
  const rotation = new Quaternion().setFromEuler(new Euler(...radians(turn)));
  return geometry.applyMatrix4(new Matrix4().compose(new Vector3(...at), rotation, new Vector3(1, 1, 1)));
}

/** Geometries joined into one; texture coordinates kept only if every one has them. */
function joined(geometries: readonly BufferGeometry[]): BufferGeometry {
  const [first] = geometries;
  if (geometries.length === 1 && first !== undefined) return first;
  const names = geometries.every((geometry) => geometry.hasAttribute('uv')) ? ['position', 'normal', 'uv'] : ['position', 'normal'];
  const result = new BufferGeometry();
  for (const name of names) {
    const parts = geometries.map((geometry) => geometry.getAttribute(name));
    const values = new Float32Array(parts.reduce((sum, attribute) => sum + attribute.count * attribute.itemSize, 0));
    parts.reduce((offset, attribute) => {
      values.set(attribute.array as ArrayLike<number>, offset);
      return offset + attribute.count * attribute.itemSize;
    }, 0);
    result.setAttribute(name, new BufferAttribute(values, name === 'uv' ? 2 : 3));
  }
  for (const geometry of geometries) geometry.dispose();
  return result;
}

export interface MaterialMesh {
  readonly material: DeskMaterial;
  readonly geometry: BufferGeometry;
}

/**
 * An object's parts as one geometry per material, each part already in
 * place: a few draw calls per object instead of one per part. Materials come
 * in the order they first appear among the parts.
 */
export function objectMeshes(parts: readonly Part[]): MaterialMesh[] {
  const materials = [...new Set(parts.map(({ material }) => material))];
  return materials.map((material) => ({
    material,
    geometry: joined(parts.filter((part) => part.material === material).map(placedGeometry)),
  }));
}

/**
 * Every desk object's meshes, by object. They are built before the scene, an
 * object per task (mount.tsx): built together, as the scene is, they would
 * hold the page too long. They last as long as the page, as the scene does.
 */
export type DeskMeshes = ReadonlyMap<DeskObjectId, readonly MaterialMesh[]>;
