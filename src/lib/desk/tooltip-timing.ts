/**
 * CLAUDE.md: "Tooltips: delay only the first one; once one is open, show the
 * rest instantly." The desk's labels wait a moment the first time, then follow
 * the pointer from object to object without waiting again.
 */

export type TooltipState =
  | { readonly kind: 'cold' }
  | { readonly kind: 'open' }
  | { readonly kind: 'closed'; readonly at: number };

/** No tooltip shown yet, or none for a while. */
export const COLD: TooltipState = { kind: 'cold' };

/** Long enough that sweeping the pointer across the desk shows nothing. */
export const FIRST_TOOLTIP_DELAY_MS = 400;
/** How long after one closes the next still opens at once. */
export const WARM_MS = 500;

export function openTooltip(): TooltipState {
  return { kind: 'open' };
}

/** `now` is a timestamp in milliseconds, such as `performance.now()`. */
export function closeTooltip(now: number): TooltipState {
  return { kind: 'closed', at: now };
}

/** How long to wait before showing the next tooltip. */
export function tooltipDelay(state: TooltipState, now: number): number {
  if (state.kind === 'open') return 0;
  if (state.kind === 'closed' && now - state.at <= WARM_MS) return 0;
  return FIRST_TOOLTIP_DELAY_MS;
}
