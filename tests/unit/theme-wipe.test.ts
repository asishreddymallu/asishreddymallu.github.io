/**
 * The lamp's ink wipe (DESIGN.md §5, "Theme"): the circle the new theme
 * spreads in, centred on the control that was pressed and wide enough to
 * reach every corner of the window, and when the wipe plays at all.
 */
import { describe, expect, it } from 'vitest';
import { shouldWipe, WIPE_MS, wipeOrigin, wipeRadius, wipeVars } from '../../src/lib/theme-wipe';

const WINDOW = { width: 1000, height: 800 } as const;
const corners = [
  { x: 0, y: 0 },
  { x: WINDOW.width, y: 0 },
  { x: 0, y: WINDOW.height },
  { x: WINDOW.width, y: WINDOW.height },
];
const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('where the wipe starts', () => {
  it("is the middle of the control that was pressed, as it is on screen", () => {
    expect(wipeOrigin({ left: 100, top: 40, width: 60, height: 20 })).toEqual({ x: 130, y: 50 });
  });
});

describe('how far the wipe spreads', () => {
  it('reaches the far corner from a window corner: the whole diagonal', () => {
    expect(wipeRadius({ x: 0, y: 0 }, WINDOW)).toBeCloseTo(Math.hypot(WINDOW.width, WINDOW.height), 9);
  });

  it('reaches the corners from the middle: half the diagonal', () => {
    expect(wipeRadius({ x: 500, y: 400 }, WINDOW)).toBeCloseTo(Math.hypot(500, 400), 9);
  });

  it('reaches every corner from anywhere, including from outside the window', () => {
    const origins = [
      { x: 120, y: 300 },
      { x: 990, y: 10 },
      { x: -50, y: -20 },
      { x: 1200, y: 900 },
      { x: 500, y: 2000 },
    ];
    for (const origin of origins) {
      const radius = wipeRadius(origin, WINDOW);
      for (const corner of corners) expect(radius).toBeGreaterThanOrEqual(distance(origin, corner) - 1e-9);
      // ...and goes no further than it has to.
      expect(radius).toBeCloseTo(Math.max(...corners.map((corner) => distance(origin, corner))), 9);
    }
  });
});

describe('how the wipe is handed to the stylesheet', () => {
  it('sets where it starts and how far it spreads, in pixels, as custom properties', () => {
    expect(wipeVars({ x: 130.5, y: 50 }, WINDOW)).toEqual({
      '--wipe-x': '130.5px',
      '--wipe-y': '50px',
      '--wipe-r': `${wipeRadius({ x: 130.5, y: 50 }, WINDOW)}px`,
    });
  });
});

describe('how long the wipe takes', () => {
  it('is about half a second, under the 300 ms of everyday motion only because it happens once', () => {
    expect(WIPE_MS).toBe(500);
  });
});

describe('when the wipe plays', () => {
  it('plays where the browser can run view transitions and motion is allowed', () => {
    expect(shouldWipe({ supported: true, reducedMotion: false })).toBe(true);
  });

  it('swaps the theme at once without view transitions', () => {
    expect(shouldWipe({ supported: false, reducedMotion: false })).toBe(false);
  });

  it('swaps the theme at once with reduced motion', () => {
    expect(shouldWipe({ supported: true, reducedMotion: true })).toBe(false);
    expect(shouldWipe({ supported: false, reducedMotion: true })).toBe(false);
  });
});
