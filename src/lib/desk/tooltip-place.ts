/**
 * Where an object's label goes: centred above the object, or below it when
 * the stage has no room above, kept on the stage. `originX` is the object's
 * middle across the label, so the label grows from the object (CLAUDE.md:
 * popovers grow from their trigger).
 */
import type { Rect } from './framing.ts';

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface TooltipPlace {
  readonly left: number;
  readonly top: number;
  readonly side: 'above' | 'below';
  readonly originX: number;
}

/** Space between an object and its label, in CSS pixels. */
export const TOOLTIP_GAP = 8;
/** Space kept between a label and the stage's edges. */
export const TOOLTIP_MARGIN = 8;

export function placeTooltip(target: Rect, tip: Size, stage: Size): TooltipPlace {
  const middle = (target.left + target.right) / 2;
  const above = target.top - TOOLTIP_GAP - tip.height;
  const side = above >= TOOLTIP_MARGIN ? 'above' : 'below';
  const left = Math.min(Math.max(middle - tip.width / 2, TOOLTIP_MARGIN), stage.width - TOOLTIP_MARGIN - tip.width);
  return { left, top: side === 'above' ? above : target.bottom + TOOLTIP_GAP, side, originX: middle - left };
}
