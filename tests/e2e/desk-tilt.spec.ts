/**
 * The shelf's stills look around (DESIGN.md §6). A "Tilt to look around"
 * toggle on the first still, offered only on a touch screen that can report
 * how it is held and not with reduced motion, turns tilt on; on iOS it asks for
 * permission then, and only then. With tilt on, every still moves inside its
 * frame with the phone's tilt, never more than TILT_MAX_PX either way. A finger
 * dragged sideways across a frame nudges its still, which springs back when let
 * go, and the drag opens nothing.
 */
import { expect, test, type Page } from '@playwright/test';
import { NO_READING_MS, TILT_MAX_PX } from '../../src/lib/desk/tilt';
import { boxOf } from './desk-log';

const PHONES_ONLY = 'The shelf, and its tilt, are for phones';
const FINGERS_IN_CHROMIUM = 'A finger is touch events sent through the DevTools protocol, which only Chromium has';
/** An iPhone has no mouse, and Playwright's emulated one in mobile WebKit never lets go of a drag. */
const MOUSE_DRAGS_IN_CHROMIUM = 'Mobile WebKit under Playwright sends no pointerup for a mouse drag; an iPhone has no mouse';
/** Readings sent for the stills to catch up with a tilt: the phone reports about 60 a second. */
const READINGS = 30;
/** How the phone is held to begin with, in degrees. */
const HELD = { beta: 40, gamma: 0 } as const;
/** A clear tilt from there: the top up 20 degrees, and the right edge down about 19 (gamma turns about an axis tilted with the phone). */
const TILTED = { beta: 60, gamma: 40 } as const;
/** Turned as far as it goes. */
const UPSIDE_DOWN = { beta: 179, gamma: 89 } as const;
/** A finger's drag sideways across a frame, in CSS pixels. */
const NUDGE_PX = 120;
const NUDGE_STEPS = 10;
/** How far, in pixels, a still may sit from its rest and still count as there. */
const AT_REST_PX = 0.05;
/** How long a slow phone takes to answer the permission prompt: long enough for a second tap to land while it asks. */
const ASKING_MS = 1000;

type TiltWindow = Window & { tiltAsked?: number };

/**
 * Keeps the browser's own readings from the page, so the test's are the only ones: headless
 * Chromium has no sensor and sends an empty one. An init script, so it listens first.
 */
function onlyTestReadings(): void {
  addEventListener('deviceorientation', (event) => {
    if (event.isTrusted) event.stopImmediatePropagation();
  });
}

/** Gives the page iOS's permission prompt, answered `answer`, counting each time it is asked. An init script. */
function iosPermission(answer: string): void {
  (window as TiltWindow).tiltAsked = 0;
  (DeviceOrientationEvent as unknown as { requestPermission: () => Promise<string> }).requestPermission = () => {
    (window as TiltWindow).tiltAsked = ((window as TiltWindow).tiltAsked ?? 0) + 1;
    return Promise.resolve(answer);
  };
}

/** iOS's permission prompt, answered yes only after `ms`, as a slow phone's is; counted as iosPermission's is. An init script. */
function slowIosPermission(ms: number): void {
  (window as TiltWindow).tiltAsked = 0;
  (DeviceOrientationEvent as unknown as { requestPermission: () => Promise<string> }).requestPermission = () => {
    (window as TiltWindow).tiltAsked = ((window as TiltWindow).tiltAsked ?? 0) + 1;
    return new Promise((resolve) => setTimeout(() => resolve('granted'), ms));
  };
}

/** Takes the permission prompt away, as browsers without one (older Android Chrome) have none. An init script. */
function noPermissionPrompt(): void {
  delete (DeviceOrientationEvent as unknown as { requestPermission?: unknown }).requestPermission;
}

/** iOS before 16.4: no screen.orientation, and the screen on its side as window.orientation says. An init script. */
function oldIosOnItsSide(): void {
  Object.defineProperty(Screen.prototype, 'orientation', { configurable: true, get: () => undefined });
  Object.defineProperty(window, 'orientation', { configurable: true, get: () => 90 });
}

const asked = (page: Page) => page.evaluate(() => (window as TiltWindow).tiltAsked ?? 0);
const tiltButton = (page: Page) => page.getByRole('button', { name: 'Tilt to look around' });
const still = (page: Page, index: number) => page.locator('[data-shelf-still]').nth(index);

/** Where a frame's still sits inside it, in CSS pixels: the image the theme shows, moved by tilt or a finger. */
const shiftOf = (page: Page, index: number) =>
  still(page, index).evaluate((box) => {
    const image = [...box.querySelectorAll('img')].find((candidate) => candidate.getClientRects().length > 0);
    if (!image) throw new Error('No still shows');
    const [x = '0', y = '0'] = getComputedStyle(image).translate.split(' ');
    return { x: parseFloat(x) || 0, y: parseFloat(y) || 0 };
  });

/**
 * Sends the page `count` readings of the phone held at `tilt`, or an empty one (null). WebKit
 * makes no DeviceOrientationEvent from a script, so there a plain event carries the reading.
 */
const hold = (
  page: Page,
  tilt: { readonly beta: number | null; readonly gamma: number | null },
  count = READINGS,
) =>
  page.evaluate(
    ({ beta, gamma, count: readings }) => {
      const reading = (): Event => {
        try {
          return new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta, gamma });
        } catch {
          const event = new Event('deviceorientation');
          Object.defineProperties(event, { alpha: { value: 0 }, beta: { value: beta }, gamma: { value: gamma } });
          return event;
        }
      };
      for (let sent = 0; sent < readings; sent += 1) dispatchEvent(reading());
    },
    { ...tilt, count },
  );

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, PHONES_ONLY);
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(onlyTestReadings);
  });

  test('offers tilt on the first still, off to begin with', async ({ page }) => {
    await page.goto('/');
    await expect(tiltButton(page)).toBeVisible();
    await expect(tiltButton(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(still(page, 0).getByRole('button', { name: 'Tilt to look around' })).toBeVisible();
  });

  test('offers no tilt with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(tiltButton(page)).toBeHidden();
  });

  test('asks iOS for permission on the tap and only then, then moves every still with the tilt, never more than 8 px', async ({
    page,
  }) => {
    await page.addInitScript(iosPermission, 'granted');
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await hold(page, TILTED);
    expect(await asked(page), 'asked before the tap').toBe(0);
    expect(await shiftOf(page, 0), 'moved before tilt was on').toEqual({ x: 0, y: 0 });
    await tiltButton(page).tap();
    await expect(tiltButton(page)).toHaveAttribute('aria-pressed', 'true');
    expect(await asked(page)).toBe(1);
    await hold(page, HELD, 1);
    await hold(page, TILTED);
    for (const index of [0, 3]) {
      const { x, y } = await shiftOf(page, index);
      expect(Math.abs(x), `still ${index} across`).toBeGreaterThan(TILT_MAX_PX / 2);
      expect(Math.abs(y), `still ${index} down`).toBeGreaterThan(TILT_MAX_PX / 2);
    }
    await hold(page, UPSIDE_DOWN);
    const { x, y } = await shiftOf(page, 0);
    expect(Math.abs(x)).toBeLessThanOrEqual(TILT_MAX_PX);
    expect(Math.abs(y)).toBeLessThanOrEqual(TILT_MAX_PX);
    expect(TILT_MAX_PX).toBeLessThanOrEqual(8);
    await tiltButton(page).tap();
    await expect(tiltButton(page)).toHaveAttribute('aria-pressed', 'false');
    expect(await shiftOf(page, 0), 'back once tilt is off').toEqual({ x: 0, y: 0 });
    await hold(page, TILTED);
    expect(await shiftOf(page, 0), 'moved after tilt was off').toEqual({ x: 0, y: 0 });
    expect(await asked(page)).toBe(1);
  });

  test('stops offering tilt when iOS says no, and moves nothing', async ({ page }) => {
    await page.addInitScript(iosPermission, 'denied');
    await page.goto('/');
    await tiltButton(page).tap();
    await expect(tiltButton(page)).toBeHidden();
    await hold(page, HELD, 1);
    await hold(page, TILTED);
    expect(await shiftOf(page, 0)).toEqual({ x: 0, y: 0 });
  });

  test("gives focus to the first frame's link as a refused toggle goes, instead of dropping it", async ({ page }) => {
    await page.addInitScript(iosPermission, 'denied');
    await page.goto('/');
    await tiltButton(page).focus();
    await page.keyboard.press('Enter');
    await expect(tiltButton(page)).toBeHidden();
    await expect(page.locator('[data-shelf-open]').first()).toBeFocused();
  });

  test('asks once however often the toggle is tapped while iOS asks, and keeps tilt on once it reads', async ({
    page,
  }) => {
    await page.addInitScript(slowIosPermission, ASKING_MS);
    await page.goto('/');
    await tiltButton(page).tap();
    await tiltButton(page).tap();
    await expect(tiltButton(page)).toHaveAttribute('aria-pressed', 'true');
    expect(await asked(page)).toBe(1);
    await hold(page, HELD, 1);
    await hold(page, TILTED);
    await page.waitForTimeout(NO_READING_MS + ASKING_MS);
    await expect(tiltButton(page)).toBeVisible();
    await expect(tiltButton(page)).toHaveAttribute('aria-pressed', 'true');
  });

  test('reads a screen on its side from window.orientation where there is no screen.orientation, as on iOS before 16.4', async ({
    page,
  }) => {
    await page.addInitScript(iosPermission, 'granted');
    await page.addInitScript(oldIosOnItsSide);
    await page.goto('/');
    await tiltButton(page).tap();
    await expect(tiltButton(page)).toHaveAttribute('aria-pressed', 'true');
    await hold(page, HELD, 1);
    // The top of the phone up: on its side, that is the screen's left edge.
    await hold(page, { beta: HELD.beta + 20, gamma: HELD.gamma });
    const { x, y } = await shiftOf(page, 0);
    expect(Math.abs(x), 'across the screen on its side').toBeGreaterThan(TILT_MAX_PX / 2);
    expect(Math.abs(y), 'down the screen on its side').toBeLessThan(1);
  });

  test('listens at once where there is nothing to ask, as on older Android Chrome', async ({ page }) => {
    await page.addInitScript(noPermissionPrompt);
    await page.goto('/');
    await tiltButton(page).tap();
    await expect(tiltButton(page)).toHaveAttribute('aria-pressed', 'true');
    await hold(page, HELD, 1);
    await hold(page, TILTED);
    expect(Math.abs((await shiftOf(page, 0)).x)).toBeGreaterThan(0);
  });

  test("listens where the browser's answer is not a no, as Chrome's prompt-less one is", async ({ page }) => {
    await page.addInitScript(iosPermission, 'prompt');
    await page.goto('/');
    await tiltButton(page).tap();
    await expect(tiltButton(page)).toHaveAttribute('aria-pressed', 'true');
    await hold(page, HELD, 1);
    await hold(page, TILTED);
    expect(Math.abs((await shiftOf(page, 0)).x)).toBeGreaterThan(0);
  });

  test('stops offering tilt on a phone that says it cannot tell how it is held', async ({ page }) => {
    await page.goto('/');
    await tiltButton(page).tap();
    await hold(page, { beta: null, gamma: null }, 1);
    await expect(tiltButton(page)).toBeHidden();
    expect(await shiftOf(page, 0)).toEqual({ x: 0, y: 0 });
  });

  test('stops offering tilt on a phone that never says how it is held', async ({ page }) => {
    await page.goto('/');
    await tiltButton(page).tap();
    await expect(tiltButton(page)).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(NO_READING_MS);
    await expect(tiltButton(page)).toBeHidden();
  });

  test('nudges a still sideways under a finger, never more than 8 px, springs it back and opens nothing', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', FINGERS_IN_CHROMIUM);
    await page.goto('/');
    await still(page, 1).scrollIntoViewIfNeeded();
    const box = await boxOf(still(page, 1));
    const x = Math.round(box.x + box.width / 3);
    const y = Math.round(box.y + box.height / 2);
    const session = await page.context().newCDPSession(page);
    try {
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let step = 1; step <= NUDGE_STEPS; step += 1) {
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: x + Math.round((NUDGE_PX * step) / NUDGE_STEPS), y }],
        });
        await page.waitForTimeout(16);
      }
      const held = await shiftOf(page, 1);
      expect(held.x, 'the still under the finger').toBeGreaterThan(0);
      expect(held.x).toBeLessThanOrEqual(TILT_MAX_PX);
      expect(held.y).toBe(0);
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await session.detach();
    }
    await expect.poll(async () => Math.abs((await shiftOf(page, 1)).x)).toBeLessThanOrEqual(AT_REST_PX);
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
  });

  test('opens nothing after a mouse is dragged sideways across a frame, and still opens it on a click', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === 'webkit', MOUSE_DRAGS_IN_CHROMIUM);
    await page.goto('/');
    await still(page, 2).scrollIntoViewIfNeeded();
    const box = await boxOf(still(page, 2));
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 3, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 3 + NUDGE_PX, y, { steps: NUDGE_STEPS });
    await page.mouse.up();
    await page.waitForTimeout(300);
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.mouse.click(box.x + box.width / 2, y);
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('puts a still back when the mouse dragging it is let go off the shelf, and it follows the mouse no more', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === 'webkit', MOUSE_DRAGS_IN_CHROMIUM);
    await page.goto('/');
    const box = await boxOf(still(page, 0));
    const shelfTop = (await boxOf(page.locator('[data-shelf]'))).y;
    const x = box.x + box.width / 3;
    const y = box.y + box.height / 3;
    expect(y, 'the still is on the screen').toBeLessThan(page.viewportSize()?.height ?? 0);
    expect(shelfTop, 'the page shows something above the shelf').toBeGreaterThan(0);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + NUDGE_PX, y, { steps: NUDGE_STEPS });
    await page.mouse.move(x + NUDGE_PX, shelfTop / 2, { steps: NUDGE_STEPS });
    await page.mouse.up();
    await page.mouse.move(x + NUDGE_PX, y, { steps: NUDGE_STEPS });
    await expect.poll(async () => Math.abs((await shiftOf(page, 0)).x)).toBeLessThanOrEqual(AT_REST_PX);
    await page.mouse.move(x, y, { steps: NUDGE_STEPS });
    expect(Math.abs((await shiftOf(page, 0)).x), 'moved by a mouse with no button held').toBeLessThanOrEqual(AT_REST_PX);
    await expect(page.getByRole('dialog')).toBeHidden();
  });
});

test.describe('on a desktop', () => {
  test.skip(({ isMobile }) => isMobile, 'A desktop window narrowed to phone width has no tilt to offer');

  test('offers no tilt on the shelf of a window narrowed to phone width', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('[data-shelf]')).toBeVisible();
    await expect(tiltButton(page)).toBeHidden();
  });
});
