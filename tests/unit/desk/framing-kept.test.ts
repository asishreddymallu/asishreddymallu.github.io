import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  deskCamera,
  objectRect,
  pointsRect,
  screenPolygon,
  type CameraPose,
  type Rect,
  type Stage,
} from '../../../src/lib/desk/framing';
import type { Vec3 } from '../../../src/lib/desk/geometry';
import { DESK_OBJECTS, deskObject, type DeskObjectId } from '../../../src/lib/desk/layout';

/**
 * The framing on main before the desk's objects became real models: the
 * models may change how each object looks, never where it sits or how big
 * it is drawn. Each edge may move by 3% of the object's own size.
 */
const TOLERANCE = 0.03;

type Edges = readonly [left: number, top: number, right: number, bottom: number];
type Corner = readonly [x: number, y: number];

interface FrozenStage {
  readonly stage: Stage;
  readonly camera: { readonly eye: Vec3; readonly target: Vec3; readonly fov: number };
  readonly rects: Readonly<Record<DeskObjectId, Edges>>;
  readonly screen: readonly Corner[];
}

const FROZEN: readonly FrozenStage[] = (
  JSON.parse(readFileSync(new URL('./fixtures/framing-before-4b.json', import.meta.url), 'utf8')) as {
    stages: FrozenStage[];
  }
).stages;

/** Screens whose desk camera must stay as it was; the portrait camera is reframed on purpose. */
const LANDSCAPE = new Set(['1440x824', '1024x692']);

const key = ({ width, height }: Stage): string => `${width}x${height}`;
const edges = ({ left, top, right, bottom }: Rect): Edges => [left, top, right, bottom];

function expectClose(actual: Edges, frozen: Edges, label: string): void {
  const [left, top, right, bottom] = frozen;
  const across = (right - left) * TOLERANCE;
  const down = (bottom - top) * TOLERANCE;
  const slack = [across, down, across, down];
  actual.forEach((value, index) => {
    const delta = Math.abs(value - (frozen[index] ?? Number.NaN));
    expect(delta, `${label} edge ${index}: ${value} against ${frozen[index]}`).toBeLessThanOrEqual(
      slack[index] ?? 0,
    );
  });
}

describe('the framing the models keep', () => {
  it('has a frozen record of every object at every stage', () => {
    expect(FROZEN.map((frozen) => key(frozen.stage))).toEqual(['1440x824', '1024x692', '768x948']);
    for (const frozen of FROZEN) {
      expect(Object.keys(frozen.rects).sort()).toEqual(DESK_OBJECTS.map(({ id }) => id).sort());
    }
  });

  describe.each(FROZEN)('at $stage.width by $stage.height', (frozen) => {
    const camera: CameraPose = frozen.camera;

    it.each(DESK_OBJECTS.map(({ id }) => id))('draws the %s where and as big as it was', (id) => {
      const rect = pointsRect(deskObject(id).outline, camera, frozen.stage);
      expectClose(edges(rect), frozen.rects[id], id);
    });

    it('keeps the laptop the widest object', () => {
      const width = (id: DeskObjectId): number => {
        const rect = pointsRect(deskObject(id).outline, camera, frozen.stage);
        return rect.right - rect.left;
      };
      const laptop = width('laptop');
      for (const { id } of DESK_OBJECTS) {
        if (id !== 'laptop') expect(laptop, id).toBeGreaterThan(width(id));
      }
    });

    it('keeps the screen where it was', () => {
      const corners = screenPolygon(camera, frozen.stage);
      const xs = frozen.screen.map(([x]) => x);
      const ys = frozen.screen.map(([, y]) => y);
      const slackX = (Math.max(...xs) - Math.min(...xs)) * TOLERANCE;
      const slackY = (Math.max(...ys) - Math.min(...ys)) * TOLERANCE;
      expect(corners).toHaveLength(frozen.screen.length);
      corners.forEach(({ x, y }, index) => {
        const [fx, fy] = frozen.screen[index] ?? [Number.NaN, Number.NaN];
        expect(Math.abs(x - fx), `corner ${index} x`).toBeLessThanOrEqual(slackX);
        expect(Math.abs(y - fy), `corner ${index} y`).toBeLessThanOrEqual(slackY);
      });
    });

    it.runIf(LANDSCAPE.has(key(frozen.stage)))('frames the desk as it did', () => {
      const current = deskCamera(frozen.stage);
      for (const { id } of DESK_OBJECTS) {
        expectClose(edges(objectRect(id, current, frozen.stage)), frozen.rects[id], `${id} under today's camera`);
      }
    });
  });
});
