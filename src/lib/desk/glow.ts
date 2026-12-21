/**
 * Where the cursor's glow sits (DESIGN.md: "cursor-origin glow"): on the line
 * from the camera through the pointer, a little in front of the hovered
 * object, so it lights the part of the object under the cursor. Keyboard
 * focus has no pointer: the glow then sits in front of the object's middle.
 */
import { pointAtDepth, project, type CameraPose, type Stage } from './framing.ts';
import { boundsOf, boxCentre, boxCorners, type Box, type Vec3 } from './geometry.ts';
import { deskObject, type DeskStop } from './layout.ts';

/** How far in front of the object's middle the glow sits, in metres. */
export const GLOW_LEAD = 0.12;

export interface Pointer {
  readonly x: number;
  readonly y: number;
}

/** The box round all of a stop's objects. */
export function stopBounds(stop: DeskStop): Box {
  return boundsOf(stop.objects.flatMap((id) => boxCorners(deskObject(id).bounds)));
}

export function glowPoint(stop: DeskStop, pointer: Pointer | null, camera: CameraPose, stage: Stage): Vec3 {
  const middle = project(boxCentre(stopBounds(stop)), camera, stage);
  const { x, y } = pointer ?? middle;
  return pointAtDepth(x, y, middle.depth - GLOW_LEAD, camera, stage);
}
