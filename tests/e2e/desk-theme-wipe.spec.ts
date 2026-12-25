/**
 * The lamp's ink wipe (DESIGN.md §5, "Theme"): pressing the desk lamp or the
 * top bar's switch spreads the new theme as a circle from the control, about
 * half a second, ease-out, as a view transition. The 3D lighting is drawn once
 * inside the transition, so the wipe never shows new colours over old lighting.
 * Without view transitions, or with reduced motion, the theme swaps at once.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { WIPE_MS, wipeRadius } from '../../src/lib/theme-wipe';
import { boxOf, logDesk, logOf, openDesk, still } from './desk-log';

const ON_PHONES_THE_POSTER_STAYS = 'Phones get the poster until the mobile shelf (Phase 7)';
const POSITION_SLACK_PX = 1.5;
/** `--ease-out` in src/styles/tokens.css. */
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
/** How long to watch for a second wipe or a stray frame once the first has finished. */
const SETTLE_MS = 400;
/** How long to watch for a hover played again once the wipe has finished: it came about 700 ms after the press. */
const REPLAY_WATCH_MS = 1000;

interface Wipe {
  /** How many scene frames had been drawn when the transition was asked for, when its update finished and when its wipe was ready. */
  framesBefore: number;
  framesAfterUpdate: number;
  framesAtReady: number;
  themeAtUpdate: string | null;
  finished: boolean;
  /** The circle at the start and the end of the wipe, as the browser computes it. */
  from: string | null;
  to: string | null;
  duration: number | null;
  easing: string | null;
  pseudoElement: string | null;
}

type WipeWindow = Window & { wipes?: Wipe[]; deskLog?: { frames: unknown[] } };

/** Records every view transition the page starts, and what its wipe does, as an init script. */
function spyOnWipes(): void {
  const wipes: Wipe[] = [];
  (window as WipeWindow).wipes = wipes;
  const original = document.startViewTransition?.bind(document);
  if (!original) return;
  const frames = () => (window as WipeWindow).deskLog?.frames.length ?? 0;
  document.startViewTransition = ((callback: () => Promise<void> | void) => {
    const wipe: Wipe = {
      framesBefore: frames(),
      framesAfterUpdate: -1,
      framesAtReady: -1,
      themeAtUpdate: null,
      finished: false,
      from: null,
      to: null,
      duration: null,
      easing: null,
      pseudoElement: null,
    };
    wipes.push(wipe);
    const transition = original(async () => {
      await callback();
      wipe.framesAfterUpdate = frames();
      wipe.themeAtUpdate = document.documentElement.dataset['theme'] ?? null;
    });
    transition.ready.then(
      () => {
        wipe.framesAtReady = frames();
        const animation = document
          .getAnimations()
          .find((candidate) => (candidate.effect as KeyframeEffect | null)?.pseudoElement === '::view-transition-new(root)');
        const effect = animation?.effect as KeyframeEffect | undefined;
        if (!animation || !effect) return;
        wipe.pseudoElement = effect.pseudoElement;
        wipe.duration = Number(effect.getComputedTiming().duration);
        // A CSS animation's easing is on its keyframes: the effect's own is always linear.
        wipe.easing = effect.getKeyframes()[0]?.easing?.toString() ?? null;
        const clip = () => getComputedStyle(document.documentElement, '::view-transition-new(root)').clipPath;
        animation.pause();
        animation.currentTime = 0;
        wipe.from = clip();
        animation.currentTime = wipe.duration - 0.001;
        wipe.to = clip();
        animation.currentTime = 0;
        animation.play();
      },
      () => undefined,
    );
    transition.finished.then(
      () => {
        wipe.finished = true;
      },
      () => {
        wipe.finished = true;
      },
    );
    return transition;
  }) as typeof document.startViewTransition;
}

type HoverWindow = Window & {
  hoverLog?: { at: number; hover: string }[];
  tipLog?: { at: number; open: boolean }[];
};

/** Logs each hover the desk tells the scene of, and each time its label opens or closes, as an init script. */
function logHovers(): void {
  const hovers: { at: number; hover: string }[] = [];
  const tips: { at: number; open: boolean }[] = [];
  (window as HoverWindow).hoverLog = hovers;
  (window as HoverWindow).tipLog = tips;
  addEventListener(
    'desk:hover',
    (event) => {
      const detail = (event as CustomEvent<{ stop: number; by: string } | null>).detail;
      hovers.push({ at: performance.now(), hover: detail ? `${detail.stop} ${detail.by}` : 'none' });
    },
    { capture: true },
  );
  addEventListener('DOMContentLoaded', () => {
    const tip = document.querySelector('[data-desk-tip]');
    if (!tip) return;
    new MutationObserver(() => tips.push({ at: performance.now(), open: tip.hasAttribute('data-open') })).observe(tip, {
      attributes: true,
      attributeFilter: ['data-open'],
    });
  });
}

/** Hides view transitions from the page, as a browser without them does, as an init script. */
function withoutViewTransitions(): void {
  Object.defineProperty(document, 'startViewTransition', { configurable: true, value: undefined });
}

const wipesOf = (page: Page): Promise<Wipe[]> => page.evaluate(() => (window as WipeWindow).wipes ?? []);
const lamp = (page: Page) => page.getByRole('navigation', { name: 'Desk' }).getByRole('button', { name: 'Lamp', exact: true });

/**
 * Rests the pointer on a control and waits for the scene to settle: pointing at an object lifts it, a frame
 * of its own, which a click that moves the pointer onto the lamp and presses it in one go may or may not
 * share with the swap, as frames happen to fall.
 */
async function pointAt(control: Locator): Promise<void> {
  await control.hover();
  await still(control.page());
}

/** Presses and lets go where the pointer already is, so only the press reaches the page. */
async function pressInPlace(page: Page): Promise<void> {
  await page.mouse.down();
  await page.mouse.up();
}
const topBarSwitch = (page: Page) => page.getByRole('banner').locator('[data-theme-toggle]');
const themeOf = (page: Page) => page.locator('html');

/** The point and the radius a circle(…) clip-path names, in pixels. */
function circleOf(value: string | null): { x: number; y: number; r: number } {
  const found = /circle\(([\d.]+)px at ([\d.]+)px ([\d.]+)px\)/.exec(value ?? '');
  if (!found) throw new Error(`Not a circle: ${value}`);
  return { r: Number(found[1]), x: Number(found[2]), y: Number(found[3]) };
}

async function viewportOf(page: Page): Promise<{ width: number; height: number }> {
  const size = page.viewportSize();
  if (!size) throw new Error('No viewport');
  return size;
}

/** Waits for the one wipe a press starts to finish. */
async function wipeFinished(page: Page, count = 1): Promise<Wipe> {
  await expect.poll(async () => (await wipesOf(page)).filter(({ finished }) => finished).length).toBe(count);
  const wipe = (await wipesOf(page)).at(-1);
  if (!wipe) throw new Error('No wipe was started');
  return wipe;
}

test.describe('on the desk', () => {
  test.skip(({ isMobile }) => isMobile, ON_PHONES_THE_POSTER_STAYS);

  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.addInitScript(logDesk);
  });

  test('spreads the new theme from the lamp as a circle, half a second, ease-out', async ({ page }) => {
    await page.addInitScript(spyOnWipes);
    await openDesk(page);
    await expect(themeOf(page)).toHaveAttribute('data-theme', 'light');
    const box = await boxOf(lamp(page));
    await lamp(page).click();
    const wipe = await wipeFinished(page);
    await expect(themeOf(page)).toHaveAttribute('data-theme', 'dark');
    await expect(lamp(page)).toHaveAttribute('aria-pressed', 'true');
    expect(wipe.pseudoElement).toBe('::view-transition-new(root)');
    expect(wipe.duration).toBe(WIPE_MS);
    expect(wipe.easing?.replace(/\s+/g, ' ')).toBe(EASE_OUT);
    const start = circleOf(wipe.from);
    const end = circleOf(wipe.to);
    expect(start.r).toBe(0);
    expect(Math.abs(start.x - (box.x + box.width / 2))).toBeLessThanOrEqual(POSITION_SLACK_PX);
    expect(Math.abs(start.y - (box.y + box.height / 2))).toBeLessThanOrEqual(POSITION_SLACK_PX);
    expect(end.x).toBeCloseTo(start.x, 3);
    expect(end.y).toBeCloseTo(start.y, 3);
    const radius = wipeRadius({ x: start.x, y: start.y }, await viewportOf(page));
    expect(Math.abs(end.r - radius)).toBeLessThanOrEqual(POSITION_SLACK_PX);
  });

  test("spreads from the top bar's switch when that is pressed", async ({ page }) => {
    await page.addInitScript(spyOnWipes);
    await openDesk(page);
    const box = await boxOf(topBarSwitch(page));
    await topBarSwitch(page).click();
    const wipe = await wipeFinished(page);
    const start = circleOf(wipe.from);
    expect(Math.abs(start.x - (box.x + box.width / 2))).toBeLessThanOrEqual(POSITION_SLACK_PX);
    expect(Math.abs(start.y - (box.y + box.height / 2))).toBeLessThanOrEqual(POSITION_SLACK_PX);
    await expect(themeOf(page)).toHaveAttribute('data-theme', 'dark');
  });

  test('draws the new lighting once, inside the transition, so the wipe never shows two themes', async ({ page }) => {
    await page.addInitScript(spyOnWipes);
    await openDesk(page);
    // Pressed from the keyboard with the pointer off the desk: no hover for the scene to draw around the press.
    // Focusing the lamp labels it, which is a frame of its own: let that be drawn before the press, not after.
    await page.mouse.move(1, 1);
    const framesDrawn = async () => (await logOf(page)).frames.length;
    const beforeFocus = await framesDrawn();
    await lamp(page).focus();
    await expect.poll(framesDrawn).toBeGreaterThan(beforeFocus);
    await still(page);
    await page.keyboard.press('Enter');
    const wipe = await wipeFinished(page);
    // One frame, drawn while the transition waits for its update, in the new theme, and not inside an animation frame.
    expect(wipe.framesAfterUpdate - wipe.framesBefore).toBe(1);
    expect(wipe.themeAtUpdate).toBe('dark');
    expect(wipe.framesAtReady).toBe(wipe.framesAfterUpdate);
    const log = await logOf(page);
    const drawn = log.frames.at(-1);
    expect(drawn?.theme).toBe('dark');
    expect(drawn?.began).toBe(0);
    await still(page);
    expect((await logOf(page)).frames.length - wipe.framesBefore).toBe(1);
  });

  test('draws nothing more once the wipe has finished', async ({ page }) => {
    await page.addInitScript(spyOnWipes);
    await openDesk(page);
    await lamp(page).click();
    await wipeFinished(page);
    await still(page);
    const frames = (await logOf(page)).frames.length;
    await page.waitForTimeout(SETTLE_MS);
    expect((await logOf(page)).frames.length).toBe(frames);
    await expect(themeOf(page)).not.toHaveClass(/theme-wipe/);
  });

  test('keeps the lamp hovered and labelled through the wipe, and plays no hover again after it', async ({ page }) => {
    await page.addInitScript(spyOnWipes);
    await page.addInitScript(logHovers);
    await openDesk(page);
    await lamp(page).hover();
    await expect(page.locator('[data-desk-tip]')).toHaveAttribute('data-open', '');
    const pointedAtLamp = `${await lamp(page).getAttribute('data-stop')} pointer`;
    await lamp(page).click();
    await wipeFinished(page);
    await page.waitForTimeout(REPLAY_WATCH_MS);
    const clickedAt = (await logOf(page)).clicks.at(-1) ?? 0;
    const { hovers, tips } = await page.evaluate(() => ({
      hovers: (window as HoverWindow).hoverLog ?? [],
      tips: (window as HoverWindow).tipLog ?? [],
    }));
    const hoversSince = hovers.filter(({ at }) => at >= clickedAt).map(({ hover }) => hover);
    expect(new Set(hoversSince), 'what the desk said was hovered after the press').toEqual(
      new Set(hoversSince.length > 0 ? [pointedAtLamp] : []),
    );
    expect(tips.filter(({ at, open }) => at >= clickedAt && !open), "the lamp's label closed").toEqual([]);
  });

  test('hovers what the pointer moved onto during the wipe, once it is over', async ({ page }) => {
    await page.addInitScript(spyOnWipes);
    await page.addInitScript(logHovers);
    await openDesk(page);
    await lamp(page).click();
    const projects = page.getByRole('navigation', { name: 'Desk' }).getByRole('button', { name: 'Projects', exact: true });
    await projects.hover();
    await wipeFinished(page);
    const pointedAtProjects = `${await projects.getAttribute('data-stop')} pointer`;
    await expect
      .poll(() => page.evaluate(() => (window as HoverWindow).hoverLog?.at(-1)?.hover))
      .toBe(pointedAtProjects);
    await expect(page.locator('[data-desk-tip]')).toHaveText('Projects');
  });

  test('keeps the choice for the next visit', async ({ page }) => {
    await page.addInitScript(spyOnWipes);
    await openDesk(page);
    await lamp(page).click();
    await wipeFinished(page);
    expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('dark');
  });

  test('ends on the first theme after two quick presses, with nothing left half done', async ({ page }) => {
    await page.addInitScript(spyOnWipes);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openDesk(page);
    await lamp(page).click();
    await expect.poll(async () => (await wipesOf(page)).length).toBe(1);
    await lamp(page).click();
    await expect.poll(async () => (await wipesOf(page)).filter(({ finished }) => finished).length).toBe(2);
    await expect(themeOf(page)).toHaveAttribute('data-theme', 'light');
    await expect(lamp(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(themeOf(page)).not.toHaveClass(/theme-wipe/);
    expect(errors).toEqual([]);
    await still(page);
  });

  test('swaps at once where the browser has no view transitions, drawing one frame', async ({ page }) => {
    await page.addInitScript(withoutViewTransitions);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openDesk(page);
    await pointAt(lamp(page));
    const before = (await logOf(page)).frames.length;
    await pressInPlace(page);
    await expect(themeOf(page)).toHaveAttribute('data-theme', 'dark');
    await expect(lamp(page)).toHaveAttribute('aria-pressed', 'true');
    await still(page);
    const log = await logOf(page);
    expect(log.frames.length - before).toBe(1);
    expect(log.frames.at(-1)?.theme).toBe('dark');
    await expect(themeOf(page)).not.toHaveClass(/theme-wipe/);
    expect(errors).toEqual([]);
  });

  test('swaps at once with reduced motion, starting no transition', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.addInitScript(spyOnWipes);
    await openDesk(page);
    await pointAt(lamp(page));
    const before = (await logOf(page)).frames.length;
    await pressInPlace(page);
    await expect(themeOf(page)).toHaveAttribute('data-theme', 'dark');
    await still(page);
    expect(await wipesOf(page)).toEqual([]);
    expect((await logOf(page)).frames.length - before).toBe(1);
  });
});

test.describe('on the Quick view', () => {
  test("spreads from the top bar's switch, with no scene to draw", async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.addInitScript(logDesk);
    await page.addInitScript(spyOnWipes);
    await page.goto('/quick/');
    await expect(page.locator('[data-desk]')).toHaveCount(0);
    const box = await boxOf(topBarSwitch(page));
    await topBarSwitch(page).click();
    const wipe = await wipeFinished(page);
    await expect(themeOf(page)).toHaveAttribute('data-theme', 'dark');
    const start = circleOf(wipe.from);
    expect(Math.abs(start.x - (box.x + box.width / 2))).toBeLessThanOrEqual(POSITION_SLACK_PX);
    expect(Math.abs(start.y - (box.y + box.height / 2))).toBeLessThanOrEqual(POSITION_SLACK_PX);
    expect(wipe.framesAfterUpdate - wipe.framesBefore).toBe(0);
  });

  test('swaps at once with reduced motion', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.addInitScript(spyOnWipes);
    await page.goto('/quick/');
    await topBarSwitch(page).click();
    await expect(themeOf(page)).toHaveAttribute('data-theme', 'dark');
    expect(await wipesOf(page)).toEqual([]);
  });
});
