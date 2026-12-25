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
}

export interface DeskInputStore {
  readonly read: () => DeskInput;
  /** `redraw` false keeps the change for the next frame without asking for one. */
  readonly update: (change: Partial<DeskInput>, redraw?: boolean) => void;
}

/**
 * Whether two hovers are the same: the same object, reached the same way, or both none. The desk
 * tells the scene of its hover on every focus, blur and pointer change, as a closed panel handing
 * focus back does, and the scene draws only for a hover that has changed.
 */
export function sameHover(a: DeskHover | null, b: DeskHover | null): boolean {
  if (a === null || b === null) return a === b;
  return a.stop === b.stop && a.by === b.by;
}

export function createDeskInput(requestFrame: () => void, initial: Partial<DeskInput> = {}): DeskInputStore {
  let current: DeskInput = { hover: null, pointer: null, ...initial };
  return {
    read: () => current,
    update: (change, redraw = true) => {
      current = { ...current, ...change };
      if (redraw) requestFrame();
    },
  };
}
