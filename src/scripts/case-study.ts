/**
 * Case-study page behaviour: marks the section being read in the table of
 * contents, and fades screenshots in over their blurred placeholders.
 * Everything works without it: the links still jump and the images still load.
 */

/** A section counts as being read once its heading passes this share of the viewport. */
const READING_LINE = 0.3;

function trackCurrentSection(toc: HTMLElement): void {
  const links = [...toc.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')];
  const sections = links
    .map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1))))
    .filter((el): el is HTMLElement => el !== null);
  if (sections.length === 0) return;

  // After a click in the table of contents, keep that entry marked while its
  // heading is on screen; a short last section may never reach the line.
  // However the reader then scrolls (wheel, keys, scrollbar), the pin goes once
  // the heading leaves the viewport.
  let pinned: HTMLElement | null = null;
  let frame = 0;

  function mark(id: string): void {
    for (const link of links) {
      if (link.hash === `#${id}`) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }

  function isOnScreen(el: HTMLElement): boolean {
    const { top, bottom } = el.getBoundingClientRect();
    return bottom > 0 && top < document.documentElement.clientHeight;
  }

  function fromScroll(): void {
    frame = 0;
    if (pinned && isOnScreen(pinned)) return;
    pinned = null;
    const root = document.documentElement;
    const atBottom = root.scrollTop + root.clientHeight >= root.scrollHeight - 2;
    const line = root.clientHeight * READING_LINE;
    const passed = sections.filter((section) => section.getBoundingClientRect().top <= line);
    const current = atBottom ? sections.at(-1) : (passed.at(-1) ?? sections[0]);
    if (current) mark(current.id);
  }

  function onScroll(): void {
    frame ||= requestAnimationFrame(fromScroll);
  }

  toc.addEventListener('click', (event) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    const section = link && document.getElementById(decodeURIComponent(link.hash.slice(1)));
    if (!section) return;
    pinned = section;
    mark(section.id);
  });
  addEventListener('scroll', onScroll, { passive: true });
  fromScroll();
}

function blurUp(frame: HTMLElement): void {
  const image = frame.querySelector('img');
  if (!image || image.complete) return;
  frame.dataset['blurUp'] = 'pending';
  const done = (): void => {
    frame.dataset['blurUp'] = 'loaded';
  };
  image.addEventListener('load', done, { once: true });
  // A failed image still drops the pending state, so its alt text shows.
  image.addEventListener('error', done, { once: true });
}

const toc = document.querySelector<HTMLElement>('[data-toc]');
if (toc) trackCurrentSection(toc);
document.querySelectorAll<HTMLElement>('[data-blur-up]').forEach(blurUp);
