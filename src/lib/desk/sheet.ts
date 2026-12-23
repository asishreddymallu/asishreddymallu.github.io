/**
 * The phone's panel: a full-screen sheet over the shelf (DESIGN.md §6), grown
 * from the still that was tapped and dragged down by its grab bar to put it
 * away. Pure maths for src/scripts/desk-sheet.ts: where the sheet sits under
 * the finger, how fast the finger was going when it let go, whether that puts
 * the sheet away, and the clip it grows from.
 */
import type { Rect } from './framing.ts';

/** The screen, in CSS pixels. */
export interface Viewport {
  readonly width: number;
  readonly height: number;
}

/** Where a finger was along the way it drags, in CSS pixels (down the screen, for the sheet), and when, in milliseconds. */
export interface PointerSample {
  readonly position: number;
  readonly at: number;
}

/** How stiffly the sheet resists a drag up past where it rests: iOS's rubber band. */
const RUBBER_BAND = 0.55;

/** How far back the finger's speed at release is measured over, in milliseconds. */
export const VELOCITY_WINDOW_MS = 100;

/** How far ahead, in seconds, the finger's speed at release carries the sheet when deciding whether it goes. */
const CARRIED_SECONDS = 0.2;

/** The sheet goes once it is dragged, or thrown, past this share of the screen. */
export const DISMISS_SHARE = 0.25;

/** With nothing to grow from on the screen, the sheet grows from its middle at this scale, as popovers do. */
const GROWN_FROM = 0.95;

/** The sheet open: the whole screen, square cornered, in the same form of clip as sheetClip's so the two animate. */
export const SHEET_FULL = 'inset(0px 0px 0px 0px round 0px)';

/**
 * How far the sheet moves for a finger dragged `distance` pixels the way it does not go
 * (up): less than the finger, less and less the further it goes, never as far as `limit`.
 */
export function rubberBand(distance: number, limit: number): number {
  if (distance <= 0 || limit <= 0) return 0;
  return (1 - 1 / ((distance * RUBBER_BAND) / limit + 1)) * limit;
}

/** Where the sheet sits, down positive, for a finger `dy` pixels from where it pressed: with the finger going down, rubber-banded going up. */
export function dragOffset(dy: number, height: number): number {
  return dy >= 0 ? dy : -rubberBand(-dy, height);
}

/** The rubber band's furthest stretch that dragDistance undoes: just short of its limit. */
const MOST_STRETCHED = 0.999;

/** dragOffset undone: how far a finger went to put the sheet `offset` pixels down, so a sheet caught mid-spring carries on from where it is. */
export function dragDistance(offset: number, height: number): number {
  if (offset >= 0 || height <= 0) return offset;
  const stretched = Math.min(-offset / height, MOST_STRETCHED);
  return -(height / RUBBER_BAND) * (1 / (1 - stretched) - 1);
}

/** The finger's speed as it let go, in pixels a second, down positive: over the samples in its last VELOCITY_WINDOW_MS. */
export function releaseVelocity(samples: readonly PointerSample[]): number {
  const last = samples.at(-1);
  if (!last) return 0;
  const first = samples.find(({ at }) => last.at - at <= VELOCITY_WINDOW_MS) ?? last;
  const ms = last.at - first.at;
  return ms > 0 ? ((last.position - first.position) / ms) * 1000 : 0;
}

/** Whether a sheet let go `offset` pixels down, moving at `velocity` pixels a second, goes: carried by its speed past DISMISS_SHARE of the screen. */
export function dismisses(offset: number, velocity: number, height: number): boolean {
  return offset + velocity * CARRIED_SECONDS > DISMISS_SHARE * height;
}

const px = (value: number) => `${Math.round(value * 100) / 100}px`;

/**
 * The clip the sheet grows from and shrinks back to: `from` (the still that was tapped, or
 * the link), on the screen, with `radius` corners. Kept on the screen; with nothing of it
 * there, the middle of the screen, a little smaller than the sheet.
 */
export function sheetClip(from: Rect | null, { width, height }: Viewport, radius: number): string {
  const left = Math.max(0, from?.left ?? 0);
  const top = Math.max(0, from?.top ?? 0);
  const right = Math.min(width, from?.right ?? 0);
  const bottom = Math.min(height, from?.bottom ?? 0);
  if (!from || right <= left || bottom <= top) {
    const x = ((1 - GROWN_FROM) * width) / 2;
    const y = ((1 - GROWN_FROM) * height) / 2;
    return `inset(${px(y)} ${px(x)} ${px(y)} ${px(x)} round ${px(radius)})`;
  }
  return `inset(${px(top)} ${px(width - right)} ${px(height - bottom)} ${px(left)} round ${px(radius)})`;
}
