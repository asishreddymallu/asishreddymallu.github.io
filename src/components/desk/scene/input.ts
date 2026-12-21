/**
 * What the page tells the scene, kept outside React so that pointer moves need
 * no re-render: the scene reads it in its frame loop, and a change asks for a
 * frame (the scene draws only on demand).
 */
import type { Pointer } from '../../../lib/desk/glow';
import type { DeskHover } from '../../../scripts/desk-hover';

export interface DeskInput {
  readonly hover: DeskHover | null;
  /** Where the pointer is on the stage, in CSS pixels, while it is over the stage. */
  readonly pointer: Pointer | null;
  /** The laptop screen's brightness, as a share of full (src/lib/desk/idle.ts). */
  readonly flicker: number;
}

export interface DeskInputStore {
  readonly read: () => DeskInput;
  /** `redraw` false keeps the change for the next frame without asking for one. */
  readonly update: (change: Partial<DeskInput>, redraw?: boolean) => void;
}

export function createDeskInput(requestFrame: () => void, initial: Partial<DeskInput> = {}): DeskInputStore {
  let current: DeskInput = { hover: null, pointer: null, flicker: 1, ...initial };
  return {
    read: () => current,
    update: (change, redraw = true) => {
      current = { ...current, ...change };
      if (redraw) requestFrame();
    },
  };
}
