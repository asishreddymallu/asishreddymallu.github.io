/**
 * The desk on a slow machine: at 4x slower CPU it gets ready, shows every
 * hover's label within 400 ms, and once ready no frame runs more than 200 ms
 * of the page's own script. Runs in its own Playwright project, alone and after
 * the rest (playwright.config.ts), so other tests do not share the CPU it measures.
 *
 * Neither budget counts the wait for the GPU. Where WebGL is drawn in software
 * (SwiftShader, in headless Chrome and on CI), a frame's task also waits for
 * the software GPU to draw it. The CPU throttle does not slow that wait, a
 * real GPU does that work elsewhere, and on a busy runner the wait alone can
 * pass 200 ms. So:
 * - the 200 ms counts script, as the Long Animation Frames API reports it, not
 *   the whole task. The API leaves out scripts under 5 ms, so their time is not counted;
 * - the 400 ms runs from the pointer entering an object to the start of the
 *   frame that first paints its label, what the visitor sees first: the scene's
 *   script in that frame counts, its paint does not. The label is painted in
 *   the same frame as the scene's hover, so after its paint it would carry the
 *   GPU's wait too. The scene's frame is timed for the report, not held to it.
 */
import { expect, test, type Page } from '@playwright/test';

/** Long enough for the scene to fade in over its poster before anything is timed. */
const SETTLE_MS = 600;
/** How much slower than the test machine the slow-CPU budgets run (plan, Phase 3). */
const CPU_SLOWDOWN = 4;
/** A hover's label starts to show within this (CLAUDE.md: respond within 400 ms). */
const HOVER_BUDGET_MS = 400;
/** Once the desk is ready, no frame may run more of the page's own script than this (plan, Phase 3). */
const FRAME_SCRIPT_BUDGET_MS = 200;

/** What the spec reads of a long animation frame: not in TypeScript's DOM types yet. */
interface AnimationFrameEntry extends PerformanceEntry {
  readonly scripts: readonly { readonly invoker: string; readonly duration: number }[];
}

/** A long animation frame: when it started, and how long the page's own scripts ran in it, each and in all. */
interface FrameScripts {
  start: number;
  scriptMs: number;
  scripts: { invoker: string; duration: number }[];
}

interface DeskTimings {
  readyAt?: number;
  frames: FrameScripts[];
  /** Whole tasks, the GPU's wait included: reported to help read a failure, not held to the budget. */
  longTasks: { start: number; duration: number }[];
  /**
   * From the pointer entering an object to the end of the scene's first frame after it, per
   * hover, the GPU's wait included: reported, not held to the budget.
   */
  drawn: number[];
  /** From the pointer entering an object to the start of the frame that first paints its label, per hover. */
  labelVisible: number[];
}

type TimedWindow = Window & { deskTimings?: DeskTimings };

const deskReady = (page: Page) =>
  expect(page.locator('[data-desk]')).toHaveAttribute('data-desk-state', 'ready');

/**
 * Times the desk, as an init script: when it is ready, the script each long
 * animation frame ran, every long task, and for each hover how long until the
 * scene's frame is drawn and until the frame that paints the label starts. A
 * hover's clock starts when the pointer event was made, so time it spends
 * waiting for a busy page counts.
 */
function timeDesk(): void {
  const timings: DeskTimings = { frames: [], longTasks: [], drawn: [], labelVisible: [] };
  (window as TimedWindow).deskTimings = timings;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as AnimationFrameEntry[]) {
      const scripts = entry.scripts.map(({ invoker, duration }) => ({ invoker, duration }));
      const scriptMs = scripts.reduce((sum, { duration }) => sum + duration, 0);
      timings.frames.push({ start: entry.startTime, scriptMs, scripts });
    }
  }).observe({ type: 'long-animation-frame', buffered: true });
  new PerformanceObserver((list) => {
    for (const { startTime, duration } of list.getEntries()) timings.longTasks.push({ start: startTime, duration });
  }).observe({ type: 'longtask', buffered: true });
  let drawSince: number | null = null;
  let labelSince: number | null = null;
  let label = '';
  let tipWatched = false;
  // The label stays open from one object to the next, so its text says which object it names.
  // Once it is open with that text, the next frame paints it: the clock stops as that frame
  // starts, after the scene's own callback for it, which asked for its frame first.
  const watchTip = (tip: HTMLElement) =>
    new MutationObserver(() => {
      if (labelSince === null || !('open' in tip.dataset) || tip.textContent !== label) return;
      const since = labelSince;
      labelSince = null;
      requestAnimationFrame(() => timings.labelVisible.push(performance.now() - since));
    }).observe(tip, { attributes: true, childList: true, characterData: true, subtree: true });
  document.addEventListener(
    'pointerenter',
    (event) => {
      if (!(event.target instanceof HTMLElement) || !event.target.matches('[data-stop]')) return;
      drawSince = event.timeStamp;
      labelSince = event.timeStamp;
      label = event.target.textContent?.trim() ?? '';
      const tip = document.querySelector<HTMLElement>('[data-desk-tip]');
      if (tip && !tipWatched) watchTip(tip);
      tipWatched = true;
    },
    { capture: true },
  );
  new MutationObserver((_, observer) => {
    if (document.querySelector('[data-desk]')?.getAttribute('data-desk-state') !== 'ready') return;
    timings.readyAt = performance.now();
    observer.disconnect();
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-desk-state'] });
  const clear = WebGL2RenderingContext.prototype.clear;
  WebGL2RenderingContext.prototype.clear = function (this: WebGL2RenderingContext, mask: number) {
    if (drawSince !== null && this.getParameter(this.FRAMEBUFFER_BINDING) === null) {
      const since = drawSince;
      drawSince = null;
      // Runs once the task drawing this frame is done.
      setTimeout(() => timings.drawn.push(performance.now() - since));
    }
    clear.call(this, mask);
  };
}

const timingsOf = (page: Page) =>
  page.evaluate(() => (window as TimedWindow).deskTimings ?? { frames: [], longTasks: [], drawn: [], labelVisible: [] });

const slowCpuTitle =
  `at ${CPU_SLOWDOWN}x slower CPU the desk gets ready, shows each hover's label within ${HOVER_BUDGET_MS} ms ` +
  `and never runs over ${FRAME_SCRIPT_BUDGET_MS} ms of its own script in a frame`;

test(slowCpuTitle, async ({ page }) => {
  await page.addInitScript(timeDesk);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });
  await page.goto('/');
  const reportsFrames = await page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes('long-animation-frame'));
  expect(reportsFrames, 'the browser reports long animation frames, so the budget is checked at all').toBe(true);
  await deskReady(page);
  await page.waitForTimeout(SETTLE_MS);
  const [first, ...rest] = await page.locator('[data-stop]').all();
  await first?.hover();
  // The first label waits on purpose (tooltip-timing.ts); once it is open, the rest show at once.
  await expect(page.locator('[data-desk-tip][data-open]')).toBeVisible();
  for (const link of rest) await link.hover();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(SETTLE_MS);
  const { readyAt = Number.NaN, frames, longTasks, drawn, labelVisible } = await timingsOf(page);
  const framesAfterReady = frames.filter(({ start }) => start >= readyAt);
  const overBudget = framesAfterReady.filter(({ scriptMs }) => scriptMs > FRAME_SCRIPT_BUDGET_MS);
  const warmLabels = labelVisible.slice(1);
  const beforeReady = longTasks.filter(({ start }) => start < readyAt).map(({ duration }) => duration);
  const afterReady = longTasks.filter(({ start }) => start >= readyAt).map(({ duration }) => duration);
  const report = {
    readyAt,
    drawn,
    labelVisible,
    framesAfterReady,
    longestFrameScriptMs: Math.max(0, ...framesAfterReady.map(({ scriptMs }) => scriptMs)),
    longestTaskAfterReady: Math.max(0, ...afterReady),
    longestBeforeReady: Math.max(0, ...beforeReady),
  };
  await test.info().attach('slow-cpu.json', {
    body: JSON.stringify(report, null, 2),
    contentType: 'application/json',
  });
  test.info().annotations.push({ type: `ready at ${CPU_SLOWDOWN}x CPU`, description: `${Math.round(readyAt)} ms` });
  const hovers = await page.locator('[data-stop]').count();
  // The labels that showed were on time, then every hover had one: a late label reports its time.
  expect(Math.max(...warmLabels), JSON.stringify(labelVisible)).toBeLessThanOrEqual(HOVER_BUDGET_MS);
  expect(warmLabels.length, 'a label for every hover after the first').toBe(hovers - 1);
  expect(drawn.length, 'a frame for every hover').toBe(hovers);
  expect(overBudget, `frames over ${FRAME_SCRIPT_BUDGET_MS} ms of script`).toEqual([]);
});
