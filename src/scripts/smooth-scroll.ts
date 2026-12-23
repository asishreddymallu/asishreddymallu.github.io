/**
 * Lenis smooth scrolling for the Quick view. Off under reduced motion, and
 * while `/` shows the phone's shelf, whose frames the browser snaps to
 * (DeskShelf.astro): Lenis would scroll past the snapping.
 * Anchor links are left to the browser so the skip link still moves focus.
 */
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { currentDeskMode, DESK_MODE_EVENT } from './desk-mode-watch';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let lenis: Lenis | null = null;

function sync(): void {
  if (reducedMotion.matches || currentDeskMode() === 'shelf') {
    lenis?.destroy();
    lenis = null;
  } else {
    lenis ??= new Lenis({ autoRaf: true });
  }
}

sync();
reducedMotion.addEventListener('change', sync);
document.addEventListener(DESK_MODE_EVENT, sync);

/** Puts the page at its top at once, stopping any smooth scroll on its way, as a desk panel opens. */
export function jumpToTop(): void {
  if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
  else window.scrollTo({ top: 0, behavior: 'instant' });
}
