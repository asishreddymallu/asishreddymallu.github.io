/**
 * Numbers roll like an odometer (DESIGN.md §5): each digit on its own wheel,
 * 280 ms ease-out, the wheels 30 ms apart from the left. Shared by the page's
 * numbers (src/components/quick/Achievements.astro) and the desk's sticky notes.
 */
import { describe, expect, it } from 'vitest';
import { digitsAt, ROLL_MS, rollMs, stripsFromZero, WHEEL_STAGGER_MS, wheelAt, wheels } from '../../src/lib/odometer';

const linear = (progress: number) => progress;

describe('wheels', () => {
  it('rolls each digit up from 0 to its own, the wheels 30 ms apart from the left', () => {
    expect(wheels('0000', '1683')).toEqual([
      { from: 0, steps: 1, delayMs: 0 },
      { from: 0, steps: 6, delayMs: WHEEL_STAGGER_MS },
      { from: 0, steps: 8, delayMs: 2 * WHEEL_STAGGER_MS },
      { from: 0, steps: 3, delayMs: 3 * WHEEL_STAGGER_MS },
    ]);
  });

  it('rolls down when the number falls, as an odometer runs backwards', () => {
    expect(wheels('1683', '1579')).toEqual([
      { from: 1, steps: 0, delayMs: 0 },
      { from: 6, steps: -1, delayMs: 0 },
      { from: 8, steps: -1, delayMs: WHEEL_STAGGER_MS },
      { from: 3, steps: -4, delayMs: 2 * WHEEL_STAGGER_MS },
    ]);
  });

  it('carries over 9 on the way up', () => {
    expect(wheels('648', '655')?.map(({ steps }) => steps)).toEqual([0, 1, 7]);
    expect(wheels('09', '10')?.map(({ steps }) => steps)).toEqual([1, 1]);
  });

  it('has no wheels to turn between numbers of different lengths, or anything but digits', () => {
    expect(wheels('999', '1003')).toBeNull();
    expect(wheels('1a', '12')).toBeNull();
    expect(wheels('', '')).toBeNull();
  });
});

describe('rollMs', () => {
  it('lasts one roll and the stagger of the last wheel that moves', () => {
    expect(rollMs(wheels('0000', '1683') ?? [])).toBe(ROLL_MS + 3 * WHEEL_STAGGER_MS);
    expect(rollMs(wheels('648', '655') ?? [])).toBe(ROLL_MS + WHEEL_STAGGER_MS);
  });

  it('takes no time when nothing changes', () => {
    expect(rollMs(wheels('648', '648') ?? [])).toBe(0);
  });

  it('stays under 300 ms for each wheel (CLAUDE.md: UI animations under 300 ms)', () => {
    expect(ROLL_MS).toBeLessThan(300);
    expect(WHEEL_STAGGER_MS).toBe(30);
  });
});

describe('wheelAt', () => {
  const [wheel] = wheels('3', '9') ?? [];

  it('starts at the old digit, waits for its turn, and lands exactly on the new one', () => {
    if (!wheel) throw new Error('No wheel.');
    expect(wheelAt(wheel, 0, linear)).toBe(3);
    expect(wheelAt(wheel, ROLL_MS / 2, linear)).toBe(6);
    expect(wheelAt(wheel, ROLL_MS, linear)).toBe(9);
    expect(wheelAt(wheel, 10 * ROLL_MS, linear)).toBe(9);
    const late = { ...wheel, delayMs: 100 };
    expect(wheelAt(late, 100, linear)).toBe(3);
  });

  it('eases as it is told', () => {
    if (!wheel) throw new Error('No wheel.');
    expect(wheelAt(wheel, ROLL_MS / 2, (progress) => progress * progress)).toBe(4.5);
  });
});

describe('digitsAt', () => {
  it('shows the digit a wheel is on, the next one coming up from below, and how far between them it is', () => {
    expect(digitsAt(6)).toEqual({ digit: 6, next: 7, offset: 0 });
    expect(digitsAt(6.25)).toEqual({ digit: 6, next: 7, offset: 0.25 });
    expect(digitsAt(9.5)).toEqual({ digit: 9, next: 0, offset: 0.5 });
  });

  it('wraps below 0 as a wheel rolling down does', () => {
    expect(digitsAt(-0.5)).toEqual({ digit: 9, next: 0, offset: 0.5 });
    expect(digitsAt(-4)).toEqual({ digit: 6, next: 7, offset: 0 });
  });
});

describe('stripsFromZero', () => {
  it('lists the digits each wheel passes on the way up from 0, where its strip stops and when it starts', () => {
    expect(stripsFromZero('648')).toEqual([
      { digits: [0, 1, 2, 3, 4, 5, 6], shiftPercent: (-100 * 6) / 7, delayMs: 0 },
      { digits: [0, 1, 2, 3, 4], shiftPercent: -80, delayMs: WHEEL_STAGGER_MS },
      { digits: [0, 1, 2, 3, 4, 5, 6, 7, 8], shiftPercent: (-100 * 8) / 9, delayMs: 2 * WHEEL_STAGGER_MS },
    ]);
  });

  it('keeps a 0 on a wheel that stays put, and starts the next moving wheel without waiting for it', () => {
    expect(stripsFromZero('108')).toEqual([
      { digits: [0, 1], shiftPercent: -50, delayMs: 0 },
      { digits: [0], shiftPercent: 0, delayMs: WHEEL_STAGGER_MS },
      { digits: [0, 1, 2, 3, 4, 5, 6, 7, 8], shiftPercent: (-100 * 8) / 9, delayMs: WHEEL_STAGGER_MS },
    ]);
  });

  it('has nothing to roll for anything but digits', () => {
    expect(stripsFromZero('')).toBeNull();
    expect(stripsFromZero('1,683')).toBeNull();
  });
});
