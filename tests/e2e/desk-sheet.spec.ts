/**
 * The phone's panel (DESIGN.md §6): a frame's Open, or a tap anywhere on its
 * frame, opens the same panel the desk does, as a sheet over the whole screen.
 * It grows from the still that was tapped and shrinks back into it 20% faster;
 * Close, Esc and Back put it away, and so does dragging its grab bar down: the
 * sheet follows the finger, rubber-bands if pulled up, and when let go either
 * springs back or goes, carried by the finger's speed. The page under it stays
 * where it was.
 */
import { expect, test, type Page } from '@playwright/test';
import { PANEL_SECTIONS, PANEL_GROW_MS, PANEL_SHRINK_MS, stopOf, type PanelId } from '../../src/lib/desk/panels';
import { SHELF_PANELS } from '../../src/lib/desk/shelf';
import { DISMISS_SHARE } from '../../src/lib/desk/sheet';
import { axeViolations, boxOf } from './desk-log';

const PHONES_ONLY = 'The sheet is the phone’s panel; tablets and desktops dock it beside its object (desk-panels.spec.ts)';
const FINGERS_IN_CHROMIUM = 'A finger is touch events sent through the DevTools protocol, which only Chromium has';
const SIZES = [
  { width: 390, height: 844 },
  { width: 375, height: 667 },
  { width: 844, height: 390 },
] as const;
const LAYOUT_SLACK_PX = 1;
/** How long the page must hold still to count as resting. */
const SETTLED_MS = 150;
/** How long a finger rests before it lifts, so it lets go still: longer than the speed is measured over. */
const HOLD_MS = 150;
/** How often a moving pointer reports, in milliseconds. */
const MOVE_INTERVAL_MS = 16;
/** A short drag: well short of what puts the sheet away. */
const SHORT_DRAG_PX = 100;
/** A flick: a short drag, thrown. */
const FLICK_PX = 100;

interface Recorded {
  readonly keyframes: Keyframe[];
  readonly duration: number;
}
type RecordingWindow = Window & { panelAnimations?: Recorded[] };

/** Records every animation the panel's dialog starts, as an init script. */
function recordAnimations(): void {
  const log: Recorded[] = [];
  (window as RecordingWindow).panelAnimations = log;
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (this: Element, keyframes, options) {
    if (this.matches('dialog[data-desk-dialog]')) {
      const duration = typeof options === 'number' ? options : Number(options?.duration ?? 0);
      log.push({ keyframes: keyframes as Keyframe[], duration });
    }
    return animate.call(this, keyframes, options);
  };
}

const animations = (page: Page) => page.evaluate(() => (window as RecordingWindow).panelAnimations ?? []);

const sheet = (page: Page) => page.getByRole('dialog');
const closeButton = (page: Page) => sheet(page).getByRole('button', { name: 'Close' });
const grab = (page: Page) => sheet(page).locator('[data-desk-grab]');
const frameOf = (page: Page, panel: PanelId) => page.locator(`[data-shelf-frame="${panel}"]`);
const openLink = (page: Page, panel: PanelId) => frameOf(page, panel).locator('[data-shelf-open]');
const scrolled = (page: Page) => page.evaluate(() => scrollY);

/** The four insets of an `inset(...)` clip, in pixels. */
function insets(clip: unknown): number[] {
  const match = typeof clip === 'string' ? /^inset\((\S+)px (\S+)px (\S+)px (\S+)px/.exec(clip) : null;
  if (!match) throw new Error(`Not an inset clip: ${String(clip)}`);
  return match.slice(1, 5).map(Number);
}

/** The insets that clip the screen to a frame's still, as it is drawn now. */
const stillInsets = (page: Page, panel: PanelId) =>
  frameOf(page, panel)
    .locator('[data-shelf-still]')
    .evaluate((still) => {
      const box = still.getBoundingClientRect();
      return [box.top, innerWidth - box.right, innerHeight - box.bottom, box.left];
    });

/** How far down the sheet sits from where it rests, in pixels: up is negative. */
const sheetOffset = (page: Page) =>
  sheet(page).evaluate((dialog) => {
    const [, y = '0'] = getComputedStyle(dialog).translate.split(' ');
    return parseFloat(y) || 0;
  });

/** Resolves once the sheet has no animation running. */
const settledSheet = (page: Page) =>
  expect.poll(() => sheet(page).evaluate((dialog) => dialog.getAnimations().length)).toBe(0);

/** Where the page rests: once it has held still (it may snap after a scroll) for SETTLED_MS. */
async function restingAt(page: Page): Promise<number> {
  let last = Number.NaN;
  await expect
    .poll(async () => {
      const before = await scrolled(page);
      await page.waitForTimeout(SETTLED_MS);
      last = await scrolled(page);
      return before === last;
    })
    .toBe(true);
  return last;
}

/** Taps a frame's Open, scrolled into view first, and waits for its sheet. Gives back where the page was. */
async function openFromShelf(page: Page, panel: PanelId): Promise<number> {
  await openLink(page, panel).scrollIntoViewIfNeeded();
  const at = await restingAt(page);
  await openLink(page, panel).tap();
  await expect(sheet(page)).toHaveAccessibleName(stopOf(panel).label);
  return at;
}

/** Presses on the grab bar and moves the pointer `dy` pixels down over `ms`, still pressed; then holds for `holdMs`. */
async function dragGrab(page: Page, dy: number, ms: number, holdMs = HOLD_MS): Promise<void> {
  const box = await boxOf(grab(page));
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  const steps = Math.max(1, Math.round(ms / MOVE_INTERVAL_MS));
  for (let step = 1; step <= steps; step += 1) {
    await page.mouse.move(x, y + (dy * step) / steps);
    if (ms > 0) await page.waitForTimeout(ms / steps);
  }
  if (holdMs > 0) await page.waitForTimeout(holdMs);
}

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, PHONES_ONLY);

  for (const size of SIZES) {
    test(`opens each frame's panel as a sheet over the whole screen, without moving the page, at ${size.width} by ${size.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');
      const sections = page.locator('main > section');
      const before = await sections.evaluateAll((all) => all.map(({ id }) => id));
      for (const panel of SHELF_PANELS) {
        const at = await openFromShelf(page, panel);
        const box = await boxOf(sheet(page));
        expect(box.x).toBeCloseTo(0, 0);
        expect(box.y).toBeCloseTo(0, 0);
        expect(Math.abs(box.width - size.width), 'the sheet’s width against the screen’s').toBeLessThanOrEqual(LAYOUT_SLACK_PX);
        expect(Math.abs(box.height - size.height), 'the sheet’s height against the screen’s').toBeLessThanOrEqual(LAYOUT_SLACK_PX);
        await expect(page).toHaveURL(new RegExp(`/#${panel}$`));
        for (const id of PANEL_SECTIONS[panel]) await expect(sheet(page).locator(`#${id}`)).toBeVisible();
        const sideways = await sheet(page).evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth);
        expect(sideways, `how far the ${panel} sheet scrolls sideways`).toBeLessThanOrEqual(0);
        await closeButton(page).click();
        await expect(sheet(page)).toBeHidden();
        await expect(page).toHaveURL(/\/$/);
        expect(await scrolled(page), `where the page was under the ${panel} sheet`).toBe(at);
        await expect(openLink(page, panel)).toBeFocused();
      }
      expect(await sections.evaluateAll((all) => all.map(({ id }) => id))).toEqual(before);
    });
  }

  test('opens the sheet from a tap anywhere on the frame, its still included', async ({ page }) => {
    await page.goto('/');
    const still = frameOf(page, 'skills').locator('[data-shelf-still]');
    await still.scrollIntoViewIfNeeded();
    await restingAt(page);
    // The frame's Open link is stretched over it, so a tap on the still is a tap on the link.
    const box = await boxOf(still);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(sheet(page)).toHaveAccessibleName(stopOf('skills').label);
  });

  test('grows the sheet from the still that was tapped, and shrinks it back 20% faster', async ({ page }) => {
    await page.addInitScript(recordAnimations);
    await page.goto('/');
    await openLink(page, 'experience').scrollIntoViewIfNeeded();
    await restingAt(page);
    const still = await stillInsets(page, 'experience');
    await openLink(page, 'experience').tap();
    await expect(sheet(page)).toBeVisible();
    await settledSheet(page);
    await closeButton(page).click();
    await expect(sheet(page)).toBeHidden();
    const [grow, shrink, ...rest] = await animations(page);
    expect(rest).toEqual([]);
    expect(grow?.duration).toBe(PANEL_GROW_MS);
    expect(shrink?.duration).toBe(PANEL_SHRINK_MS);
    const grownFrom = insets(grow?.keyframes[0]?.clipPath);
    const shrunkTo = insets(shrink?.keyframes.at(-1)?.clipPath);
    for (const [index, inset] of still.entries()) {
      expect(Math.abs((grownFrom[index] ?? 0) - inset), 'grown from the still').toBeLessThanOrEqual(LAYOUT_SLACK_PX);
      expect(Math.abs((shrunkTo[index] ?? 0) - inset), 'shrunk back into it').toBeLessThanOrEqual(LAYOUT_SLACK_PX);
    }
    expect(insets(grow?.keyframes.at(-1)?.clipPath)).toEqual([0, 0, 0, 0]);
    expect(grow?.keyframes[0]?.opacity).toBe(0);
  });

  test('comes and goes at once with reduced motion', async ({ page }) => {
    await page.addInitScript(recordAnimations);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await openFromShelf(page, 'about');
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toBeHidden();
    expect(await animations(page)).toEqual([]);
  });

  test('closes on Esc and on Back, and opens again on Forward', async ({ page }) => {
    await page.goto('/');
    await openFromShelf(page, 'achievements');
    await expect(closeButton(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
    await openFromShelf(page, 'achievements');
    await page.goBack();
    await expect(sheet(page)).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
    await page.goForward();
    await expect(sheet(page)).toHaveAccessibleName(stopOf('achievements').label);
  });

  test('opens the panel an address names, giving focus to its frame on close', async ({ page }) => {
    await page.goto('/#projects');
    await expect(sheet(page)).toHaveAccessibleName(stopOf('projects').label);
    await expect(page).toHaveURL(/\/#projects$/);
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
    await expect(openLink(page, 'projects')).toBeFocused();
  });

  test('brings a frame further down into view as it gives it focus, after a sheet its address opened', async ({
    page,
  }) => {
    const last = SHELF_PANELS.at(-1) ?? 'contact';
    await page.goto(`/#${last}`);
    await expect(sheet(page)).toHaveAccessibleName(stopOf(last).label);
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toBeHidden();
    await expect(openLink(page, last)).toBeFocused();
    await expect(openLink(page, last)).toBeInViewport();
  });

  test('opens About at its questions from #qa', async ({ page }) => {
    await page.goto('/#qa');
    await expect(sheet(page)).toHaveAccessibleName(stopOf('about').label);
    await expect(sheet(page).getByRole('heading', { level: 2, name: 'Q&A' })).toBeInViewport();
  });

  test('opens the Contact sheet from Get in touch, and gives focus back to the link', async ({ page }) => {
    await page.goto('/');
    const link = page.getByRole('region', { name: 'Asish Reddy Mallu' }).getByRole('link', { name: 'Get in touch' });
    await link.tap();
    await expect(sheet(page)).toHaveAccessibleName(stopOf('contact').label);
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toBeHidden();
    await expect(link).toBeFocused();
  });

  test('leaves the skip link to the page: it scrolls to the sections, and Back and Forward open nothing', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Skip to sections' }).tap();
    await expect(page.getByRole('heading', { level: 2, name: 'About' })).toBeInViewport();
    await expect(page).toHaveURL(/\/#about$/);
    await page.goBack();
    await page.goForward();
    await expect(page).toHaveURL(/\/#about$/);
    await expect(sheet(page)).toBeHidden();
  });

  test('keeps the page still under the sheet, while the sheet scrolls', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Playwright has no mouse wheel in mobile WebKit; Chromium checks the page holds still');
    await page.goto('/');
    const at = await openFromShelf(page, 'projects');
    await settledSheet(page);
    const box = await boxOf(sheet(page));
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 600);
    await expect.poll(() => sheet(page).evaluate((dialog) => dialog.scrollTop)).toBeGreaterThan(0);
    expect(await scrolled(page)).toBe(at);
  });

  test('follows the finger down its grab bar, and springs back when let go short of a quarter of the screen', async ({
    page,
  }) => {
    await page.goto('/');
    await openFromShelf(page, 'skills');
    await settledSheet(page);
    await dragGrab(page, SHORT_DRAG_PX, 300);
    expect(Math.abs((await sheetOffset(page)) - SHORT_DRAG_PX), 'the sheet against the finger').toBeLessThanOrEqual(
      LAYOUT_SLACK_PX,
    );
    await page.mouse.up();
    await expect.poll(() => sheetOffset(page)).toBe(0);
    await expect(sheet(page)).toBeVisible();
    await expect(page).toHaveURL(/\/#skills$/);
  });

  test('rubber-bands a drag up, and springs back', async ({ page }) => {
    await page.goto('/');
    await openFromShelf(page, 'skills');
    await settledSheet(page);
    await dragGrab(page, -2 * SHORT_DRAG_PX, 300);
    const offset = await sheetOffset(page);
    expect(offset).toBeLessThan(0);
    expect(offset, 'less far than the finger went').toBeGreaterThan(-SHORT_DRAG_PX);
    await page.mouse.up();
    await expect.poll(() => sheetOffset(page)).toBe(0);
    await expect(sheet(page)).toBeVisible();
  });

  test('goes when dragged down past a quarter of the screen, giving focus back to the frame', async ({ page }) => {
    await page.goto('/');
    const at = await openFromShelf(page, 'contact');
    await settledSheet(page);
    const height = page.viewportSize()?.height ?? 0;
    await dragGrab(page, (DISMISS_SHARE + 0.1) * height, 500);
    await page.mouse.up();
    await expect(sheet(page)).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
    await expect(openLink(page, 'contact')).toBeFocused();
    expect(await scrolled(page)).toBe(at);
  });

  test('goes on a short, fast flick down', async ({ page }) => {
    await page.goto('/');
    await openFromShelf(page, 'resume');
    await settledSheet(page);
    await dragGrab(page, FLICK_PX, 0, 0);
    await page.mouse.up();
    await expect(sheet(page)).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
  });

  test('follows a finger on the grab bar, which the browser leaves to the sheet', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', FINGERS_IN_CHROMIUM);
    await page.goto('/');
    const at = await openFromShelf(page, 'projects');
    await settledSheet(page);
    const box = await boxOf(grab(page));
    const x = Math.round(box.x + box.width / 2);
    const from = Math.round(box.y + box.height / 2);
    const height = page.viewportSize()?.height ?? 0;
    const distance = (DISMISS_SHARE + 0.1) * height;
    const steps = 30;
    const session = await page.context().newCDPSession(page);
    try {
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: from }] });
      for (let step = 1; step <= steps; step += 1) {
        const y = Math.round(from + (distance * step) / steps);
        await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
        await page.waitForTimeout(MOVE_INTERVAL_MS);
      }
      expect(Math.abs((await sheetOffset(page)) - distance), 'the sheet against the finger').toBeLessThanOrEqual(2);
      await page.waitForTimeout(HOLD_MS);
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await session.detach();
    }
    await expect(sheet(page)).toBeHidden();
    expect(await scrolled(page)).toBe(at);
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`has no axe violations with each sheet open, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.goto('/');
      for (const panel of SHELF_PANELS) {
        await openFromShelf(page, panel);
        expect(await axeViolations(page), panel).toEqual([]);
        await page.keyboard.press('Escape');
        await expect(sheet(page)).toBeHidden();
      }
    });
  }
});

test.describe('on a desktop', () => {
  test.skip(({ isMobile }) => isMobile, 'Phones get the sheet; this checks the desk keeps its docked panel');

  test('docks the panel beside its object, with no grab bar', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Desk' }).getByRole('button', { name: 'Skills', exact: true }).click();
    await expect(sheet(page)).toBeVisible();
    await expect(grab(page)).toBeHidden();
    const box = await boxOf(sheet(page));
    expect(box.width).toBeLessThan((page.viewportSize()?.width ?? 0) / 2);
  });

  test('lets a mouse drag the sheet of a window narrowed to phone width again and again, selecting nothing', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const reducedMotion of ['no-preference', 'reduce'] as const) {
      await page.emulateMedia({ reducedMotion });
      await page.goto('/');
      for (const panel of ['projects', 'contact'] as const) {
        await openLink(page, panel).click();
        await expect(sheet(page)).toHaveAccessibleName(stopOf(panel).label);
        await settledSheet(page);
        for (let drag = 1; drag <= 2; drag += 1) {
          const where = `${reducedMotion}, ${panel}, drag ${drag}`;
          const box = await boxOf(grab(page));
          const x = box.x + box.width / 2;
          const y = box.y + box.height / 2;
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(x, y + SHORT_DRAG_PX, { steps: 8 });
          expect(await sheetOffset(page), where).toBeGreaterThan(SHORT_DRAG_PX / 2);
          // Held still before letting go, so it is a drag and not a flick: the sheet springs back.
          await page.waitForTimeout(HOLD_MS);
          await page.mouse.up();
          await expect.poll(() => sheetOffset(page)).toBe(0);
          expect(await page.evaluate(() => getSelection()?.toString() ?? ''), `text selected, ${where}`).toBe('');
        }
        await page.keyboard.press('Escape');
        await expect(sheet(page)).toBeHidden();
      }
    }
  });
});
