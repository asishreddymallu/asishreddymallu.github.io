/**
 * The paper ball's throw (DESIGN.md §1, §5), in the desk's own metres, so
 * gravity is the real one. Held, the ball sits where the pointer's ray meets a
 * level plane above its rest, kept out of anything it would pass through. Let
 * go, it keeps the held ball's speed, with an upward toss in proportion, and
 * flies in fixed steps, so its path is the same at any frame rate: it bounces
 * off the desk top, the wall, the bin's rim and walls, and a box round each
 * part of every other object. In the bin it falls onto the pile; anywhere
 * else, once still or off the desk, it is a miss. Pure maths: the throw's
 * script steps it and the scene draws it.
 */
import { pointAtDepth, type CameraPose, type Stage } from './framing.ts';
import { add, dot, scale, sub, type Box, type Vec3 } from './geometry.ts';
import { DESK_OBJECTS, deskObject } from './layout.ts';
import { BALL_RADIUS, BIN_SIZE, pileSlot } from './paper-ball-look.ts';
import { spinOf, spun } from './paper-ball-pose.ts';
import type { Part, Shape } from './parts.ts';

const DEGREE = Math.PI / 180;
const R = BALL_RADIUS;

/** Metres per second per second. */
export const GRAVITY = 9.81;
/** Each step of the flight: small enough that the ball never passes through a wall in one. */
const STEP_S = 1 / 240;
/** The most one frame may move the flight on: a long pause is not flown in one frame. */
const MAX_FRAME_S = 1 / 30;
/** How much of its speed into a surface a ball keeps, bouncing off the desk or an object, and off the bin. */
const BOUNCE = 0.3;
const RIM_BOUNCE = 0.45;
/** Speed into a surface below which a ball stops bouncing and rests on it. */
const MIN_REBOUND = 0.1;
/** Speed into a surface at which a bounce also scuffs off some speed along it, and how much it keeps. */
const IMPACT_SPEED = 0.3;
const GRIP = 0.7;
/** How fast a ball rolling on something slows, per second. */
const ROLL_DRAG = 3;
/** Slower than this, a ball resting on something is still; still this long, it has settled. */
const STOP_SPEED = 0.02;
const SETTLE_S = 0.1;
/** A ball this far below the desk top has fallen off it; one flying this long is given up on. */
const FALLEN_Y = -0.3;
const MAX_FLIGHT_S = 6;
/** A surface whose normal points up this much holds a ball up: it rolls on it. */
const HOLDS_UP = 0.7;
/** A ball at rest this close above the pile's top lies on it. */
const ON_PILE_M = 0.001;

/** Where the ball rests: its centre, on the desk. */
export const HOME: Vec3 = add(deskObject('paper-ball').at, [0, R, 0]);
/** How high the held ball's centre is: 3 cm above its rest. */
export const HELD_Y = R + 0.03;
/** A flick's speed along the desk, at most, in metres per second. */
export const MAX_FLICK = 1.6;
/** How much faster a flick tosses the ball up than it moves it along. */
export const TOSS = 3.5;
/** The highest a ball rises above the held height: it stays below the hero band. */
export const MAX_APEX = 0.25;
const MAX_TOSS = Math.sqrt(2 * GRAVITY * MAX_APEX);
/** Nothing flies above this: a bounce cannot send the ball higher than a toss can. */
const CEILING = HELD_Y + MAX_APEX;
/** How far back from the last pointer sample a flick's speed is measured. */
const FLICK_WINDOW_MS = 80;

/** The bin, round its own vertical axis: where it stands, its walls and its rolled rim as a ring. */
export const BIN = {
  at: deskObject('bin').at,
  outerBottom: BIN_SIZE.footRadius,
  outerTop: BIN_SIZE.wallRadius,
  wallTop: BIN_SIZE.wallTop,
  innerBottom: BIN_SIZE.innerFootRadius,
  innerTop: BIN_SIZE.mouthRadius,
  floorY: BIN_SIZE.floor,
  rimTop: BIN_SIZE.rimTop,
  rimRadius: (BIN_SIZE.mouthRadius + BIN_SIZE.rimRadius) / 2,
  rimY: (BIN_SIZE.wallTop + BIN_SIZE.rimTop) / 2,
  rimTube: (BIN_SIZE.rimTop - BIN_SIZE.wallTop) / 2,
} as const;

/** A box the ball cannot enter, turned any way: its middle, its three axes and its half sizes. */
export interface Collider {
  readonly centre: Vec3;
  readonly axes: readonly [Vec3, Vec3, Vec3];
  readonly half: Vec3;
  /** From its middle to its furthest corner: further than this plus the ball, it is out of reach. */
  readonly reach: number;
}

/** What the ball flies through: the desk top drawn on this stage, and everything on it. */
export interface World {
  readonly desk: Box;
  readonly colliders: readonly Collider[];
  /** How many balls already lie in the bin, which a new one lands on. */
  readonly pile: number;
}

export type Phase = 'flying' | 'in' | 'missed';

export interface Ball {
  readonly at: Vec3;
  readonly velocity: Vec3;
  readonly phase: Phase;
  /** How long it has been still, and how long since it was let go, in seconds. */
  readonly still: number;
  readonly age: number;
}

/** A shape's box in its own frame: its middle and half sizes. */
function shapeBox(shape: Shape): { readonly middle: Vec3; readonly half: Vec3 } {
  switch (shape.kind) {
    case 'box':
      return { middle: [0, 0, 0], half: scale(shape.size, 0.5) };
    case 'cylinder': {
      const radius = Math.max(shape.radiusTop, shape.radiusBottom);
      return { middle: [0, 0, 0], half: [radius, shape.height / 2, radius] };
    }
    case 'sphere':
      return { middle: [0, 0, 0], half: [shape.radius, shape.radius, shape.radius] };
    case 'lathe': {
      const radius = Math.max(...shape.profile.map(([r]) => r));
      const heights = shape.profile.map(([, h]) => h);
      const [low, high] = [Math.min(...heights), Math.max(...heights)];
      return { middle: [0, (low + high) / 2, 0], half: [radius, (high - low) / 2, radius] };
    }
    case 'extrusion': {
      const xs = shape.outline.map(([x]) => x);
      const ys = shape.outline.map(([, y]) => y);
      const [left, right, bottom, top] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      return { middle: [(left + right) / 2, (bottom + top) / 2, 0], half: [(right - left) / 2, (top - bottom) / 2, shape.depth / 2] };
    }
  }
}

/** A part's box on the desk, turned as the part is and placed as its object is (parts.ts). */
function partCollider(part: Part, at: Vec3, yaw: number): Collider {
  const spin = spinOf([part.turn[0] * DEGREE, part.turn[1] * DEGREE, part.turn[2] * DEGREE], yaw * DEGREE);
  const { middle, half } = shapeBox(part.shape);
  const axes: [Vec3, Vec3, Vec3] = [spun(spin, [1, 0, 0]), spun(spin, [0, 1, 0]), spun(spin, [0, 0, 1])];
  // The box's middle turned with the part, and the part's place in its object turned with the object.
  const centre = add(add(spun(spin, middle), spun(spinOf([0, 0, 0], yaw * DEGREE), part.at)), at);
  return { centre, axes, half, reach: Math.hypot(...half) };
}

/** An upright box from its corners. */
function boxCollider({ min, max }: Box): Collider {
  const half = scale(sub(max, min), 0.5);
  return { centre: scale(add(min, max), 0.5), axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half, reach: Math.hypot(...half) };
}

/** Every part of every object but the bin, which is round (handled exactly), and the ball itself. */
const OBJECT_COLLIDERS: readonly Collider[] = DESK_OBJECTS.filter(({ id }) => id !== 'bin' && id !== 'paper-ball').flatMap(
  ({ parts, at, yaw }) => parts.map((part) => partCollider(part, at, yaw)),
);

/**
 * The world on a stage whose desk top is drawn as `desk` (framing.ts deskSlab), with `pile` balls in the bin.
 * The desk top runs back to the wall (layout.ts DESK_TOP), so its back edge is where the wall stands.
 */
export function deskWorld(desk: Box, pile = 0): World {
  const wallZ = desk.min[2];
  const wall = boxCollider({ min: [desk.min[0] - 1, -1, wallZ - 1], max: [desk.max[0] + 1, 3, wallZ] });
  return { desk, colliders: [boxCollider(desk), wall, ...OBJECT_COLLIDERS], pile };
}

/** Where a ball touches something: the way out, and how far in it is. */
interface Contact {
  readonly normal: Vec3;
  readonly depth: number;
  readonly bounce: number;
}

/** How far the ball's surface is from a box's: below zero inside it. And the way out. */
function boxGap(at: Vec3, { centre, axes, half, reach }: Collider): { gap: number; normal: Vec3 } | null {
  const offset = sub(at, centre);
  if (dot(offset, offset) > (reach + R) ** 2) return null;
  const local = axes.map((axis) => dot(offset, axis));
  const outside = local.map((value, i) => value - Math.min(Math.max(value, -(half[i] ?? 0)), half[i] ?? 0));
  const distance = Math.hypot(...outside);
  if (distance > 0) {
    const normal = axes.reduce<Vec3>((sum, axis, i) => add(sum, scale(axis, (outside[i] ?? 0) / distance)), [0, 0, 0]);
    return { gap: distance - R, normal };
  }
  // The middle is inside: out through the nearest face.
  const room = local.map((value, i) => (half[i] ?? 0) - Math.abs(value));
  const nearest = room.indexOf(Math.min(...room));
  const axis = axes[nearest] ?? [0, 1, 0];
  return { gap: -(room[nearest] ?? 0) - R, normal: scale(axis, Math.sign(local[nearest] ?? 1) || 1) };
}

/** The bin's wall radius at height `y`: its outside, from the foot to the rim, and its inside, from the floor up. */
const outerAt = (y: number) =>
  BIN.outerBottom + (BIN.outerTop - BIN.outerBottom) * Math.min(Math.max(y / BIN.wallTop, 0), 1);
const innerAt = (y: number) =>
  BIN.innerBottom +
  (BIN.innerTop - BIN.innerBottom) * Math.min(Math.max((y - BIN.floorY) / (BIN.rimTop - BIN.floorY), 0), 1);

/** Across the desk from the bin's axis: how far, and which way. */
function fromBinAxis(at: Vec3): { readonly across: number; readonly out: Vec3 } {
  const x = at[0] - BIN.at[0];
  const z = at[2] - BIN.at[2];
  const across = Math.hypot(x, z);
  return { across, out: across > 1e-9 ? [x / across, 0, z / across] : [1, 0, 0] };
}

/** Whether a ball at `at` is in the bin: below its rim, inside its wall. */
function insideBin(at: Vec3): boolean {
  const y = at[1] - BIN.at[1];
  const { across } = fromBinAxis(at);
  return y < BIN.rimY && across < (innerAt(y) + outerAt(y)) / 2;
}

/** Whether a ball at `at` is over the bin's mouth: its middle inside the rim, at any height. */
function overMouth(at: Vec3): boolean {
  return fromBinAxis(at).across < BIN.innerTop;
}

/**
 * Where the ball touches the bin: its rim, its wall from either side, and the
 * pile it lands on, whose top, from the third ball on, is just over the rim.
 */
function binContacts(at: Vec3, floor: number): Contact[] {
  const y = at[1] - BIN.at[1];
  const { across, out } = fromBinAxis(at);
  const contacts: Contact[] = [];
  const ring = add(add(BIN.at, scale(out, BIN.rimRadius)), [0, BIN.rimY, 0]);
  const fromRing = sub(at, ring);
  const ringDistance = Math.hypot(...fromRing);
  if (ringDistance < R + BIN.rimTube && ringDistance > 0) {
    contacts.push({ normal: scale(fromRing, 1 / ringDistance), depth: R + BIN.rimTube - ringDistance, bounce: RIM_BOUNCE });
  }
  if (at[1] < floor && (insideBin(at) || overMouth(at))) {
    contacts.push({ normal: [0, 1, 0], depth: floor - at[1], bounce: BOUNCE });
  }
  if (y >= BIN.rimY) return contacts;
  if (insideBin(at)) {
    const room = innerAt(y) - R - across;
    if (room < 0) contacts.push({ normal: scale(out, -1), depth: -room, bounce: RIM_BOUNCE });
  } else {
    const gap = across - outerAt(y) - R;
    if (gap < 0) contacts.push({ normal: out, depth: -gap, bounce: RIM_BOUNCE });
  }
  return contacts;
}

/** Everything the ball at `at` touches, with the pile's top, where the next ball in rests, at `floor`. */
function contactsAt(at: Vec3, world: World, floor: number): Contact[] {
  const contacts = binContacts(at, floor);
  for (const collider of world.colliders) {
    const touch = boxGap(at, collider);
    if (touch && touch.gap < 0) contacts.push({ normal: touch.normal, depth: -touch.gap, bounce: BOUNCE });
  }
  return contacts;
}

/**
 * How far the ball at `at` is from touching anything: zero resting on it,
 * below zero overlapping it. Inside the bin, its floor is the bin's own.
 */
export function clearance(at: Vec3, world: World): number {
  let nearest = Infinity;
  for (const collider of world.colliders) {
    const touch = boxGap(at, collider);
    if (touch) nearest = Math.min(nearest, touch.gap);
  }
  const y = at[1] - BIN.at[1];
  const { across, out } = fromBinAxis(at);
  const ring = add(add(BIN.at, scale(out, BIN.rimRadius)), [0, BIN.rimY, 0]);
  nearest = Math.min(nearest, Math.hypot(...sub(at, ring)) - BIN.rimTube - R);
  if (y < BIN.rimY) {
    const wall = insideBin(at) ? innerAt(y) - across - R : across - outerAt(y) - R;
    nearest = Math.min(nearest, wall, insideBin(at) ? y - BIN.floorY - R : Infinity);
  }
  return nearest;
}

/** A ball let go at `at` with `velocity`. */
export function flight(at: Vec3, velocity: Vec3): Ball {
  return { at, velocity, phase: 'flying', still: 0, age: 0 };
}

export function settled({ still, at, age }: Ball): boolean {
  return still >= SETTLE_S || at[1] < FALLEN_Y || age >= MAX_FLIGHT_S;
}

/** Speed into `normal` bounced back, some of it, and on a real knock, some speed along the surface scuffed off too. */
function bounceOff(velocity: Vec3, { normal, bounce }: Contact): Vec3 {
  const into = dot(velocity, normal);
  if (into >= 0) return velocity;
  const along = sub(velocity, scale(normal, into));
  const back = -into * bounce < MIN_REBOUND ? 0 : -into * bounce;
  return add(scale(along, -into > IMPACT_SPEED ? GRIP : 1), scale(normal, back));
}

function step(ball: Ball, world: World): Ball {
  const floor = pileSlot(world.pile)[1];
  let velocity: Vec3 = add(ball.velocity, [0, -GRAVITY * STEP_S, 0]);
  let at = add(ball.at, scale(velocity, STEP_S));
  let holdsUp = false;
  for (const contact of contactsAt(at, world, floor)) {
    at = add(at, scale(contact.normal, contact.depth));
    velocity = bounceOff(velocity, contact);
    if (contact.normal[1] > HOLDS_UP) holdsUp = true;
  }
  // No bounce sends it higher than a toss could: it stays in view.
  if (velocity[1] > 0) velocity = [velocity[0], Math.min(velocity[1], Math.sqrt(2 * GRAVITY * Math.max(CEILING - at[1], 0))), velocity[2]];
  if (holdsUp) {
    const slow = Math.exp(-ROLL_DRAG * STEP_S);
    velocity = [velocity[0] * slow, velocity[1], velocity[2] * slow];
  }
  const still = holdsUp && Math.hypot(...velocity) < STOP_SPEED;
  const phase: Phase = ball.phase === 'flying' && insideBin(at) ? 'in' : ball.phase;
  const next: Ball = {
    at,
    velocity: still ? [0, 0, 0] : velocity,
    phase,
    still: still ? ball.still + STEP_S : 0,
    age: ball.age + STEP_S,
  };
  if (!settled(next) || next.phase !== 'flying') return next;
  // At rest on the pile's top, over the rim of a bin holding two or more, it is in all the same.
  const onPile = next.still >= SETTLE_S && overMouth(at) && at[1] <= floor + ON_PILE_M;
  return { ...next, phase: onPile ? 'in' : 'missed' };
}

/**
 * The ball `seconds` later, in fixed steps, with what is left over from the
 * last frame carried into the next one. A frame moves it at most MAX_FRAME_S,
 * so a long pause is not flown in one.
 */
export function advance(ball: Ball, seconds: number, world: World, carry = 0): { ball: Ball; carry: number } {
  let left = Math.min(Math.max(seconds, 0), MAX_FRAME_S) + carry;
  let next = ball;
  while (left >= STEP_S && !settled(next)) {
    next = step(next, world);
    left -= STEP_S;
  }
  return { ball: next, carry: settled(next) ? 0 : left };
}

/**
 * The point the stage shows at (`x`, `y`) on the level plane `height` metres
 * above the desk top: where the pointer's ray meets the held ball's plane.
 * Null where the ray never comes down to it, as near the top of a tall stage.
 */
export function pointAtHeight(x: number, y: number, height: number, camera: CameraPose, stage: Stage): Vec3 | null {
  const ray = sub(pointAtDepth(x, y, 1, camera, stage), camera.eye);
  if (ray[1] >= 0 || camera.eye[1] <= height) return null;
  return add(camera.eye, scale(ray, (height - camera.eye[1]) / ray[1]));
}

/**
 * Where the held ball sits for the pointer at `point`, on the held plane: kept
 * over the desk and before the wall, and pushed out of the bin and every
 * object, so it never passes through one.
 */
export function held(point: Vec3, world: World): Vec3 {
  const { min, max } = world.desk;
  const keep = ([x, y, z]: Vec3): Vec3 => [
    Math.min(Math.max(x, min[0] + R), max[0] - R),
    y,
    Math.min(Math.max(z, min[2] + R), max[2] - R),
  ];
  let at = keep(point);
  for (let pass = 0; pass < 4; pass += 1) {
    // The bin is solid to a held ball, up to its rim: it is thrown in, never pushed in through the wall.
    const { across, out } = fromBinAxis(at);
    const side = BIN_SIZE.rimRadius + R - across;
    if (at[1] - BIN.at[1] < BIN.rimTop + R && side > 0) at = add(at, scale(out, side));
    for (const collider of world.colliders) {
      const touch = boxGap(at, collider);
      if (touch && touch.gap < 0) at = add(at, scale(touch.normal, -touch.gap));
    }
    at = keep(at);
  }
  return at;
}

export interface Sample {
  /** Where the held ball was. */
  readonly at: Vec3;
  /** When, in milliseconds (an event's timeStamp). */
  readonly ms: number;
}

/**
 * The velocity a flick lets go with: the held ball's own over the last
 * FLICK_WINDOW_MS of `samples` (oldest first), at most MAX_FLICK along the
 * desk, and tossed up TOSS times as fast, at most enough to rise MAX_APEX.
 */
export function release(samples: readonly Sample[]): Vec3 {
  const last = samples.at(-1);
  const first = last && samples.find(({ ms }) => last.ms - ms <= FLICK_WINDOW_MS);
  if (!last || !first || last.ms <= first.ms) return [0, 0, 0];
  const seconds = (last.ms - first.ms) / 1000;
  const vx = (last.at[0] - first.at[0]) / seconds;
  const vz = (last.at[2] - first.at[2]) / seconds;
  const speed = Math.hypot(vx, vz);
  if (speed === 0) return [0, 0, 0];
  const kept = Math.min(speed, MAX_FLICK) / speed;
  return [vx * kept, Math.min(TOSS * speed * kept, MAX_TOSS), vz * kept];
}

/** The keyboard's throw: from home, up 1.5 m/s, coming down through the middle of the bin's mouth. */
export function keyboardThrow(): Vec3 {
  const up = 1.5;
  const through = BIN.at[1] + 0.08;
  const half = GRAVITY / 2;
  const seconds = (up + Math.sqrt(up * up - 4 * half * (through - HOME[1]))) / (2 * half);
  return [(BIN.at[0] - HOME[0]) / seconds, up, (BIN.at[2] - HOME[2]) / seconds];
}
