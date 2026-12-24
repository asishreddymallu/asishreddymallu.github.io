/**
 * The paper ball's label, "Throw a paper ball", shown in the desk's own label
 * (the stops', src/scripts/desk-hover.ts): when it shows, and where. The same
 * rules as the stops' labels, tooltip-timing.ts and tooltip-place.ts, kept
 * apart because those modules are part of the page's own script, which phones
 * load too: each name the ball's code imported from them would be another
 * export of that script. The unit tests hold the two to the same answers.
 */
import type { Rect } from './framing.ts';
import type { Size, TooltipPlace } from './tooltip-place.ts';
import type { TooltipState } from './tooltip-timing.ts';

/** The first label waits this long; one opening this soon after another closed shows at once. */
export const LABEL_DELAY_MS = 400;
export const LABEL_WARM_MS = 500;
/** Space between the ball and its label, and between the label and the stage's edges. */
const GAP = 8;
const MARGIN = 8;

/** How long to wait before showing the label, given the desk's label's state. */
export function labelDelay(state: TooltipState, now: number): number {
  if (state.kind === 'open') return 0;
  if (state.kind === 'closed' && now - state.at <= LABEL_WARM_MS) return 0;
  return LABEL_DELAY_MS;
}

/** Centred on `target` across, kept on the stage: its left edge, and where `target`'s middle falls on it. */
function across(target: Rect, width: number, stage: Size): { readonly left: number; readonly originX: number } {
  const middle = (target.left + target.right) / 2;
  const left = Math.min(Math.max(middle - width / 2, MARGIN), stage.width - MARGIN - width);
  return { left, originX: middle - left };
}

/** Centred above the ball, or below it with no room above, kept on the stage, growing from the ball. */
export function placeLabel(target: Rect, tip: Size, stage: Size): TooltipPlace {
  const above = target.top - GAP - tip.height;
  const side = above >= MARGIN ? 'above' : 'below';
  return { ...across(target, tip.width, stage), top: side === 'above' ? above : target.bottom + GAP, side };
}

/**
 * The score, under the bin (the label above an object is for what it does;
 * the score is what it says back), or above it on a stage with no room
 * under it; kept on the stage, growing from the bin.
 */
export function placeScore(bin: Rect, chip: Size, stage: Size): TooltipPlace {
  const below = bin.bottom + GAP;
  const side = below + chip.height <= stage.height - MARGIN ? 'below' : 'above';
  return { ...across(bin, chip.width, stage), top: side === 'below' ? below : bin.top - GAP - chip.height, side };
}
