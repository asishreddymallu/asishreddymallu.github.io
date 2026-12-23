/**
 * Whether a visitor gets the live desk, the shelf or neither. Decided before
 * any 3D code loads, from what the browser says up front, and again whenever
 * the window crosses the phone breakpoint or a phone turns (desk-mode-watch.ts).
 */

/** What the browser tells the page before anything heavy loads. */
export interface DeskSignals extends ScreenSignals {
  /** `navigator.connection.saveData`: the visitor asked to save data. */
  readonly saveData: boolean;
  /** `prefers-reduced-data: reduce`. */
  readonly reducedData: boolean;
  /** Whether a WebGL2 context can be made. */
  readonly webgl2: boolean;
}

/** The screen, which can change while the page is open. */
export interface ScreenSignals {
  /** Viewport width, in CSS pixels. */
  readonly width: number;
  /** Viewport height, in CSS pixels. */
  readonly height: number;
  /** `pointer: coarse`: the main pointer is a finger. */
  readonly coarse: boolean;
}

/**
 * - `desk`: the live 3D desk over its poster.
 * - `shelf`: phones, upright or on their side: one object at a time, as rendered stills, no WebGL.
 * - `off`: no desk and no shelf; the plain hero and the Quick view.
 */
export type DeskMode = 'desk' | 'shelf' | 'off';

/** Tablets and up get the live desk. */
export const DESK_MIN_WIDTH = 768;

/** A phone on its side: with a finger for a pointer, a screen this short or shorter gets the shelf. */
export const SHELF_MAX_HEIGHT = 500;

/** Phones get the shelf: narrower than a tablet, or a finger on a short screen. */
export function onShelf({ width, height, coarse }: ScreenSignals): boolean {
  return width < DESK_MIN_WIDTH || (coarse && height <= SHELF_MAX_HEIGHT);
}

/** onShelf as a media query, for the page to decide with before it paints and to watch afterwards. */
export const SHELF_QUERY = `(max-width: ${DESK_MIN_WIDTH - 0.02}px), (pointer: coarse) and (max-height: ${SHELF_MAX_HEIGHT}px)`;

export function deskMode(signals: DeskSignals): DeskMode {
  if (signals.saveData || signals.reducedData) return 'off';
  if (onShelf(signals)) return 'shelf';
  return signals.webgl2 ? 'desk' : 'off';
}
