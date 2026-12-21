/**
 * The head script (DeskMode.astro) picks and preloads a poster before the
 * page has a body, so it cannot measure the stage: it takes the window less
 * a classic scrollbar, which `/` always shows. Playwright's Chromium hides
 * scrollbars, so this file turns them back on for all of its tests.
 */
import { expect, test } from '@playwright/test';
import { posterKind, posterPath } from '../../src/lib/desk/poster';
import { networkIdle } from './page-scripts';

test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });
test.skip(({ isMobile }) => isMobile, 'Phones get the poster until the mobile shelf (Phase 7)');

/** A window wider than the poster switch, whose stage less the scrollbar is not. */
const NEAR_THE_SWITCH = { width: 1095, height: 900 };

test('preloads the poster the stage keeps when its scrollbar tips it past the switch', async ({ page }) => {
  const posters: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/desk/poster-')) posters.push(pathname);
  });
  await page.setViewportSize(NEAR_THE_SWITCH);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.locator('[data-desk-stops]')).toHaveAttribute('data-placed', '');
  const [windowWidth = 0, pageWidth = 0] = await page.evaluate(() => [
    innerWidth,
    document.documentElement.clientWidth,
  ]);
  expect(pageWidth, 'the page shows a scrollbar').toBeLessThan(windowWidth);
  const box = await page.locator('[data-desk]').boundingBox();
  if (!box) throw new Error('The desk stage has no box');
  const kind = posterKind(box);
  await expect(page.locator('html')).toHaveAttribute('data-desk-poster-kind', kind);
  const poster = `/${posterPath(kind, 'light', 'avif')}`;
  await expect(page.locator('link[rel="preload"][as="image"]')).toHaveAttribute('href', poster);
  await expect(page.locator('[data-desk]')).toHaveAttribute('data-desk-state', 'ready');
  await networkIdle(page);
  expect(posters).toEqual([poster]);
});
