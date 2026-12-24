import { describe, expect, it } from 'vitest';
import { deskCamera, deskSlab, project } from '../../../src/lib/desk/framing';
import { add, scale, type Vec3 } from '../../../src/lib/desk/geometry';
import { DESK_OBJECTS, deskObject, WALL_Z } from '../../../src/lib/desk/layout';
import { PAPER_BALL_RADIUS } from '../../../src/lib/desk/models';
import { partPoints, placePoints } from '../../../src/lib/desk/parts';
import {
  advance,
  pointAtHeight,
  BIN,
  clearance,
  deskWorld,
  flight,
  held,
  HELD_Y,
  HOME,
  keyboardThrow,
  MAX_APEX,
  MAX_FLICK,
  release,
  settled,
  TOSS,
  type Ball,
  type Sample,
} from '../../../src/lib/desk/paper-ball';
import { pileSlot, PILE_SIZE } from '../../../src/lib/desk/paper-ball-look';

const STAGE = { width: 1440, height: 824 };
const CAMERA = deskCamera(STAGE);
const WORLD = deskWorld(deskSlab(STAGE, CAMERA));
const R = PAPER_BALL_RADIUS;
/** How far a step may leave the ball overlapping something before the next one pushes it out. */
const SINK = 0.002;

/** Every frame of a ball let go at `from` with `velocity`, until it settles or `limitS` passes. */
function fly(from: Vec3, velocity: Vec3, fps = 60, limitS = 4, world = WORLD): Ball[] {
  const frames: Ball[] = [];
  let ball = flight(from, velocity);
  let carry = 0;
  for (let frame = 0; frame < limitS * fps && !settled(ball); frame += 1) {
    ({ ball, carry } = advance(ball, 1 / fps, world, carry));
    frames.push(ball);
  }
  return frames;
}

/** Where a flick from home lets go: the ball held at home's spot. */
const LET_GO: Vec3 = [HOME[0], HELD_Y, HOME[2]];

/** Pointer samples 16 ms apart, moving at `speed` along `direction` (radians on the desk) and ending at LET_GO. */
function samplesAlong(direction: number, speed: number): Sample[] {
  const heading: Vec3 = [Math.cos(direction), 0, Math.sin(direction)];
  return [-96, -80, -64, -48, -32, -16, 0].map((ms) => ({ at: add(LET_GO, scale(heading, (speed * ms) / 1000)), ms: 1000 + ms }));
}

/** The direction from LET_GO to the middle of the bin. */
const TO_BIN = Math.atan2(BIN.at[2] - LET_GO[2], BIN.at[0] - LET_GO[0]);

function flick(speed: number, degreesOff = 0): Ball[] {
  return fly(LET_GO, release(samplesAlong(TO_BIN + (degreesOff * Math.PI) / 180, speed)));
}

const last = (frames: readonly Ball[]): Ball => {
  const ball = frames.at(-1);
  if (!ball) throw new Error('No frames.');
  return ball;
};

describe('where the ball rests', () => {
  it('is the paper ball on the desk, and three can lie in the bin, the third peeking over its rim', () => {
    expect(HOME).toEqual(add(deskObject('paper-ball').at, [0, R, 0]));
    expect(PILE_SIZE).toBe(3);
    const slots = [0, 1, 2].map(pileSlot);
    for (const [x, , z] of slots) expect(Math.hypot(x - BIN.at[0], z - BIN.at[2])).toBeLessThan(BIN.innerTop - R / 2);
    expect(slots[0]?.[1]).toBeCloseTo(BIN.floorY + R, 6);
    expect((slots[2]?.[1] ?? 0) + R).toBeGreaterThan(BIN.rimY);
    expect(pileSlot(5)).toEqual(slots[2]);
  });
});

describe('the keyboard throw', () => {
  it.each([30, 60, 144])('lands in the bin within 400 ms at %i frames a second, and stays there', (fps) => {
    const frames = fly(HOME, keyboardThrow(), fps);
    const inAt = frames.findIndex(({ phase }) => phase === 'in');
    expect(inAt).toBeGreaterThan(0);
    expect((inAt + 1) / fps).toBeLessThanOrEqual(0.4);
    const end = last(frames);
    expect(settled(end)).toBe(true);
    expect(end.phase).toBe('in');
    expect(Math.hypot(end.at[0] - BIN.at[0], end.at[2] - BIN.at[2])).toBeLessThan(BIN.innerTop - R + SINK);
    expect(end.at[1]).toBeLessThan(BIN.rimY);
  });

  // The third ball rests over the rim, on the two below it, and so does any after it: each is in all the same.
  it.each([0, 1, 2, 3])('comes to rest on the %i balls already in the bin, and counts as in', (pile) => {
    const frames = fly(HOME, keyboardThrow(), 60, 4, deskWorld(deskSlab(STAGE, CAMERA), pile));
    const end = last(frames);
    expect(settled(end)).toBe(true);
    expect(end.phase).toBe('in');
    expect(frames.length / 60).toBeLessThan(1.5);
    expect(end.at[1]).toBeCloseTo(pileSlot(pile)[1], 2);
  });
});

describe('a ball on the desk', () => {
  it('bounces lower each time and comes to rest within 2 s, a miss', () => {
    const frames = fly([HOME[0], 0.2, HOME[2]], [0, 0, 0], 240, 2);
    const tops: number[] = [];
    for (let i = 1; i < frames.length - 1; i += 1) {
      const [before, now, after] = [frames[i - 1], frames[i], frames[i + 1]];
      if (before && now && after && now.at[1] > before.at[1] && now.at[1] >= after.at[1] && now.at[1] > R + 1e-4) tops.push(now.at[1]);
    }
    expect(tops.length).toBeGreaterThan(0);
    for (let i = 1; i < tops.length; i += 1) expect(tops[i]).toBeLessThan(tops[i - 1] ?? Infinity);
    const end = last(frames);
    expect(settled(end)).toBe(true);
    expect(end.at[1]).toBeCloseTo(R, 4);
    expect(end.phase).toBe('missed');
  });

  it('never sinks into the desk, the wall, the bin or any object, thrown any way', () => {
    for (let degrees = 0; degrees < 360; degrees += 20) {
      for (const speed of [0.3, 0.7, MAX_FLICK]) {
        for (const ball of fly(LET_GO, release(samplesAlong((degrees * Math.PI) / 180, speed)))) {
          if (ball.at[1] < -R) break;
          expect(clearance(ball.at, WORLD), `${degrees}° at ${speed} m/s, at ${ball.at.join(', ')}`).toBeGreaterThan(-SINK);
        }
      }
    }
  });

  it('is missed once it falls off the desk', () => {
    const end = last(fly([WORLD.desk.min[0] + 0.05, 0.1, HOME[2]], [-1.2, 0.5, 0]));
    expect(end.phase).toBe('missed');
    expect(settled(end)).toBe(true);
    expect(end.at[1]).toBeLessThan(0);
  });
});

describe('a flick toward the bin', () => {
  it('goes in at 0.44 m/s', () => {
    expect(last(flick(0.44)).phase).toBe('in');
  });

  it('lands short at half that, and flies past at three times', () => {
    expect(last(flick(0.22)).phase).toBe('missed');
    expect(last(flick(1.3)).phase).toBe('missed');
  });

  it.each([-12, 12])('still goes in aimed %i° off', (degrees) => {
    expect(last(flick(0.44, degrees)).phase).toBe('in');
  });

  it('stays in view however hard it is thrown', () => {
    for (const speed of [1, MAX_FLICK, 5]) {
      const top = Math.max(...flick(speed, 180).map(({ at }) => at[1]));
      expect(top).toBeLessThanOrEqual(HELD_Y + MAX_APEX + 1e-9);
      expect(project([LET_GO[0], top, LET_GO[2]], CAMERA, STAGE).y).toBeGreaterThan(0);
    }
  });
});

describe('release', () => {
  it("keeps the held ball's speed over the last 80 ms, and tosses it up in proportion", () => {
    const slowThenFast: Sample[] = [
      { at: [0, HELD_Y, 0], ms: 0 },
      { at: [0.001, HELD_Y, 0], ms: 100 },
      ...[16, 32, 48, 64, 80].map((after) => ({ at: [0.001 + (0.4 * after) / 1000, HELD_Y, 0] as Vec3, ms: 100 + after })),
    ];
    const [vx, vy, vz] = release(slowThenFast);
    expect(vx).toBeCloseTo(0.4, 6);
    expect(vz).toBeCloseTo(0, 6);
    expect(vy).toBeCloseTo(TOSS * 0.4, 6);
  });

  it('caps the speed along the desk, and the toss so the ball never rises more than MAX_APEX', () => {
    const [vx, vy, vz] = release(samplesAlong(0, 10));
    expect(Math.hypot(vx, vz)).toBeCloseTo(MAX_FLICK, 6);
    expect((vy * vy) / (2 * 9.81)).toBeLessThanOrEqual(MAX_APEX + 1e-9);
  });

  it('throws nothing from a still pointer or a single sample', () => {
    expect(release(samplesAlong(0, 0))).toEqual([0, 0, 0]);
    expect(release([{ at: LET_GO, ms: 5 }])).toEqual([0, 0, 0]);
    expect(release([])).toEqual([0, 0, 0]);
  });
});

describe('held', () => {
  it("sits where the pointer's ray meets the held height, over open desk", () => {
    const { x, y } = project([HOME[0] + 0.05, HELD_Y, HOME[2] + 0.1], CAMERA, STAGE);
    const point = pointAtHeight(x, y, HELD_Y, CAMERA, STAGE);
    if (!point) throw new Error('The desk is below the camera.');
    expect(held(point, WORLD)).toEqual(point);
  });

  it('is pushed out of the bin and the laptop, and kept over the desk and before the wall', () => {
    for (const id of ['bin', 'laptop'] as const) {
      const { min, max } = deskObject(id).bounds;
      const inside: Vec3 = [(min[0] + max[0]) / 2, HELD_Y, (min[2] + max[2]) / 2];
      expect(clearance(held(inside, WORLD), WORLD), id).toBeGreaterThan(-1e-6);
    }
    const [x, , z] = held([WORLD.desk.max[0] + 1, HELD_Y, WORLD.desk.max[2] + 1], WORLD);
    expect(x).toBeLessThanOrEqual(WORLD.desk.max[0] - R);
    expect(z).toBeLessThanOrEqual(WORLD.desk.max[2] - R);
    expect(held([HOME[0], HELD_Y, -5], WORLD)[2]).toBeGreaterThanOrEqual(WORLD.desk.min[2] + R);
  });
});

describe('pointAtHeight', () => {
  it('finds the point a spot on the stage shows at a given height above the desk', () => {
    for (const [x, y, height] of [
      [720, 600, 0],
      [100, 700, 0.06],
      [1300, 450, 0.2],
    ] as const) {
      const point = pointAtHeight(x, y, height, CAMERA, STAGE);
      expect(point?.[1]).toBeCloseTo(height, 9);
      const back = project(point ?? [0, 0, 0], CAMERA, STAGE);
      expect(back.x).toBeCloseTo(x, 6);
      expect(back.y).toBeCloseTo(y, 6);
    }
  });

  it('finds none for a height the camera looks up at, or a ray that never comes down', () => {
    expect(pointAtHeight(720, 400, CAMERA.eye[1] + 0.1, CAMERA, STAGE)).toBeNull();
    const looking = { ...CAMERA, target: add(CAMERA.eye, [0, 0.5, -1]) };
    expect(pointAtHeight(720, 400, HELD_Y, looking, STAGE)).toBeNull();
  });
});

describe('the world', () => {
  it('ends at the wall, where the desk top does', () => {
    expect(WORLD.desk.min[2]).toBe(WALL_Z);
  });

  it('holds every part of every other object: each point of its outline is inside its box', () => {
    for (const { id, parts, at, yaw } of DESK_OBJECTS) {
      if (id === 'bin' || id === 'paper-ball') continue;
      for (const part of parts) {
        for (const point of placePoints(partPoints(part), at, yaw)) {
          expect(clearance(point, WORLD), `${id} at ${point.join(', ')}`).toBeLessThanOrEqual(-R + 1e-9);
        }
      }
    }
  });
});

describe('clearance', () => {
  it('is zero for the ball resting on the desk, and below zero inside an object', () => {
    expect(clearance(HOME, WORLD)).toBeCloseTo(0, 6);
    // Inside the laptop's base, under its keyboard.
    expect(clearance(add(deskObject('laptop').at, [0, 0.005, 0]), WORLD)).toBeLessThan(-R);
    expect(clearance(add(BIN.at, [BIN.outerBottom, 0.05, 0]), WORLD)).toBeLessThan(0);
  });
});
