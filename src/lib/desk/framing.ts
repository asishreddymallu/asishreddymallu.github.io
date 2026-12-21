/**
 * Where the desk camera sits and where each object lands on the stage. The
 * camera keeps a fixed field of view and tilt (view.ts); its distance and
 * height are solved so every object fits the safe area below the hero band,
 * centred across the stage on the laptop's screen. Pure maths: the page shell
 * places the link layer with it, the scene places the camera with it, and the
 * tests check the composition.
 */
import { add, boxCentre, boxCorners, cross, dot, normalize, scale, sub, type Box, type Vec3 } from './geometry.ts';
import {
  DESK_OBJECTS,
  DESK_TOP,
  DESK_WIDTH,
  deskObject,
  FOCUS,
  type DeskObjectId,
  type DeskStop,
} from './layout.ts';
import { FOV_DEGREES, PITCH_DEGREES } from './view.ts';

/** The stage's size in CSS pixels. */
export interface Stage {
  readonly width: number;
  readonly height: number;
}

export interface CameraPose {
  readonly eye: Vec3;
  readonly target: Vec3;
  /** Vertical field of view, in degrees. */
  readonly fov: number;
}

/** A rectangle in stage pixels, origin at the top left. */
export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** A point on the stage, in pixels, and its depth along the view, in metres. */
export interface Projected {
  readonly x: number;
  readonly y: number;
  readonly depth: number;
}

/**
 * Where objects may sit, as shares of the stage. The top 24% is the hero
 * band, kept clear for the name and the résumé button.
 */
export const SAFE_AREA = { left: 0.04, right: 0.96, top: 0.24, bottom: 0.95 } as const;

/** Smallest hit area each way, in CSS pixels (CLAUDE.md: big targets). */
export const MIN_HIT_PX = 44;

const UP: Vec3 = [0, 1, 0];
const DEGREE = Math.PI / 180;
/** Far enough that the whole desk starts in front of the camera. */
const START_DISTANCE = 4;
/** The solver stops once a step moves the camera less than this, in metres. */
const SETTLED = 1e-10;
const MAX_STEPS = 1000;
/** How far the drawn desk top runs past the stage's edges, in metres. */
const SLAB_OVERHANG = 0.04;
const BISECTION_STEPS = 40;

/** Which ways the camera looks, and how far the view spreads per metre ahead. */
function cameraAxes(camera: CameraPose): { forward: Vec3; right: Vec3; up: Vec3; halfTan: number } {
  const forward = normalize(sub(camera.target, camera.eye));
  const right = normalize(cross(forward, UP));
  return { forward, right, up: cross(right, forward), halfTan: Math.tan((camera.fov * DEGREE) / 2) };
}

/** Projects points onto the stage for one camera, working out the camera's axes once. */
export function projector(camera: CameraPose, stage: Stage): (point: Vec3) => Projected {
  const { forward, right, up, halfTan } = cameraAxes(camera);
  const aspect = stage.width / stage.height;
  return (point) => {
    const offset = sub(point, camera.eye);
    const depth = dot(offset, forward);
    if (depth <= 0) throw new Error('The point is behind the camera.');
    const halfHeight = halfTan * depth;
    return {
      x: ((1 + dot(offset, right) / (halfHeight * aspect)) * stage.width) / 2,
      y: ((1 - dot(offset, up) / halfHeight) * stage.height) / 2,
      depth,
    };
  };
}

export function project(point: Vec3, camera: CameraPose, stage: Stage): Projected {
  return projector(camera, stage)(point);
}

/** The point the stage shows at (`x`, `y`) that lies `depth` metres ahead of the camera. */
export function pointAtDepth(x: number, y: number, depth: number, camera: CameraPose, stage: Stage): Vec3 {
  const { forward, right, up, halfTan } = cameraAxes(camera);
  const across = ((2 * x) / stage.width - 1) * halfTan * (stage.width / stage.height);
  const rise = (1 - (2 * y) / stage.height) * halfTan;
  // A step of one along this ray is one metre further along the view.
  const ray = add(add(forward, scale(right, across)), scale(up, rise));
  return add(camera.eye, scale(ray, depth));
}

/** The stage rectangle a set of points covers. */
export function pointsRect(points: readonly Vec3[], camera: CameraPose, stage: Stage): Rect {
  if (points.length === 0) throw new Error('No points to measure.');
  const toStage = projector(camera, stage);
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const point of points) {
    const { x, y } = toStage(point);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, top, right, bottom };
}

/** The stage rectangle a box covers. */
export function screenRect(box: Box, camera: CameraPose, stage: Stage): Rect {
  return pointsRect(boxCorners(box), camera, stage);
}

export function unionRect(rects: readonly Rect[]): Rect {
  if (rects.length === 0) throw new Error('No rectangles to join.');
  return {
    left: Math.min(...rects.map(({ left }) => left)),
    top: Math.min(...rects.map(({ top }) => top)),
    right: Math.max(...rects.map(({ right }) => right)),
    bottom: Math.max(...rects.map(({ bottom }) => bottom)),
  };
}

export const rectArea = ({ left, top, right, bottom }: Rect): number => (right - left) * (bottom - top);

/** `rect`, grown about its centre to at least `minimum` pixels each way. */
export function hitRect(rect: Rect, minimum = MIN_HIT_PX): Rect {
  const grow = (low: number, high: number): readonly [number, number] => {
    const missing = minimum - (high - low);
    return missing > 0 ? [low - missing / 2, high + missing / 2] : [low, high];
  };
  const [left, right] = grow(rect.left, rect.right);
  const [top, bottom] = grow(rect.top, rect.bottom);
  return { left, top, right, bottom };
}

/** The camera `distance` metres from `target`, looking down at the pitch in view.ts. */
function cameraAt(target: Vec3, distance: number): CameraPose {
  const pitch = PITCH_DEGREES * DEGREE;
  const back: Vec3 = [0, Math.sin(pitch) * distance, Math.cos(pitch) * distance];
  return { eye: add(target, back), target, fov: FOV_DEGREES };
}

/**
 * The camera that fits `points` into the safe area, as large as they can be,
 * centred across the stage on `focus`. Wide stages fill the band's height;
 * narrow ones fill its width and centre the composition in the band.
 */
export function frameDesk(stage: Stage, points: readonly Vec3[], focus: Vec3): CameraPose {
  const halfTan = Math.tan((FOV_DEGREES * DEGREE) / 2);
  const cosPitch = Math.cos(PITCH_DEGREES * DEGREE);
  const bandMiddle = (SAFE_AREA.top + SAFE_AREA.bottom) / 2;
  const bandHeight = SAFE_AREA.bottom - SAFE_AREA.top;
  let distance = START_DISTANCE;
  let height = focus[1];
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const all = pointsRect(points, cameraAt([focus[0], height, focus[2]], distance), stage);
    const left = all.left / stage.width;
    const right = all.right / stage.width;
    const top = all.top / stage.height;
    const bottom = all.bottom / stage.height;
    // How many times too big the composition is for the safe area (1 when it just fits).
    const across = Math.max((0.5 - left) / (0.5 - SAFE_AREA.left), (right - 0.5) / (SAFE_AREA.right - 0.5));
    const down = (bottom - top) / bandHeight;
    const nextDistance = distance * Math.max(across, down);
    // Lower the camera to raise the composition, until its middle sits in the band's middle.
    const drop = (((top + bottom) / 2 - bandMiddle) * 2 * halfTan * distance) / cosPitch;
    const settled = Math.abs(nextDistance - distance) < SETTLED && Math.abs(drop) < SETTLED;
    distance = nextDistance;
    height -= drop;
    if (settled) break;
  }
  return cameraAt([focus[0], height, focus[2]], distance);
}

/** Every object's outline: what the desk camera fits into the safe area. */
const DESK_POINTS: readonly Vec3[] = DESK_OBJECTS.flatMap(({ outline }) => outline);

/** The camera for the desk on `stage`. */
export function deskCamera(stage: Stage): CameraPose {
  return frameDesk(stage, DESK_POINTS, FOCUS);
}

/**
 * The desk top to draw on `stage`: the 1.6 m desk, widened where a wide screen
 * would show its back corners and deepened where a tall one would show its
 * front edge, so it always runs off both sides and the bottom.
 */
export function deskSlab(stage: Stage, camera: CameraPose): Box {
  const [, bottom, back] = DESK_TOP.min;
  const [, top, front] = DESK_TOP.max;
  const middle = camera.target[0];
  const centre = project([middle, top, back], camera, stage).x;
  const perMetre = project([middle + 1, top, back], camera, stage).x - centre;
  const half = Math.max(DESK_WIDTH / 2, (stage.width - centre) / perMetre + SLAB_OVERHANG);
  return {
    min: [middle - half, bottom, back],
    max: [middle + half, top, frontBelowStage(stage, camera, front)],
  };
}

/** `front`, or further forward if the desk's front edge would show above the stage's bottom. */
function frontBelowStage(stage: Stage, camera: CameraPose, front: number): number {
  const below = (z: number) => project([camera.target[0], 0, z], camera, stage).y > stage.height;
  if (below(front)) return front;
  // The desk top straight below the camera is always out of view, so the edge lies between.
  let shown = front;
  let hidden = camera.eye[2];
  for (let step = 0; step < BISECTION_STEPS; step += 1) {
    const middle = (shown + hidden) / 2;
    if (below(middle)) hidden = middle;
    else shown = middle;
  }
  return hidden + SLAB_OVERHANG;
}

/** How far a hovered object rises on the stage (DESIGN.md: 4 to 6 px). */
export const LIFT_PX = 5;
/** A rise small enough that the stage moves in proportion to it. */
const PROBE_METRES = 0.01;

/** How many metres to raise an object so it rises LIFT_PX on the stage, near or far. */
export function liftMetres(id: DeskObjectId, camera: CameraPose, stage: Stage): number {
  const centre = boxCentre(deskObject(id).bounds);
  const toStage = projector(camera, stage);
  const pixelsPerProbe = toStage(centre).y - toStage(add(centre, [0, PROBE_METRES, 0])).y;
  return (PROBE_METRES * LIFT_PX) / pixelsPerProbe;
}

/** Where an object is drawn on the stage: the rectangle round its outline. */
export function objectRect(id: DeskObjectId, camera: CameraPose, stage: Stage): Rect {
  return pointsRect(deskObject(id).outline, camera, stage);
}

/** Where a stop's link sits: over all its objects, and never smaller than a good target. */
export function stopRect(stop: DeskStop, camera: CameraPose, stage: Stage): Rect {
  return hitRect(unionRect(stop.objects.map((id) => objectRect(id, camera, stage))));
}
