/**
 * The live numbers in Achievements roll like an odometer (DESIGN.md §5): once,
 * when one comes into view, each digit on its own wheel; a number already
 * showing as the page starts stays still, and so does every number under
 * reduced motion or without JavaScript. The wheels are drawn at build time and
 * roll with CSS, so the page's script only says when; the desk's panel and the
 * phone's sheet, which show the numbers at once, roll them too. The number's
 * own text never changes, for screen readers, find in page and copying, and
 * nothing around it moves.
 */
import { expect, test, type Page } from '@playwright/test';
import { stopOf } from '../../src/lib/desk/panels';
import { codeforcesDetail } from '../../src/lib/live-numbers';
import { ROLL_MS } from '../../src/lib/odometer';
import { CODEFORCES as NUMBERS } from './live-numbers';

const FIGURES = codeforcesDetail(NUMBERS).flatMap((part) => (typeof part === 'number' ? [String(part)] : []));
/** One wheel a digit, each rolling once. */
const WHEELS = FIGURES.join('').length;
/** Long enough for every wheel to have landed. */
const LANDED_MS = ROLL_MS * 3;
/** Taller than the Quick view, so every section is in view as the page starts. */
const EVERYTHING_IN_VIEW = 12_000;

type CountingWindow = Window & { wheelRolls?: number };

/** Counts the wheels set rolling, as an init script. */
function countWheelRolls(): void {
  const counting = window as CountingWindow;
  counting.wheelRolls = 0;
  document.addEventListener(
    'animationstart',
    ({ target }) => {
      if (target instanceof Element && target.classList.contains('odometer-strip')) counting.wheelRolls = (counting.wheelRolls ?? 0) + 1;
    },
    true,
  );
}

const section = (page: Page) => page.locator('#achievements');
const figures = (page: Page) => section(page).locator('[data-odometer]');
/** The wheels drawn over the numbers: there, at 0, while a number waits or rolls. */
const shownWheels = (page: Page) => figures(page).locator('.odometer-wheels').filter({ visible: true });
const wheelRolls = (page: Page) => page.evaluate(() => (window as CountingWindow).wheelRolls ?? 0);
const boxes = (page: Page) =>
  figures(page).evaluateAll((all) => all.map((each) => each.getBoundingClientRect()).map(({ width, height }) => ({ width, height })));

test.beforeEach(async ({ page }) => {
  await page.addInitScript(countWheelRolls);
});

test('the Codeforces row reads from the committed numbers, with the day they were fetched', async ({ page }) => {
  await page.goto('/quick/');
  await expect(section(page).getByText(codeforcesDetail(NUMBERS).join(''))).toHaveCount(1);
  await expect(section(page).locator('time')).toHaveAttribute('datetime', NUMBERS.fetchedAt);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('shows the numbers as they are, the wheels hidden from sight and from assistive technology', async ({ page }) => {
    await page.goto('/quick/');
    await figures(page).first().scrollIntoViewIfNeeded();
    await expect(figures(page).locator('.odometer-wheels')).toHaveCount(FIGURES.length);
    await expect(shownWheels(page)).toHaveCount(0);
    for (const wheels of await figures(page).locator('.odometer-wheels').all()) await expect(wheels).toHaveAttribute('aria-hidden', 'true');
    expect(await figures(page).allTextContents()).toEqual(FIGURES);
  });
});

test('waits below the fold with its wheels at 0, its text the number', async ({ page }) => {
  await page.goto('/quick/');
  await expect(shownWheels(page)).toHaveCount(FIGURES.length);
  expect(await figures(page).allTextContents()).toEqual(FIGURES);
  expect(await wheelRolls(page)).toBe(0);
});

test('prints every number as it is, even one waiting below the fold', async ({ page }) => {
  await page.goto('/quick/');
  await expect(shownWheels(page)).toHaveCount(FIGURES.length);
  await page.emulateMedia({ media: 'print' });
  await expect(shownWheels(page)).toHaveCount(0);
  const fills = await figures(page).evaluateAll((all) => all.map((each) => getComputedStyle(each).getPropertyValue('-webkit-text-fill-color')));
  expect(fills).not.toContain('rgba(0, 0, 0, 0)');
});

test('rolls each number once it comes into view, its text the number all along, nothing moving around it', async ({ page }) => {
  await page.goto('/quick/');
  await expect(shownWheels(page)).toHaveCount(FIGURES.length);
  const before = await boxes(page);

  await figures(page).first().scrollIntoViewIfNeeded();
  await expect.poll(() => wheelRolls(page)).toBe(WHEELS);
  expect(await figures(page).allTextContents()).toEqual(FIGURES);
  await expect(shownWheels(page)).toHaveCount(0, { timeout: LANDED_MS * 4 });
  expect(await figures(page).allTextContents()).toEqual(FIGURES);
  expect(await boxes(page)).toEqual(before);

  // Once: scrolling away and back rolls nothing more.
  await page.evaluate(() => window.scrollTo(0, 0));
  await figures(page).first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(LANDED_MS);
  expect(await wheelRolls(page)).toBe(WHEELS);
  await expect(shownWheels(page)).toHaveCount(0);
});

test('leaves the numbers still when they are in view as the page starts', async ({ page }) => {
  const { width } = page.viewportSize() ?? { width: 1280 };
  await page.setViewportSize({ width, height: EVERYTHING_IN_VIEW });
  await page.goto('/quick/');
  await expect(figures(page)).toHaveCount(FIGURES.length);
  await page.waitForTimeout(LANDED_MS);
  expect(await wheelRolls(page)).toBe(0);
  await expect(shownWheels(page)).toHaveCount(0);
});

test('leaves the numbers still under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/quick/');
  await figures(page).first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(LANDED_MS);
  expect(await wheelRolls(page)).toBe(0);
  await expect(shownWheels(page)).toHaveCount(0);
  expect(await figures(page).allTextContents()).toEqual(FIGURES);
});

test.describe('on a desktop', () => {
  test.skip(({ isMobile }) => isMobile, 'Phones open the sheet instead');

  test('rolls the numbers as the Achievements panel shows them', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('[data-desk]')).toHaveAttribute('data-desk-state', 'ready');
    await page.getByRole('navigation', { name: 'Desk' }).getByRole('button', { name: stopOf('achievements').label, exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await figures(page).first().scrollIntoViewIfNeeded();
    await expect.poll(() => wheelRolls(page)).toBe(WHEELS);
    await expect(shownWheels(page)).toHaveCount(0, { timeout: LANDED_MS * 4 });
    expect(await figures(page).allTextContents()).toEqual(FIGURES);
  });
});

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'The sheet is for phones');

  test('rolls the numbers as the Achievements sheet shows them', async ({ page }) => {
    await page.goto('/');
    const open = page.locator('[data-shelf-frame="achievements"] [data-shelf-open]');
    await open.scrollIntoViewIfNeeded();
    await open.tap();
    await expect(page.getByRole('dialog')).toHaveAccessibleName(stopOf('achievements').label);
    await figures(page).first().scrollIntoViewIfNeeded();
    await expect.poll(() => wheelRolls(page)).toBe(WHEELS);
    await expect(shownWheels(page)).toHaveCount(0, { timeout: LANDED_MS * 4 });
    expect(await figures(page).allTextContents()).toEqual(FIGURES);
  });
});
