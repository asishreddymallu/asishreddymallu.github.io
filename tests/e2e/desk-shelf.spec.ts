/**
 * The phone's shelf (DESIGN.md §6): the desk's seven objects down the page,
 * one frame each, in tour order, each a still of the live scene in the page's
 * theme with its name, a caption and a link that opens its panel. Frames are
 * about three quarters of the screen, so the next one peeks in; the page snaps
 * to them gently (proximity, no snap stop), so a fast flick runs past several;
 * and the first frame has a link past them all to the sections below.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { shelfCopy } from '../../src/data/shelf';
import { noteInks } from '../../src/lib/desk/notes';
import { stopOf } from '../../src/lib/desk/panels';
import { fillCaption } from '../../src/lib/tour';
import { CODEFORCES } from './live-numbers';
import { networkIdle } from './page-scripts';

const PHONES_ONLY = 'The shelf is for phones; tablets and desktops get the live desk';
/** Only Chromium can swipe like a finger, through the DevTools protocol; WebKit's run scrolls instead. */
const FINGERS_IN_CHROMIUM = 'A finger swipe and its fling are touch events sent through the DevTools protocol, which only Chromium has';
const SIZES = [
  { width: 390, height: 844 },
  { width: 375, height: 667 },
  { width: 844, height: 390 },
] as const;
/** A frame's height, as a share of the screen's: about three quarters (75svh), whatever the screen. */
const FRAME_SHARE = { min: 0.7, max: 0.8 } as const;
/** One ordinary swipe moves the page this share of the screen's height. */
const SWIPE_SHARE = 0.6;
/** A slow swipe's speed, in pixels a millisecond: a finger drawn up the screen. */
const SLOW_PX_PER_MS = 0.5;
/**
 * A fast flick: this far up the screen, in pixels, in this many milliseconds, a thumb thrown
 * upwards. Faster flicks run past frames even with a stop at every one; this one does not.
 */
const FLICK = { distance: 500, ms: 80 } as const;
const FLICK_ATTEMPTS = 3;
/** How often a touch screen reports a moving finger, in milliseconds: 100 times a second. */
const TOUCH_INTERVAL_MS = 10;
/** Where a swipe starts, as a share of the screen's height from the top. */
const SWIPE_FROM = 0.9;
/** How long the page must hold still to count as settled. */
const SETTLED_MS = 300;
const SETTLE_TIMEOUT_MS = 5000;
/** How far from a frame's snap point a settled page may sit, in CSS pixels. */
const SNAP_SLACK_PX = 2;

const shelf = (page: Page) => page.getByRole('region', { name: 'On the desk' });
const frames = (page: Page) => shelf(page).getByRole('listitem');
const skipLink = (page: Page) => shelf(page).getByRole('link', { name: 'Skip to sections' });
const stillRequests = (page: Page): string[] => {
  const paths: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/desk/shelf/')) paths.push(pathname);
  });
  return paths;
};

/** Resolves once the page has not scrolled for SETTLED_MS. */
async function settled(page: Page): Promise<void> {
  await page.evaluate(
    ({ quiet, timeout }) =>
      new Promise<void>((resolve, reject) => {
        let last = scrollY;
        let still = performance.now();
        const started = still;
        const check = () => {
          const now = performance.now();
          if (scrollY !== last) {
            last = scrollY;
            still = now;
          }
          if (now - still >= quiet) resolve();
          else if (now - started > timeout) reject(new Error('The page kept scrolling.'));
          else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      }),
    { quiet: SETTLED_MS, timeout: SETTLE_TIMEOUT_MS },
  );
}

/**
 * A finger drawn up the screen by `distance` CSS pixels over `ms`, then lifted, and the page
 * left to settle: raw touch events through the DevTools protocol (Chromium only), which the
 * browser scrolls, flings and snaps as it would a finger's. Each move carries its time on the
 * touch screen's own clock, so the speed the browser flings at is the same however busy the
 * machine running the test is.
 */
async function swipe(page: Page, distance: number, ms: number): Promise<void> {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('The page has no viewport to swipe.');
  const x = Math.round(viewport.width / 2);
  const from = Math.round(viewport.height * SWIPE_FROM);
  const steps = Math.max(1, Math.round(ms / TOUCH_INTERVAL_MS));
  const startedAt = Date.now() / 1000;
  const at = (step: number) => startedAt + (step * ms) / steps / 1000;
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y: from }],
      timestamp: at(0),
    });
    for (let step = 1; step <= steps; step += 1) {
      await page.waitForTimeout(ms / steps);
      const y = Math.round(from - (distance * step) / steps);
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }], timestamp: at(step) });
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: at(steps) });
  } finally {
    await session.detach();
  }
  await settled(page);
}

/** One ordinary swipe down the page: a finger in Chromium, a scroll of the same length in WebKit. */
async function swipeOnce(page: Page, browserName: string): Promise<void> {
  const height = page.viewportSize()?.height ?? 0;
  if (browserName === 'chromium') {
    await swipe(page, SWIPE_SHARE * height, (SWIPE_SHARE * height) / SLOW_PX_PER_MS);
    return;
  }
  await page.evaluate((by) => scrollBy({ top: by, behavior: 'instant' }), SWIPE_SHARE * height);
  await settled(page);
}

/** A #rrggbb colour as the browser reports a computed one. */
function rgbOf(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

/** Whether all of `locator` is on the screen. */
async function onScreen(locator: Locator): Promise<boolean> {
  const box = await locator.boundingBox();
  const viewport = locator.page().viewportSize();
  if (!box || !viewport) return false;
  return box.y >= 0 && box.y + box.height <= viewport.height && box.x >= 0 && box.x + box.width <= viewport.width;
}

/** Each frame's top, less its snap margin, on the screen now: 0 for the frame the page rests on. */
const frameTops = (page: Page) =>
  frames(page).evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().top - parseFloat(getComputedStyle(item).scrollMarginTop)),
  );

/** The index of the frame whose top is nearest the top of the screen. */
async function frameAtTop(page: Page): Promise<number> {
  const tops = await frameTops(page);
  return tops.reduce((best, top, index) => (Math.abs(top) < Math.abs(tops[best]!) ? index : best), 0);
}

/** Scrolls so the first frame rests at the top of the screen. */
async function toFirstFrame(page: Page): Promise<void> {
  await frames(page)
    .first()
    .evaluate((item) => item.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await settled(page);
}

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, PHONES_ONLY);

  test("shows the desk's seven objects down the page, in tour order, each with its still, name, words and a way in", async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-desk-mode', 'shelf');
    await expect(shelf(page)).toBeVisible();
    await expect(frames(page)).toHaveCount(shelfCopy.length);
    for (const [index, { panel, name, caption }] of shelfCopy.entries()) {
      const frame = frames(page).nth(index);
      await frame.scrollIntoViewIfNeeded();
      await expect(frame.locator('[data-shelf-name]')).toHaveText(name);
      await expect(frame.getByRole('heading')).toHaveCount(0);
      await expect(frame.locator('[data-shelf-count]')).toHaveText(`${index + 1} of ${shelfCopy.length}`);
      await expect(frame.getByText(fillCaption(caption, CODEFORCES.maxRank), { exact: true })).toBeVisible();
      const open = frame.getByRole('link', { name: `Open ${stopOf(panel).label}` });
      await expect(open).toBeVisible();
      await expect(open).toHaveAttribute('href', `#${panel}`);
      const still = frame.getByRole('img', { name: `The ${name.toLowerCase()} on the desk` });
      await expect(still).toBeVisible();
      await expect.poll(() => still.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth)).toBeTruthy();
    }
  });

  test('draws every still in the theme the page is in, and switches them with it', async ({ page }) => {
    await page.goto('/');
    const first = frames(page).first().getByRole('img');
    await expect.poll(() => first.evaluate((image: HTMLImageElement) => image.currentSrc)).toMatch(/\/projects-light-/);
    await page.getByRole('button', { name: 'Lights off' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const dark = frames(page).first().getByRole('img');
    await expect.poll(() => dark.evaluate((image: HTMLImageElement) => image.currentSrc)).toMatch(/\/projects-dark-/);
    await expect(frames(page).first().getByRole('img')).toHaveCount(1);
  });

  test("writes the sticky notes' numbers over the laptop's still, from this build's numbers, once the still is there", async ({
    page,
  }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/desk\/shelf\/projects-light-\d+\.(avif|webp)$/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('/');
    const frame = frames(page).first();
    const figures = frame.locator('[data-shelf-figures]');
    await expect(figures).toHaveAttribute('aria-hidden', 'true');
    expect(await figures.locator('[data-figure]').evaluateAll((paths) => paths.map((path) => path.getAttribute('data-figure')))).toEqual([
      String(CODEFORCES.maxRating),
      String(CODEFORCES.contests),
    ]);
    // Never over an empty frame while the still is on its way.
    await expect(figures).toBeHidden();
    release();
    await expect(figures).toBeVisible();

    // Over the still exactly, the room it has for tilting too, so each number sits on its note, and
    // multiplied into the paper beneath, so the paper's light and shade show through the ink.
    expect(await figures.boundingBox()).toEqual(await frame.getByRole('img').boundingBox());
    await expect(figures).toHaveCSS('mix-blend-mode', 'multiply');
    await expect(figures.locator('[data-figure]').first()).toHaveCSS('fill', rgbOf(noteInks('light').ink.printed));

    await page.getByRole('button', { name: 'Lights off' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(figures).toBeVisible();
    await expect(figures.locator('[data-figure]').first()).toHaveCSS('fill', rgbOf(noteInks('dark').ink.printed));
  });

  test('loads the first still up front, the rest only as they come near, each once, and no poster', async ({ page }) => {
    const requested = stillRequests(page);
    const posters: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/desk/poster-')) posters.push(request.url());
    });
    await page.goto('/');
    await networkIdle(page);
    const preload = page.locator('link[rel="preload"][as="image"]');
    await expect(preload).toHaveCount(1);
    await expect(preload).toHaveAttribute('imagesrcset', /\/desk\/shelf\/projects-light-720\.avif 720w/);
    expect(requested[0], 'the first still is the first asked for').toMatch(/^\/desk\/shelf\/projects-light-\d+\.avif$/);
    expect(requested.length, 'stills loaded before any scroll: the frame in view and the one peeking in').toBeLessThanOrEqual(2);
    expect(requested.every((path) => path.includes('-light-'))).toBe(true);
    for (const frame of await frames(page).all()) {
      await frame.scrollIntoViewIfNeeded();
      await expect.poll(() => frame.getByRole('img').evaluate((image: HTMLImageElement) => image.complete)).toBe(true);
    }
    await networkIdle(page);
    expect(new Set(requested).size, 'each still loaded once').toBe(requested.length);
    expect(requested).toHaveLength(shelfCopy.length);
    expect(posters).toEqual([]);
  });

  test('makes each frame about three quarters of the screen, so the next object peeks in', async ({ page }) => {
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await page.goto('/');
      await toFirstFrame(page);
      const at = `${size.width} by ${size.height}`;
      const heights = await frames(page).evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
      for (const height of heights) {
        expect(height / size.height, at).toBeGreaterThanOrEqual(FRAME_SHARE.min);
        expect(height / size.height, at).toBeLessThanOrEqual(FRAME_SHARE.max);
      }
      const [, second] = await frameTops(page);
      expect(second, `the second frame peeks in at ${at}`).toBeLessThan(size.height);
      expect(await onScreen(frames(page).first().getByRole('img')), `the first still is whole at ${at}`).toBe(true);
    }
  });

  test('snaps gently: to the frames, never the sections below, and with no stop at every frame', async ({ page }) => {
    await page.goto('/');
    const snap = await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType);
    // Proximity is the default strictness, which Chromium leaves out of the computed value.
    expect(['y', 'y proximity']).toContain(snap);
    const stops = await frames(page).evaluateAll((items) =>
      items.map((item) => [getComputedStyle(item).scrollSnapAlign, getComputedStyle(item).scrollSnapStop]),
    );
    expect(stops).toEqual(shelfCopy.map(() => ['start', 'normal']));
  });

  test('settles on the nearest frame after a slow swipe', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', FINGERS_IN_CHROMIUM);
    await page.goto('/');
    await toFirstFrame(page);
    const [first, second] = await frameTops(page);
    const spacing = second! - first!;
    // Under half the way to the second frame: the page settles back on the first.
    await swipe(page, 0.35 * spacing, (0.35 * spacing) / SLOW_PX_PER_MS);
    expect(await frameAtTop(page)).toBe(0);
    expect(Math.abs((await frameTops(page))[0]!)).toBeLessThanOrEqual(SNAP_SLACK_PX);
    // Most of the way: it carries on to the second.
    await swipe(page, 0.75 * spacing, (0.75 * spacing) / SLOW_PX_PER_MS);
    expect(await frameAtTop(page)).toBe(1);
    expect(Math.abs((await frameTops(page))[1]!)).toBeLessThanOrEqual(SNAP_SLACK_PX);
  });

  test('lets a fast flick run past several frames', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', FINGERS_IN_CHROMIUM);
    await page.goto('/');
    // With a stop at every frame this flick always rests on the second; without, it carries on
    // past it, though a machine busy with other tests can cut a fling short now and then.
    const restedOn: number[] = [];
    for (let attempt = 0; attempt < FLICK_ATTEMPTS && !restedOn.some((frame) => frame >= 2); attempt += 1) {
      await toFirstFrame(page);
      await swipe(page, FLICK.distance, FLICK.ms);
      restedOn.push(await frameAtTop(page));
    }
    test.info().annotations.push({ type: 'flicks came to rest on frames', description: restedOn.join(', ') });
    expect(Math.max(...restedOn), 'the furthest frame a flick came to rest on').toBeGreaterThanOrEqual(2);
  });

  for (const size of SIZES) {
    test(`reaches the sections in two swipes or fewer, through the skip link, at ${size.width} by ${size.height}`, async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize(size);
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-desk-mode', 'shelf');
      let swipes = 0;
      while (!(await onScreen(skipLink(page)))) {
        expect(swipes, 'swipes before the skip link shows').toBeLessThan(2);
        await swipeOnce(page, browserName);
        swipes += 1;
      }
      await skipLink(page).tap();
      await settled(page);
      await expect(page.getByRole('heading', { name: 'About', level: 2 })).toBeInViewport();
      expect(new URL(page.url()).hash).toBe('#about');
      await expect(page.getByRole('dialog')).toBeHidden();
    });
  }

  test('leaves the scroll to the browser: no smooth scrolling on the shelf', async ({ page }) => {
    await page.goto('/');
    await networkIdle(page);
    expect(await page.evaluate(() => document.documentElement.classList.contains('lenis'))).toBe(false);
  });
});

test.describe('on a desktop', () => {
  test.skip(({ isMobile }) => isMobile, 'Phones show the shelf');

  test('shows no shelf and loads none of its stills', async ({ page }) => {
    const requested = stillRequests(page);
    await page.goto('/');
    await networkIdle(page);
    await expect(page.locator('html')).toHaveAttribute('data-desk-mode', 'desk');
    await expect(shelf(page)).toBeHidden();
    expect(requested).toEqual([]);
  });
});
