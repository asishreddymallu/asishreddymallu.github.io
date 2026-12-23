/**
 * The night's focus light (DESIGN.md §5, src/lib/desk/focus-light.ts): at
 * night, once the camera has landed at an object for its panel or a tour step,
 * a soft light comes up on it over FOCUS_IN_MS, and goes again as the camera
 * leaves. The scene draws frames for the fade and no more; by day it draws
 * none (desk-panels.spec.ts: the landing is the last frame), and with reduced
 * motion the light cuts with the camera.
 */
import { expect, test, type Page } from '@playwright/test';
import { FLIGHT_BACK_MS, FLIGHT_OUT_MS } from '../../src/lib/desk/flight';
import { FOCUS_IN_MS } from '../../src/lib/desk/focus-light';
import { boxOf, logDesk, logOf, openDesk, still, type DeskLog } from './desk-log';

const ON_DESKTOPS = 'Phones get the shelf, with no scene';

const dialog = (page: Page) => page.getByRole('dialog');
const objectButton = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Desk' }).getByRole('button', { name, exact: true });
const closeButton = (page: Page) => dialog(page).getByRole('button', { name: 'Close' });
const tour = (page: Page) => page.locator('dialog[data-desk-tour]');

/**
 * Nothing on the desk lifts, so only the camera and the light move the scene: focus last moved
 * by the mouse (pressed on the top bar's switch, let go off it, so nothing switches), and the
 * pointer off the stage (as in desk-panels.spec.ts).
 */
async function pointerOffTheDesk(page: Page): Promise<void> {
  const toggle = await boxOf(page.getByRole('banner').getByRole('button'));
  await page.mouse.move(toggle.x + toggle.width / 2, toggle.y + toggle.height / 2);
  await page.mouse.down();
  await page.mouse.move(1, 1);
  await page.mouse.up();
  await still(page);
}

const ms = (value: number) => `${Math.round(value)} ms`;

interface Run {
  /** How long after the press the scene drew its last frame. */
  readonly last: number;
  /** How far into the run, from its first frame, the frame before the last began. */
  readonly before: number;
  /** The longest wait between two of its frames: what lands, lands on its first frame once its time is up. */
  readonly gap: number;
  readonly began: readonly number[];
}

/** The frames a press at `since` set off, as the scene drew them. */
function runAfter({ frames }: DeskLog, since: number): Run {
  const after = frames.filter(({ drawn }) => drawn >= since);
  const [first] = after;
  const last = after.at(-1);
  const before = after.at(-2);
  const began = after.map((frame) => frame.began - since);
  const gap = Math.max(0, ...began.slice(1).map((at, index) => at - (began[index] ?? at)));
  return {
    last: (last?.drawn ?? since) - since,
    before: first && before ? before.began - first.began : 0,
    gap,
    began,
  };
}

/** Notes a run on the test, so a failure shows its frames. */
function note(run: Run): void {
  test.info().annotations.push({
    type: 'frames',
    description: `last ${ms(run.last)} after the press; the one before began ${ms(run.before)} in; longest gap ${ms(run.gap)}; began ${run.began.map(Math.round).join(' ')}`,
  });
}

test.describe('at night on the desk', () => {
  test.skip(({ isMobile }) => isMobile, ON_DESKTOPS);

  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.addInitScript(logDesk);
  });

  test('lights the object once the camera has landed, drawing frames for the fade and then none', async ({ page }) => {
    await openDesk(page);
    await pointerOffTheDesk(page);
    await objectButton(page, 'Skills').dispatchEvent('click');
    await expect(dialog(page)).toBeVisible();
    await page.waitForTimeout(FLIGHT_OUT_MS + FOCUS_IN_MS);
    await still(page);
    const log = await logOf(page);
    const lit = runAfter(log, log.clicks.at(-1) ?? Number.NaN);
    note(lit);
    // The fade starts on the frame the camera lands on, up to a frame after its time is up, and ends
    // on its own first frame once its time is up: never sooner, and never more than a frame later.
    expect(lit.last).toBeGreaterThanOrEqual(FLIGHT_OUT_MS + FOCUS_IN_MS);
    expect(lit.before).toBeLessThan(FLIGHT_OUT_MS + FOCUS_IN_MS + lit.gap);
  });

  test('puts the light out while the camera flies home, adding no frame after it lands', async ({ page }) => {
    await openDesk(page);
    await pointerOffTheDesk(page);
    await objectButton(page, 'Skills').dispatchEvent('click');
    await expect(dialog(page)).toBeVisible();
    await page.waitForTimeout(FLIGHT_OUT_MS + FOCUS_IN_MS);
    await still(page);
    await closeButton(page).dispatchEvent('click');
    await expect(dialog(page)).toBeHidden();
    await page.waitForTimeout(FLIGHT_BACK_MS);
    await still(page);
    const log = await logOf(page);
    const back = runAfter(log, log.clicks.at(-1) ?? Number.NaN);
    note(back);
    // The light is out well before the camera lands, and the landing is the last frame.
    expect(back.last).toBeGreaterThanOrEqual(FLIGHT_BACK_MS);
    expect(back.before).toBeLessThan(FLIGHT_BACK_MS);
  });

  test("lights each tour step's object once the camera lands there", async ({ page }) => {
    await openDesk(page);
    await pointerOffTheDesk(page);
    // Pressed where the pointer is not: the card moves off from under a pointer that clicked it, onto the objects.
    await page.getByRole('button', { name: 'Take the tour', exact: true }).dispatchEvent('click');
    await expect(tour(page)).toBeVisible();
    await page.waitForTimeout(FLIGHT_OUT_MS + FOCUS_IN_MS);
    await still(page);
    await tour(page).getByRole('button', { name: 'Next', exact: true }).dispatchEvent('click');
    await page.waitForTimeout(FLIGHT_OUT_MS + FOCUS_IN_MS);
    await still(page);
    const log = await logOf(page);
    const next = runAfter(log, log.clicks.at(-1) ?? Number.NaN);
    note(next);
    expect(next.last).toBeGreaterThanOrEqual(FLIGHT_OUT_MS + FOCUS_IN_MS);
    expect(next.before).toBeLessThan(FLIGHT_OUT_MS + FOCUS_IN_MS + next.gap);
  });

  test('cuts the light with the camera where motion is reduced: one frame to open and one to close', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await openDesk(page);
    await objectButton(page, 'Skills').focus();
    await still(page);
    const before = (await logOf(page)).frames.length;
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeVisible();
    await still(page);
    expect((await logOf(page)).frames.length - before).toBe(1);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await still(page);
    expect((await logOf(page)).frames.length - before).toBe(2);
  });
});
