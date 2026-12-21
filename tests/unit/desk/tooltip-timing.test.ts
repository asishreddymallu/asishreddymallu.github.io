import { describe, expect, it } from 'vitest';
import {
  closeTooltip,
  COLD,
  FIRST_TOOLTIP_DELAY_MS,
  openTooltip,
  tooltipDelay,
  WARM_MS,
} from '../../../src/lib/desk/tooltip-timing';

describe('tooltip timing', () => {
  it('delays the first tooltip', () => {
    expect(tooltipDelay(COLD, 0)).toBe(FIRST_TOOLTIP_DELAY_MS);
  });

  it('shows the next one at once while one is open', () => {
    expect(tooltipDelay(openTooltip(), 1200)).toBe(0);
  });

  it('stays warm for a moment after the last one closes', () => {
    const closed = closeTooltip(2000);
    expect(tooltipDelay(closed, 2000 + WARM_MS)).toBe(0);
    expect(tooltipDelay(closed, 2001 + WARM_MS)).toBe(FIRST_TOOLTIP_DELAY_MS);
  });

  it('keeps the delays short', () => {
    expect(FIRST_TOOLTIP_DELAY_MS).toBeLessThanOrEqual(500);
    expect(WARM_MS).toBeGreaterThan(0);
  });
});
