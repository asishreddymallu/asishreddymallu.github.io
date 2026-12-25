import { describe, expect, it } from 'vitest';
import { sameHover } from '../../../src/components/desk/scene/input';
import type { DeskHover } from '../../../src/scripts/desk-hover';

const skillsByPointer: DeskHover = { stop: 1, by: 'pointer' };

describe('sameHover', () => {
  it('is true for no hover and no hover', () => {
    expect(sameHover(null, null)).toBe(true);
  });

  it('is true for the same object hovered the same way, as separate objects', () => {
    expect(sameHover(skillsByPointer, { stop: 1, by: 'pointer' })).toBe(true);
  });

  it('is false when a hover starts or ends', () => {
    expect(sameHover(null, skillsByPointer)).toBe(false);
    expect(sameHover(skillsByPointer, null)).toBe(false);
  });

  it('is false for another object', () => {
    expect(sameHover(skillsByPointer, { stop: 2, by: 'pointer' })).toBe(false);
  });

  it('is false for the same object reached another way, which the scene lights differently', () => {
    expect(sameHover(skillsByPointer, { stop: 1, by: 'focus' })).toBe(false);
  });
});
