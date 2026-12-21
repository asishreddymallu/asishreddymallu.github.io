import { describe, expect, it } from 'vitest';
import { IDLE_FPS, idleRuns, SCREEN_FLICKER, screenFlicker } from '../../../src/lib/desk/idle';

const SECONDS = Array.from({ length: 2000 }, (_, i) => i * 0.05);

describe('the idle screen glow', () => {
  it('ticks at most 10 times a second (plan D6)', () => {
    expect(IDLE_FPS).toBeLessThanOrEqual(10);
  });

  it('stays within a faint flicker of full brightness', () => {
    for (const t of SECONDS) {
      expect(screenFlicker(t)).toBeLessThanOrEqual(1);
      expect(screenFlicker(t)).toBeGreaterThanOrEqual(1 - SCREEN_FLICKER);
    }
    expect(SCREEN_FLICKER).toBeLessThanOrEqual(0.1);
  });

  it('changes slowly: nothing loops fast (DESIGN.md section 5)', () => {
    const step = 1 / IDLE_FPS;
    for (const t of SECONDS) expect(Math.abs(screenFlicker(t + step) - screenFlicker(t))).toBeLessThan(0.01);
  });

  it('does change over time', () => {
    const values = new Set(SECONDS.map((t) => screenFlicker(t).toFixed(4)));
    expect(values.size).toBeGreaterThan(100);
  });

  it('runs only on screen, in a visible page, without reduced motion', () => {
    const on = { reducedMotion: false, pageVisible: true, onScreen: true };
    expect(idleRuns(on)).toBe(true);
    expect(idleRuns({ ...on, reducedMotion: true })).toBe(false);
    expect(idleRuns({ ...on, pageVisible: false })).toBe(false);
    expect(idleRuns({ ...on, onScreen: false })).toBe(false);
  });
});
