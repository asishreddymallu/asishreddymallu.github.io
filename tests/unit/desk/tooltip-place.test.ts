import { describe, expect, it } from 'vitest';
import { placeTooltip, TOOLTIP_GAP, TOOLTIP_MARGIN } from '../../../src/lib/desk/tooltip-place';

const stage = { width: 1440, height: 824 };
const tip = { width: 120, height: 36 };

describe('tooltip placement', () => {
  it('centres the label above its object', () => {
    const place = placeTooltip({ left: 600, top: 400, right: 800, bottom: 600 }, tip, stage);
    expect(place.side).toBe('above');
    expect(place.left + tip.width / 2).toBe(700);
    expect(place.top + tip.height).toBe(400 - TOOLTIP_GAP);
    expect(place.originX).toBe(tip.width / 2);
  });

  it('puts it below when there is no room above', () => {
    const place = placeTooltip({ left: 600, top: 20, right: 800, bottom: 200 }, tip, stage);
    expect(place.side).toBe('below');
    expect(place.top).toBe(200 + TOOLTIP_GAP);
  });

  it('keeps it on the stage, still growing from the object', () => {
    const place = placeTooltip({ left: 0, top: 400, right: 60, bottom: 500 }, tip, stage);
    expect(place.left).toBe(TOOLTIP_MARGIN);
    expect(place.originX).toBe(30 - TOOLTIP_MARGIN);
    const right = placeTooltip({ left: 1400, top: 400, right: 1440, bottom: 500 }, tip, stage);
    expect(right.left + tip.width).toBe(stage.width - TOOLTIP_MARGIN);
  });
});
