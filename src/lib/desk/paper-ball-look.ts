/**
 * What the scene draws of the paper ball's throw, beyond the ball itself: the
 * balls already thrown, piled in the bin, and the small soft shadow under a
 * ball away from home (the desk's baked shadow, DeskShadow.tsx, is drawn for
 * objects that stay put). Kept apart from the throw's physics (paper-ball.ts),
 * which the scene's part of the throw (PaperBallThrown.tsx) does not need.
 * All of it comes with the throw's code, the first time the ball is pointed
 * at or focused.
 *
 * The bin's and the ball's sizes are read from the desk as the layout builds
 * it (deskObject), not imported from models.ts: the page's own script, which
 * phones load too, holds that module, and each name the ball's code imported
 * from it would be another export of that script.
 */
import type { Box, Vec2, Vec3 } from './geometry.ts';
import { add } from './geometry.ts';
import { deskObject } from './layout.ts';

/** The one part of `id` of this kind of shape. */
function shapeOf<Kind extends string>(id: 'bin' | 'paper-ball', kind: Kind) {
  const part = deskObject(id).parts.find(({ shape }) => shape.kind === kind);
  if (!part) throw new Error(`The ${id} has no ${kind}.`);
  return part.shape;
}

/** The paper ball's radius: its sphere's. */
export const BALL_RADIUS: number = (() => {
  const sphere = shapeOf('paper-ball', 'sphere');
  if (sphere.kind !== 'sphere') throw new Error('The paper ball is not a sphere.');
  return sphere.radius;
})();

/** The bin's measurements, which the ball bounces off and falls into, from its wall's profile (models.ts). */
export const BIN_SIZE = (() => {
  const wall = shapeOf('bin', 'lathe');
  if (wall.kind !== 'lathe') throw new Error("The bin's wall is not a lathe.");
  // Out along the floor, up the outside to a rolled rim, and back down inside to the floor.
  const [, foot, top, rim, , mouth, innerFoot, floor]: readonly (Vec2 | undefined)[] = wall.profile;
  if (!foot || !top || !rim || !mouth || !innerFoot || !floor) throw new Error("The bin's wall has too few points.");
  return {
    /** The wall's outside, at the foot and where the rim rolls over. */
    footRadius: foot[0],
    wallRadius: top[0],
    wallTop: top[1],
    /** The rolled rim: out to this, and up to this. */
    rimRadius: rim[0],
    rimTop: mouth[1],
    /** The wall's inside, under the rim and at the floor, and the floor's height. */
    mouthRadius: mouth[0],
    innerFootRadius: innerFoot[0],
    floor: floor[1],
  } as const;
})();

const R = BALL_RADIUS;
/** Where the bin stands. */
const BIN_AT: Vec3 = deskObject('bin').at;

/** How many balls the bin shows, piled one on another; the third peeks over the rim. */
export const PILE_SIZE = 3;
/** Each piled ball's middle, from the bin's foot: a little off its axis, as screwed-up paper settles. */
const PILE: readonly Vec3[] = [
  [-0.006, BIN_SIZE.floor + R, 0.004],
  [0.008, BIN_SIZE.floor + R + 0.042, -0.005],
  [-0.003, BIN_SIZE.floor + R + 0.082, 0.006],
];

/** Where the `index`th ball in the bin lies; past the top of the pile, on its top. */
export function pileSlot(index: number): Vec3 {
  const slot = PILE[Math.min(Math.max(index, 0), PILE_SIZE - 1)] ?? [0, BIN_SIZE.floor + R, 0];
  return add(BIN_AT, slot);
}

/** The shadow lies this far above the desk top: over the baked shadow (DeskShadow.tsx lies at 0.8 mm). */
const SHADOW_LIFT = 0.0012;
/** How wide the shadow is under a ball on the desk, as a share of the ball's width, and how fast it spreads as it rises. */
const SHADOW_SPREAD = 1.15;
const SHADOW_SPREAD_PER_METRE = 2.5;
/** How high the ball rises before its shadow is a quarter as dark: a held ball's (3 cm up) keeps about two thirds. */
const SHADOW_FADE_M = 0.12;

export interface BlobShadow {
  /** Its middle, on the desk under the ball. */
  readonly at: Vec3;
  /** Its width across, in metres. */
  readonly width: number;
  /** How dark it is, from 1 under a ball on the desk. */
  readonly strength: number;
}

/**
 * The soft shadow under a ball at `at`, on the desk top `desk`: wider and
 * fainter the higher it is. None over the bin, whose own shadow is baked,
 * none off the desk top, and none once the ball has fallen below it.
 */
export function blobShadow(at: Vec3, desk: Box): BlobShadow | null {
  const [x, y, z] = at;
  if (y - R < -R / 2) return null;
  if (x < desk.min[0] || x > desk.max[0] || z < desk.min[2] || z > desk.max[2]) return null;
  if (Math.hypot(x - BIN_AT[0], z - BIN_AT[2]) < BIN_SIZE.wallRadius + R / 2) return null;
  const height = Math.max(y - R, 0);
  return {
    at: [x, SHADOW_LIFT, z],
    width: 2 * R * (SHADOW_SPREAD + SHADOW_SPREAD_PER_METRE * height),
    strength: 1 / (1 + height / SHADOW_FADE_M) ** 2,
  };
}
