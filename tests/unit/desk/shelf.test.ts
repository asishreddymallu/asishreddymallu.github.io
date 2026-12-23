/**
 * The shelf's stills: the camera each object's still is drawn with, where
 * the files go, and the committed files, drawn by
 * scripts/generate-desk-posters.mjs from the scene as it is now (the
 * posters' fingerprint, poster.test.ts, covers them too).
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { deskCamera, deskSlab, pointsRect, project, type CameraPose } from '../../../src/lib/desk/framing';
import type { Vec3 } from '../../../src/lib/desk/geometry';
import { DESK_STOPS, DESK_TOP, deskObject, type DeskStop } from '../../../src/lib/desk/layout';
import { PANEL_IDS, stopOf } from '../../../src/lib/desk/panels';
import { POSTER_FORMATS } from '../../../src/lib/desk/poster';
import {
  SHELF_PANELS,
  SHELF_STILL_FILL,
  SHELF_STILL_STAGE,
  SHELF_STILL_WIDTHS,
  shelfCamera,
  shelfStillPath,
  shelfStillSrcset,
  stillStop,
} from '../../../src/lib/desk/shelf';
import { THEMES } from '../../../src/lib/theme';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
/** Rounding the close-up's solver may leave, in pixels. */
const PIXEL_SLACK = 1e-3;
const SHELF_STOPS: readonly DeskStop[] = SHELF_PANELS.map(stopOf);

const drawnBy = (stop: DeskStop, camera: CameraPose) =>
  pointsRect(
    stop.objects.flatMap((id) => deskObject(id).outline),
    camera,
    SHELF_STILL_STAGE,
  );

/** Which way a camera looks, as a unit vector. */
function forward({ eye, target }: CameraPose): readonly number[] {
  const along = target.map((value, axis) => value - eye[axis]!);
  const length = Math.hypot(...along);
  return along.map((value) => value / length);
}

describe('the shelf', () => {
  it('shows every object that opens a panel, in tour order, and not the lamp', () => {
    expect(SHELF_PANELS).toEqual(PANEL_IDS);
    expect(SHELF_STOPS).toEqual(DESK_STOPS.filter(({ action }) => action.kind !== 'theme'));
  });
});

describe('the camera a still is drawn with', () => {
  it.each(SHELF_STOPS.map((stop) => [stop.label, stop] as const))('puts %s in the middle of the square', (_, stop) => {
    const { left, top, right, bottom } = drawnBy(stop, shelfCamera(stop));
    expect((left + right) / 2).toBeCloseTo(SHELF_STILL_STAGE.width / 2, 3);
    expect((top + bottom) / 2).toBeCloseTo(SHELF_STILL_STAGE.height / 2, 3);
  });

  it.each(SHELF_STOPS.map((stop) => [stop.label, stop] as const))(
    `draws %s across ${SHELF_STILL_FILL * 100}% of the square one way, and no more the other`,
    (_, stop) => {
      const { left, top, right, bottom } = drawnBy(stop, shelfCamera(stop));
      const across = (right - left) / SHELF_STILL_STAGE.width;
      const down = (bottom - top) / SHELF_STILL_STAGE.height;
      expect(Math.max(across, down)).toBeCloseTo(SHELF_STILL_FILL, 6);
      expect(Math.min(across, down)).toBeLessThanOrEqual(SHELF_STILL_FILL + PIXEL_SLACK);
    },
  );

  it.each(SHELF_STOPS.map((stop) => [stop.label, stop] as const))(
    'looks at %s the way the desk does: moved closer, never turned',
    (_, stop) => {
      const desk = deskCamera(SHELF_STILL_STAGE);
      const still = shelfCamera(stop);
      forward(still).forEach((value, axis) => expect(value).toBeCloseTo(forward(desk)[axis]!, 9));
      expect(still.fov).toBe(desk.fov);
      expect(Math.hypot(...still.eye.map((value, axis) => value - drawnCentre(stop)[axis]!))).toBeLessThan(
        Math.hypot(...desk.eye.map((value, axis) => value - drawnCentre(stop)[axis]!)),
      );
    },
  );
});

describe('the desk under a still', () => {
  it.each(SHELF_STOPS.map((stop) => [stop.label, stop] as const))(
    "runs off the bottom of %s's square, or past the camera",
    (_, stop) => {
      const still = shelfCamera(stop);
      const slab = deskSlab(SHELF_STILL_STAGE, deskCamera(SHELF_STILL_STAGE), [still]);
      const frontEdge: Vec3 = [still.target[0], DESK_TOP.max[1], slab.max[2]];
      const ahead = forward(still).reduce((sum, value, axis) => sum + value * (frontEdge[axis]! - still.eye[axis]!), 0);
      if (ahead > 0) expect(project(frontEdge, still, SHELF_STILL_STAGE).y).toBeGreaterThan(SHELF_STILL_STAGE.height);
      expect(slab.max[2]).toBeGreaterThanOrEqual(DESK_TOP.max[2]);
    },
  );
});

/** The middle of a stop's objects, in metres. */
function drawnCentre(stop: DeskStop): readonly number[] {
  const points = stop.objects.flatMap((id) => deskObject(id).outline);
  return [0, 1, 2].map(
    (axis) => (Math.min(...points.map((point) => point[axis]!)) + Math.max(...points.map((point) => point[axis]!))) / 2,
  );
}

describe('which still a stage is drawn as', () => {
  it('is none on the site, where no stage names one', () => {
    expect(stillStop(undefined)).toBeNull();
  });

  it.each(PANEL_IDS)("is %s's stop when the stage names it", (panel) => {
    expect(stillStop(panel)).toBe(DESK_STOPS.indexOf(stopOf(panel)));
  });

  it('refuses a name the shelf has no still for', () => {
    expect(() => stillStop('lamp')).toThrow(/lamp/);
  });
});

describe('shelfStillPath', () => {
  it("names a still by its object's panel, theme and width", () => {
    expect(shelfStillPath('contact', 'dark', 720, 'avif')).toBe('desk/shelf/contact-dark-720.avif');
  });
});

describe('shelfStillSrcset', () => {
  it('lists every width of a still in one format, each at its address', () => {
    expect(shelfStillSrcset('projects', 'light', 'avif', (path) => `/base/${path}`)).toBe(
      '/base/desk/shelf/projects-light-720.avif 720w, /base/desk/shelf/projects-light-1080.avif 1080w',
    );
  });
});

describe('the committed stills', () => {
  it.each(
    SHELF_PANELS.flatMap((panel) =>
      THEMES.flatMap((theme) =>
        SHELF_STILL_WIDTHS.flatMap((width) =>
          POSTER_FORMATS.map((format) => [shelfStillPath(panel, theme, width, format), width] as const),
        ),
      ),
    ),
  )('public/%s is square, at its width, in its format', async (path, size) => {
    const { width, height, format } = await sharp(join(ROOT, 'public', path)).metadata();
    expect([width, height]).toEqual([size, size]);
    expect(path.endsWith(format === 'heif' ? 'avif' : (format ?? ''))).toBe(true);
  });
});
