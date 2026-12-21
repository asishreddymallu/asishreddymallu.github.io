/**
 * The desk on a slow machine: at 4x slower CPU it gets ready, answers every
 * hover within 400 ms and never holds the page for more than 200 ms once
 * ready. Runs in its own Playwright project, alone and after the rest
 * (playwright.config.ts), so other tests do not share the CPU it measures.
 */
import { expect, test, type Page } from '@playwright/test';

/** Long enough for the scene to fade in over its poster before anything is timed. */
const SETTLE_MS = 600;
/** How much slower than the test machine the slow-CPU budgets run (plan, Phase 3). */
const CPU_SLOWDOWN = 4;
/** A hover's answer, the object lifting and glowing or its label, shows within this (CLAUDE.md). */
const HOVER_BUDGET_MS = 400;
/** Once the desk is ready, no task may hold the page longer than this (plan, Phase 3). */
const LONG_TASK_BUDGET_MS = 200;

interface DeskTimings {
  readyAt?: number;
  longTasks: { start: number; duration: number }[];
  /** From the pointer entering an object to the end of the first frame drawn after it, per hover. */
  drawn: number[];
  /** From the pointer entering an object to its label showing, per hover. */
  labelled: number[];
}

type TimedWindow = Window & { deskTimings?: DeskTimings };

const deskReady = (page: Page) =>
  expect(page.locator('[data-desk]')).toHaveAttribute('data-desk-state', 'ready');

/**
 * Times the desk, as an init script: when it is ready, every long task, and
 * for each hover how long until a frame is drawn and until the label shows.
 * A hover's clock starts when the pointer event was made, so time it spends
 * waiting for a busy page counts.
 */
function timeDesk(): void {
  const timings: DeskTimings = { longTasks: [], drawn: [], labelled: [] };
  (window as TimedWindow).deskTimings = timings;
  new PerformanceObserver((list) => {
    for (const { startTime, duration } of list.getEntries()) timings.longTasks.push({ start: startTime, duration });
  }).observe({ type: 'longtask', buffered: true });
  let drawSince: number | null = null;
  let labelSince: number | null = null;
  let label = '';
  let tipWatched = false;
  // The label stays open from one object to the next, so its text says which object it names.
  const watchTip = (tip: HTMLElement) =>
    new MutationObserver(() => {
      if (labelSince === null || !('open' in tip.dataset) || tip.textContent !== label) return;
      timings.labelled.push(performance.now() - labelSince);
      labelSince = null;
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
  page.evaluate(() => (window as TimedWindow).deskTimings ?? { longTasks: [], drawn: [], labelled: [] });

const slowCpuTitle =
  `at ${CPU_SLOWDOWN}x slower CPU the desk gets ready, answers each hover within ${HOVER_BUDGET_MS} ms ` +
  `and never holds the page over ${LONG_TASK_BUDGET_MS} ms`;

test(slowCpuTitle, async ({ page }) => {
  await page.addInitScript(timeDesk);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });
  await page.goto('/');
  await deskReady(page);
  await page.waitForTimeout(SETTLE_MS);
  const [first, ...rest] = await page.locator('[data-stop]').all();
  await first?.hover();
  // The first label waits on purpose (tooltip-timing.ts); once it is open, the rest show at once.
  await expect(page.locator('[data-desk-tip][data-open]')).toBeVisible();
  for (const link of rest) await link.hover();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(SETTLE_MS);
  const { readyAt = Number.NaN, longTasks, drawn, labelled } = await timingsOf(page);
  const afterReady = longTasks.filter(({ start }) => start >= readyAt);
  const warmLabels = labelled.slice(1);
  const beforeReady = longTasks.filter(({ start }) => start < readyAt).map(({ duration }) => duration);
  const longestBeforeReady = Math.max(0, ...beforeReady);
  const report = { readyAt, drawn, labelled, longTasksAfterReady: afterReady, longestBeforeReady };
  await test.info().attach('slow-cpu.json', {
    body: JSON.stringify(report, null, 2),
    contentType: 'application/json',
  });
  test.info().annotations.push({ type: `ready at ${CPU_SLOWDOWN}x CPU`, description: `${Math.round(readyAt)} ms` });
  expect(drawn.length, 'a frame for every hover').toBe(await page.locator('[data-stop]').count());
  expect(Math.max(...drawn), JSON.stringify(drawn)).toBeLessThanOrEqual(HOVER_BUDGET_MS);
  expect(warmLabels.length, 'a label for every hover').toBe(drawn.length - 1);
  expect(Math.max(...warmLabels), JSON.stringify(labelled)).toBeLessThanOrEqual(HOVER_BUDGET_MS);
  expect(afterReady.filter(({ duration }) => duration > LONG_TASK_BUDGET_MS)).toEqual([]);
});
