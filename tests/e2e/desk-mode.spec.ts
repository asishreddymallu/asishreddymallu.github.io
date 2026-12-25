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
/** A desktop window that loads the desk, then is narrowed to a phone's width. */
const LOADED_AT = { width: 1280, height: 800 } as const;
const NARROWED_TO = { width: 580, height: 800 } as const;
/** Narrower than LOADED_AT, but still in desk range. */
const STILL_DESK = { width: 800, height: 800 } as const;
/** Every layer of the stage that only the live desk shows, by what it is. */
const DESK_ONLY = {
  poster: '[data-desk-poster]',
  scene: '[data-desk] canvas',
  "screen's glow": '[data-desk-glow]',
  "lamp's pool": '[data-desk] .pool',
  'paper grain': '[data-desk] .grain',
  "objects' buttons": '[data-desk-stops]',
  'tour pill': '[data-desk-tour-start]',
  "objects' label": '[data-desk-tip]',
  "paper ball's button": '[data-paper-ball]',
  "paper ball's score": '.paper-ball-score',
} as const;
/** How long the shelf is watched for frames from the desk it hides. */
const QUIET_MS = 1500;
const ON_DESKTOPS = 'A desktop window is resized; a phone turns instead';
const ON_PHONES = 'Only a phone has a coarse pointer to turn on its side';

const mode = (page: Page) => page.locator('html');
const deskObject = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Desk' }).getByRole('button', { name, exact: true });
/** The objects' hover label, which tells pointer users what each object opens. */
const label = (page: Page) => page.locator('[data-desk-tip]');
/** Where the label is placed on the stage: its inline left and top, which its opening scale leaves alone. */
const placeOf = (page: Page) =>
  label(page).evaluate((tip: HTMLElement) => ({ left: tip.style.left, top: tip.style.top }));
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

/** Every element drawn on the page whose box reaches past the window's right edge, as tag and classes. */
function pastTheWindow(): string[] {
  return [...document.querySelectorAll('body *')]
    .filter((element) => {
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      const drawn = style.display !== 'none' && style.visibility !== 'hidden' && box.width > 0 && box.height > 0;
      return drawn && box.right > innerWidth + 0.5;
    })
    .map((element) => [element.tagName.toLowerCase(), ...element.classList].join('.'));
}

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

  test('narrowing the window hides every layer only the desk shows, the screen glow too, and nothing reaches past it', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize(LOADED_AT);
    await openDesk(page);
    const glow = stage(page).locator('[data-desk-glow]');
    await expect(glow).toBeVisible();
    const placed = await glow.evaluate((element: HTMLElement) => element.style.clipPath);
    // The paper ball's score is on the page once a ball has been thrown.
    await stage(page).getByRole('button', { name: 'Throw a paper ball', exact: true }).focus();
    await expect(page.locator('.paper-ball-score')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(page.locator('.paper-ball-score')).toHaveAttribute('data-shown', '');

    await page.setViewportSize(NARROWED_TO);
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'shelf');
    for (const [name, selector] of Object.entries(DESK_ONLY)) {
      await expect(page.locator(selector), `the ${name}`).toBeHidden();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(NARROWED_TO.width);
    expect(await page.evaluate(pastTheWindow)).toEqual([]);

    await page.setViewportSize(LOADED_AT);
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'desk');
    await expect(glow).toBeVisible();
    await expect.poll(() => glow.evaluate((element: HTMLElement) => element.style.clipPath)).toBe(placed);
  });

  test('narrowing the window after a hover never scrolls the page sideways, in desk mode or on the shelf', async ({
    page,
  }) => {
    await page.setViewportSize(LOADED_AT);
    await openDesk(page);
    // The object furthest right, so its label is placed far right of where a narrower stage ends.
    await deskObject(page, 'About').hover();
    await expect(label(page)).toHaveAttribute('data-open', '');
    await page.mouse.move(1, 1);
    await expect(label(page)).not.toHaveAttribute('data-open', '');

    for (const [size, expected] of [
      [STILL_DESK, 'desk'],
      [NARROWED_TO, 'shelf'],
    ] as const) {
      await page.setViewportSize(size);
      await expect(mode(page)).toHaveAttribute('data-desk-mode', expected);
      await expect
        .poll(() => page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]))
        .toEqual([size.width, size.width]);
    }
  });

  test('an open label moves with its object when the window is resized', async ({ page }) => {
    await page.setViewportSize(LOADED_AT);
    await openDesk(page);
    const about = deskObject(page, 'About');
    await about.focus();
    await expect(label(page)).toHaveAttribute('data-open', '');
    const wide = await placeOf(page);

    await page.setViewportSize(STILL_DESK);
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'desk');
    await expect.poll(() => placeOf(page)).not.toEqual(wide);
    const placed = await placeOf(page);
    // Where the label goes when its object is focused afresh at this size.
    await about.blur();
    await about.focus();
    await expect(label(page)).toHaveAttribute('data-open', '');
    expect(placed).toEqual(await placeOf(page));
  });

  test('narrowing the window shows the shelf as the breakpoint query says, even where the width reads rounded up', async ({
    page,
  }) => {
    // A zoomed window can be 767.78 CSS pixels wide, which the query counts as a phone's and innerWidth reads as 768.
    await page.addInitScript(() => {
      const width = Object.getOwnPropertyDescriptor(window, 'innerWidth')?.get;
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        get: () => Math.max(768, Number(width?.call(window) ?? 768)),
      });
    });
    await page.setViewportSize(LOADED_AT);
    await openDesk(page);
    await page.setViewportSize(NARROWED_TO);
    await expect(mode(page)).toHaveAttribute('data-desk-mode', 'shelf');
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
