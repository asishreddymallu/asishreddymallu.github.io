/**
 * Holds the page still under an open dialog (the desk's panel and the tour's
 * card): <html> gets `data-panel-open`, which DeskPanel.astro styles with
 * `overflow: hidden`. Where the page's scrollbar takes room, it says
 * 'gutter', and that room is kept for it, so the stage stays as wide.
 */
const OPEN_KEY = 'panelOpen';

/** Stops the page scrolling. Measured before it does, which takes a classic scrollbar away. */
export function lockPage(): void {
  const root = document.documentElement;
  root.dataset[OPEN_KEY] = innerWidth > root.clientWidth ? 'gutter' : '';
}

/** Lets the page scroll again. */
export function unlockPage(): void {
  delete document.documentElement.dataset[OPEN_KEY];
}
