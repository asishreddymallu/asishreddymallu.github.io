/**
 * The desk on an upright tablet. The desk fills the stage's width, so a stage
 * as tall as the screen only adds blank wall above the desk and empty desk
 * below it. Held upright, the stage is no taller than
 * PORTRAIT_STAGE_HEIGHT_RATIO of its width (DeskStage.astro), which keeps the
 * blank wall and empty desk to a quarter of it, and the landscape cameras as
 * they were (framing-kept.test.ts).
 */
import { describe, expect, it } from 'vitest';
import {
  deskCamera,
  pointsRect,
  PORTRAIT_STAGE_HEIGHT_RATIO,
  SAFE_AREA,
  type Stage,
} from '../../../src/lib/desk/framing';
import { DESK_OBJECTS } from '../../../src/lib/desk/layout';
import { TOPBAR_REM } from '../../../src/lib/desk/poster';

/** The upright screens the desk is made for: an iPad, an iPad Air and a 12.9 inch iPad Pro. */
const UPRIGHT_SCREENS: readonly Stage[] = [
  { width: 768, height: 1024 },
  { width: 820, height: 1180 },
  { width: 1024, height: 1366 },
];
/** The most of the stage that may be blank wall (above the objects, below the hero's band) and empty desk (below them). */
const MAX_BLANK_SHARE = 0.27;
const ROOT_FONT_PX = 16;
const POINTS = DESK_OBJECTS.flatMap(({ outline }) => outline);

/** The stage on a screen: the window less the top bar, and, upright, no taller than the ratio lets it be. */
function stageOn({ width, height }: Stage, capped: boolean): Stage {
  const filling = height - TOPBAR_REM * ROOT_FONT_PX;
  return { width, height: capped ? Math.min(filling, width * PORTRAIT_STAGE_HEIGHT_RATIO) : filling };
}

/** How much of the stage is blank wall and empty desk, as a share of its height. */
function blankShare(stage: Stage): number {
  const { top, bottom } = pointsRect(POINTS, deskCamera(stage), stage);
  return top / stage.height - SAFE_AREA.top + (1 - bottom / stage.height);
}

describe('the stage on an upright tablet', () => {
  it.each(UPRIGHT_SCREENS)(
    'leaves at most 27% of it blank wall and empty desk on a $width by $height screen',
    (screen) => {
      expect(blankShare(stageOn(screen, true))).toBeLessThanOrEqual(MAX_BLANK_SHARE);
    },
  );

  it.each(UPRIGHT_SCREENS)('would leave more than that if it filled a $width by $height screen', (screen) => {
    expect(blankShare(stageOn(screen, false))).toBeGreaterThan(MAX_BLANK_SHARE);
  });

  it('is wider than it is tall, but not by so much that the desk shrinks to fit its height', () => {
    expect(PORTRAIT_STAGE_HEIGHT_RATIO).toBeLessThan(1);
    expect(PORTRAIT_STAGE_HEIGHT_RATIO).toBeGreaterThan(0.7);
  });

  it.each(UPRIGHT_SCREENS)('keeps the desk the width of a $width by $height stage as it was', (screen) => {
    const stage = stageOn(screen, true);
    const { left, right } = pointsRect(POINTS, deskCamera(stage), stage);
    expect(left / stage.width).toBeGreaterThanOrEqual(SAFE_AREA.left - 1e-4);
    expect(right / stage.width).toBeLessThanOrEqual(SAFE_AREA.right + 1e-4);
    expect((right - left) / stage.width).toBeGreaterThan(0.9);
  });

  it('draws every object no larger on a capped stage than on the one it replaces', () => {
    for (const screen of UPRIGHT_SCREENS) {
      const capped = stageOn(screen, true);
      const filling = stageOn(screen, false);
      const drawn = (stage: Stage) => {
        const rect = pointsRect(POINTS, deskCamera(stage), stage);
        return rect.right - rect.left;
      };
      expect(drawn(capped) / capped.width).toBeCloseTo(drawn(filling) / filling.width, 2);
    }
  });
});
