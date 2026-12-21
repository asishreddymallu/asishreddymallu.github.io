/**
 * Whether a visitor gets the live desk, its still poster, or neither. Decided
 * before any 3D code or poster loads, from what the browser says up front.
 */

/** What the browser tells the page before anything heavy loads. */
export interface DeskSignals {
  /** `navigator.connection.saveData`: the visitor asked to save data. */
  readonly saveData: boolean;
  /** `prefers-reduced-data: reduce`. */
  readonly reducedData: boolean;
  /** Whether a WebGL2 context can be made. */
  readonly webgl2: boolean;
  /** Viewport width, in CSS pixels. */
  readonly width: number;
}

/**
 * - `desk`: the live 3D desk over its poster.
 * - `poster`: the poster only (phones, until the mobile shelf), Quick view below.
 * - `off`: no desk and no poster; the plain hero and the Quick view.
 */
export type DeskMode = 'desk' | 'poster' | 'off';

/** Tablets and up get the live desk. */
export const DESK_MIN_WIDTH = 768;

export function deskMode({ saveData, reducedData, webgl2, width }: DeskSignals): DeskMode {
  if (saveData || reducedData) return 'off';
  if (width < DESK_MIN_WIDTH) return 'poster';
  return webgl2 ? 'desk' : 'off';
}
