/**
 * Keeps the page's desk mode (deskMode() in src/lib/desk/capabilities.ts) in
 * step with the window: DeskMode.astro decides it before the first paint, and
 * this decides it again each time the window crosses the phone breakpoint or a
 * phone turns on its side, without a reload. The mode is on <html> as
 * `data-desk-mode`, and each change is told in DESK_MODE_EVENT on the document.
 */
import { deskMode, SHELF_QUERY, type DeskMode } from '../lib/desk/capabilities';

/** Dispatched on the document, with the new mode, each time the mode changes. */
export const DESK_MODE_EVENT = 'desk:mode';

const root = document.documentElement;

/** The page's mode now, or null where the head script never ran. */
export function currentDeskMode(): DeskMode | null {
  const mode = root.dataset['deskMode'];
  return mode === 'desk' || mode === 'shelf' || mode === 'off' ? mode : null;
}

/** The mode the window calls for now: the head script's signals, with the screen as it is. */
function modeNow(): DeskMode {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return deskMode({
    saveData: connection?.saveData === true,
    reducedData: matchMedia('(prefers-reduced-data: reduce)').matches,
    webgl2: 'WebGL2RenderingContext' in window,
    width: innerWidth,
    height: innerHeight,
    coarse: matchMedia('(pointer: coarse)').matches,
  });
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
