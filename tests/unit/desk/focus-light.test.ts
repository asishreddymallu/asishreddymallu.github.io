/**
 * The night's focus light (DESIGN.md §5): at night, a soft light on the object
 * the camera visits for a panel or a tour step. It fades in once the camera
 * has landed, ease-out, and out 20% faster as it leaves; it moves to the next
 * object only once it is dark, and cuts where motion is reduced.
 */
import { describe, expect, it } from 'vitest';
import { cubicBezier } from '../../../src/lib/desk/flight';
import { boxCentre, boxCorners, dot, normalize, sub } from '../../../src/lib/desk/geometry';
import { DESK_STOPS } from '../../../src/lib/desk/layout';
import { stopBounds } from '../../../src/lib/desk/glow';
import {
  aimFocus,
  FOCUS_IN_MS,
  FOCUS_OFF,
  FOCUS_OUT_MS,
  focusAim,
  focusLevel,
  focusSettled,
  stepFocus,
  type FocusFade,
} from '../../../src/lib/desk/focus-light';

/** DESIGN.md's ease-out (tokens.css): cubic-bezier(0.23, 1, 0.32, 1). */
const easeOut = cubicBezier(0.23, 1, 0.32, 1);
const CLOSE_ENOUGH = 1e-9;
const SKILLS = DESK_STOPS.findIndex(({ label }) => label === 'Skills');
const ABOUT = DESK_STOPS.findIndex(({ label }) => label === 'About');
/** The stops a panel or the tour visits: every one but the lamp's, which switches the theme. */
const VISITED = DESK_STOPS.flatMap((stop, index) => (stop.action.kind === 'theme' ? [] : [index]));
/** How far above and in front of the object the light sits, at least, in metres. */
const ABOVE = 0.2;
const IN_FRONT = 0.1;

/** Lit at `stop`, fully, at rest. */
function litAt(stop: number): FocusFade {
  return stepFocus(aimFocus(FOCUS_OFF, stop, false), FOCUS_IN_MS);
}

describe('the focus light', () => {
  it('starts dark, lighting nothing, at rest', () => {
    expect(focusLevel(FOCUS_OFF)).toBe(0);
    expect(FOCUS_OFF.stop).toBeNull();
    expect(focusSettled(FOCUS_OFF)).toBe(true);
  });

  it('fades in on the landed object over FOCUS_IN_MS, ease-out', () => {
    const fading = aimFocus(FOCUS_OFF, SKILLS, false);
    expect(fading.stop).toBe(SKILLS);
    expect(focusLevel(fading)).toBe(0);
    expect(focusSettled(fading)).toBe(false);
    for (const share of [0.1, 0.25, 0.5, 0.75]) {
      expect(focusLevel(stepFocus(fading, FOCUS_IN_MS * share))).toBeCloseTo(easeOut(share), 9);
    }
    const lit = stepFocus(fading, FOCUS_IN_MS);
    expect(focusLevel(lit)).toBe(1);
    expect(focusSettled(lit)).toBe(true);
  });

  it('takes under 300 ms in and leaves 20% faster than it came (CLAUDE.md)', () => {
    expect(FOCUS_IN_MS).toBeLessThanOrEqual(300);
    expect(FOCUS_OUT_MS).toBeCloseTo(FOCUS_IN_MS * 0.8, 9);
  });

  it('fades out on the object it lit as the camera leaves, over FOCUS_OUT_MS', () => {
    const fading = aimFocus(litAt(SKILLS), null, false);
    expect(fading.stop).toBe(SKILLS);
    expect(focusLevel(fading)).toBe(1);
    expect(focusLevel(stepFocus(fading, FOCUS_OUT_MS / 2))).toBeCloseTo(1 - easeOut(0.5), 9);
    const dark = stepFocus(fading, FOCUS_OUT_MS);
    expect(focusLevel(dark)).toBe(0);
    expect(focusSettled(dark)).toBe(true);
  });

  it('moves to the next object only once it is dark', () => {
    const leaving = aimFocus(litAt(SKILLS), ABOUT, false);
    expect(leaving.stop, 'still on the last object while it fades').toBe(SKILLS);
    expect(leaving.to).toBe(0);
    const dark = stepFocus(leaving, FOCUS_OUT_MS);
    const arriving = aimFocus(dark, ABOUT, false);
    expect(arriving.stop).toBe(ABOUT);
    expect(arriving.to).toBe(1);
    expect(focusLevel(arriving)).toBe(0);
  });

  it('turns back from where it is, taking only the share of the time left', () => {
    const halfIn = stepFocus(aimFocus(FOCUS_OFF, SKILLS, false), FOCUS_IN_MS / 2);
    const level = focusLevel(halfIn);
    const back = aimFocus(halfIn, null, false);
    expect(focusLevel(back), 'no jump as it turns').toBeCloseTo(level, 9);
    expect(back.ms).toBeCloseTo(FOCUS_OUT_MS * level, 9);
    expect(focusLevel(stepFocus(back, back.ms))).toBe(0);
  });

  it('is left as it is when aimed the way it is already going', () => {
    const fading = aimFocus(FOCUS_OFF, SKILLS, false);
    expect(aimFocus(fading, SKILLS, false)).toBe(fading);
    const lit = litAt(SKILLS);
    expect(aimFocus(lit, SKILLS, false)).toBe(lit);
    expect(aimFocus(FOCUS_OFF, null, false)).toBe(FOCUS_OFF);
  });

  it('cuts at once where motion is reduced, or the view was cut', () => {
    const on = aimFocus(FOCUS_OFF, ABOUT, true);
    expect(on.stop).toBe(ABOUT);
    expect(focusLevel(on)).toBe(1);
    expect(focusSettled(on)).toBe(true);
    const moved = aimFocus(litAt(SKILLS), ABOUT, true);
    expect(moved.stop).toBe(ABOUT);
    expect(focusLevel(moved)).toBe(1);
    const off = aimFocus(litAt(SKILLS), null, true);
    expect(focusLevel(off)).toBe(0);
    expect(focusSettled(off)).toBe(true);
  });

  it('steps only forward, and stops where the fade ends', () => {
    const fading = aimFocus(FOCUS_OFF, SKILLS, false);
    expect(stepFocus(fading, -50).elapsed).toBe(0);
    expect(stepFocus(fading, FOCUS_IN_MS * 3).elapsed).toBe(FOCUS_IN_MS);
  });
});

describe('where the focus light sits', () => {
  it.each(VISITED)('points at the middle of stop %i from above and in front, its cone round the whole object', (index) => {
    const stop = DESK_STOPS[index];
    if (!stop) throw new Error(`No stop ${index}`);
    const bounds = stopBounds(stop);
    const { position, target, angle } = focusAim(stop);
    const middle = boxCentre(bounds);
    for (const axis of [0, 1, 2] as const) expect(target[axis]).toBeCloseTo(middle[axis], 9);
    expect(position[1] - target[1]).toBeGreaterThanOrEqual(ABOVE);
    expect(position[2] - target[2]).toBeGreaterThanOrEqual(IN_FRONT);
    expect(angle).toBeGreaterThan(0);
    expect(angle).toBeLessThan(Math.PI / 2);
    const axis = normalize(sub(target, position));
    for (const corner of boxCorners(bounds)) {
      const towards = normalize(sub(corner, position));
      expect(Math.acos(Math.min(1, dot(axis, towards))) - CLOSE_ENOUGH).toBeLessThan(angle);
    }
  });
});
