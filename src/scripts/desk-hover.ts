/**
 * Which desk object is pointed at or focused, as the 3D scene hears of it:
 * through DESK_HOVER_EVENT on the stage, and on the stage itself for a scene
 * that mounts while one already is.
 */

export const DESK_HOVER_EVENT = 'desk:hover';

export interface DeskHover {
  /** The stop's index in DESK_STOPS. */
  readonly stop: number;
  /** Focus has no pointer to follow, so the scene lights the object's middle. */
  readonly by: 'pointer' | 'focus';
}

const HOVER_KEY = 'deskHover';

/** The stop hovered now, for a scene that mounts while the pointer is already over one. */
export function readHover(stage: HTMLElement): DeskHover | null {
  const [stop, by] = (stage.dataset[HOVER_KEY] ?? '').split(' ');
  if (stop === undefined || stop === '' || (by !== 'pointer' && by !== 'focus')) return null;
  return { stop: Number(stop), by };
}
