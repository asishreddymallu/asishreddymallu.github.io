/**
 * What the desk's panel tells the rest of the desk: which object's panel is
 * open, as its stop's index in DESK_STOPS, or null. It is kept on the stage,
 * for a scene that mounts while a panel is open, and sent in DESK_PANEL_EVENT
 * on the stage as it changes. The guided tour (desk-tour.ts) uses it too, to
 * send the camera to each stop's close-up, the same view a panel's is. A
 * module of its own, so the scene and the hover script hear of the panel
 * without loading the panel's page code (desk-panels.ts).
 */
import type { PanelId } from '../lib/desk/panels';

/** Dispatched on the stage as a panel opens, with its stop's index, and as it closes, with null. */
export const DESK_PANEL_EVENT = 'desk:panel';

/** Dispatched on the stage to ask for a panel to open, as the tour's "Open" does. */
export const DESK_OPEN_PANEL_EVENT = 'desk:open-panel';

/** What the request names: the panel, and the control focus goes back to when it closes. */
export interface DeskOpenRequest {
  readonly panel: PanelId;
  readonly trigger: HTMLElement | null;
}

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
