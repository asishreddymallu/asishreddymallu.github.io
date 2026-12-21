/**
 * three.js geometry for the desk's primitives (src/lib/desk/parts.ts). Round
 * shapes are drawn with their corners on the outline the framing measures, so
 * nothing is drawn outside what the camera fits and the links cover.
 */
import { BoxGeometry, CylinderGeometry, IcosahedronGeometry, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { crumpleScale, type Shape } from '../../../lib/desk/parts';

/** Sides round a cylinder or sphere: smooth at the sizes the desk is drawn. */
const ROUND_SEGMENTS = 32;
const SPHERE_ROWS = 16;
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

export function shapeGeometry(shape: Shape): BufferGeometry {
  switch (shape.kind) {
    case 'box':
      return new BoxGeometry(...shape.size);
    case 'cylinder':
      return new CylinderGeometry(
        shape.radiusTop,
        shape.radiusBottom,
        shape.height,
        ROUND_SEGMENTS,
        1,
        shape.open ?? false,
      );
    case 'sphere':
      return shape.crumpled === true
        ? crumpled(shape.radius)
        : new SphereGeometry(shape.radius, ROUND_SEGMENTS, SPHERE_ROWS);
  }
}
