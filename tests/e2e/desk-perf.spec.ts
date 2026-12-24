/**
 * Performance budgets for the desk: the JavaScript it adds to `/`, what a
 * first visit transfers and how often it draws. How it behaves on a slow CPU
 * is in desk-slow-cpu.spec.ts, which runs on its own.
 */
import { gzipSync } from 'node:zlib';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { deskCamera, screenPolygon } from '../../src/lib/desk/framing';
import { GLOW_WAVES } from '../../src/lib/desk/idle';
import { networkIdle, scriptsOf, threeScripts } from './page-scripts';

/** Gzipped JavaScript the desk may add on top of what the Quick view loads (plan, Phase 3). */
const DESK_JS_BUDGET_BYTES = 250_000;
const GZIP_LEVEL = 9;
/** The paper ball's throw, loaded the first time the ball is pointed at (src/scripts/paper-ball-throw.ts). */
const THROW_CODE = /\/paper-ball-throw\.[\w-]+\.js$/;
const ON_PHONES_THE_POSTER_STAYS = 'Phones get the poster until the mobile shelf (Phase 7)';
/** The highest pixel ratio the canvas renders at (plan: DPR cap). */
const MAX_DPR = 1.5;
/** A screen sharper than the cap. */
const SHARP_SCREEN_DPR = 2;
/** How long each count of frames runs. */
const COUNT_MS = 2000;
/** Everything a first visit to `/` may transfer (plan, Phase 3). */
const FIRST_VISIT_BUDGET_BYTES = 1_500_000;
/** What the host compresses on the way (GitHub Pages gzips text). */
const COMPRESSED_TYPES = ['text/', 'javascript', 'json', 'svg', 'xml'];
/** Long enough for the first frames, a spring or a last redraw to finish before counting. */
const SETTLE_MS = 600;
/** Layout rounds to fractions of a pixel. */
const LAYOUT_SLACK_PX = 1;
/**
 * The longest task the desk may run while it starts, on the test machine: the
 * scene is built, its shaders compiled and its first frame drawn in separate
 * short tasks, and the page never waits inside one for the GPU (plan, Phase 4a).
 */
const STARTUP_TASK_BUDGET_MS = 100;

type CountingWindow = Window & { deskFrames?: number };
interface LongTask {
  readonly start: number;
  readonly duration: number;
}
type LongTaskWindow = Window & { longTasks?: LongTask[] };

const deskReady = (page: Page) =>
  expect(page.locator('[data-desk]')).toHaveAttribute('data-desk-state', 'ready');

/**
 * Counts the frames the desk draws, as an init script: frames that clear the
 * canvas's own framebuffer (the contact shadow clears its own buffers). Clears
 * in one frame share the document timeline's time, so each frame counts once.
 */
function countDeskFrames(): void {
  const counted = window as CountingWindow;
  counted.deskFrames = 0;
  let lastFrame: unknown = null;
  const clear = WebGL2RenderingContext.prototype.clear;
  WebGL2RenderingContext.prototype.clear = function (this: WebGL2RenderingContext, mask: number) {
    const frame = document.timeline.currentTime;
    if (this.getParameter(this.FRAMEBUFFER_BINDING) === null && frame !== lastFrame) {
      lastFrame = frame;
      counted.deskFrames = (counted.deskFrames ?? 0) + 1;
    }
    clear.call(this, mask);
  };
}

/** Records every long task (over 50 ms) the page runs, as an init script. */
function recordLongTasks(): void {
  const tasks: LongTask[] = [];
  (window as LongTaskWindow).longTasks = tasks;
  new PerformanceObserver((list) => {
    for (const { startTime, duration } of list.getEntries()) tasks.push({ start: startTime, duration });
  }).observe({ type: 'longtask', buffered: true });
}

/** Bytes a visit to `path` transfers once settled, with text compressed as the host does. */
async function bytesOfVisit(page: Page, path: string, settled: (page: Page) => Promise<void>): Promise<number> {
  const sizes: Promise<number>[] = [];
  page.on('response', (response) => {
    const type = response.headers()['content-type'] ?? '';
    const compressed = COMPRESSED_TYPES.some((part) => type.includes(part));
    const size = (body: Buffer) => (compressed ? gzipSync(body, { level: GZIP_LEVEL }) : body).length;
    // A redirect has no body to count.
    sizes.push(response.body().then(size, () => 0));
  });
  await page.goto(path);
  await settled(page);
  await networkIdle(page);
  return (await Promise.all(sizes)).reduce((sum, size) => sum + size, 0);
}

async function framesIn(page: Page, ms: number): Promise<number> {
  const frames = () => page.evaluate(() => (window as CountingWindow).deskFrames ?? 0);
  const before = await frames();
  await page.waitForTimeout(ms);
  return (await frames()) - before;
}

async function openDesk(page: Page): Promise<void> {
  await page.addInitScript(countDeskFrames);
  await page.goto('/');
  await deskReady(page);
  await page.waitForTimeout(SETTLE_MS);
}

/**
 * The gzipped JavaScript `/` runs, settled by `settled`, on top of what the
 * Quick view runs, attached to the test's report as `name`.
 */
async function deskJavaScript(browser: Browser, settled: (page: Page) => Promise<void>, name: string) {
  const quick = await scriptsOf(await browser.newPage(), '/quick/', networkIdle);
  const desk = await scriptsOf(await browser.newPage(), '/', settled);
  const added = [...desk].filter(([key]) => !quick.has(key));
  const sizes = added.map(([key, body]) => ({
    script: key.startsWith('inline:') ? `inline (${body.length} B)` : key,
    gzipped: gzipSync(body, { level: GZIP_LEVEL }).length,
  }));
  const total = sizes.reduce((sum, { gzipped }) => sum + gzipped, 0);
  await test.info().attach(name, { body: JSON.stringify({ total, sizes }, null, 2), contentType: 'application/json' });
  return { total, sizes };
}

test.describe('on a desktop', () => {
  test.skip(({ isMobile }) => isMobile, ON_PHONES_THE_POSTER_STAYS);

  test(`the desk adds at most ${DESK_JS_BUDGET_BYTES / 1000} KB of gzipped JavaScript`, async ({
    browser,
  }) => {
    const { total, sizes } = await deskJavaScript(browser, deskReady, 'desk-javascript.json');
    expect(sizes.length, 'the desk loads its own JavaScript').toBeGreaterThan(0);
    expect(total, JSON.stringify(sizes)).toBeLessThanOrEqual(DESK_JS_BUDGET_BYTES);
  });

  test(`and still at most ${DESK_JS_BUDGET_BYTES / 1000} KB once the paper ball's throw has loaded`, async ({
    browser,
  }) => {
    const { total, sizes } = await deskJavaScript(
      browser,
      async (page) => {
        await deskReady(page);
        const loaded = page.waitForResponse((response) => THROW_CODE.test(new URL(response.url()).pathname));
        // Pointing at the ball loads its throw (src/components/desk/scene/paper-ball-button.ts).
        await page.locator('button[data-paper-ball]').hover();
        await loaded;
      },
      'desk-javascript-with-throw.json',
    );
    expect(sizes.filter(({ script }) => THROW_CODE.test(script)), 'the throw loaded').toHaveLength(1);
    expect(total, JSON.stringify(sizes)).toBeLessThanOrEqual(DESK_JS_BUDGET_BYTES);
  });

  test('the Quick view loads no 3D code', async ({ page }) => {
    expect(threeScripts(await scriptsOf(page, '/quick/', networkIdle))).toEqual([]);
  });
});

test.describe('how the desk starts', () => {
  test.skip(({ isMobile }) => isMobile, ON_PHONES_THE_POSTER_STAYS);

  // The poster shows while the scene starts: its shaders are compiled and its first frame drawn
  // while the canvas is still hidden, and the GPU is waited on between tasks, never in one (mount.tsx).
  test(`in tasks of at most ${STARTUP_TASK_BUDGET_MS} ms, from its 3D code loading to the scene showing`, async ({
    page,
  }) => {
    await page.addInitScript(recordLongTasks);
    const scripts = await scriptsOf(page, '/', async (opened) => {
      await deskReady(opened);
      await opened.waitForTimeout(SETTLE_MS);
    });
    const three = threeScripts(scripts);
    const { loadingFrom, tasks } = await page.evaluate(
      (paths) => ({
        loadingFrom: Math.min(
          ...performance
            .getEntriesByType('resource')
            .filter(({ name }) => paths.includes(new URL(name).pathname))
            .map(({ startTime }) => startTime),
        ),
        tasks: (window as LongTaskWindow).longTasks ?? [],
      }),
      three,
    );
    const starting = tasks.filter(({ start }) => start >= loadingFrom);
    await test.info().attach('desk-startup.json', {
      body: JSON.stringify({ loadingFrom, starting }, null, 2),
      contentType: 'application/json',
    });
    expect(three.length, 'the desk loads its 3D code').toBeGreaterThan(0);
    expect(starting.filter(({ duration }) => duration > STARTUP_TASK_BUDGET_MS), JSON.stringify(starting)).toEqual(
      [],
    );
  });
});

test(`a first visit to / transfers at most ${FIRST_VISIT_BUDGET_BYTES / 1_000_000} MB`, async ({ page, isMobile }) => {
  const bytes = await bytesOfVisit(page, '/', isMobile ? networkIdle : deskReady);
  test.info().annotations.push({ type: 'first visit', description: `${bytes} B` });
  expect(bytes).toBeLessThanOrEqual(FIRST_VISIT_BUDGET_BYTES);
});

test.describe('how often the desk draws', () => {
  test.skip(({ isMobile }) => isMobile, ON_PHONES_THE_POSTER_STAYS);

  // The screen's glow drifts in CSS on the compositor (src/lib/desk/idle.ts), so an idle desk draws nothing.
  test('not at all while idle', async ({ page }) => {
    await openDesk(page);
    expect(await framesIn(page, COUNT_MS)).toBe(0);
  });

  test('not at all while idle with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDesk(page);
    expect(await framesIn(page, COUNT_MS)).toBe(0);
  });

  test('not at all while the page is hidden', async ({ page }) => {
    await openDesk(page);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(SETTLE_MS);
    expect(await framesIn(page, COUNT_MS)).toBe(0);
  });

  test('not at all while the desk is scrolled out of view', async ({ page }) => {
    await openDesk(page);
    await page.getByRole('heading', { level: 2, name: 'Contact' }).scrollIntoViewIfNeeded();
    await expect(page.locator('[data-desk]')).not.toBeInViewport();
    await page.waitForTimeout(SETTLE_MS);
    expect(await framesIn(page, COUNT_MS)).toBe(0);
  });

  // Reduced motion stops the glow, so the resize is all that can ask for a frame.
  // Only the width changes: Chromium gives the stage a new svh height a frame
  // after a new width, a second stage size, which is drawn once too.
  test('once when its stage changes size', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDesk(page);
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('The page has no viewport');
    const drawn = () => page.evaluate(() => (window as CountingWindow).deskFrames ?? 0);
    const before = await drawn();
    await page.setViewportSize({ width: 1440, height: viewport.height });
    await page.waitForTimeout(COUNT_MS);
    expect((await drawn()) - before).toBe(1);
  });

  test('while the screen glow drifts over the drawn screen, one CSS wave per layer', async ({ page }) => {
    await openDesk(page);
    const glow = page.locator('[data-desk-glow]');
    await expect(glow).toBeVisible();
    const { stage, clip, running } = await glow.evaluate((element) => {
      const box = element.closest('[data-desk]')?.getBoundingClientRect();
      return {
        stage: { width: box?.width ?? 0, height: box?.height ?? 0 },
        clip: getComputedStyle(element).clipPath,
        running: element.getAnimations({ subtree: true }).filter(({ playState }) => playState === 'running').length,
      };
    });
    const corners = [...clip.matchAll(/(-?[\d.]+)px (-?[\d.]+)px/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) }));
    const want = screenPolygon(deskCamera(stage), stage);
    expect(corners).toHaveLength(want.length);
    want.forEach((point, i) => {
      expect(Math.abs((corners[i]?.x ?? NaN) - point.x), `corner ${i} x`).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
      expect(Math.abs((corners[i]?.y ?? NaN) - point.y), `corner ${i} y`).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
    });
    expect(running).toBe(GLOW_WAVES.length);
  });

  test('and the glow stands still with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDesk(page);
    const running = await page
      .locator('[data-desk-glow]')
      .evaluate((element) => element.getAnimations({ subtree: true }).filter(({ playState }) => playState === 'running').length);
    expect(running).toBe(0);
  });

  test(`at no more than ${MAX_DPR} device pixels per CSS pixel`, async ({ browser }) => {
    const context = await browser.newContext({ deviceScaleFactor: SHARP_SCREEN_DPR });
    const page = await context.newPage();
    await page.goto('/');
    await deskReady(page);
    const ratio = await page
      .locator('[data-desk] canvas')
      .evaluate((canvas: HTMLCanvasElement) => canvas.width / canvas.clientWidth);
    expect(ratio).toBeLessThanOrEqual(MAX_DPR + 0.01);
    expect(ratio, 'still sharper than one pixel per CSS pixel').toBeGreaterThan(1);
    await context.close();
  });
});
