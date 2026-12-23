import { describe, expect, it } from 'vitest';
import {
  dismisses,
  DISMISS_SHARE,
  dragDistance,
  dragOffset,
  releaseVelocity,
  rubberBand,
  SHEET_FULL,
  sheetClip,
  VELOCITY_WINDOW_MS,
} from '../../../src/lib/desk/sheet';

const PHONE = { width: 390, height: 844 } as const;
const RADIUS = 14;

/** The four insets and the radius of an `inset(...)` clip, in pixels. */
function insets(clip: string): number[] {
  const match = /^inset\((\S+)px (\S+)px (\S+)px (\S+)px round (\S+)px\)$/.exec(clip);
  if (!match) throw new Error(`Not an inset clip: ${clip}`);
  return match.slice(1).map(Number);
}

describe('rubberBand', () => {
  it('gives nothing for no drag', () => {
    expect(rubberBand(0, PHONE.height)).toBe(0);
    expect(rubberBand(-40, PHONE.height)).toBe(0);
  });

  it('moves less than the finger, and less and less the further it goes', () => {
    let last = 0;
    let lastGain = Number.POSITIVE_INFINITY;
    for (let distance = 50; distance <= 2000; distance += 50) {
      const moved = rubberBand(distance, PHONE.height);
      expect(moved).toBeLessThan(distance);
      expect(moved).toBeGreaterThan(last);
      expect(moved - last).toBeLessThan(lastGain);
      lastGain = moved - last;
      last = moved;
    }
  });

  it('never reaches its limit, however far the finger goes', () => {
    expect(rubberBand(1e6, PHONE.height)).toBeLessThan(PHONE.height);
  });
});

describe('dragOffset', () => {
  it('follows the finger down exactly', () => {
    expect(dragOffset(0, PHONE.height)).toBe(0);
    expect(dragOffset(120, PHONE.height)).toBe(120);
  });

  it('rubber-bands the finger up', () => {
    const offset = dragOffset(-120, PHONE.height);
    expect(offset).toBeLessThan(0);
    expect(offset).toBeGreaterThan(-120);
    expect(offset).toBe(-rubberBand(120, PHONE.height));
  });
});

describe('dragDistance', () => {
  it('is how far a finger went to put the sheet where it is, so a sheet caught mid-spring does not jump', () => {
    for (const dy of [-600, -120, -1, 0, 1, 120, 600]) {
      expect(dragDistance(dragOffset(dy, PHONE.height), PHONE.height)).toBeCloseTo(dy, 6);
    }
  });

  it('never runs to infinity, at or past the rubber band’s limit', () => {
    expect(Number.isFinite(dragDistance(-PHONE.height, PHONE.height))).toBe(true);
  });
});

describe('releaseVelocity', () => {
  it('is nothing for no samples, or one', () => {
    expect(releaseVelocity([])).toBe(0);
    expect(releaseVelocity([{ position: 100, at: 1000 }])).toBe(0);
  });

  it('is the speed over the last stretch of the drag, in pixels a second, down positive', () => {
    const samples = [0, 16, 32, 48, 64, 80].map((at) => ({ position: 200 + at * 2, at: 1000 + at }));
    expect(releaseVelocity(samples)).toBeCloseTo(2000);
    const up = samples.map(({ position, at }) => ({ position: -position, at }));
    expect(releaseVelocity(up)).toBeCloseTo(-2000);
  });

  it('forgets where the finger was before the last stretch', () => {
    const slowThenStill = [
      { position: 0, at: 0 },
      { position: 300, at: 100 },
      { position: 300, at: 100 + VELOCITY_WINDOW_MS + 50 },
      { position: 300, at: 100 + VELOCITY_WINDOW_MS + 60 },
    ];
    expect(releaseVelocity(slowThenStill)).toBe(0);
  });
});

describe('dismisses', () => {
  const quarter = DISMISS_SHARE * PHONE.height;

  it('lets the sheet go once dragged past a quarter of the screen, and keeps it short of that', () => {
    expect(dismisses(quarter + 10, 0, PHONE.height)).toBe(true);
    expect(dismisses(quarter - 10, 0, PHONE.height)).toBe(false);
  });

  it('lets a short, fast flick down throw it away', () => {
    expect(dismisses(40, 1500, PHONE.height)).toBe(true);
  });

  it('keeps it when the finger throws it back up, however far it was dragged', () => {
    expect(dismisses(quarter + 40, -1500, PHONE.height)).toBe(false);
  });

  it('keeps it after a slow drag up and back', () => {
    expect(dismisses(-30, 100, PHONE.height)).toBe(false);
  });
});

describe('sheetClip', () => {
  it('clips the sheet to the rect it grows from, with its corners', () => {
    const still = { left: 16, top: 200, right: 374, bottom: 558 };
    expect(insets(sheetClip(still, PHONE, RADIUS))).toEqual([200, 16, 286, 16, RADIUS]);
  });

  it('keeps the clip on the screen when the rect runs off it', () => {
    const [top, right, bottom, left] = insets(sheetClip({ left: -20, top: 700, right: 410, bottom: 1100 }, PHONE, RADIUS));
    expect([top, right, bottom, left]).toEqual([700, 0, 0, 0]);
  });

  it('grows from the middle of the screen when there is nothing on it to grow from', () => {
    for (const from of [null, { left: 0, top: 900, right: 390, bottom: 1200 }]) {
      const [top = 0, right = 0, bottom = 0, left = 0] = insets(sheetClip(from, PHONE, RADIUS));
      expect(top).toBeGreaterThan(0);
      expect(top).toBeCloseTo(bottom);
      expect(left).toBeCloseTo(right);
      expect(left).toBeGreaterThan(0);
    }
  });

  it('opens to the whole screen, its corners square, with the same shape of clip so the two animate', () => {
    expect(insets(SHEET_FULL)).toEqual([0, 0, 0, 0, 0]);
  });
});
