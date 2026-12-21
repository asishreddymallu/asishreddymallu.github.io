/**
 * The desk on `/`: the 3D scene, the page around it and the fallbacks.
 * Phones get the poster until the mobile shelf (Phase 7).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { SAFE_AREA } from '../../src/lib/desk/framing';
import { networkIdle, scriptsOf, threeScripts } from './page-scripts';

const SECTIONS = ['About', 'Projects', 'Skills', 'Achievements', 'Experience', 'Q&A', 'Contact'];
/** Tablet and desktop screens the hero band and the link layer must hold on. */
const SCREENS = [
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];
const POSTER_NOTE = 'Explore on desktop or use Quick view';
/** How far a channel (0 to 255) must sit from the page colour for a pixel to count as drawn. */
const DRAWN_CHANNEL_GAP = 40;
/** Layout rounds to fractions of a pixel. */
const LAYOUT_SLACK_PX = 1;
const ON_PHONES_THE_POSTER_STAYS = 'Phones get the poster until the mobile shelf (Phase 7)';
const PHONES_ONLY = 'Tablets and desktops get the live desk';

const deskMode = (page: Page) => page.locator('html');

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`${locator} has no box`);
  return box;
}

/** Share of the canvas's pixels that clearly differ from the page colour behind it. */
async function drawnShare(canvas: Locator): Promise<number> {
  const page = canvas.page();
  const background = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.color = 'var(--bg)';
    document.body.append(probe);
    const rgb = getComputedStyle(probe).color.match(/\d+/g)?.map(Number) ?? [];
    probe.remove();
    return rgb;
  });
  const { data, width, height } = PNG.sync.read(await canvas.screenshot());
  let drawn = 0;
  for (let i = 0; i < data.length; i += 4) {
    const gap = Math.max(
      Math.abs((data[i] ?? 0) - (background[0] ?? 0)),
      Math.abs((data[i + 1] ?? 0) - (background[1] ?? 0)),
      Math.abs((data[i + 2] ?? 0) - (background[2] ?? 0)),
    );
    if (gap > DRAWN_CHANNEL_GAP) drawn += 1;
  }
  return drawn / (width * height);
}

/** As in quick.spec.ts: axe at rest, with the hero's motion stopped. */
async function axeViolations(page: Page): Promise<string[]> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
}

async function sidewaysOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

async function textUnder13px(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const hasText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      if (!hasText || el.closest('.visually-hidden')) continue;
      if (parseFloat(getComputedStyle(el).fontSize) < 13) found.push(el.outerHTML.slice(0, 80));
    }
    return found;
  });
}

async function expectSectionsInOrder(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Asish Reddy Mallu');
  const headings = await page.getByRole('heading', { level: 2 }).allTextContents();
  expect(headings.map((h) => h.trim())).toEqual(SECTIONS);
}

/** The plain page: hero and sections, with no desk and no 3D code. */
async function expectPlainPage(page: Page, scripts: Map<string, Buffer>): Promise<void> {
  await expect(page.locator('[data-desk] canvas')).toBeHidden();
  await expect(page.locator('[data-desk-poster]')).toBeHidden();
  await expect(page.getByText(POSTER_NOTE)).toBeHidden();
  await expectSectionsInOrder(page);
  expect(threeScripts(scripts)).toEqual([]);
}

test('the home page still holds every Quick view section, in order', async ({ page }) => {
  await page.goto('/');
  await expectSectionsInOrder(page);
});

test('the top bar offers the Quick view', async ({ page }) => {
  await page.goto('/');
  const link = page.getByRole('banner').getByRole('link', { name: 'Quick view' });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', '/quick/');
});

test.describe('on a desktop', () => {
  test.skip(({ isMobile }) => isMobile, ON_PHONES_THE_POSTER_STAYS);

  test('turns the live desk on', async ({ page }) => {
    await page.goto('/');
    await expect(deskMode(page)).toHaveAttribute('data-desk-mode', 'desk');
  });

  test('mounts the 3D scene and draws it', async ({ page }) => {
    await page.goto('/');
    const desk = page.locator('[data-desk]');
    await expect(desk).toHaveAttribute('data-desk-state', 'ready');
    expect(await drawnShare(desk.locator('canvas'))).toBeGreaterThan(0.01);
  });

  test('fills the screen below the top bar', async ({ page }) => {
    for (const screen of SCREENS) {
      await page.setViewportSize(screen);
      await page.goto('/');
      const bar = await boxOf(page.getByRole('banner'));
      const stage = await boxOf(page.locator('[data-desk]'));
      expect(Math.abs(stage.y - (bar.y + bar.height)), `top at ${screen.width}`).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
      expect(Math.abs(stage.y + stage.height - screen.height), `bottom at ${screen.width}`).toBeLessThanOrEqual(
        LAYOUT_SLACK_PX,
      );
    }
  });

  test('keeps the hero inside the band above the objects', async ({ page }) => {
    for (const screen of SCREENS) {
      await page.setViewportSize(screen);
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      const stage = await boxOf(page.locator('[data-desk]'));
      const hero = await boxOf(page.getByRole('region', { name: 'Asish Reddy Mallu' }));
      const band = stage.y + stage.height * SAFE_AREA.top;
      expect(hero.y + hero.height, `at ${screen.width} by ${screen.height}`).toBeLessThanOrEqual(band);
    }
  });

  test('has no axe violations in either theme', async ({ page }) => {
    await page.goto('/');
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => (document.documentElement.dataset['theme'] = value), theme);
      expect(await axeViolations(page), theme).toEqual([]);
    }
  });

  test('never scrolls sideways and keeps text at 13 px or larger', async ({ page }) => {
    for (const screen of SCREENS) {
      await page.setViewportSize(screen);
      await page.goto('/');
      expect(await sidewaysOverflow(page), `at ${screen.width}`).toBeLessThanOrEqual(0);
      expect(await textUnder13px(page), `at ${screen.width}`).toEqual([]);
    }
  });
});

test.describe('without the live desk', () => {
  test('a visitor saving data gets the plain page and no 3D code', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
    const scripts = await scriptsOf(page, '/', networkIdle);
    await expect(deskMode(page)).toHaveAttribute('data-desk-mode', 'off');
    await expectPlainPage(page, scripts);
  });

  test('a visitor asking for reduced data gets the plain page', async ({ page }) => {
    await page.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (query: string) =>
        query.includes('prefers-reduced-data') ? ({ matches: true, media: query } as MediaQueryList) : real(query);
    });
    const scripts = await scriptsOf(page, '/', networkIdle);
    await expect(deskMode(page)).toHaveAttribute('data-desk-mode', 'off');
    await expectPlainPage(page, scripts);
  });

  test('a desktop without WebGL2 gets the plain page', async ({ page, isMobile }) => {
    test.skip(isMobile, ON_PHONES_THE_POSTER_STAYS);
    await page.addInitScript(() => delete (window as { WebGL2RenderingContext?: unknown }).WebGL2RenderingContext);
    const scripts = await scriptsOf(page, '/', networkIdle);
    await expect(deskMode(page)).toHaveAttribute('data-desk-mode', 'off');
    await expectPlainPage(page, scripts);
  });
});

test.describe('with JavaScript off', () => {
  test.use({ javaScriptEnabled: false });

  test('shows the plain page', async ({ page }) => {
    await page.goto('/');
    expect(await deskMode(page).getAttribute('data-desk-mode')).toBeNull();
    await expectPlainPage(page, new Map());
  });
});

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, PHONES_ONLY);

  test('shows the poster and a note, with every section below and no 3D code', async ({ page }) => {
    const scripts = await scriptsOf(page, '/', networkIdle);
    await expect(deskMode(page)).toHaveAttribute('data-desk-mode', 'poster');
    await expect(page.locator('[data-desk-poster]')).toBeVisible();
    await expect(page.getByText(POSTER_NOTE)).toBeVisible();
    await expect(page.getByText(POSTER_NOTE).getByRole('link', { name: 'Quick view' })).toHaveAttribute(
      'href',
      '/quick/',
    );
    await expect(page.locator('[data-desk] canvas')).toBeHidden();
    await expectSectionsInOrder(page);
    expect(threeScripts(scripts)).toEqual([]);
  });

  test('never scrolls sideways and keeps text at 13 px or larger', async ({ page }) => {
    for (const width of [320, 375, 412]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      expect(await sidewaysOverflow(page), `at ${width}`).toBeLessThanOrEqual(0);
      expect(await textUnder13px(page), `at ${width}`).toEqual([]);
    }
  });

  test('has no axe violations in either theme', async ({ page }) => {
    await page.goto('/');
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => (document.documentElement.dataset['theme'] = value), theme);
      expect(await axeViolations(page), theme).toEqual([]);
    }
  });
});
