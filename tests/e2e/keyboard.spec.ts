/**
 * The keyboard and reduced-motion paths on every page (CLAUDE.md: keep the
 * focus ring, respect prefers-reduced-motion everywhere; the Phase 10 launch
 * audit). Tab starts at the skip link and walks every control with the site's
 * ring showing, then off the end of the page, with nothing holding focus in a
 * loop; with reduced motion nothing on the page moves, after load or a scroll
 * to the end.
 */
import { expect, test, type Page } from '@playwright/test';
import { caseStudyPath, publishedProjects } from './projects';

const PAGES = [
  { name: 'the home page', path: '/' },
  { name: 'the Quick view', path: '/quick/' },
  ...publishedProjects.map(({ id, title }) => ({ name: `the ${title} case study`, path: caseStudyPath(id) })),
  { name: 'the 404 page', path: '/no-such-page/' },
];
/** More Tab presses than any page has controls: past this, focus is held in a loop. */
const MOST_STOPS = 120;
/** The site's focus ring is a 3 px outline (base.css); anything thinner is not it. */
const RING_PX = 3;
/** Longer than reduced motion's 0.01 ms, shorter than any motion an eye could follow. */
const INSTANT_MS = 1;
/** Far enough to reach the end of the longest page. */
const SCROLL_PX = 40_000;
const ON_PHONES = 'A phone has no Tab key; its pages are walked on desktop';

interface Stop {
  /** What took focus, as its tag and accessible text, or null once focus has walked off the page's controls. */
  readonly name: string | null;
  /** Where on the page it sits, so a stop met a second time shows. */
  readonly at: string;
  readonly ringed: boolean;
  readonly focusVisible: boolean;
}

/** Presses Tab and says where focus went: the page's next control, or none once it has walked off the end. */
async function tab(page: Page): Promise<Stop> {
  await page.keyboard.press('Tab');
  return page.evaluate((ringPx) => {
    const element = document.activeElement;
    if (!element || element === document.body) return { name: null, at: '', ringed: false, focusVisible: false };
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    const text = (element.getAttribute('aria-label') ?? element.textContent ?? '').trim().replace(/\s+/g, ' ');
    return {
      name: `${element.tagName.toLowerCase()} "${text.slice(0, 40)}"`,
      at: `${Math.round(box.left)},${Math.round(box.top + scrollY)}`,
      ringed: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= ringPx,
      focusVisible: element.matches(':focus-visible'),
    };
  }, RING_PX);
}

/**
 * The animations and transitions on the page that take time to play out, by name, element and length.
 * Reduced motion makes every one instant (base.css), so one still waiting out its delay moves nothing
 * and is left out; so is the case studies' reading bar, which follows the scroll, never moving on its own.
 */
async function movingAnimations(page: Page): Promise<string[]> {
  return page.evaluate(
    (instantMs) =>
      document
        .getAnimations()
        .filter((animation) => animation.playState === 'running' && animation.timeline instanceof DocumentTimeline)
        .map((animation) => {
          const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
          const name = animation instanceof CSSAnimation ? animation.animationName : animation.constructor.name;
          return { name, on: target?.tagName.toLowerCase() ?? 'nothing', ms: animation.effect?.getComputedTiming().activeDuration };
        })
        .filter(({ ms }) => typeof ms !== 'number' || ms > instantMs)
        .map(({ name, on, ms }) => `${name} on ${on}, ${String(ms)} ms`),
    INSTANT_MS,
  );
}

for (const { name, path } of PAGES) {
  test.describe(name, () => {
    test('Tab starts at the skip link and walks every control with its ring showing, then off the end', async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, ON_PHONES);
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const stops: Stop[] = [];
      for (let press = 0; press < MOST_STOPS; press += 1) {
        const stop = await tab(page);
        if (stop.name === null) break;
        const metBefore = stops.some((seen) => seen.at === stop.at && seen.name === stop.name);
        expect(metBefore, `focus came back to ${stop.name}, held in a loop`).toBe(false);
        stops.push(stop);
      }
      expect(stops[0]?.name).toBe('a "Skip to content"');
      expect(stops.length, 'focus never walked off the end of the page').toBeLessThan(MOST_STOPS);
      expect(stops.filter((stop) => !stop.ringed).map((stop) => stop.name), 'stops without the ring').toEqual([]);
      expect(stops.filter((stop) => !stop.focusVisible).map((stop) => stop.name), 'stops not :focus-visible').toEqual([]);
    });

    test('with reduced motion nothing moves on its own, after load or a scroll to the end', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(await movingAnimations(page), 'moving after load').toEqual([]);
      await page.evaluate((px) => window.scrollBy(0, px), SCROLL_PX);
      await page.waitForLoadState('networkidle');
      expect(await movingAnimations(page), 'moving after a scroll to the end').toEqual([]);
    });
  });
}
