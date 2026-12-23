/**
 * The shelf: on phones, and on touch screens held on their side, the desk is
 * shown one object at a time, down the page (DESIGN.md §6). Each object is a
 * still of the live scene, drawn by scripts/generate-desk-posters.mjs into
 * public/desk/shelf/ with the posters: the desk camera moved closer, never
 * turned, until the object fills a square, so every still looks at its object
 * as the desk does. Pure maths and names: the generator draws the stills with
 * them, the page lists them, and the tests check both.
 */
import type { Theme } from '../theme.ts';
import { closeUpCamera, deskCamera, type CameraPose, type CloseUpFit, type Stage } from './framing.ts';
import { DESK_STOPS, type DeskStop } from './layout.ts';
import { PANEL_IDS, stopOf, type PanelId } from './panels.ts';
import type { PosterFormat } from './poster.ts';

/** The shelf's objects: every one that opens a panel, in tour order. */
export const SHELF_PANELS: readonly PanelId[] = PANEL_IDS;

/** The square a still is drawn on, in CSS pixels. */
export const SHELF_STILL_STAGE: Stage = { width: 1080, height: 1080 };
/** The widths each still is saved at, for a frame about 360 CSS pixels wide on 2x and 3x screens. */
export const SHELF_STILL_WIDTHS = [720, 1080] as const;
export type ShelfStillWidth = (typeof SHELF_STILL_WIDTHS)[number];
/** How much of its square an object fills, across or down, whichever it reaches first. */
export const SHELF_STILL_FILL = 0.8;

const STILL_FIT: CloseUpFit = { fill: SHELF_STILL_FILL, maxZoom: Number.POSITIVE_INFINITY };

/** The camera `stop`'s still is drawn with: its objects in the middle of the square, filling SHELF_STILL_FILL of it. */
export function shelfCamera(stop: DeskStop): CameraPose {
  const { width, height } = SHELF_STILL_STAGE;
  const square = { left: 0, top: 0, right: width, bottom: height };
  return closeUpCamera(stop, deskCamera(SHELF_STILL_STAGE), SHELF_STILL_STAGE, square, STILL_FIT);
}

/** Site path of a still (pass through withBase). */
export function shelfStillPath(panel: PanelId, theme: Theme, width: ShelfStillWidth, format: PosterFormat): string {
  return `desk/shelf/${panel}-${theme}-${width}.${format}`;
}

/**
 * Every width of a still in one format, as a srcset: `url` turns a site path
 * into its address (withBase). The shelf's images and the head's preload of
 * the first both use it, so the browser fetches the first still once.
 */
export function shelfStillSrcset(
  panel: PanelId,
  theme: Theme,
  format: PosterFormat,
  url: (path: string) => string,
): string {
  return SHELF_STILL_WIDTHS.map((width) => `${url(shelfStillPath(panel, theme, width, format))} ${width}w`).join(', ');
}

/**
 * How wide a still is drawn (DeskShelf.astro), for the browser to pick a width
 * from the srcset before the page is laid out: on its side, a square as tall as
 * its frame less the frame's padding; upright, about the page's width.
 */
export const SHELF_STILL_SIZES = '(orientation: landscape) calc(75vh - 2rem), 92vw';

/**
 * The stop a stage is drawn alone for, as a still, by its index in
 * DESK_STOPS: the generator names the stop's panel in the stage's
 * data-desk-still. Null on the site, where no stage names one.
 */
export function stillStop(name: string | undefined): number | null {
  if (name === undefined) return null;
  const panel = SHELF_PANELS.find((id) => id === name);
  if (panel === undefined) throw new Error(`The shelf has no still of "${name}".`);
  return DESK_STOPS.indexOf(stopOf(panel));
}
