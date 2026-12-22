/**
 * What the desk's panel tells the rest of the desk: which object's panel is
 * open, as its stop's index in DESK_STOPS, or null. It is kept on the stage,
 * for a scene that mounts while a panel is open, and sent in DESK_PANEL_EVENT
 * on the stage as it changes. A module of its own, so the scene and the hover
 * script hear of the panel without loading the panel's page code (desk-panels.ts).
 */

/** Dispatched on the stage as a panel opens, with its stop's index, and as it closes, with null. */
export const DESK_PANEL_EVENT = 'desk:panel';

const PANEL_KEY = 'deskPanel';

/** The stop whose panel is open now, or null. */
export function readPanel(stage: HTMLElement): number | null {
  const value = stage.dataset[PANEL_KEY];
  if (value === undefined || value === '') return null;
  const stop = Number(value);
  return Number.isInteger(stop) ? stop : null;
}

/** Records which stop's panel is open, or that none is, and tells the desk. */
export function announcePanel(stage: HTMLElement, stop: number | null): void {
  if (stop === null) delete stage.dataset[PANEL_KEY];
  else stage.dataset[PANEL_KEY] = String(stop);
  stage.dispatchEvent(new CustomEvent<number | null>(DESK_PANEL_EVENT, { detail: stop }));
}
