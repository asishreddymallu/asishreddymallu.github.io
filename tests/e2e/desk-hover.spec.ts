/**
 * Pointing at or focusing an object on the desk (DESIGN.md, "Hover on object"):
 * its label, the first after a short wait and the rest at once, and the
 * scene's answer, a lift and a glow.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { FIRST_TOOLTIP_DELAY_MS } from '../../src/lib/desk/tooltip-timing';
import { logDesk, logOf, still, STILL_MS } from './desk-log';

const ON_PHONES_THE_POSTER_STAYS = 'Phones get the poster until the mobile shelf (Phase 7)';
/** Hides the link layer's focus ring and the label in screenshots, so only the canvas shows; opacity keeps the hover. */
const SCENE_ONLY = '[data-desk-stops], [data-desk-tip] { opacity: 0 !important; }';
/** Mean change per colour channel (0 to 255) that counts as the object having moved or lit up. */
const CHANGED = 2;
/** Below this the object is back where it was; the screen's idle flicker moves a few pixels by less. */
const SETTLED = 0.5;
/** A label shown "at once" opens well inside the first label's wait. */
const AT_ONCE_MS = FIRST_TOOLTIP_DELAY_MS / 2;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const deskObject = (page: Page, label: string) =>
  page.getByRole('navigation', { name: 'Desk' }).getByRole('button', { name: label, exact: true });
const label = (page: Page) => page.locator('[data-desk-tip]');

async function openDesk(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('[data-desk]')).toHaveAttribute('data-desk-state', 'ready');
  // Done fading in over its poster, so a screenshot shows the scene alone.
  await expect(page.locator('[data-desk] canvas')).toHaveCSS('opacity', '1');
}

async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`${locator} has no box`);
  return box;
}

async function sceneShot(page: Page, clip: Box): Promise<PNG> {
  return PNG.sync.read(await page.screenshot({ clip, style: SCENE_ONLY }));
}

function meanChange(a: PNG, b: PNG): number {
  let sum = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let channel = 0; channel < 3; channel += 1) {
      sum += Math.abs((a.data[i + channel] ?? 0) - (b.data[i + channel] ?? 0));
    }
  }
  return sum / (a.width * a.height * 3);
}

/**
 * How long the label for `text` takes to show after its link is pointed at or
 * focused, timed in the page from that event: Playwright's own checks before
 * it moves the mouse take longer than the label's wait.
 */
async function msUntilLabel(page: Page, text: string, act: () => Promise<void>): Promise<number> {
  await page.evaluate((text) => {
    const tip = document.querySelector<HTMLElement>('[data-desk-tip]');
    const link = [...document.querySelectorAll<HTMLElement>('[data-stop]')].find(
      (element) => element.textContent?.trim() === text,
    );
    if (!tip || !link) throw new Error(`no label or no link for ${text}`);
    const shown = () => 'open' in tip.dataset && tip.textContent === text;
    let start = Number.NaN;
    // Captured on the document, so the clock starts before the page's own listener runs.
    const begin = (event: Event) => {
      if (event.target === link && Number.isNaN(start)) start = performance.now();
    };
    document.addEventListener('pointerenter', begin, { capture: true });
    document.addEventListener('focus', begin, { capture: true });
    const timed = window as Window & { labelTiming?: Promise<number> };
    timed.labelTiming = new Promise((resolve) => {
      new MutationObserver((_, observer) => {
        if (!shown()) return;
        observer.disconnect();
        document.removeEventListener('pointerenter', begin, { capture: true });
        document.removeEventListener('focus', begin, { capture: true });
        resolve(performance.now() - start);
      }).observe(tip, { attributes: true, childList: true, characterData: true, subtree: true });
    });
  }, text);
  await act();
  return page.evaluate(() => (window as Window & { labelTiming?: Promise<number> }).labelTiming ?? Number.NaN);
}

test.skip(({ isMobile }) => isMobile, ON_PHONES_THE_POSTER_STAYS);

test('labels an object when pointed at, the first after a short wait and the next at once', async ({ page }) => {
  await openDesk(page);
  const first = await msUntilLabel(page, 'Skills', () => deskObject(page, 'Skills').hover());
  expect(first).toBeGreaterThanOrEqual(FIRST_TOOLTIP_DELAY_MS);
  const next = await msUntilLabel(page, 'Projects', () => deskObject(page, 'Projects').hover());
  expect(next).toBeLessThan(AT_ONCE_MS);
});

test('labels a focused object at once, and Escape hides the label', async ({ page }) => {
  await openDesk(page);
  await deskObject(page, 'Projects').focus();
  const wait = await msUntilLabel(page, 'Skills', () => page.keyboard.press('Tab'));
  expect(wait).toBeLessThan(AT_ONCE_MS);
  await page.keyboard.press('Escape');
  await expect(label(page)).not.toHaveAttribute('data-open');
  await expect(deskObject(page, 'Skills')).toBeFocused();
});

test('keeps the label open while the pointer is on it', async ({ page }) => {
  await openDesk(page);
  await deskObject(page, 'Achievements').hover();
  await expect(label(page)).toHaveAttribute('data-open', '');
  const tip = await boxOf(label(page));
  await page.mouse.move(tip.x + tip.width / 2, tip.y + tip.height / 2, { steps: 8 });
  await page.waitForTimeout(FIRST_TOOLTIP_DELAY_MS);
  await expect(label(page)).toHaveAttribute('data-open', '');
  await expect(label(page)).toHaveText('Achievements');
});

test('lifts and lights an object under the pointer, and settles it back when left', async ({ page }) => {
  await openDesk(page);
  const link = deskObject(page, 'Skills');
  const box = await boxOf(link);
  const before = await sceneShot(page, box);
  await link.hover();
  await expect.poll(async () => meanChange(before, await sceneShot(page, box))).toBeGreaterThan(CHANGED);
  await page.mouse.move(box.x + box.width / 2, 1);
  await expect.poll(async () => meanChange(before, await sceneShot(page, box))).toBeLessThan(SETTLED);
});

test('lights the object that keyboard focus is on', async ({ page }) => {
  await openDesk(page);
  const box = await boxOf(deskObject(page, 'Skills'));
  await deskObject(page, 'Projects').focus();
  const before = await sceneShot(page, box);
  await page.keyboard.press('Tab');
  await expect(deskObject(page, 'Skills')).toBeFocused();
  await expect.poll(async () => meanChange(before, await sceneShot(page, box))).toBeGreaterThan(CHANGED);
});

test('draws no frame when focus comes back to an object without its ring, as when a panel closes', async ({ page }) => {
  await page.addInitScript(logDesk);
  await openDesk(page);
  // A pointer press off the desk, as a panel's close button is: focus that follows it shows no ring.
  const toggle = await boxOf(page.getByRole('banner').getByRole('button'));
  await page.mouse.move(toggle.x + toggle.width / 2, toggle.y + toggle.height / 2);
  await page.mouse.down();
  await page.mouse.move(1, 1);
  await page.mouse.up();
  await still(page);
  const before = (await logOf(page)).frames.length;
  const skills = deskObject(page, 'Skills');
  await skills.evaluate((link) => link.focus());
  await expect(skills).toBeFocused();
  expect(await skills.evaluate((link) => link.matches(':focus-visible')), 'focus with no ring').toBe(false);
  await expect(label(page)).not.toHaveAttribute('data-open');
  await skills.evaluate((link) => link.blur());
  await page.waitForTimeout(STILL_MS);
  await still(page);
  expect((await logOf(page)).frames.length - before, 'frames for a hover that stayed none').toBe(0);
});

test('still lights the object with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openDesk(page);
  const link = deskObject(page, 'Skills');
  const box = await boxOf(link);
  const before = await sceneShot(page, box);
  await link.hover();
  await expect.poll(async () => meanChange(before, await sceneShot(page, box))).toBeGreaterThan(CHANGED);
});
