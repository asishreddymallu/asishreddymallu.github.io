/**
 * The paper ball, the desk's easter egg (DESIGN.md §1): one button over the
 * ball, last in the desk's Tab order and in no tour, whose throw's code loads
 * the first time it is pointed at or focused; a keyboard throw that always
 * lands; a dragged throw; the score under the bin; reduced motion; and a
 * scene that draws nothing once a throw is over and compiles no shader for one.
 */
import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { deskCamera, project } from '../../src/lib/desk/framing';
import { deskObject } from '../../src/lib/desk/layout';
import { boxOf, logDesk, logOf, openDesk, stage, still } from './desk-log';

const DESKTOP_ONLY = 'Phones get the shelf: the ball is thrown on the live desk only';
/** The throw's own chunk (src/scripts/paper-ball-throw.ts). */
const THROW_CODE = /\/paper-ball-throw\.[\w-]+\.js$/;
const PHONE = { width: 390, height: 844 } as const;
const DESKTOP = { width: 1440, height: 900 } as const;
/** How long the scene is watched for frames once a throw is over. */
const COUNT_MS = 2000;
/** How long a held frame is kept back: longer than still()'s quiet spell, as a busy runner can. */
const HELD_MS = 1500;
/** still()'s usual wait (expect's 5 s), with the held frame's time on top. */
const STILL_AFTER_HELD_MS = 5000 + HELD_MS;
/** Hides everything over the canvas in screenshots, so only the scene shows. */
const SCENE_ONLY = '[data-desk-stops], [data-desk-tip], .paper-ball-score { opacity: 0 !important; }';
/** Mean change per colour channel (0 to 255) that counts as the ball having moved; below SETTLED it is back. */
const CHANGED = 2;
const SETTLED = 0.5;
/** How far around the ball's button the screenshots reach, in CSS pixels. */
const AROUND_PX = 24;

const ballButton = (page: Page) => stage(page).locator('button[data-paper-ball]');
const ball = (page: Page) => stage(page).getByRole('button', { name: 'Throw a paper ball', exact: true });
const pill = (page: Page) => stage(page).getByRole('button', { name: 'Take the tour', exact: true });
const score = (page: Page) => stage(page).getByRole('status');
/** What the score says to a screen reader, and what it shows. */
const scoreSaid = (page: Page) => score(page).locator('.visually-hidden');
const scoreShown = (page: Page) => score(page).locator('[aria-hidden="true"]');
const label = (page: Page) => page.locator('[data-desk-tip]');
const objectButton = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Desk' }).getByRole('button', { name, exact: true });

/** Every request for the throw's code from now on. */
function throwRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (THROW_CODE.test(new URL(request.url()).pathname)) urls.push(request.url());
  });
  return urls;
}

/** The throw's code has loaded and started: its score is on the page, empty until the first throw. */
async function throwStarted(page: Page, loaded: readonly string[]): Promise<void> {
  await expect.poll(() => loaded.length).toBe(1);
  await expect(score(page)).toHaveCount(1);
}

/** Focuses the ball's button from the keyboard, as the last stop on the desk, and waits for its code. */
async function focusBall(page: Page, loaded: readonly string[]): Promise<void> {
  await pill(page).focus();
  await page.keyboard.press('Tab');
  await expect(ball(page)).toBeFocused();
  await throwStarted(page, loaded);
}

/** Counts the shader programs the page links, as an init script. */
function countPrograms(): void {
  const counted = window as Window & { programs?: number };
  counted.programs = 0;
  const create = WebGL2RenderingContext.prototype.createProgram;
  WebGL2RenderingContext.prototype.createProgram = function (this: WebGL2RenderingContext) {
    counted.programs = (counted.programs ?? 0) + 1;
    return create.call(this);
  };
}

/**
 * As an init script added before logDesk: once the score first says "In the bin", while the ball
 * is still settling, keeps the next frame the page asks for back by `heldMs`, as a busy runner's
 * browser can. logDesk sees the frame as asked for while it is held.
 */
function holdAFrameOnceIn(heldMs: number): void {
  const request = window.requestAnimationFrame.bind(window);
  let hold = false;
  new MutationObserver((_, observer) => {
    if (document.querySelector('[data-desk] [role="status"] .visually-hidden')?.textContent !== 'In the bin') return;
    observer.disconnect();
    hold = true;
  }).observe(document, { subtree: true, childList: true, characterData: true });
  window.requestAnimationFrame = (callback) => {
    if (!hold) return request(callback);
    hold = false;
    setTimeout(() => request(callback), heldMs);
    return 0;
  };
}

const programs = (page: Page) => page.evaluate(() => (window as Window & { programs?: number }).programs ?? 0);
const now = (page: Page) => page.evaluate(() => performance.now());

/**
 * Waits for the scene to draw a frame after `since`, then to be still: on a
 * busy machine the frame an action asks for can come later than still()'s
 * wait, which counts from the last frame drawn.
 */
async function drawnAfter(page: Page, since: number): Promise<void> {
  await expect.poll(async () => (await logOf(page)).frames.some(({ drawn }) => drawn >= since)).toBe(true);
  await still(page);
}

/**
 * The middle of the ball's button, screenshots of the scene around it, and
 * the point a share of the way from it toward the bin, as drawn on this stage.
 */
async function aroundBall(page: Page) {
  const button = await boxOf(ballButton(page));
  const clip = {
    x: button.x - AROUND_PX,
    y: button.y - AROUND_PX,
    width: button.width + 2 * AROUND_PX,
    height: button.height + 2 * AROUND_PX,
  };
  const box = await boxOf(stage(page));
  const size = { width: box.width, height: box.height };
  const bin = project(deskObject('bin').at, deskCamera(size), size);
  const from = { x: button.x + button.width / 2, y: button.y + button.height / 2 };
  const to = { x: box.x + bin.x, y: box.y + bin.y };
  return {
    from,
    shot: async () => PNG.sync.read(await page.screenshot({ clip, style: SCENE_ONLY })),
    toward: (share: number) => ({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share }),
  };
}

/** Keeps the id of the next pointer pressed on the ball's button, for takePointer. */
async function rememberPointer(page: Page): Promise<void> {
  await ballButton(page).evaluate((button: HTMLButtonElement) => {
    const kept = window as Window & { pressed?: number };
    button.addEventListener('pointerdown', ({ pointerId }) => (kept.pressed = pointerId), { once: true });
  });
}

/** Ends the ball's button's hold on that pointer, with no pointerup or pointercancel to follow. */
async function takePointer(page: Page): Promise<void> {
  await ballButton(page).evaluate((button) => {
    const { pressed } = window as Window & { pressed?: number };
    if (pressed === undefined || !button.hasPointerCapture(pressed)) throw new Error('The ball holds no pointer');
    button.releasePointerCapture(pressed);
  });
}

function meanChange(a: PNG, b: PNG): number {
  let sum = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let channel = 0; channel < 3; channel += 1) sum += Math.abs((a.data[i + channel] ?? 0) - (b.data[i + channel] ?? 0));
  }
  return sum / (a.width * a.height * 3);
}

test.describe('on the live desk', () => {
  test.skip(({ isMobile }) => isMobile, DESKTOP_ONLY);

  test("a first visit loads none of the throw's code, and pointing at the ball loads it once", async ({ page }) => {
    const loaded = throwRequests(page);
    await openDesk(page);
    await page.waitForLoadState('networkidle');
    expect(loaded).toEqual([]);
    await ball(page).hover();
    await expect.poll(() => loaded.length).toBe(1);
    await page.mouse.move(0, 0);
    await ball(page).hover();
    await ball(page).focus();
    await page.waitForLoadState('networkidle');
    expect(loaded).toHaveLength(1);
  });

  test("its one button comes last in the desk's Tab order, and is no stop of the desk or the tour", async ({ page }) => {
    await openDesk(page);
    await pill(page).focus();
    await page.keyboard.press('Tab');
    await expect(ball(page)).toBeFocused();
    await page.keyboard.press('Tab');
    expect(await stage(page).evaluate((element) => element.contains(document.activeElement))).toBe(false);
    await expect(ballButton(page)).toHaveCount(1);
    await expect(page.getByRole('navigation', { name: 'Desk' }).getByRole('button', { name: /paper ball/i })).toHaveCount(0);
  });

  test('its button is hidden while a panel or the tour is open, while the scene is not on show, and off the desk', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await openDesk(page);
    const shown = () => expect(ballButton(page)).not.toHaveAttribute('hidden');
    const hidden = () => expect(ballButton(page)).toHaveAttribute('hidden', '');
    await shown();
    await objectButton(page, 'Projects').click();
    await expect(page.locator('dialog[data-desk-dialog]')).toBeVisible();
    await hidden();
    await page.keyboard.press('Escape');
    await shown();
    await pill(page).click();
    await expect(page.locator('dialog[data-desk-tour]')).toBeVisible();
    await hidden();
    await page.keyboard.press('Escape');
    await shown();
    for (const state of ['poster', 'loading', 'failed']) {
      await stage(page).evaluate((element, value) => element.setAttribute('data-desk-state', value), state);
      await hidden();
    }
    await stage(page).evaluate((element) => element.setAttribute('data-desk-state', 'ready'));
    await shown();
    await page.setViewportSize(PHONE);
    await expect(page.locator('html')).toHaveAttribute('data-desk-mode', 'shelf');
    await hidden();
    await page.setViewportSize(DESKTOP);
    await expect(page.locator('html')).toHaveAttribute('data-desk-mode', 'desk');
    await shown();
  });

  test('pointing at the ball shows its label, and Escape closes it', async ({ page }) => {
    await openDesk(page);
    await ball(page).hover();
    await expect(label(page)).toHaveAttribute('data-open', '');
    await expect(label(page)).toHaveText('Throw a paper ball');
    await page.keyboard.press('Escape');
    await expect(label(page)).not.toHaveAttribute('data-open');
  });

  test('Enter throws an arc into the bin: "In the bin", then "2 in a row", and then the scene draws nothing', async ({
    page,
  }) => {
    const loaded = throwRequests(page);
    await page.addInitScript(logDesk);
    await openDesk(page);
    await expect(score(page)).toHaveCount(0);
    await focusBall(page, loaded);
    // Nothing is said, or shown, before the first throw.
    await expect(scoreSaid(page)).toHaveText('');
    await expect(score(page)).not.toHaveAttribute('data-shown');
    await page.keyboard.press('Enter');
    await expect(scoreSaid(page)).toHaveText('In the bin');
    await expect(scoreShown(page)).toHaveText('In the bin');
    await expect(score(page)).toHaveAttribute('data-shown', '');
    await still(page);
    await page.keyboard.press('Enter');
    await expect(scoreSaid(page)).toHaveText('2 in a row');
    await expect(scoreShown(page)).toHaveText('2 in a row');
    await expect(scoreShown(page).locator('b')).toHaveText('2');
    await still(page);
    const drawn = (await logOf(page)).frames.length;
    await page.waitForTimeout(COUNT_MS);
    expect((await logOf(page)).frames.length).toBe(drawn);
  });

  test('a second Enter throws once the scene is still, even after a frame was held back while the ball settled', async ({
    page,
  }) => {
    const loaded = throwRequests(page);
    await page.addInitScript(holdAFrameOnceIn, HELD_MS);
    await page.addInitScript(logDesk);
    await openDesk(page);
    await focusBall(page, loaded);
    await page.keyboard.press('Enter');
    await expect(scoreSaid(page)).toHaveText('In the bin');
    // The held frame keeps the scene from drawing for longer than still()'s quiet spell: still() waits for it all the same.
    await still(page, { timeout: STILL_AFTER_HELD_MS });
    await page.keyboard.press('Enter');
    await expect(scoreSaid(page)).toHaveText('2 in a row');
  });

  test('a dragged ball leaves home, flies, and a new ball is back home once it is over', async ({ page }) => {
    const loaded = throwRequests(page);
    await page.addInitScript(logDesk);
    await page.setViewportSize(DESKTOP);
    await openDesk(page);
    const { from, shot, toward } = await aroundBall(page);
    const before = await shot();

    await page.mouse.move(from.x, from.y);
    await throwStarted(page, loaded);
    await page.mouse.down();
    const carried = toward(0.3);
    const pickedUp = await now(page);
    await page.mouse.move(carried.x, carried.y, { steps: 6 });
    await drawnAfter(page, pickedUp);
    expect(meanChange(before, await shot()), 'the held ball has left home').toBeGreaterThan(CHANGED);

    const since = await now(page);
    const flung = toward(0.5);
    await page.mouse.move(flung.x, flung.y, { steps: 3 });
    await page.mouse.up();
    await expect(scoreSaid(page)).toHaveText(/^(In the bin|Missed)$/);
    await still(page);
    expect((await logOf(page)).frames.filter(({ drawn }) => drawn >= since).length, 'frames of its flight').toBeGreaterThan(3);
    expect(meanChange(before, await shot()), 'a new ball rests at home').toBeLessThan(SETTLED);
  });

  test('a held ball whose pointer is lost is put back home, counts for nothing, and can be thrown again', async ({
    page,
  }) => {
    const loaded = throwRequests(page);
    await page.addInitScript(logDesk);
    await page.setViewportSize(DESKTOP);
    await openDesk(page);
    const { from, shot, toward } = await aroundBall(page);
    const before = await shot();
    await page.mouse.move(from.x, from.y);
    await throwStarted(page, loaded);
    await rememberPointer(page);
    await page.mouse.down();
    const carried = toward(0.3);
    const pickedUp = await now(page);
    await page.mouse.move(carried.x, carried.y, { steps: 6 });
    await drawnAfter(page, pickedUp);
    expect(meanChange(before, await shot()), 'the held ball has left home').toBeGreaterThan(CHANGED);

    const since = await now(page);
    await takePointer(page);
    // The button hears it has lost the pointer just before the pointer's next event.
    const further = toward(0.35);
    await page.mouse.move(further.x, further.y);
    await drawnAfter(page, since);
    expect(meanChange(before, await shot()), 'a new ball rests at home').toBeLessThan(SETTLED);
    await page.mouse.up();
    await expect(scoreSaid(page)).toHaveText('');
    await ball(page).focus();
    await page.keyboard.press('Enter');
    await expect(scoreSaid(page)).toHaveText('In the bin');
  });

  test("if the throw's code fails to load, its button goes and the ball settles back onto the desk", async ({ page }) => {
    await page.route(THROW_CODE, (route) => route.abort());
    await page.addInitScript(logDesk);
    await page.setViewportSize(DESKTOP);
    await openDesk(page);
    const { from, shot } = await aroundBall(page);
    const before = await shot();
    await page.mouse.move(from.x, from.y);
    await expect(ballButton(page)).toHaveCount(0);
    await still(page);
    expect(meanChange(before, await shot()), 'the ball rests on the desk').toBeLessThan(SETTLED);
  });

  test('with reduced motion a throw lands in the bin in one frame', async ({ page }) => {
    const loaded = throwRequests(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(logDesk);
    await openDesk(page);
    await focusBall(page, loaded);
    await still(page);
    const since = await now(page);
    await page.keyboard.press('Enter');
    await expect(scoreSaid(page)).toHaveText('In the bin');
    await drawnAfter(page, since);
    expect((await logOf(page)).frames.filter(({ drawn }) => drawn >= since)).toHaveLength(1);
  });

  test('a throw links no new shader program', async ({ page }) => {
    const loaded = throwRequests(page);
    await page.addInitScript(countPrograms);
    await page.addInitScript(logDesk);
    await openDesk(page);
    await focusBall(page, loaded);
    await still(page);
    const linked = await programs(page);
    expect(linked, 'the scene linked its programs').toBeGreaterThan(0);
    await page.keyboard.press('Enter');
    await expect(scoreSaid(page)).toHaveText('In the bin');
    await still(page);
    expect(await programs(page)).toBe(linked);
  });
});

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'The desk on desktops is tested above');

  test("there is no ball to throw, and none of the throw's code loads", async ({ page }) => {
    const loaded = throwRequests(page);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('[data-paper-ball]')).toHaveCount(0);
    expect(loaded).toEqual([]);
  });
});
