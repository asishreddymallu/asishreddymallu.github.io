/**
 * Loads the shelf's stills (DeskShelf.astro): each frame's, in the page's
 * theme, once the frame comes within NEAR of the screen, and the other
 * theme's for those frames when the theme switches. The browser's own lazy
 * loading reaches well over a thousand pixels ahead, which on a phone's first
 * visit is most of the shelf; this keeps that visit to the frames in view and
 * the one peeking in below. A frame's images carry their addresses in
 * data-srcset and data-src until then, so nothing loads before. The shelf is
 * hidden off the shelf, and a hidden frame never comes near, so on the desk
 * nothing loads at all.
 */
import { parseTheme, type Theme } from '../lib/theme';

/** How far beyond the screen a frame starts loading its still: half a screen, above or below. */
const NEAR = '50% 0px 50% 0px';

const root = document.documentElement;
const pageTheme = (): Theme => parseTheme(root.dataset['theme']) ?? 'light';

/** Gives `frame`'s still in `theme` its addresses, so the browser loads it. */
function load(frame: Element, theme: Theme): void {
  for (const element of frame.querySelectorAll<HTMLImageElement | HTMLSourceElement>(
    `.art.${theme} [data-srcset]`,
  )) {
    // Marked once it is there, for what is drawn over it (the laptop's notes' numbers, DeskShelf.astro).
    if (element instanceof HTMLImageElement) {
      element.addEventListener('load', () => (element.dataset['shown'] = ''), { once: true });
    }
    element.srcset = element.dataset['srcset'] ?? '';
    delete element.dataset['srcset'];
    if (element instanceof HTMLImageElement && element.dataset['src']) {
      element.src = element.dataset['src'];
      delete element.dataset['src'];
    }
  }
}

export function watchShelf(shelf: HTMLElement): void {
  const near = new Set<Element>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        near.add(target);
        load(target, pageTheme());
        observer.unobserve(target);
      }
    },
    { rootMargin: NEAR },
  );
  for (const frame of shelf.querySelectorAll('[data-shelf-frame]')) observer.observe(frame);
  new MutationObserver(() => {
    const theme = pageTheme();
    for (const frame of near) load(frame, theme);
  }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
}
