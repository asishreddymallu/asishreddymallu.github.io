/**
 * The desk: what stands where, and which object opens what. One source for
 * the scene, the link layer, the poster and the tests. Metres; x right, y up
 * from the desk top, z toward the viewer (geometry.ts). What each object is
 * made of is in models.ts.
 */
import { add, boundsOf, rotateY, scale, type Box, type Vec3 } from './geometry.ts';
import {
  ballParts,
  binParts,
  calendarParts,
  LAMP_AIM,
  LAMP_BULB,
  lampParts,
  laptopParts,
  laptopScreenCorners,
  leaningBatParts,
  LID_NORMAL,
  notebookParts,
  onLid,
  LAPTOP,
  paperBallParts,
  phoneParts,
  resumeParts,
  stickyNoteParts,
  trophyShelfParts,
} from './models.ts';
import { partPoints, placePoints, type Part } from './parts.ts';

const DEGREE = Math.PI / 180;

export type DeskObjectId =
  | 'laptop'
  | 'sticky-notes'
  | 'notebook'
  | 'trophy-shelf'
  | 'calendar'
  | 'bat'
  | 'ball'
  | 'resume'
  | 'phone'
  | 'lamp'
  | 'bin'
  | 'paper-ball';

export interface DeskObject {
  readonly id: DeskObjectId;
  readonly name: string;
  /** What holds it up: the desk top, the wall behind it, or the laptop's lid. */
  readonly rests: 'desk' | 'wall' | 'laptop';
  /** Where its frame's origin sits on the desk or the wall. */
  readonly at: Vec3;
  /** Degrees about the vertical. */
  readonly yaw: number;
  readonly parts: readonly Part[];
  /** Points on its outline where it stands: what the framing measures. */
  readonly outline: readonly Vec3[];
  readonly bounds: Box;
}

/** Quick view sections an object can open, by element id. */
export type QuickSection = 'about' | 'projects' | 'skills' | 'achievements' | 'experience' | 'contact';

export type DeskAction =
  | { readonly kind: 'section'; readonly section: QuickSection }
  | { readonly kind: 'resume' }
  | { readonly kind: 'theme' };

/** A stop on the tour: one link (or the lamp's button) over one or more objects. */
export interface DeskStop {
  readonly label: string;
  readonly action: DeskAction;
  readonly objects: readonly DeskObjectId[];
}

export const DESK_WIDTH = 1.6;
export const DESK_DEPTH = 0.65;
export const DESK_THICKNESS = 0.04;
/** The wall the desk stands against, at the desk's back edge. */
export const WALL_Z = -0.27;
export const DESK_TOP: Box = {
  min: [-DESK_WIDTH / 2, -DESK_THICKNESS, WALL_Z],
  max: [DESK_WIDTH / 2, 0, WALL_Z + DESK_DEPTH],
};

/** The laptop's base sits here, square to the camera. */
const LAPTOP_AT: Vec3 = [0, 0, -0.02];
/** The bat's toe on the desk, this far in front of the wall. */
const BAT_REACH = 0.1;

type Placement = Omit<DeskObject, 'outline' | 'bounds'>;

const PLACEMENTS: readonly Placement[] = [
  { id: 'laptop', name: 'Laptop', rests: 'desk', at: LAPTOP_AT, yaw: 0, parts: laptopParts() },
  { id: 'sticky-notes', name: 'Sticky notes', rests: 'laptop', at: LAPTOP_AT, yaw: 0, parts: stickyNoteParts() },
  { id: 'notebook', name: 'Notebook', rests: 'desk', at: [0.31, 0, 0.02], yaw: -10, parts: notebookParts() },
  { id: 'trophy-shelf', name: 'Trophy shelf', rests: 'wall', at: [0.335, 0.08, WALL_Z], yaw: 0, parts: trophyShelfParts() },
  { id: 'calendar', name: 'Wall calendar', rests: 'wall', at: [-0.23, 0.04, WALL_Z], yaw: 0, parts: calendarParts() },
  { id: 'bat', name: 'Cricket bat', rests: 'desk', at: [0.55, 0, WALL_Z + BAT_REACH], yaw: 0, parts: leaningBatParts(BAT_REACH) },
  { id: 'ball', name: 'Cricket ball', rests: 'desk', at: [0.45, 0, WALL_Z + 0.16], yaw: 0, parts: ballParts() },
  { id: 'resume', name: 'Printed résumé', rests: 'desk', at: [-0.31, 0, -0.115], yaw: 6, parts: resumeParts() },
  { id: 'phone', name: 'Phone', rests: 'desk', at: [0.16, 0, 0.19], yaw: -18, parts: phoneParts() },
  { id: 'lamp', name: 'Desk lamp', rests: 'desk', at: [-0.54, 0, -0.205], yaw: -25, parts: lampParts() },
  { id: 'bin', name: 'Bin', rests: 'desk', at: [-0.45, 0, 0.13], yaw: 0, parts: binParts() },
  { id: 'paper-ball', name: 'Paper ball', rests: 'desk', at: [-0.34, 0, 0.09], yaw: 0, parts: paperBallParts() },
];

/** Points on an object's outline, where it stands on the desk. */
export function objectPoints({ parts, at, yaw }: Pick<DeskObject, 'parts' | 'at' | 'yaw'>): Vec3[] {
  return placePoints(parts.flatMap(partPoints), at, yaw);
}

export const DESK_OBJECTS: readonly DeskObject[] = PLACEMENTS.map((placement) => {
  const outline = objectPoints(placement);
  return { ...placement, outline, bounds: boundsOf(outline) };
});

export function deskObject(id: DeskObjectId): DeskObject {
  const object = DESK_OBJECTS.find((candidate) => candidate.id === id);
  if (!object) throw new Error(`No desk object "${id}".`);
  return object;
}

/** The middle of the laptop's lid, the way its screen faces, and the corners of the screen's glowing face. */
export const LAPTOP_SCREEN = {
  centre: add(onLid(0, LAPTOP.lidHeight / 2), LAPTOP_AT),
  normal: LID_NORMAL,
  corners: laptopScreenCorners().map((corner) => add(corner, LAPTOP_AT)),
} as const;

/** What the camera centres on: the middle of the laptop's screen. */
export const FOCUS: Vec3 = LAPTOP_SCREEN.centre;

/**
 * The night's light: where the lamp's bulb is, which way its shade points, and
 * the pool, where that line meets the desk: on its front, before the laptop.
 */
export const LAMP_LIGHT = (() => {
  const { at, yaw } = deskObject('lamp');
  const bulb = add(rotateY(LAMP_BULB, yaw * DEGREE), at);
  const aim = rotateY(LAMP_AIM, yaw * DEGREE);
  return { bulb, aim, pool: add(bulb, scale(aim, bulb[1] / -aim[1])) };
})();

/** The tour, in Tab order (plan D3). */
export const DESK_STOPS: readonly DeskStop[] = [
  { label: 'Projects', action: { kind: 'section', section: 'projects' }, objects: ['laptop'] },
  { label: 'Skills', action: { kind: 'section', section: 'skills' }, objects: ['notebook'] },
  { label: 'Achievements', action: { kind: 'section', section: 'achievements' }, objects: ['trophy-shelf'] },
  { label: 'Experience', action: { kind: 'section', section: 'experience' }, objects: ['calendar'] },
  { label: 'About', action: { kind: 'section', section: 'about' }, objects: ['bat', 'ball'] },
  { label: 'Résumé', action: { kind: 'resume' }, objects: ['resume'] },
  { label: 'Contact', action: { kind: 'section', section: 'contact' }, objects: ['phone'] },
  { label: 'Lamp', action: { kind: 'theme' }, objects: ['lamp'] },
];
