import { describe, expect, it } from 'vitest';
import type { Rect } from '../../../src/lib/desk/framing';
import { LABEL_DELAY_MS, LABEL_WARM_MS, labelDelay, placeLabel, placeScore } from '../../../src/lib/desk/paper-ball-label';
import { placeTooltip } from '../../../src/lib/desk/tooltip-place';
import { FIRST_TOOLTIP_DELAY_MS, tooltipDelay, WARM_MS, type TooltipState } from '../../../src/lib/desk/tooltip-timing';

const NOW = 10_000;

describe("the paper ball's label", () => {
  it("waits as the stops' labels do: only the first one, and not just after one closes", () => {
    expect(LABEL_DELAY_MS).toBe(FIRST_TOOLTIP_DELAY_MS);
    expect(LABEL_WARM_MS).toBe(WARM_MS);
    const states: TooltipState[] = [
      { kind: 'cold' },
      { kind: 'open' },
      ...[0, 100, 499, 500, 501, 2000].map((ago): TooltipState => ({ kind: 'closed', at: NOW - ago })),
    ];
    for (const state of states) expect(labelDelay(state, NOW), JSON.stringify(state)).toBe(tooltipDelay(state, NOW));
  });

  it("sits where a stop's label would: above or below, and on the stage", () => {
    const stage = { width: 1440, height: 824 };
    const targets: Rect[] = [
      { left: 302, top: 662, right: 370, bottom: 730 },
      { left: 0, top: 400, right: 60, bottom: 500 },
      { left: 1400, top: 400, right: 1440, bottom: 500 },
      { left: 600, top: 20, right: 800, bottom: 200 },
    ];
    for (const target of targets) {
      for (const tip of [
        { width: 152, height: 30 },
        { width: 60, height: 20 },
      ]) {
        expect(placeLabel(target, tip, stage)).toEqual(placeTooltip(target, tip, stage));
      }
    }
  });
});

describe("the paper ball's score", () => {
  const chip = { width: 110, height: 30 };
  const bin = { left: 100, top: 640, right: 190, bottom: 760 };

  it('sits centred under the bin, growing from it', () => {
    const place = placeScore(bin, chip, { width: 1440, height: 824 });
    expect(place.side).toBe('below');
    expect(place.top).toBe(768);
    expect(place.left + chip.width / 2).toBe(145);
    expect(place.originX).toBe(chip.width / 2);
  });

  it('goes above the bin on a stage with no room under it, and stays on the stage', () => {
    const place = placeScore(bin, chip, { width: 1440, height: 790 });
    expect(place.side).toBe('above');
    expect(place.top + chip.height).toBe(632);
    const edge = placeScore({ left: 0, top: 400, right: 40, bottom: 500 }, chip, { width: 1440, height: 824 });
    expect(edge.left).toBe(8);
    expect(edge.originX).toBe(12);
  });
});
