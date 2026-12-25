/**
 * Keeps the page's desk mode (DeskMode in src/lib/desk/capabilities.ts) in
 * step with the window: DeskMode.astro decides it before the first paint, and
 * this decides it again each time the window crosses the phone breakpoint or a
 * phone turns on its side, without a reload. The mode is on <html> as
 * `data-desk-mode`, and each change is told in DESK_MODE_EVENT on the document.
 */
import { SHELF_QUERY, type DeskMode } from '../lib/desk/capabilities';

/** Dispatched on the document, with the new mode, each time the mode changes. */
export const DESK_MODE_EVENT = 'desk:mode';

const root = document.documentElement;

/** The page's mode now, or null where the head script never ran. */
export function currentDeskMode(): DeskMode | null {
  const mode = root.dataset['deskMode'];
  return mode === 'desk' || mode === 'shelf' || mode === 'off' ? mode : null;
}

/**
 * The mode the window calls for now, decided as the head script decides it
 * (DeskMode.astro): the shelf by SHELF_QUERY itself. innerWidth is a whole
 * number, so a zoomed window 767.78 pixels wide reads as 768, a desk's width,
 * while the query has just said it is a phone's, and would not say so again.
 */
function modeNow(): DeskMode {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData === true || matchMedia('(prefers-reduced-data: reduce)').matches) return 'off';
  if (matchMedia(SHELF_QUERY).matches) return 'shelf';
  return 'WebGL2RenderingContext' in window ? 'desk' : 'off';
}

/**
 * Calls `enter` with the page's mode now, and again each time it changes. Only
 * where the head script set a mode: without one, the page is the plain hero
 * and the Quick view, and stays so.
 */
export function watchDeskMode(enter: (mode: DeskMode) => void): void {
  const first = currentDeskMode();
  if (first === null) return;
  enter(first);
  matchMedia(SHELF_QUERY).addEventListener('change', () => {
    const mode = modeNow();
    if (mode === currentDeskMode()) return;
    root.dataset['deskMode'] = mode;
    document.dispatchEvent(new CustomEvent<DeskMode>(DESK_MODE_EVENT, { detail: mode }));
    enter(mode);
  });
}
