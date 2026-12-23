import { describe, expect, it } from 'vitest';
import {
  atRest,
  isSettled,
  MAX_FRAME_SECONDS,
  REST,
  SPRING_SETTLE_MS,
  springFrame,
  stepSpring,
  type Spring,
} from '../../../src/lib/desk/spring';

/** CLAUDE.md: UI animations stay under 300 ms. */
const UI_LIMIT_MS = 300;
const FRAME_S = 1 / 60;

function run(from: Spring, target: number, milliseconds: number, step = FRAME_S): Spring[] {
  const frames: Spring[] = [];
  let spring = from;
  for (let frame = 0; frame < Math.round(milliseconds / 1000 / step); frame += 1) {
    spring = stepSpring(spring, target, step);
    frames.push(spring);
  }
  return frames;
}

describe('stepSpring', () => {
  it('settles on the target within the UI limit', () => {
    expect(SPRING_SETTLE_MS).toBeLessThan(UI_LIMIT_MS);
    const last = run(REST, 1, SPRING_SETTLE_MS).at(-1);
    expect(last && isSettled(last, 1)).toBe(true);
  });

  it('never overshoots, so the lift has no bounce', () => {
    for (const { value } of run(REST, 1, 1000)) expect(value).toBeLessThanOrEqual(1 + 1e-9);
    for (const { value } of run({ value: 1, velocity: 0 }, 0, 1000)) expect(value).toBeGreaterThanOrEqual(-1e-9);
  });

  it('carries its speed into a new target, so a mid-flight change never jumps', () => {
    const rising = run(REST, 1, 50).at(-1) ?? REST;
    expect(rising.velocity).toBeGreaterThan(0);
    const turned = stepSpring(rising, 0, FRAME_S);
    expect(turned.value).toBeGreaterThan(rising.value);
    expect(turned.velocity).toBeLessThan(rising.velocity);
  });

  it('stays put when no time passes', () => {
    const moving: Spring = { value: 0.4, velocity: 3 };
    expect(stepSpring(moving, 1, 0)).toEqual(moving);
  });

  it('lands in the same place whatever the frame rate', () => {
    const fast = run(REST, 1, 100, 1 / 120).at(-1)?.value ?? 0;
    const slow = run(REST, 1, 100, 1 / 30).at(-1)?.value ?? 0;
    expect(fast).toBeCloseTo(slow, 9);
  });
});

describe('isSettled', () => {
  it('waits for both the position and the speed', () => {
    expect(isSettled({ value: 1, velocity: 0 }, 1)).toBe(true);
    expect(isSettled({ value: 1, velocity: 2 }, 1)).toBe(false);
    expect(isSettled({ value: 0.5, velocity: 0 }, 1)).toBe(false);
  });
});

describe('spring frames', () => {
  it('lands exactly on the target once it has settled, so frames can stop', () => {
    let spring = REST;
    for (let frame = 0; frame < 60 && !atRest(spring, 1); frame += 1) spring = springFrame(spring, 1, 1 / 60);
    expect(atRest(spring, 1)).toBe(true);
    expect(spring).toEqual({ value: 1, velocity: 0 });
  });

  it('lands on the target once within the distance it is given, for springs measured in pixels', () => {
    const within = 0.5;
    // A sheet let go 200 px down, still moving down a little: it springs back up.
    let spring: Spring = { value: 200, velocity: 200 };
    let frames = 0;
    for (; frames < 60 && !atRest(spring, 0); frames += 1) spring = springFrame(spring, 0, 1 / 60, within);
    expect(spring).toEqual({ value: 0, velocity: 0 });
    expect(isSettled({ value: 0.4, velocity: 0 }, 0, within)).toBe(true);
    expect(isSettled({ value: 0.4, velocity: 0 }, 0)).toBe(false);
    // Within the UI limit, give or take the frame it lands on.
    expect((frames - 1) * (1000 / 60)).toBeLessThan(UI_LIMIT_MS);
  });

  it('counts a long gap between frames as one frame, so nothing jumps after a pause', () => {
    expect(springFrame(REST, 1, 5)).toEqual(stepSpring(REST, 1, MAX_FRAME_SECONDS));
    expect(MAX_FRAME_SECONDS).toBeLessThanOrEqual(1 / 30);
  });

  it('is at rest only on the target and still', () => {
    expect(atRest(REST, 0)).toBe(true);
    expect(atRest(REST, 1)).toBe(false);
    expect(atRest({ value: 1, velocity: 0.5 }, 1)).toBe(false);
  });
});
