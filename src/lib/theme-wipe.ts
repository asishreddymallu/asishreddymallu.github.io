/**
 * The lamp's ink wipe (DESIGN.md §5, "Theme"): the new theme spreads from the
 * control that was pressed as a growing circle. Pure maths: theme-toggle.ts
 * hands the circle to the stylesheet (base.css) as custom properties, and the
 * browser's view transition plays it.
 */

/** How long the wipe takes, in milliseconds. It happens once, on a deliberate press. */
export const WIPE_MS = 500;

/** On <html> while a wipe plays: base.css draws the wipe only then, and the desk holds its hover still (desk-hover.ts). */
export const WIPE_CLASS = 'theme-wipe';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Where a control is on screen: its box's left and top, and its size. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

interface Size {
  readonly width: number;
  readonly height: number;
}

/** The middle of a control, where its wipe starts. */
export function wipeOrigin({ left, top, width, height }: Box): Point {
  return { x: left + width / 2, y: top + height / 2 };
}

/** How far a circle at `origin` must spread to cover a window of `size`: to its farthest corner. */
export function wipeRadius(origin: Point, size: Size): number {
  return Math.hypot(Math.max(origin.x, size.width - origin.x), Math.max(origin.y, size.height - origin.y));
}

/** The custom properties base.css draws the wipe from. */
export function wipeVars(origin: Point, size: Size): Record<'--wipe-x' | '--wipe-y' | '--wipe-r', string> {
  return { '--wipe-x': `${origin.x}px`, '--wipe-y': `${origin.y}px`, '--wipe-r': `${wipeRadius(origin, size)}px` };
}

/** Whether the theme wipes: where view transitions run and motion is allowed; otherwise it swaps at once. */
export function shouldWipe({ supported, reducedMotion }: { readonly supported: boolean; readonly reducedMotion: boolean }): boolean {
  return supported && !reducedMotion;
}
