/**
 * The guided tour (DESIGN.md §1 and §5): a "Take the tour" pill at the bottom
 * centre of the live desk flies the camera from the laptop to the notebook, the
 * trophy shelf, the calendar and the bat and ball. Each stop has a caption card
 * with Open, Back, Next and Skip tour, and the last adds "Get in touch". Esc
 * and Skip end it, the arrow keys step, focus stays in the card, reduced motion
 * cuts, nothing advances by itself, and it ends at the home view with focus on
 * the pill.
 */
import { expect, test, type Page } from '@playwright/test';
import { FLIGHT_BACK_MS, FLIGHT_OUT_MS } from '../../src/lib/desk/flight';
import { deskCamera, stopRect } from '../../src/lib/desk/framing';
import { panelCamera } from '../../src/lib/desk/panels';
import { cardRect, fillCaption, PILL, TOUR_STEPS, tourControls, tourLabel } from '../../src/lib/tour';
import { THEMES } from '../../src/lib/theme';
import { axeViolations, boxOf, flightAfter, logDesk, logOf, openDesk, overlap, stage, still } from './desk-log';
import { CODEFORCES } from './live-numbers';

const ON_PHONES_THE_POSTER_STAYS = 'Phones get the poster until the mobile shelf (Phase 7)';
const PHONES_ONLY = 'Tablets and desktops get the live desk';
/** The three windows the pill and the card were sketched for. */
const SKETCHED = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
] as const;
/** A phone held sideways, and a very short window: stages too short for the pill (pillClear in src/lib/tour.ts). */
const SHORT_WINDOWS = [
  { width: 844, height: 390 },
  { width: 1200, height: 500 },
] as const;
const LAYOUT_SLACK_PX = 1;
/** How long a stop is left alone to see that nothing moves it on. */
const NO_TIMER_MS = 3500;
/** How long the scene is watched for frames once it is home. */
const STILL_FOR_MS = 400;
/** How much room the pill keeps from every object's hit area, in pixels. */
const PILL_CLEARANCE_PX = 8;
const LAST = TOUR_STEPS.length - 1;

const pill = (page: Page) => page.getByRole('button', { name: 'Take the tour', exact: true });
const tour = (page: Page) => page.locator('dialog[data-desk-tour]');
const panel = (page: Page) => page.locator('dialog[data-desk-dialog]');
const control = (page: Page, name: string) => tour(page).getByRole('button', { name, exact: true });
const objectButton = (page: Page, label: string) =>
  page.getByRole('navigation', { name: 'Desk' }).getByRole('button', { name: label, exact: true });
const step = (index: number) => {
  const found = TOUR_STEPS[index];
  if (!found) throw new Error(`No tour step ${index}`);
  return found;
};

/** Starts the tour from the pill and waits for its first card. */
async function startTour(page: Page): Promise<void> {
  await pill(page).click();
  await expect(tour(page)).toHaveAccessibleName(step(0).name);
}

/** Presses Next until `index`'s card shows. */
async function goTo(page: Page, index: number): Promise<void> {
  for (let at = 0; at < index; at += 1) await control(page, 'Next').click();
  await expect(tour(page)).toHaveAccessibleName(step(index).name);
}

test.describe('on a desktop', () => {
  test.skip(({ isMobile }) => isMobile, ON_PHONES_THE_POSTER_STAYS);

  test('leaves the hero with Résumé and Get in touch, and offers the tour as a pill on the desk', async ({ page }) => {
    await openDesk(page);
    const hero = page.getByRole('region', { name: 'Asish Reddy Mallu' });
    await expect(hero.getByRole('link', { name: 'Get in touch' })).toBeVisible();
    await expect(hero.getByRole('button', { name: 'Take the tour' })).toHaveCount(0);
    await expect(hero.getByRole('link', { name: 'Take the tour' })).toHaveCount(0);
    await expect(stage(page).getByRole('button', { name: 'Take the tour', exact: true })).toBeVisible();
  });

  test('sits at the bottom centre of the stage, a secondary pill with an arrow that is not read out', async ({
    page,
  }) => {
    await openDesk(page);
    const box = await boxOf(pill(page));
    const stageBox = await boxOf(stage(page));
    expect(Math.abs(box.x + box.width / 2 - (stageBox.x + stageBox.width / 2))).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
    expect(Math.abs(box.y + box.height - (stageBox.y + stageBox.height - PILL.bottom))).toBeLessThanOrEqual(
      LAYOUT_SLACK_PX,
    );
    expect(Math.abs(box.width - PILL.width)).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await expect(pill(page).locator('[aria-hidden="true"]')).toHaveCount(1);
    // Secondary: not filled with the lamp colour that Résumé has.
    const filled = await pill(page).evaluate((element) => getComputedStyle(element).backgroundColor);
    const cta = await page
      .getByRole('region', { name: 'Asish Reddy Mallu' })
      .getByRole('link', { name: /Résumé/ })
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(filled).not.toBe(cta);
  });

  test('shows only once the live desk is ready', async ({ page }) => {
    await openDesk(page);
    for (const state of ['poster', 'loading', 'failed']) {
      await stage(page).evaluate((element, value) => element.setAttribute('data-desk-state', value), state);
      await expect(pill(page), state).toBeHidden();
    }
    await stage(page).evaluate((element) => element.setAttribute('data-desk-state', 'ready'));
    await expect(pill(page)).toBeVisible();
  });

  test('is hidden while a panel is open, and comes back when it closes', async ({ page }) => {
    await openDesk(page);
    await objectButton(page, 'Projects').click();
    await expect(panel(page)).toBeVisible();
    await expect(pill(page)).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(pill(page)).toBeVisible();
  });

  test('is hidden while the tour is open', async ({ page }) => {
    await openDesk(page);
    await startTour(page);
    await expect(pill(page)).toBeHidden();
  });

  for (const screen of SKETCHED) {
    test(`stays off every object's hit area, at ${screen.width} by ${screen.height}`, async ({ page }) => {
      await page.setViewportSize(screen);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openDesk(page);
      const box = await boxOf(pill(page));
      const stageBox = await boxOf(stage(page));
      expect(box.x).toBeGreaterThanOrEqual(stageBox.x);
      expect(box.x + box.width).toBeLessThanOrEqual(stageBox.x + stageBox.width);
      expect(box.y + box.height).toBeLessThanOrEqual(stageBox.y + stageBox.height);
      const room = {
        x: box.x - PILL_CLEARANCE_PX,
        y: box.y - PILL_CLEARANCE_PX,
        width: box.width + 2 * PILL_CLEARANCE_PX,
        height: box.height + 2 * PILL_CLEARANCE_PX,
      };
      const stops = page.getByRole('navigation', { name: 'Desk' }).getByRole('button');
      expect(await stops.count()).toBeGreaterThan(0);
      for (const button of await stops.all()) {
        expect(overlap(room, await boxOf(button)), `${await button.textContent()} at ${screen.width}`).toBe(false);
      }
    });
  }

  for (const screen of SHORT_WINDOWS) {
    test(`is left out where an object would stand under it, at ${screen.width} by ${screen.height}`, async ({ page }) => {
      await page.setViewportSize(screen);
      await openDesk(page);
      await expect(pill(page)).toBeHidden();
      // Left out of the page altogether (not just faded), so the Contact phone under its place stays reachable.
      await expect(stage(page).locator('[data-desk-tour-start]')).toHaveAttribute('hidden', '');
      await expect(objectButton(page, 'Contact')).toBeVisible();
    });
  }

  test('comes and goes as the window is resized between a short stage and a tall one', async ({ page }) => {
    await page.setViewportSize(SKETCHED[0]);
    await openDesk(page);
    await expect(pill(page)).toBeVisible();
    await page.setViewportSize(SHORT_WINDOWS[0]);
    await expect(pill(page)).toBeHidden();
    await page.setViewportSize(SKETCHED[0]);
    await expect(pill(page)).toBeVisible();
  });

  test('flies from stop to stop in 700 ms, showing each card, and home 20% faster on Finish', async ({ page }) => {
    await page.addInitScript(logDesk);
    await openDesk(page);
    await still(page);
    await pill(page).click();
    for (const [index, current] of TOUR_STEPS.entries()) {
      await expect(tour(page)).toHaveAccessibleName(current.name);
      await expect(tour(page).getByText(tourLabel(index), { exact: true })).toBeVisible();
      await expect(tour(page).getByText(fillCaption(current.caption, CODEFORCES.maxRank), { exact: true })).toBeVisible();
      await expect(stage(page)).toHaveAttribute('data-desk-panel', String(current.stopIndex));
      await page.waitForTimeout(FLIGHT_OUT_MS);
      await still(page);
      const log = await logOf(page);
      const flight = flightAfter(log, log.clicks.at(-1) ?? Number.NaN);
      // Each flight lands on its first frame once its time is up: never sooner, never a frame later.
      expect(flight.landed, current.name).toBeGreaterThanOrEqual(FLIGHT_OUT_MS);
      expect(flight.stillFlying, current.name).toBeLessThan(FLIGHT_OUT_MS);
      if (index < LAST) await control(page, 'Next').click();
    }
    // The pointer is moved off the desk and Finish pressed without it, as the panel spec does: an
    // object that lands under a resting pointer would be hovered, and redrawn, after the flight.
    await page.mouse.move(1, 1);
    await control(page, 'Finish').dispatchEvent('click');
    await expect(tour(page)).toBeHidden();
    await expect(stage(page)).not.toHaveAttribute('data-desk-panel');
    await page.waitForTimeout(FLIGHT_BACK_MS);
    await still(page);
    const log = await logOf(page);
    const home = flightAfter(log, log.clicks.at(-1) ?? Number.NaN);
    expect(home.landed).toBeGreaterThanOrEqual(FLIGHT_BACK_MS);
    expect(home.stillFlying).toBeLessThan(FLIGHT_BACK_MS);
  });

  test('shows the controls each step needs: no Back at first, Finish and Get in touch at the end', async ({ page }) => {
    await openDesk(page);
    await startTour(page);
    for (const index of TOUR_STEPS.keys()) {
      const controls = tourControls(index);
      await expect(tour(page)).toHaveAccessibleName(step(index).name);
      await expect(control(page, 'Back')).toHaveCount(controls.back ? 1 : 0);
      await expect(control(page, controls.next)).toBeVisible();
      await expect(control(page, controls.open)).toBeVisible();
      await expect(control(page, 'Skip tour')).toBeVisible();
      await expect(tour(page).getByRole('link', { name: 'Get in touch' })).toHaveCount(controls.contact ? 1 : 0);
      if (index < LAST) await control(page, 'Next').click();
    }
  });

  test('puts focus on Next as it opens, and keeps it there as the steps change', async ({ page }) => {
    await openDesk(page);
    await startTour(page);
    await expect(control(page, 'Next')).toBeFocused();
    await control(page, 'Next').click();
    await expect(tour(page)).toHaveAccessibleName(step(1).name);
    await expect(control(page, 'Next')).toBeFocused();
  });

  test('moves focus to Next when Back goes away on the first step', async ({ page }) => {
    await openDesk(page);
    await startTour(page);
    await goTo(page, 1);
    await control(page, 'Back').focus();
    await page.keyboard.press('Enter');
    await expect(tour(page)).toHaveAccessibleName(step(0).name);
    await expect(control(page, 'Next')).toBeFocused();
  });

  test('steps with the arrow keys, never past either end, and never ends the tour', async ({ page }) => {
    await openDesk(page);
    await startTour(page);
    await page.keyboard.press('ArrowLeft');
    await expect(tour(page)).toHaveAccessibleName(step(0).name);
    await page.keyboard.press('ArrowRight');
    await expect(tour(page)).toHaveAccessibleName(step(1).name);
    await page.keyboard.press('ArrowRight');
    await expect(tour(page)).toHaveAccessibleName(step(2).name);
    await page.keyboard.press('ArrowLeft');
    await expect(tour(page)).toHaveAccessibleName(step(1).name);
    for (let at = 1; at < LAST; at += 1) await page.keyboard.press('ArrowRight');
    await expect(tour(page)).toHaveAccessibleName(step(LAST).name);
    await page.keyboard.press('ArrowRight');
    await expect(tour(page)).toHaveAccessibleName(step(LAST).name);
    await expect(tour(page)).toBeVisible();
  });

  test('keeps focus inside the card however long Tab is pressed, either way', async ({ page }) => {
    await openDesk(page);
    await startTour(page);
    await goTo(page, LAST);
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let press = 0; press < 12; press += 1) {
        await page.keyboard.press(key);
        expect(await page.evaluate(() => document.activeElement?.closest('dialog[data-desk-tour]') !== null), key).toBe(
          true,
        );
      }
    }
  });

  test('ends on Esc, home, with focus on the pill', async ({ page }) => {
    await openDesk(page);
    await startTour(page);
    await goTo(page, 2);
    await page.keyboard.press('Escape');
    await expect(tour(page)).toBeHidden();
    await expect(pill(page)).toBeFocused();
    await expect(stage(page)).not.toHaveAttribute('data-desk-panel');
    await expect(page.locator('html')).not.toHaveAttribute('data-panel-open');
    expect(await page.evaluate(() => location.hash)).toBe('');
  });

  test('ends on Skip tour, with focus on the pill', async ({ page }) => {
    await openDesk(page);
    await startTour(page);
    await goTo(page, 1);
    await control(page, 'Skip tour').click();
    await expect(tour(page)).toBeHidden();
    await expect(pill(page)).toBeFocused();
  });

  test('ends on Finish, with focus on the pill', async ({ page }) => {
    await openDesk(page);
    await startTour(page);
    await goTo(page, LAST);
    await control(page, 'Finish').click();
    await expect(tour(page)).toBeHidden();
    await expect(pill(page)).toBeFocused();
  });

  test('draws nothing once it has ended and the camera is home', async ({ page }) => {
    await page.addInitScript(logDesk);
    await openDesk(page);
    await startTour(page);
    await control(page, 'Skip tour').click();
    await expect(tour(page)).toBeHidden();
    await page.waitForTimeout(FLIGHT_BACK_MS);
    await still(page);
    const frames = (await logOf(page)).frames.length;
    await page.waitForTimeout(STILL_FOR_MS);
    expect((await logOf(page)).frames.length).toBe(frames);
  });

  test('opens the panel of the stop from Open, without moving the camera, and gives focus to the pill on close', async ({
    page,
  }) => {
    await page.addInitScript(logDesk);
    await openDesk(page);
    await startTour(page);
    await goTo(page, 1);
    await page.waitForTimeout(FLIGHT_OUT_MS);
    await still(page);
    const before = (await logOf(page)).frames.length;
    await control(page, 'Open Skills').click();
    await expect(tour(page)).toBeHidden();
    await expect(panel(page)).toHaveAccessibleName('Skills');
    await expect(page).toHaveURL(/\/#skills$/);
    await expect(stage(page)).toHaveAttribute('data-desk-panel', String(step(1).stopIndex));
    await page.waitForTimeout(FLIGHT_OUT_MS);
    await still(page);
    // The camera is already at the close-up: it cuts to the same view and flies nowhere.
    expect((await logOf(page)).frames.length - before).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(pill(page)).toBeFocused();
    await expect(stage(page)).not.toHaveAttribute('data-desk-panel');
  });

  test('opens the Contact panel from "Get in touch" on the last step, and gives focus to the pill on close', async ({
    page,
  }) => {
    await openDesk(page);
    await startTour(page);
    await goTo(page, LAST);
    await tour(page).getByRole('link', { name: 'Get in touch' }).click();
    await expect(tour(page)).toBeHidden();
    await expect(panel(page)).toHaveAccessibleName('Contact');
    await expect(page).toHaveURL(/\/#contact$/);
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(pill(page)).toBeFocused();
  });

  test('holds the page still while it is open, and lets it scroll again after', async ({ page }) => {
    await openDesk(page);
    await startTour(page);
    await expect(page.locator('html')).toHaveAttribute('data-panel-open', /^(gutter)?$/);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('html')).not.toHaveAttribute('data-panel-open');
  });

  test('never advances by itself', async ({ page }) => {
    await page.addInitScript(logDesk);
    await openDesk(page);
    await startTour(page);
    await goTo(page, 1);
    await page.waitForTimeout(FLIGHT_OUT_MS);
    await still(page);
    const frames = (await logOf(page)).frames.length;
    await page.waitForTimeout(NO_TIMER_MS);
    await expect(tour(page)).toHaveAccessibleName(step(1).name);
    await expect(stage(page)).toHaveAttribute('data-desk-panel', String(step(1).stopIndex));
    expect((await logOf(page)).frames.length).toBe(frames);
  });

  test('cuts instead of flying with reduced motion: one frame to start, one a step, one to finish', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(logDesk);
    await openDesk(page);
    await still(page);
    const base = (await logOf(page)).frames.length;
    await pill(page).click();
    await expect(tour(page)).toBeVisible();
    await still(page);
    expect((await logOf(page)).frames.length - base).toBe(1);
    await control(page, 'Next').click();
    await expect(tour(page)).toHaveAccessibleName(step(1).name);
    await still(page);
    expect((await logOf(page)).frames.length - base).toBe(2);
    expect(await tour(page).evaluate((card) => card.getAnimations({ subtree: true }).length)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(tour(page)).toBeHidden();
    await still(page);
    expect((await logOf(page)).frames.length - base).toBe(3);
  });

  for (const screen of SKETCHED) {
    test(`docks each card in the panel's column, beside the object's close-up, at ${screen.width} by ${screen.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(screen);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openDesk(page);
      const stageBox = await boxOf(stage(page));
      const size = { width: stageBox.width, height: stageBox.height };
      const camera = deskCamera(size);
      await startTour(page);
      for (const [index, current] of TOUR_STEPS.entries()) {
        await expect(tour(page)).toHaveAccessibleName(current.name);
        const box = await boxOf(tour(page));
        const expected = cardRect(current.stop, size, box.height);
        const at = `${current.name} at ${screen.width} by ${screen.height}`;
        expect(Math.abs(box.x - stageBox.x - expected.left), at).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
        expect(Math.abs(box.y - stageBox.y - expected.top), at).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
        expect(Math.abs(box.width - (expected.right - expected.left)), at).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
        // Everything the card holds sits inside it: no control clipped at its edge, no scrolling.
        const overflow = await tour(page).evaluate((card) => {
          const inside = card.getBoundingClientRect();
          const clipped = [...card.querySelectorAll<HTMLElement>('button, a, h2, p')]
            .filter((element) => element.offsetParent !== null)
            .filter((element) => {
              const box = element.getBoundingClientRect();
              return box.right > inside.right - 1 || box.left < inside.left + 1 || box.bottom > inside.bottom - 1;
            })
            .map((element) => element.textContent?.trim());
          return { clipped, scrolls: card.scrollWidth > card.clientWidth || card.scrollHeight > card.clientHeight };
        });
        expect(overflow, at).toEqual({ clipped: [], scrolls: false });
        const object = stopRect(current.stop, panelCamera(current.stop, camera, size), size);
        expect(
          overlap(box, {
            x: stageBox.x + object.left,
            y: stageBox.y + object.top,
            width: object.right - object.left,
            height: object.bottom - object.top,
          }),
          at,
        ).toBe(false);
        if (index < LAST) await control(page, 'Next').click();
      }
    });
  }

  for (const theme of THEMES) {
    test(`has no axe violations at any stop, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await openDesk(page);
      expect(await axeViolations(page), 'the desk with the pill').toEqual([]);
      await startTour(page);
      for (const index of TOUR_STEPS.keys()) {
        await expect(tour(page)).toHaveAccessibleName(step(index).name);
        expect(await axeViolations(page), step(index).name).toEqual([]);
        if (index < LAST) await control(page, 'Next').click();
      }
    });
  }
});

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, PHONES_ONLY);

  test('offers no tour on the shelf: no pill', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-desk-mode', 'shelf');
    await expect(pill(page)).toBeHidden();
    await expect(tour(page)).toBeHidden();
  });
});
