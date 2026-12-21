/**
 * How often the desk draws: only when something changes, and for its idle
 * glow at most IDLE_FPS frames a second, only while it can be seen.
 */
import { expect, test, type Page } from '@playwright/test';
import { IDLE_FPS } from '../../src/lib/desk/idle';

const ON_PHONES_THE_POSTER_STAYS = 'Phones get the poster until the mobile shelf (Phase 7)';
/** The highest pixel ratio the canvas renders at (plan: DPR cap). */
const MAX_DPR = 1.5;
/** A screen sharper than the cap. */
const SHARP_SCREEN_DPR = 2;
/** How long each count of frames runs. */
const COUNT_MS = 2000;
/** The idle ticker and the screen's refresh need not line up with the ends of a count. */
const FRAME_SLACK = 2;
/** Long enough for the first frames, a spring or a last redraw to finish before counting. */
const SETTLE_MS = 600;

type CountingWindow = Window & { deskFrames?: number };

const deskReady = (page: Page) =>
  expect(page.locator('[data-desk]')).toHaveAttribute('data-desk-state', 'ready');

/**
 * Counts the frames the desk draws, as an init script: frames that clear the
 * canvas's own framebuffer (the contact shadow clears its own buffers). Clears
 * in one frame share the document timeline's time, so each frame counts once.
 */
function countDeskFrames(): void {
  const counted = window as CountingWindow;
  counted.deskFrames = 0;
  let lastFrame: unknown = null;
  const clear = WebGL2RenderingContext.prototype.clear;
  WebGL2RenderingContext.prototype.clear = function (this: WebGL2RenderingContext, mask: number) {
    const frame = document.timeline.currentTime;
    if (this.getParameter(this.FRAMEBUFFER_BINDING) === null && frame !== lastFrame) {
      lastFrame = frame;
      counted.deskFrames = (counted.deskFrames ?? 0) + 1;
    }
    clear.call(this, mask);
  };
}

async function framesIn(page: Page, ms: number): Promise<number> {
  const frames = () => page.evaluate(() => (window as CountingWindow).deskFrames ?? 0);
  const before = await frames();
  await page.waitForTimeout(ms);
  return (await frames()) - before;
}

async function openDesk(page: Page): Promise<void> {
  await page.addInitScript(countDeskFrames);
  await page.goto('/');
  await deskReady(page);
  await page.waitForTimeout(SETTLE_MS);
}

test.describe('how often the desk draws', () => {
  test.skip(({ isMobile }) => isMobile, ON_PHONES_THE_POSTER_STAYS);

  test(`at most ${IDLE_FPS} frames a second while idle, for the screen's glow`, async ({ page }) => {
    await openDesk(page);
    const frames = await framesIn(page, COUNT_MS);
    expect(frames, 'the glow drifts').toBeGreaterThan(0);
    expect(frames).toBeLessThanOrEqual((IDLE_FPS * COUNT_MS) / 1000 + FRAME_SLACK);
  });

  test('not at all while idle with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDesk(page);
    expect(await framesIn(page, COUNT_MS)).toBe(0);
  });

  test('not at all while the page is hidden', async ({ page }) => {
    await openDesk(page);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(SETTLE_MS);
    expect(await framesIn(page, COUNT_MS)).toBe(0);
  });

  test('not at all while the desk is scrolled out of view', async ({ page }) => {
    await openDesk(page);
    await page.getByRole('heading', { level: 2, name: 'Contact' }).scrollIntoViewIfNeeded();
    await expect(page.locator('[data-desk]')).not.toBeInViewport();
    await page.waitForTimeout(SETTLE_MS);
    expect(await framesIn(page, COUNT_MS)).toBe(0);
  });

  test(`at no more than ${MAX_DPR} device pixels per CSS pixel`, async ({ browser }) => {
    const context = await browser.newContext({ deviceScaleFactor: SHARP_SCREEN_DPR });
    const page = await context.newPage();
    await page.goto('/');
    await deskReady(page);
    const ratio = await page
      .locator('[data-desk] canvas')
      .evaluate((canvas: HTMLCanvasElement) => canvas.width / canvas.clientWidth);
    expect(ratio).toBeLessThanOrEqual(MAX_DPR + 0.01);
    expect(ratio, 'still sharper than one pixel per CSS pixel').toBeGreaterThan(1);
    await context.close();
  });
});
