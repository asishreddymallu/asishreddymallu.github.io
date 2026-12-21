import { describe, expect, it } from 'vitest';
import { deskCamera, objectRect, project, type Stage } from '../../../src/lib/desk/framing';
import { boxCentre } from '../../../src/lib/desk/geometry';
import { GLOW_LEAD, glowPoint, stopBounds } from '../../../src/lib/desk/glow';
import { DESK_STOPS, deskObject } from '../../../src/lib/desk/layout';

const stage: Stage = { width: 1440, height: 824 };
const camera = deskCamera(stage);
const [projects, , , , about] = DESK_STOPS;

describe('the cursor glow', () => {
  it('measures a stop by all of its objects', () => {
    if (!about) throw new Error('No About stop.');
    const { min, max } = stopBounds(about);
    for (const id of about.objects) {
      const bounds = deskObject(id).bounds;
      for (const axis of [0, 1, 2] as const) {
        expect(min[axis]).toBeLessThanOrEqual(bounds.min[axis]);
        expect(max[axis]).toBeGreaterThanOrEqual(bounds.max[axis]);
      }
    }
  });

  it('hangs just in front of the middle of the object when focus, not the pointer, picked it', () => {
    if (!projects) throw new Error('No Projects stop.');
    const middle = project(boxCentre(stopBounds(projects)), camera, stage);
    const glow = project(glowPoint(projects, null, camera, stage), camera, stage);
    expect(glow.x).toBeCloseTo(middle.x, 6);
    expect(glow.y).toBeCloseTo(middle.y, 6);
    expect(glow.depth).toBeCloseTo(middle.depth - GLOW_LEAD, 9);
  });

  it('follows the pointer, just in front of the object', () => {
    if (!projects) throw new Error('No Projects stop.');
    const rect = objectRect('laptop', camera, stage);
    const pointer = { x: rect.left + 40, y: (rect.top + rect.bottom) / 2 };
    const middle = project(boxCentre(stopBounds(projects)), camera, stage);
    const glow = project(glowPoint(projects, pointer, camera, stage), camera, stage);
    expect(glow.x).toBeCloseTo(pointer.x, 6);
    expect(glow.y).toBeCloseTo(pointer.y, 6);
    expect(glow.depth).toBeCloseTo(middle.depth - GLOW_LEAD, 9);
    expect(GLOW_LEAD).toBeGreaterThan(0);
  });
});
