import { describe, expect, it } from 'vitest';
import {
  deskCamera,
  deskSlab,
  frameDesk,
  hitRect,
  LIFT_PX,
  liftMetres,
  MIN_HIT_PX,
  objectRect,
  pointAtDepth,
  project,
  rectArea,
  SAFE_AREA,
  screenRect,
  stopRect,
  type CameraPose,
  type Rect,
  type Stage,
} from '../../../src/lib/desk/framing';
import { add, boxCentre, boxCorners, dot, normalize, sub, type Box } from '../../../src/lib/desk/geometry';
import { DESK_OBJECTS, DESK_STOPS, DESK_TOP, DESK_WIDTH, LAPTOP_SCREEN } from '../../../src/lib/desk/layout';
import { FOV_DEGREES } from '../../../src/lib/desk/view';

/** 1440 by 900 less the 76 px top bar: the screen the desk is framed for. */
const REFERENCE: Stage = { width: 1440, height: 824 };
/** Landscape screens that share the reference camera, so one poster fits them all. */
const WIDE: readonly Stage[] = [
  REFERENCE,
  { width: 1920, height: 1004 },
  { width: 1366, height: 692 },
  { width: 1280, height: 644 },
  { width: 2400, height: 1000 },
];
/** Every screen shape the desk supports, from a portrait tablet to 2.4:1. */
const STAGES: readonly Stage[] = [
  ...WIDE,
  { width: 768, height: 948 },
  { width: 800, height: 1066 },
  { width: 1024, height: 692 },
  { width: 1180, height: 740 },
];
const LAPTOP_WIDTH_PX = { min: 300, max: 350 };
/** One A4 sheet in a small tray, narrower than the laptop. */
const RESUME_WIDTH_PX = { min: 200, max: 230 };
/** A 6 to 7 cm crumpled ball: a small prop, smaller than the cricket ball. */
const PAPER_BALL_WIDTH_PX = { min: 60, max: 70 };
const MIN_OBJECT_WIDTH_PX = 60;
const MAX_SCREEN_TILT_DEGREES = 5;
/** "About 1.6 m": how much wider the desk may draw at 1440 by 900 to run off both sides. */
const MAX_WIDER_AT_REFERENCE = 0.1;
/** Rounding the solver may leave, as a share of the stage. */
const SLACK = 1e-4;

const width = (rect: Rect) => rect.right - rect.left;
const degrees = (radians: number) => (radians * 180) / Math.PI;

function expectInside(rect: Rect, stage: Stage, what: string): void {
  expect(rect.left / stage.width, `${what} left`).toBeGreaterThanOrEqual(SAFE_AREA.left - SLACK);
  expect(rect.right / stage.width, `${what} right`).toBeLessThanOrEqual(SAFE_AREA.right + SLACK);
  expect(rect.top / stage.height, `${what} top`).toBeGreaterThanOrEqual(SAFE_AREA.top - SLACK);
  expect(rect.bottom / stage.height, `${what} bottom`).toBeLessThanOrEqual(SAFE_AREA.bottom + SLACK);
}

describe('project', () => {
  const camera: CameraPose = { eye: [0, 0, 0], target: [0, 0, -1], fov: FOV_DEGREES };
  const halfHeight = Math.tan((FOV_DEGREES * Math.PI) / 360);

  it('puts the point the camera looks at in the middle of the stage', () => {
    const { x, y, depth } = project([0, 0, -2], camera, REFERENCE);
    expect(x).toBeCloseTo(REFERENCE.width / 2, 6);
    expect(y).toBeCloseTo(REFERENCE.height / 2, 6);
    expect(depth).toBeCloseTo(2, 6);
  });

  it('puts the top and right edges of the view on the stage’s edges', () => {
    const aspect = REFERENCE.width / REFERENCE.height;
    expect(project([0, halfHeight, -1], camera, REFERENCE).y).toBeCloseTo(0, 6);
    expect(project([halfHeight * aspect, 0, -1], camera, REFERENCE).x).toBeCloseTo(REFERENCE.width, 6);
  });

  it('shrinks things with distance', () => {
    const span = (z: number) =>
      project([0.1, 0, z], camera, REFERENCE).x - project([0, 0, z], camera, REFERENCE).x;
    expect(span(-2)).toBeCloseTo(span(-1) / 2, 6);
  });
});

describe('frameDesk', () => {
  const cube: Box = { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] };
  const focus = [0, 0.5, 0] as const;

  it('fills the band below the hero on a wide stage', () => {
    const stage: Stage = { width: 2400, height: 1000 };
    const rect = screenRect(cube, frameDesk(stage, boxCorners(cube), focus), stage);
    expect(rect.top / stage.height).toBeCloseTo(SAFE_AREA.top, 3);
    expect(rect.bottom / stage.height).toBeCloseTo(SAFE_AREA.bottom, 3);
  });

  it('fits the width instead on a tall stage, still centred on the focus', () => {
    const stage: Stage = { width: 500, height: 1000 };
    const rect = screenRect(cube, frameDesk(stage, boxCorners(cube), focus), stage);
    expectInside(rect, stage, 'cube');
    expect(rect.left / stage.width).toBeCloseTo(SAFE_AREA.left, 3);
    expect((rect.left + rect.right) / 2).toBeCloseTo(stage.width / 2, 3);
  });
});

describe('the desk camera', () => {
  it.each(STAGES)('keeps every object inside the safe area at $width by $height', (stage) => {
    const camera = deskCamera(stage);
    for (const { id } of DESK_OBJECTS) expectInside(objectRect(id, camera, stage), stage, id);
  });

  it.each(STAGES)('centres the laptop across $width by $height', (stage) => {
    const laptop = objectRect('laptop', deskCamera(stage), stage);
    expect((laptop.left + laptop.right) / 2).toBeCloseTo(stage.width / 2, 3);
  });

  it(`draws the laptop ${LAPTOP_WIDTH_PX.min} to ${LAPTOP_WIDTH_PX.max} px wide at 1440 by 900`, () => {
    const laptop = width(objectRect('laptop', deskCamera(REFERENCE), REFERENCE));
    expect(laptop).toBeGreaterThanOrEqual(LAPTOP_WIDTH_PX.min);
    expect(laptop).toBeLessThanOrEqual(LAPTOP_WIDTH_PX.max);
  });

  it.each(STAGES)('gives the laptop the largest screen area at $width by $height', (stage) => {
    const camera = deskCamera(stage);
    const laptop = rectArea(objectRect('laptop', camera, stage));
    for (const { id } of DESK_OBJECTS.filter(({ id }) => id !== 'laptop')) {
      expect(rectArea(objectRect(id, camera, stage)), id).toBeLessThan(laptop);
    }
  });

  it.each(STAGES)('draws the laptop wider than any other object at $width by $height', (stage) => {
    const camera = deskCamera(stage);
    const laptop = width(objectRect('laptop', camera, stage));
    for (const { id } of DESK_OBJECTS.filter(({ id }) => id !== 'laptop')) {
      expect(width(objectRect(id, camera, stage)), id).toBeLessThan(laptop);
    }
  });

  it(`draws the résumé tray ${RESUME_WIDTH_PX.min} to ${RESUME_WIDTH_PX.max} px wide at 1440 by 900`, () => {
    const resume = width(objectRect('resume', deskCamera(REFERENCE), REFERENCE));
    expect(resume).toBeGreaterThanOrEqual(RESUME_WIDTH_PX.min);
    expect(resume).toBeLessThanOrEqual(RESUME_WIDTH_PX.max);
  });

  it(`draws the paper ball ${PAPER_BALL_WIDTH_PX.min} to ${PAPER_BALL_WIDTH_PX.max} px wide at 1440 by 900, smaller than the cricket ball`, () => {
    const camera = deskCamera(REFERENCE);
    const paperBall = width(objectRect('paper-ball', camera, REFERENCE));
    expect(paperBall).toBeGreaterThanOrEqual(PAPER_BALL_WIDTH_PX.min);
    expect(paperBall).toBeLessThanOrEqual(PAPER_BALL_WIDTH_PX.max);
    expect(paperBall).toBeLessThan(width(objectRect('ball', camera, REFERENCE)));
  });

  it(`draws no object narrower than ${MIN_OBJECT_WIDTH_PX} px at 1440 by 900`, () => {
    const camera = deskCamera(REFERENCE);
    for (const { id } of DESK_OBJECTS) {
      expect(width(objectRect(id, camera, REFERENCE)), id).toBeGreaterThanOrEqual(MIN_OBJECT_WIDTH_PX);
    }
  });

  it('turns the laptop screen to face the camera', () => {
    const toEye = normalize(sub(deskCamera(REFERENCE).eye, LAPTOP_SCREEN.centre));
    expect(degrees(Math.acos(dot(LAPTOP_SCREEN.normal, toEye)))).toBeLessThan(MAX_SCREEN_TILT_DEGREES);
  });

  it.each(STAGES)('runs the desk top off both sides and the bottom at $width by $height', (stage) => {
    const camera = deskCamera(stage);
    const slab = deskSlab(stage, camera);
    const [left, , back] = slab.min;
    const [right, top, front] = slab.max;
    expect(project([left, top, back], camera, stage).x).toBeLessThan(0);
    expect(project([right, top, back], camera, stage).x).toBeGreaterThan(stage.width);
    expect(project([0, top, front], camera, stage).y).toBeGreaterThan(stage.height);
  });

  it('keeps the desk about 1.6 m wide at 1440 by 900', () => {
    const slab = deskSlab(REFERENCE, deskCamera(REFERENCE));
    expect(slab.max[0] - slab.min[0]).toBeGreaterThanOrEqual(DESK_WIDTH);
    expect(slab.max[0] - slab.min[0]).toBeLessThanOrEqual(DESK_WIDTH + MAX_WIDER_AT_REFERENCE);
    expect(slab.min[2]).toBe(DESK_TOP.min[2]);
  });

  it('uses one camera on every landscape stage from 16:10 to 2.4:1, so one poster fits them', () => {
    const reference = deskCamera(REFERENCE);
    for (const stage of WIDE) {
      const camera = deskCamera(stage);
      for (const axis of [0, 1, 2] as const) {
        expect(camera.eye[axis]).toBeCloseTo(reference.eye[axis], 4);
        expect(camera.target[axis]).toBeCloseTo(reference.target[axis], 4);
      }
    }
  });
});

describe('hit areas', () => {
  it('grows a small rect to the minimum about its centre', () => {
    const half = MIN_HIT_PX / 2;
    expect(hitRect({ left: 10, top: 10, right: 30, bottom: 20 })).toEqual({
      left: 20 - half,
      top: 15 - half,
      right: 20 + half,
      bottom: 15 + half,
    });
  });

  it('leaves a big rect as it is', () => {
    const rect = { left: 0, top: 0, right: 100, bottom: 80 };
    expect(hitRect(rect)).toEqual(rect);
  });

  it('covers every object of a stop', () => {
    const camera = deskCamera(REFERENCE);
    for (const stop of DESK_STOPS) {
      const area = stopRect(stop, camera, REFERENCE);
      for (const id of stop.objects) {
        const rect = objectRect(id, camera, REFERENCE);
        expect(area.left, id).toBeLessThanOrEqual(rect.left);
        expect(area.right, id).toBeGreaterThanOrEqual(rect.right);
        expect(area.top, id).toBeLessThanOrEqual(rect.top);
        expect(area.bottom, id).toBeGreaterThanOrEqual(rect.bottom);
      }
    }
  });
});

describe('hovering', () => {
  it.each(STAGES)('lifts every object 4 to 6 px on screen at $width by $height', (stage) => {
    expect(LIFT_PX).toBeGreaterThanOrEqual(4);
    expect(LIFT_PX).toBeLessThanOrEqual(6);
    const camera = deskCamera(stage);
    for (const { id, bounds } of DESK_OBJECTS) {
      const centre = boxCentre(bounds);
      const lifted = add(centre, [0, liftMetres(id, camera, stage), 0]);
      const moved = project(centre, camera, stage).y - project(lifted, camera, stage).y;
      expect(moved, id).toBeGreaterThanOrEqual(4);
      expect(moved, id).toBeLessThanOrEqual(6);
    }
  });

  it('finds the point a spot on the stage shows at a given depth', () => {
    const camera = deskCamera(REFERENCE);
    for (const [x, y, depth] of [
      [720, 500, 1.2],
      [100, 700, 0.8],
      [1300, 300, 2],
    ] as const) {
      const back = project(pointAtDepth(x, y, depth, camera, REFERENCE), camera, REFERENCE);
      expect(back.x).toBeCloseTo(x, 6);
      expect(back.y).toBeCloseTo(y, 6);
      expect(back.depth).toBeCloseTo(depth, 9);
    }
  });
});
