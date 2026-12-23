/**
 * The desk follows the window: crossing the phone breakpoint, or turning a
 * phone on its side, switches between the live desk and the shelf without a
 * reload (src/scripts/desk-mode-watch.ts). A phone never makes a WebGL
 * context, upright or on its side, and a page opened at phone width loads the
 * desk's 3D code only once it is widened into desk range.
 */
import { expect, test, type Page } from '@playwright/test';
import { boxOf, logDesk, logOf, openDesk, stage, STILL_MS } from './desk-log';

const DESKTOP = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;
/** How long the shelf is watched for frames from the desk it hides. */
const QUIET_MS = 1500;
const ON_DESKTOPS = 'A desktop window is resized; a phone turns instead';
const ON_PHONES = 'Only a phone has a coarse pointer to turn on its side';

const mode = (page: Page) => page.locator('html');
/** The desk's panel: docked beside its object on the desk, a sheet over the whole screen on the shelf. */
const panel = (page: Page) => page.locator('dialog[data-desk-dialog]');
/** The desk's 3D code: the scene's own chunk, which nothing else loads. */
const isDeskCode = (url: string) => /\/_astro\/mount\.[\w-]+\.js$/.test(new URL(url).pathname);

function deskCodeRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (isDeskCode(request.url())) urls.push(request.url());
  });
  return urls;
}

/** Records every WebGL context the page asks for, as an init script. */
function recordWebgl(): void {
  const asked: string[] = [];
  (window as Window & { webglAsked?: string[] }).webglAsked = asked;
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
    if (kind.startsWith('webgl')) asked.push(kind);
    return (getContext as (...args: unknown[]) => RenderingContext | null).call(this, kind, ...rest);
  } as typeof getContext;
}

const webglAsked = (page: Page) =>
  page.evaluate(() => (window as Window & { webglAsked?: string[] }).webglAsked ?? []);

/** Marks the page, so a reload (which would lose the mark) shows. */
const mark = (page: Page) => page.evaluate(() => ((window as Window & { sameVisit?: boolean }).sameVisit = true));
const stillSameVisit = (page: Page) =>
  page.evaluate(() => (window as Window & { sameVisit?: boolean }).sameVisit === true);

test.describe('on a desktop', () => {
  test.skip(({ isMobile }) => isMobile, ON_DESKTOPS);

  test('narrowing the window to phone width shows the shelf without a reload, and the hidden desk draws nothing', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await page.addInitScript(logDesk);
    await openDesk(page);
    await mark(page);
    await page.setViewportSize(PHONE);
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'shelf');
    await expect(stage(page).locator('canvas')).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Desk' })).toBeHidden();
    const before = (await logOf(page)).frames.length;
    await page.waitForTimeout(QUIET_MS);
    expect((await logOf(page)).frames.length, 'frames drawn while the desk is hidden').toBe(before);
    expect(await stillSameVisit(page)).toBe(true);
  });

  test('widening it again brings the desk back as it was, without a reload', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await openDesk(page);
    await mark(page);
    await page.setViewportSize(PHONE);
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'shelf');
    await page.setViewportSize(DESKTOP);
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'desk');
    await expect(stage(page)).toHaveAttribute('data-desk-state', 'ready');
    await expect(stage(page).locator('canvas')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Desk' }).getByRole('button', { name: 'Projects' })).toBeVisible();
    expect(await stillSameVisit(page)).toBe(true);
  });

  test('a page opened at phone width loads the desk only once it is widened into desk range', async ({ page }) => {
    const requested = deskCodeRequests(page);
    await page.setViewportSize(PHONE);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'shelf');
    expect(requested, 'the desk loaded at phone width').toEqual([]);
    await mark(page);
    await page.setViewportSize(DESKTOP);
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'desk');
    await expect(stage(page)).toHaveAttribute('data-desk-state', 'ready');
    expect(requested.length, 'the desk loaded once widened').toBe(1);
    expect(await stillSameVisit(page)).toBe(true);
  });

  test('ends the tour, and lets the page scroll, when the window narrows to phone width', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await openDesk(page);
    await page.getByRole('button', { name: 'Take the tour', exact: true }).click();
    const tour = page.locator('dialog[data-desk-tour]');
    await expect(tour).toBeVisible();
    await page.setViewportSize(PHONE);
    await expect(tour).toBeHidden();
    await expect(mode(page)).not.toHaveAttribute('data-panel-open', /.*/);
    await expect(stage(page)).not.toHaveAttribute('data-desk-panel', /.*/);
  });

  test('narrowing the window with a panel open turns it into the sheet, still open, over the whole screen', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await openDesk(page);
    await page.getByRole('navigation', { name: 'Desk' }).getByRole('button', { name: 'Skills', exact: true }).click();
    await expect(panel(page)).toHaveAccessibleName('Skills');
    await page.setViewportSize(PHONE);
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'shelf');
    await expect.poll(() => boxOf(panel(page))).toEqual({ x: 0, y: 0, ...PHONE });
    await expect(panel(page)).toHaveAccessibleName('Skills');
    await expect(page).toHaveURL(/\/#skills$/);
  });

  test('widening the window with a sheet open docks the panel beside its object, still open', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto('/');
    await page.locator('[data-shelf-open="skills"]').click();
    await expect(panel(page)).toHaveAccessibleName('Skills');
    await page.setViewportSize(DESKTOP);
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'desk');
    await expect(stage(page)).toHaveAttribute('data-desk-state', 'ready');
    await expect.poll(async () => (await boxOf(panel(page))).width).toBeLessThan(DESKTOP.width / 2);
    const box = await boxOf(panel(page));
    expect(box.y, 'docked on the stage, below the top bar').toBeGreaterThan(0);
    expect(box.y + box.height).toBeLessThanOrEqual(DESKTOP.height);
    await expect(panel(page)).toHaveAccessibleName('Skills');
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
  });

  test('closes the sheet, and leaves links to the page, when the window widens where there is no desk to show', async ({
    page,
  }) => {
    await page.addInitScript(() => delete (window as { WebGL2RenderingContext?: unknown }).WebGL2RenderingContext);
    await page.setViewportSize(PHONE);
    await page.goto('/');
    await page.locator('[data-shelf-open="skills"]').click();
    await expect(panel(page)).toHaveAccessibleName('Skills');
    await page.setViewportSize(DESKTOP);
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'off');
    await expect(panel(page)).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole('region', { name: 'Asish Reddy Mallu' }).getByRole('link', { name: 'Get in touch' }).click();
    await expect(page).toHaveURL(/\/#contact$/);
    await expect(panel(page)).toBeHidden();
    await expect(page.locator('#contact')).toBeInViewport();
  });

  test('settles in the mode of the last size when the window is resized back and forth quickly', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await openDesk(page);
    for (const size of [PHONE, DESKTOP, PHONE, DESKTOP, PHONE]) await page.setViewportSize(size);
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'shelf');
    await page.waitForTimeout(STILL_MS);
    await page.setViewportSize(DESKTOP);
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'desk');
    await expect(stage(page)).toHaveAttribute('data-desk-state', 'ready');
  });
});

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, ON_PHONES);

  test('stays on the shelf, and never makes a WebGL context, upright or on its side', async ({ page, viewport }) => {
    const requested = deskCodeRequests(page);
    await page.addInitScript(recordWebgl);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'a coarse pointer').toBe(true);
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'shelf');
    const upright = viewport ?? { width: 412, height: 839 };
    for (const size of [{ width: upright.height, height: upright.width }, upright]) {
      await page.setViewportSize(size);
      await page.waitForTimeout(STILL_MS);
      await expect(mode(page), `${size.width} by ${size.height}`).toHaveAttribute('data-desk-mode', 'shelf');
    }
    await page.waitForLoadState('networkidle');
    expect(await webglAsked(page)).toEqual([]);
    expect(requested).toEqual([]);
  });

  test('keeps an open sheet over the whole screen as the phone turns', async ({ page, viewport }) => {
    const upright = viewport ?? { width: 412, height: 839 };
    await page.goto('/');
    await page.locator('[data-shelf-open="about"]').tap();
    await expect(panel(page)).toHaveAccessibleName('About');
    for (const size of [{ width: upright.height, height: upright.width }, upright]) {
      await page.setViewportSize(size);
      await expect.poll(() => boxOf(panel(page)), `${size.width} by ${size.height}`).toEqual({ x: 0, y: 0, ...size });
    }
    await expect(panel(page)).toHaveAccessibleName('About');
  });

  test('opens on its side straight onto the shelf', async ({ page, viewport }) => {
    const upright = viewport ?? { width: 412, height: 839 };
    await page.setViewportSize({ width: upright.height, height: upright.width });
    await page.addInitScript(recordWebgl);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'shelf');
    expect(await webglAsked(page)).toEqual([]);
  });
});
