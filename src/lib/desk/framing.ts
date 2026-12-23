/**
 * Where the desk camera sits and where each object lands on the stage. The
 * camera keeps a fixed field of view and tilt (view.ts); its distance and
 * height are solved so every object fits the safe area below the hero band,
 * centred across the stage on the laptop's screen. Pure maths: the page shell
 * places the link layer with it, the scene places the camera with it, and the
 * tests check the composition.
 */
import {
  add,
  boundsOf,
  boxCentre,
  boxCorners,
  cross,
  dot,
  normalize,
  scale,
  sub,
  type Box,
  type Vec3,
} from './geometry.ts';
import {
  DESK_OBJECTS,
  DESK_TOP,
  DESK_WIDTH,
  deskObject,
  FOCUS,
  LAPTOP_SCREEN,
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

/**
 * How tall the stage may be held upright, as a share of its width. The desk
 * fills the stage's width, so a taller stage (a 768 by 1024 tablet's is 948
 * tall) only adds blank wall above the desk and empty desk below it. At this
 * share they come to under a quarter of the stage on any upright screen, the
 * hero still fits the band above the objects, and the landscape stage, which
 * the screen's height decides, is as it was. DeskStage.astro sets it.
 */
export const PORTRAIT_STAGE_HEIGHT_RATIO = 0.86;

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
 * front edge, so it always runs off both sides and the bottom: for `camera`,
 * and for each of `others` too (the close-ups beside the panels, which look
 * the same way from elsewhere), so no view the camera flies to shows an edge.
 */
export function deskSlab(stage: Stage, camera: CameraPose, others: readonly CameraPose[] = []): Box {
  const [, bottom, back] = DESK_TOP.min;
  const [, top, front] = DESK_TOP.max;
  const middle = camera.target[0];
  const views = [camera, ...others];
  const sides = views.map((view) => backEdgeSides(stage, view, top, back));
  return {
    min: [Math.min(middle - DESK_WIDTH / 2, ...sides.map(([left]) => left - SLAB_OVERHANG)), bottom, back],
    max: [
      Math.max(middle + DESK_WIDTH / 2, ...sides.map(([, right]) => right + SLAB_OVERHANG)),
      top,
      Math.max(...views.map((view) => frontBelowStage(stage, view, front))),
    ],
  };
}

/**
 * Where the desk's back edge meets the stage's left and right sides in `view`,
 * along x. The edge runs square to a camera that does not turn sideways, so
 * its points are all as far away and it maps onto the stage evenly. The view
 * is widest there, at the back, so a desk this wide fills it all the way down.
 */
function backEdgeSides(stage: Stage, view: CameraPose, top: number, back: number): [number, number] {
  const middle = view.target[0];
  const centre = project([middle, top, back], view, stage).x;
  const perMetre = project([middle + 1, top, back], view, stage).x - centre;
  return [middle - centre / perMetre, middle + (stage.width - centre) / perMetre];
}

/**
 * `front`, or further forward if the desk's front edge would show above the
 * stage's bottom. An edge behind the camera (a close still of the wall
 * calendar, shelf.ts) is out of view as it is.
 */
function frontBelowStage(stage: Stage, camera: CameraPose, front: number): number {
  const { forward } = cameraAxes(camera);
  const below = (z: number) => {
    const point: Vec3 = [camera.target[0], 0, z];
    return dot(sub(point, camera.eye), forward) <= 0 || project(point, camera, stage).y > stage.height;
  };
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

/** Where the laptop screen's glowing face is drawn: its corners on the stage, in turn round it. */
export function screenPolygon(camera: CameraPose, stage: Stage): Projected[] {
  return LAPTOP_SCREEN.corners.map(projector(camera, stage));
}

/** Where an object is drawn on the stage: the rectangle round its outline. */
export function objectRect(id: DeskObjectId, camera: CameraPose, stage: Stage): Rect {
  return pointsRect(deskObject(id).outline, camera, stage);
}

/** Where a stop's link sits: over all its objects, and never smaller than a good target. */
export function stopRect(stop: DeskStop, camera: CameraPose, stage: Stage): Rect {
  return hitRect(unionRect(stop.objects.map((id) => objectRect(id, camera, stage))));
}

/** How much of the free area beside an open panel a close-up fills with its stop, across or down. */
export const CLOSE_UP_FILL = 0.7;
/** The most a close-up enlarges a stop over the desk view. */
export const CLOSE_UP_MAX_ZOOM = 2;
/** The close-up's solver stops once its stop is centred and sized this closely, in pixels and shares. */
const CLOSE_UP_SETTLED = 1e-9;

/** How big a close-up draws its stop: this share of its area one way, or at most this many times its size on the desk. */
export interface CloseUpFit {
  readonly fill: number;
  readonly maxZoom: number;
}

/** Beside an open panel. */
const PANEL_FIT: CloseUpFit = { fill: CLOSE_UP_FILL, maxZoom: CLOSE_UP_MAX_ZOOM };

const spanX = ({ left, right }: Rect): number => right - left;
const spanY = ({ top, bottom }: Rect): number => bottom - top;

/**
 * The camera for a close-up of `stop` in the `free` area of the stage: the
 * desk camera moved, never turned, until the stop's objects fill `fit.fill`
 * of that area one way (or are drawn `fit.maxZoom` times their desk size)
 * and sit in its middle. By default, the close-up beside an open panel.
 */
export function closeUpCamera(
  stop: DeskStop,
  desk: CameraPose,
  stage: Stage,
  free: Rect,
  fit: CloseUpFit = PANEL_FIT,
): CameraPose {
  const points = stop.objects.flatMap((id) => deskObject(id).outline);
  const centre = boxCentre(boundsOf(points));
  const { forward, right, up, halfTan } = cameraAxes(desk);
  const atDesk = pointsRect(points, desk, stage);
  const depthOf = (eye: Vec3) => dot(sub(centre, eye), forward);
  const looking = (eye: Vec3): CameraPose => ({ eye, target: add(eye, scale(forward, depthOf(eye))), fov: desk.fov });
  let eye = desk.eye;
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const drawn = pointsRect(points, looking(eye), stage);
    // How many times too big the stop is drawn (1 when it is as big as it may be).
    const tooBig = Math.max(
      spanX(drawn) / (fit.fill * spanX(free)),
      spanY(drawn) / (fit.fill * spanY(free)),
      spanX(drawn) / (fit.maxZoom * spanX(atDesk)),
      spanY(drawn) / (fit.maxZoom * spanY(atDesk)),
    );
    // How far, in pixels, the stop must move right and down to sit in the free area's middle.
    const across = (free.left + free.right - drawn.left - drawn.right) / 2;
    const down = (free.top + free.bottom - drawn.top - drawn.bottom) / 2;
    const settled = [tooBig - 1, across, down].every((miss) => Math.abs(miss) < CLOSE_UP_SETTLED);
    if (settled) break;
    // Slide the camera the other way in its own plane, then along the line to the stop's centre,
    // which keeps that centre where it is drawn while the stop grows or shrinks.
    const metresPerPixel = (2 * halfTan * depthOf(eye)) / stage.height;
    const slid = add(eye, add(scale(right, -across * metresPerPixel), scale(up, down * metresPerPixel)));
    eye = sub(centre, scale(sub(centre, slid), tooBig));
  }
  return looking(eye);
}
