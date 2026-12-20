/**
 * Lenis smooth scrolling for the Quick view. Off under reduced motion.
 * Anchor links are left to the browser so the skip link still moves focus.
 */
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let lenis: Lenis | null = null;

function sync(): void {
  if (reducedMotion.matches) {
    lenis?.destroy();
    lenis = null;
  } else {
    lenis ??= new Lenis({ autoRaf: true });
  }
}

sync();
reducedMotion.addEventListener('change', sync);
