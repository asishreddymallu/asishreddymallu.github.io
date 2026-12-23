/**
 * The first screen on a phone (DESIGN.md §6): the top bar fits on one row,
 * its lamp button shrunk to its icon but still named for what it does, and
 * the laptop's still, the shelf's first frame, starts within the first
 * screen, so the shelf shows below the hero's buttons before any scrolling.
 * Wider screens keep the button's words. Nothing scrolls sideways.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

const PHONES_ONLY = 'The icon-only lamp button and the shelf are for phones';
/** Phones held upright, from the narrowest commonly used to the largest. */
const PHONES = [
  { width: 360, height: 780 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 412, height: 915 },
  { width: 414, height: 896 },
] as const;
/** The top bar's one row: as tall as --topbar-height (4.75rem). */
const TOP_BAR_PX = 76;
/** A comfortable touch target, in CSS pixels. */
const TOUCH_PX = 44;
/** How far the centres of things on one row may be apart, in CSS pixels. */
const SAME_ROW_PX = 4;
/** At most this much space between the hero's buttons and the first frame on the shelf. */
const HERO_GAP_PX = 32;
/** How much of the laptop's still shows in the first screen, at least, on the two phones the brief names. */
const STILL_SHOWN = 0.5;

const topBar = (page: Page) => page.getByRole('banner');
const lampButton = (page: Page) => topBar(page).getByRole('button', { name: 'Lights off' });

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  if (!found) throw new Error('Not on the page.');
  return found;
}

const centre = ({ y, height }: { y: number; height: number }) => y + height / 2;

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, PHONES_ONLY);

  for (const size of PHONES) {
    for (const path of ['/', '/quick/']) {
      test(`the top bar is one row, and the lamp button its icon, at ${size.width} by ${size.height} on ${path}`, async ({ page }) => {
        await page.setViewportSize(size);
        await page.goto(path);
        const bar = await box(topBar(page));
        expect(bar.height).toBeLessThanOrEqual(TOP_BAR_PX);
        const name = await box(topBar(page).getByRole('link', { name: 'Asish Reddy Mallu' }));
        const lamp = await box(lampButton(page));
        expect(Math.abs(centre(name) - centre(lamp))).toBeLessThanOrEqual(SAME_ROW_PX);
        expect(lamp.width).toBeGreaterThanOrEqual(TOUCH_PX);
        expect(lamp.width).toBeLessThanOrEqual(TOUCH_PX + 4);
        expect(lamp.height).toBeGreaterThanOrEqual(TOUCH_PX);
        // Its words are there for screen readers, out of sight.
        await expect(lampButton(page)).toHaveAccessibleName('Lights off');
        const words = await box(lampButton(page).getByText('Lights off'));
        expect(words.width).toBeLessThanOrEqual(1);
        const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
        expect(scrolls).toBe(false);
      });
    }
  }

  for (const size of [
    { width: 375, height: 667 },
    { width: 390, height: 844 },
  ]) {
    test(`the laptop's still starts within the first screen at ${size.width} by ${size.height}`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto('/');
      const frame = page.locator('[data-shelf-frame="projects"]');
      const actions = await box(page.locator('.hero .actions'));
      const head = await box(frame);
      expect(head.y - (actions.y + actions.height)).toBeLessThanOrEqual(HERO_GAP_PX);
      const still = await box(frame.locator('[data-shelf-still]'));
      const shown = Math.min(size.height, still.y + still.height) - still.y;
      expect(shown / still.height).toBeGreaterThanOrEqual(STILL_SHOWN);
    });
  }

  test('the lamp button keeps working as a button with its icon alone', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/quick/');
    await lampButton(page).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(topBar(page).getByRole('button', { name: 'Lights on' })).toBeVisible();
  });
});

test.describe('on a wider screen', () => {
  test.skip(({ isMobile }) => isMobile, 'Phones show the icon alone');

  test('the lamp button says what it does', async ({ page }) => {
    await page.goto('/quick/');
    await expect(lampButton(page)).toHaveText('Lights off', { useInnerText: true });
  });
});
