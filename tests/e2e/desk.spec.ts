/**
 * The desk on `/`: the 3D scene, the page around it, the link layer over it
 * and the fallbacks. Phones get the poster until the mobile shelf (Phase 7).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import {
  deskCamera,
  MIN_HIT_PX,
  pointsRect,
  PORTRAIT_STAGE_HEIGHT_RATIO,
  SAFE_AREA,
  stopRect,
} from '../../src/lib/desk/framing';
import { DESK_OBJECTS, DESK_STOPS } from '../../src/lib/desk/layout';
import { posterFileSize, posterFit, posterKind, posterPath } from '../../src/lib/desk/poster';
import { THEMES } from '../../src/lib/theme';
import { networkIdle, scriptsOf, threeScripts } from './page-scripts';

const SECTIONS = ['About', 'Projects', 'Skills', 'Achievements', 'Experience', 'Q&A', 'Contact'];
/** The tour, which is also the Tab order (plan, D3). */
const TOUR = ['Projects', 'Skills', 'Achievements', 'Experience', 'About', 'Résumé', 'Contact', 'Lamp'];
/** Tablet and desktop screens the hero band and the link layer must hold on. */
const SCREENS = [
  { width: 768, height: 1024 },
  { width: 820, height: 1180 },
  { width: 1024, height: 1366 },
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1280, height: 800 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];
/** The most of an upright stage that may be blank wall above the objects and empty desk below them. */
const MAX_BLANK_SHARE = 0.27;
/** Room the hero leaves above the band's lower edge, where the objects start. */
const BAND_ROOM_PX = 4;
/** The smallest display size in DESIGN.md (2.5rem), which the name never goes under. */
const NAME_MIN_PX = 40;
/** The name's least size on a 1440 by 900 screen. */
const NAME_AT_1440_PX = 48;
/** The hero's one small line, above the name. */
const EYEBROW = /^Hyderabad, IN\s·\sB\.Tech Computer Science, IIT Hyderabad ’29$/;
const POSTER_NOTE = 'Explore on desktop or use Quick view';
/** How far a channel (0 to 255) must sit from the page colour for a pixel to count as drawn. */
const DRAWN_CHANNEL_GAP = 40;
/** Layout rounds to fractions of a pixel. */
const LAYOUT_SLACK_PX = 1;
/** The night desk is lit by the lamp alone: well under half as light as by day. */
const NIGHT_SHARE = 0.5;
/** Hides the link layer and the label, so a screenshot shows the scene alone. */
const SCENE_ONLY = '[data-desk-stops], [data-desk-tip] { opacity: 0 !important; }';
const ON_PHONES_THE_POSTER_STAYS = 'Phones get the poster until the mobile shelf (Phase 7)';
const PHONES_ONLY = 'Tablets and desktops get the live desk';

const deskNav = (page: Page) => page.getByRole('navigation', { name: 'Desk' });
/** Each object is a button: the lamp switches the theme, the others open their panel (desk-panels.spec.ts). */
const stopControl = (page: Page, label: string) => deskNav(page).getByRole('button', { name: label, exact: true });
const deskMode = (page: Page) => page.locator('html');
const heroRegion = (page: Page) => page.getByRole('region', { name: 'Asish Reddy Mallu' });
const imagePreload = (page: Page) => page.locator('link[rel="preload"][as="image"]');
/** Where the posters are served, under the site's root. */
const POSTERS_AT = '/desk/poster-';
/** How far the poster may sit from where posterFit puts it, for the browser's rounding. */
const PLACE_SLACK_PX = 0.5;
/** How far the poster may sit from posterFit before the stage is measured, as a share of its width (poster.ts). */
const EARLY_PLACE_SHARE = 0.014;
/** Long enough for a scene chunk, once released, to mount and draw its first frame. */
const MOUNT_SETTLE_MS = 1500;

/** Every poster the page asks for from now on, by path. */
function posterRequests(page: Page): string[] {
  const paths: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith(POSTERS_AT)) paths.push(pathname);
  });
  return paths;
}

/** The pixel lengths in a computed CSS value, in order. */
function pixelsIn(value: string): number[] {
  return [...value.matchAll(/-?[\d.]+(?:e-?\d+)?px/g)].map(([length]) => Number.parseFloat(length));
}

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

/** The canvas's mean lightness, from 0 (black) to 1 (white). */
async function meanLightness(canvas: Locator): Promise<number> {
  const { data, width, height } = PNG.sync.read(await canvas.screenshot({ style: SCENE_ONLY }));
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += (data[i] ?? 0) + (data[i + 1] ?? 0) + (data[i + 2] ?? 0);
  return sum / (width * height * 3 * 255);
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

/** The plain page: hero and sections, with no desk, no poster (not even loaded) and no 3D code. */
async function expectPlainPage(
  page: Page,
  scripts: Map<string, Buffer>,
  posters: readonly string[],
): Promise<void> {
  await expect(page.locator('[data-desk] canvas')).toBeHidden();
  await expect(page.locator('[data-desk-poster]')).toBeHidden();
  expect(posters).toEqual([]);
  await expect(imagePreload(page)).toHaveCount(0);
  await expect(deskNav(page)).toBeHidden();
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

  for (const theme of THEMES) {
    test(`preloads the ${theme} poster for the stage, and loads no other`, async ({ page }) => {
      const posters = posterRequests(page);
      await page.emulateMedia({ colorScheme: theme });
      await page.goto('/');
      await expect(page.locator('[data-desk]')).toHaveAttribute('data-desk-state', 'ready');
      const poster = `/${posterPath('desk', theme, 'avif')}`;
      await expect(imagePreload(page)).toHaveAttribute('href', poster);
      await expect(imagePreload(page)).toHaveAttribute('fetchpriority', 'high');
      expect(posters).toEqual([poster]);
    });
  }

  test('keeps the poster where the scene would draw it when the scene cannot load', async ({ page }) => {
    await page.route('**/_astro/mount.*.js', (route) => route.abort());
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    const desk = page.locator('[data-desk]');
    await expect(desk).toHaveAttribute('data-desk-state', 'failed');
    await expect(page.locator('[data-desk-stops]')).toHaveAttribute('data-placed', '');
    const stage = await boxOf(desk);
    const fit = posterFit(posterKind(stage), stage);
    const poster = page.locator('[data-desk-poster]');
    await expect(poster).toBeVisible();
    const placed = await poster.evaluate((element) => {
      const { backgroundImage, backgroundSize, backgroundPosition } = getComputedStyle(element);
      return { backgroundImage, backgroundSize, backgroundPosition };
    });
    expect(placed.backgroundImage).toContain(posterPath('desk', 'light', 'avif'));
    const [width = Number.NaN] = pixelsIn(placed.backgroundSize);
    const [left = Number.NaN, top = Number.NaN] = pixelsIn(placed.backgroundPosition);
    expect(Math.abs(width - fit.width)).toBeLessThanOrEqual(PLACE_SLACK_PX);
    expect(Math.abs(left - fit.left)).toBeLessThanOrEqual(PLACE_SLACK_PX);
    expect(Math.abs(top - fit.top)).toBeLessThanOrEqual(PLACE_SLACK_PX);
  });

  test('stays on the poster when the canvas loses its context while the scene loads', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/_astro/mount.*.js', async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('/');
    const desk = page.locator('[data-desk]');
    await expect(desk).toHaveAttribute('data-desk-state', 'loading');
    await page.locator('[data-desk] canvas').dispatchEvent('webglcontextlost');
    await expect(desk).toHaveAttribute('data-desk-state', 'failed');
    release();
    await networkIdle(page);
    await page.waitForTimeout(MOUNT_SETTLE_MS);
    await expect(desk).toHaveAttribute('data-desk-state', 'failed');
  });

  for (const screen of [
    { width: 1440, height: 900 },
    { width: 768, height: 1024 },
  ]) {
    test(`places the poster near the scene before the page scripts run, at ${screen.width} by ${screen.height}`, async ({
      page,
    }) => {
      await page.route('**/_astro/*.js', (route) => route.abort());
      await page.setViewportSize(screen);
      await page.goto('/');
      const stage = await boxOf(page.locator('[data-desk]'));
      const kind = posterKind(stage);
      await expect(deskMode(page)).toHaveAttribute('data-desk-poster-kind', kind);
      const placed = await page.locator('[data-desk-poster]').evaluate((element) => {
        const { backgroundSize, backgroundPosition } = getComputedStyle(element);
        return { backgroundSize, backgroundPosition };
      });
      const file = posterFileSize(kind);
      const share = (value: string) => Number.parseFloat(value) / 100;
      const [sizeX = '', sizeY = ''] = placed.backgroundSize.split(' ');
      const width = sizeX === 'auto' ? (share(sizeY) * stage.height * file.width) / file.height : share(sizeX) * stage.width;
      const height = (width * file.height) / file.width;
      const [atX = Number.NaN, atY = Number.NaN] = placed.backgroundPosition.split(' ').map(share);
      const fit = posterFit(kind, stage);
      const slack = stage.width * EARLY_PLACE_SHARE;
      expect(Math.abs(width - fit.width)).toBeLessThanOrEqual(slack);
      expect(Math.abs(atX * (stage.width - width) - fit.left)).toBeLessThanOrEqual(slack);
      expect(Math.abs(atY * (stage.height - height) - fit.top)).toBeLessThanOrEqual(slack);
    });
  }

  test('lets go of the poster once the scene is drawn, so the lamp loads no other', async ({ page }) => {
    const posters = posterRequests(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await expect(page.locator('[data-desk]')).toHaveAttribute('data-desk-state', 'ready');
    const poster = page.locator('[data-desk-poster]');
    await expect.poll(() => poster.evaluate((element) => getComputedStyle(element).backgroundImage)).toBe('none');
    await stopControl(page, 'Lamp').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await networkIdle(page);
    expect(posters).toEqual([`/${posterPath('desk', 'light', 'avif')}`]);
  });

  test('shows an upright tablet the phone poster under the desk', async ({ page }) => {
    const posters = posterRequests(page);
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await expect(page.locator('[data-desk-stops]')).toHaveAttribute('data-placed', '');
    await expect(deskMode(page)).toHaveAttribute('data-desk-poster-kind', 'phone');
    const poster = `/${posterPath('phone', 'light', 'avif')}`;
    await expect(imagePreload(page)).toHaveAttribute('href', poster);
    await expect(page.locator('[data-desk]')).toHaveAttribute('data-desk-state', 'ready');
    expect(posters).toEqual([poster]);
  });

  test('fills the screen below the top bar, held upright to its height ratio', async ({ page }) => {
    for (const screen of SCREENS) {
      await page.setViewportSize(screen);
      await page.goto('/');
      const bar = await boxOf(page.getByRole('banner'));
      const stage = await boxOf(page.locator('[data-desk]'));
      const at = `at ${screen.width} by ${screen.height}`;
      expect(Math.abs(stage.y - (bar.y + bar.height)), `top ${at}`).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
      if (screen.height > screen.width) {
        const height = stage.width * PORTRAIT_STAGE_HEIGHT_RATIO;
        expect(Math.abs(stage.height - height), `height ${at}`).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
      } else {
        expect(Math.abs(stage.y + stage.height - screen.height), `bottom ${at}`).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
      }
    }
  });

  test(`leaves at most ${MAX_BLANK_SHARE * 100}% of an upright stage as blank wall and empty desk`, async ({
    page,
  }) => {
    const points = DESK_OBJECTS.flatMap(({ outline }) => outline);
    for (const screen of SCREENS.filter(({ width, height }) => height > width)) {
      await page.setViewportSize(screen);
      await page.goto('/');
      await expect(page.locator('[data-desk]')).toHaveAttribute('data-desk-state', 'ready');
      const box = await boxOf(page.locator('[data-desk]'));
      const stage = { width: box.width, height: box.height };
      const { top, bottom } = pointsRect(points, deskCamera(stage), stage);
      const blank = top / stage.height - SAFE_AREA.top + (1 - bottom / stage.height);
      expect(blank, `at ${screen.width} by ${screen.height}`).toBeLessThanOrEqual(MAX_BLANK_SHARE);
    }
  });

  test(`keeps the hero inside the band above the objects, ${BAND_ROOM_PX} px clear of them`, async ({ page }) => {
    for (const screen of SCREENS) {
      await page.setViewportSize(screen);
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      const stage = await boxOf(page.locator('[data-desk]'));
      const hero = await boxOf(heroRegion(page));
      const band = stage.y + stage.height * SAFE_AREA.top;
      expect(hero.y + hero.height, `at ${screen.width} by ${screen.height}`).toBeLessThanOrEqual(band - BAND_ROOM_PX);
    }
  });

  test(`keeps the name at ${NAME_MIN_PX} px or more, and ${NAME_AT_1440_PX} px or more at 1440 by 900`, async ({
    page,
  }) => {
    const nameSize = () =>
      heroRegion(page)
        .getByRole('heading', { level: 1 })
        .evaluate((name) => Number.parseFloat(getComputedStyle(name).fontSize));
    for (const screen of SCREENS) {
      await page.setViewportSize(screen);
      await page.goto('/');
      expect(await nameSize(), `at ${screen.width} by ${screen.height}`).toBeGreaterThanOrEqual(NAME_MIN_PX);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    expect(await nameSize()).toBeGreaterThanOrEqual(NAME_AT_1440_PX);
  });

  test('stacks the hero in reading order on one left edge: eyebrow, name, line, then the buttons', async ({
    page,
  }) => {
    for (const screen of SCREENS) {
      await page.setViewportSize(screen);
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      const hero = heroRegion(page);
      const rows = await Promise.all(
        [
          hero.getByText(EYEBROW),
          hero.getByRole('heading', { level: 1 }),
          hero.locator('[data-hero-rotator]'),
          hero.getByRole('link', { name: 'Résumé (PDF)' }),
        ].map(boxOf),
      );
      rows.slice(1).forEach((row, index) => {
        const above = rows[index];
        if (!above) throw new Error('Each hero row after the first has one above it');
        const at = `row ${index + 2} at ${screen.width} by ${screen.height}`;
        expect(row.y, at).toBeGreaterThanOrEqual(above.y + above.height - LAYOUT_SLACK_PX);
        expect(Math.abs(row.x - above.x), at).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
      });
    }
  });

  test('lists the objects in tour order, each a button', async ({ page }) => {
    await page.goto('/');
    for (const label of TOUR) await expect(stopControl(page, label)).toBeAttached();
    const names = await deskNav(page)
      .locator('a, button')
      .evaluateAll((items) => items.map((item) => `${item.localName} ${item.textContent?.trim()}`));
    expect(names).toEqual(TOUR.map((label) => `button ${label}`));
  });

  test('tabs through the objects in tour order', async ({ page }) => {
    await page.goto('/');
    await stopControl(page, 'Projects').focus();
    for (const label of TOUR.slice(1)) {
      await page.keyboard.press('Tab');
      await expect(stopControl(page, label)).toBeFocused();
    }
  });

  test('places each object link over its objects, at least 44 px each way', async ({ page }) => {
    for (const screen of SCREENS) {
      await page.setViewportSize(screen);
      await page.goto('/');
      const stageBox = await boxOf(page.locator('[data-desk]'));
      const stage = { width: stageBox.width, height: stageBox.height };
      const camera = deskCamera(stage);
      for (const stop of DESK_STOPS) {
        const want = stopRect(stop, camera, stage);
        const box = await boxOf(stopControl(page, stop.label));
        const at = `${stop.label} at ${screen.width} by ${screen.height}`;
        expect(Math.abs(box.x - stageBox.x - want.left), at).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
        expect(Math.abs(box.y - stageBox.y - want.top), at).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
        expect(Math.abs(box.width - (want.right - want.left)), at).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
        expect(Math.abs(box.height - (want.bottom - want.top)), at).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
        expect(Math.min(box.width, box.height), at).toBeGreaterThanOrEqual(MIN_HIT_PX - LAYOUT_SLACK_PX);
      }
    }
  });

  test('switches the theme from the lamp and says whether it is on', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    const lamp = stopControl(page, 'Lamp');
    await expect(lamp).toHaveAttribute('aria-pressed', 'false');
    await lamp.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(lamp).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('banner').getByRole('button', { name: /Lights/ }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(lamp).toHaveAttribute('aria-pressed', 'false');
  });

  test('redraws the desk at night when the lamp is clicked', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    const desk = page.locator('[data-desk]');
    await expect(desk).toHaveAttribute('data-desk-state', 'ready');
    const day = await meanLightness(desk.locator('canvas'));
    await stopControl(page, 'Lamp').click();
    await expect.poll(() => meanLightness(desk.locator('canvas'))).toBeLessThan(day * NIGHT_SHARE);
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
    const posters = posterRequests(page);
    const scripts = await scriptsOf(page, '/', networkIdle);
    await expect(deskMode(page)).toHaveAttribute('data-desk-mode', 'off');
    await expectPlainPage(page, scripts, posters);
  });

  test('a visitor asking for reduced data gets the plain page', async ({ page }) => {
    await page.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (query: string) =>
        query.includes('prefers-reduced-data') ? ({ matches: true, media: query } as MediaQueryList) : real(query);
    });
    const posters = posterRequests(page);
    const scripts = await scriptsOf(page, '/', networkIdle);
    await expect(deskMode(page)).toHaveAttribute('data-desk-mode', 'off');
    await expectPlainPage(page, scripts, posters);
  });

  test('a desktop without WebGL2 gets the plain page', async ({ page, isMobile }) => {
    test.skip(isMobile, ON_PHONES_THE_POSTER_STAYS);
    await page.addInitScript(() => delete (window as { WebGL2RenderingContext?: unknown }).WebGL2RenderingContext);
    const posters = posterRequests(page);
    const scripts = await scriptsOf(page, '/', networkIdle);
    await expect(deskMode(page)).toHaveAttribute('data-desk-mode', 'off');
    await expectPlainPage(page, scripts, posters);
  });
});

test.describe('with JavaScript off', () => {
  test.use({ javaScriptEnabled: false });

  test('shows the plain page', async ({ page }) => {
    const posters = posterRequests(page);
    await page.goto('/');
    await networkIdle(page);
    expect(await deskMode(page).getAttribute('data-desk-mode')).toBeNull();
    await expectPlainPage(page, new Map(), posters);
  });
});

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, PHONES_ONLY);

  test('shows the poster and a note, with every section below and no 3D code', async ({ page }) => {
    const posters = posterRequests(page);
    const scripts = await scriptsOf(page, '/', networkIdle);
    await expect(deskMode(page)).toHaveAttribute('data-desk-mode', 'poster');
    await expect(page.locator('[data-desk-poster]')).toBeVisible();
    const poster = `/${posterPath('phone', 'light', 'avif')}`;
    await expect(imagePreload(page)).toHaveAttribute('href', poster);
    expect(posters).toEqual([poster]);
    await expect(page.getByText(POSTER_NOTE)).toBeVisible();
    await expect(page.getByText(POSTER_NOTE).getByRole('link', { name: 'Quick view' })).toHaveAttribute(
      'href',
      '/quick/',
    );
    await expect(page.locator('[data-desk] canvas')).toBeHidden();
    await expect(deskNav(page)).toBeHidden();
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
