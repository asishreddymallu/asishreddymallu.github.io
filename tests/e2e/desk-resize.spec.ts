/**
 * The desk when its stage changes size after it mounts, with the window or as
 * the page around it settles: the canvas covers the stage again, drawn for its
 * new size, so the links placed over the stage still sit on the objects drawn
 * under them. How often a resize draws is in desk-perf.spec.ts.
 */
import { expect, test, type Page } from '@playwright/test';
import { deskCamera, objectRect, type Stage } from '../../src/lib/desk/framing';

const ON_PHONES_THE_POSTER_STAYS = 'Phones get the poster until the mobile shelf (Phase 7)';
/** The highest pixel ratio the canvas renders at (plan: DPR cap). */
const MAX_DPR = 1.5;
/** How far the canvas may be from its stage, in CSS pixels: the stage's size is fractional, the drawing buffer's whole. */
const SLACK_PX = 1;
const SMALL: Stage = { width: 1024, height: 768 };
const LARGE: Stage = { width: 1440, height: 900 };
/** Holds the stage smaller than the page lays it out until a test lets go of it, with no window resize. */
const HOLD_STAGE_ID = 'hold-stage';
const HOLD_STAGE_CSS = '[data-desk] { width: 70% !important; height: 60svh !important; }';

interface Sizes {
  readonly stage: Stage;
  readonly canvas: Stage;
  /** The canvas's drawing buffer, in device pixels. */
  readonly buffer: Stage;
  /** Device pixels per CSS pixel the canvas renders at. */
  readonly ratio: number;
}

test.skip(({ isMobile }) => isMobile, ON_PHONES_THE_POSTER_STAYS);

async function openDesk(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('[data-desk]')).toHaveAttribute('data-desk-state', 'ready');
}

function sizesOf(page: Page): Promise<Sizes> {
  return page.locator('[data-desk]').evaluate((stage, maxDpr) => {
    const canvas = stage.querySelector('canvas');
    if (!canvas) throw new Error('The stage has no canvas.');
    const cssSize = (element: Element) => {
      const { width, height } = element.getBoundingClientRect();
      return { width, height };
    };
    return {
      stage: cssSize(stage),
      canvas: cssSize(canvas),
      buffer: { width: canvas.width, height: canvas.height },
      ratio: Math.min(devicePixelRatio, maxDpr),
    };
  }, MAX_DPR);
}

/** How far the canvas, on the page and in its drawing buffer, is from covering its stage, in CSS pixels. */
function gapPx({ stage, canvas, buffer, ratio }: Sizes): number {
  return Math.max(
    Math.abs(canvas.width - stage.width),
    Math.abs(canvas.height - stage.height),
    Math.abs(buffer.width / ratio - stage.width),
    Math.abs(buffer.height / ratio - stage.height),
  );
}

async function expectCanvasOnStage(page: Page): Promise<void> {
  await expect
    .poll(async () => gapPx(await sizesOf(page)), { message: 'the canvas covers its stage' })
    .toBeLessThanOrEqual(SLACK_PX);
}

/** Where the scene draws the laptop's middle: it frames its camera for the canvas it draws on. */
async function drawnLaptopMiddle(page: Page): Promise<{ readonly x: number; readonly y: number }> {
  const box = await page.locator('[data-desk] canvas').boundingBox();
  if (!box) throw new Error('The canvas has no box.');
  const size = { width: box.width, height: box.height };
  const { left, top, right, bottom } = objectRect('laptop', deskCamera(size), size);
  return { x: box.x + (left + right) / 2, y: box.y + (top + bottom) / 2 };
}

async function expectLaptopOpensProjects(page: Page): Promise<void> {
  const { x, y } = await drawnLaptopMiddle(page);
  await page.mouse.move(x, y);
  const label = page.locator('[data-desk-tip]');
  await expect(label).toHaveAttribute('data-open', '');
  await expect(label).toHaveText('Projects');
}

for (const [from, to] of [
  [SMALL, LARGE],
  [LARGE, SMALL],
] as const) {
  test(`follows the window from ${from.width}x${from.height} to ${to.width}x${to.height}`, async ({ page }) => {
    await page.setViewportSize(from);
    await openDesk(page);
    await expectCanvasOnStage(page);
    await page.setViewportSize(to);
    await expectCanvasOnStage(page);
    await expectLaptopOpensProjects(page);
  });
}

test('follows a stage that grows after the desk mounts, with no window resize', async ({ page }) => {
  await page.setViewportSize(LARGE);
  await page.addInitScript(
    ({ id, css }) => {
      // Long before the desk's 3D code has loaded, so the scene mounts on the held stage.
      const hold = () => {
        const style = document.createElement('style');
        style.id = id;
        style.textContent = css;
        document.head.append(style);
      };
      document.addEventListener('DOMContentLoaded', hold, { once: true });
    },
    { id: HOLD_STAGE_ID, css: HOLD_STAGE_CSS },
  );
  await openDesk(page);
  await expectCanvasOnStage(page);
  const held = await sizesOf(page);
  expect(held.stage.width, 'the stage is held smaller').toBeLessThan(LARGE.width);
  await page.evaluate((id) => document.getElementById(id)?.remove(), HOLD_STAGE_ID);
  await expect.poll(async () => (await sizesOf(page)).stage.width, { message: 'the stage grew' }).toBeGreaterThan(
    held.stage.width,
  );
  await expectCanvasOnStage(page);
  await expectLaptopOpensProjects(page);
});
