/**
 * What the tour and theme-wipe specs share: a log of every frame the scene
 * draws (and the theme it drew), key press, click and scroll, kept as an init
 * script; opening the desk; waiting for it to be still; timing a camera
 * flight from the frames; and axe at rest. As in desk-panels.spec.ts, which
 * keeps its own copies.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';

/** How long the scene must draw nothing to count as still. */
export const STILL_MS = 300;

export interface Frame {
  /** When the animation-frame callback that drew it began, on performance.now()'s clock; 0 outside one. */
  readonly began: number;
  /** When it was drawn, on the same clock. */
  readonly drawn: number;
  /** The page's theme as it was drawn. */
  readonly theme: string | undefined;
}

export interface DeskLog {
  /** Each frame the scene drew. */
  readonly frames: Frame[];
  /** When each key went down, on the same clock. */
  readonly keys: { readonly key: string; readonly at: number }[];
  /** When each click came, on the same clock. */
  readonly clicks: number[];
}

type LoggedWindow = Window & {
  deskLog?: DeskLog;
  /** The animation frames the page has asked for that have not run yet. */
  deskFramesAsked?: ReadonlySet<number>;
};

/** Logs every frame the scene draws, every key press and click, as an init script. */
export function logDesk(): void {
  const log: DeskLog = { frames: [], keys: [], clicks: [] };
  (window as LoggedWindow).deskLog = log;
  addEventListener('keydown', (event) => log.keys.push({ key: event.key, at: event.timeStamp }), { capture: true });
  addEventListener('click', (event) => log.clicks.push(event.timeStamp), { capture: true });
  // When the animation-frame callback running now began: the scene draws inside one.
  let began = 0;
  // A frame the scene asks for can come more than STILL_MS later on a busy runner: still() waits for it.
  const asked = new Set<number>();
  (window as LoggedWindow).deskFramesAsked = asked;
  const request = window.requestAnimationFrame.bind(window);
  const cancel = window.cancelAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) => {
    const id = request((time) => {
      asked.delete(id);
      began = performance.now();
      callback(time);
      began = 0;
    });
    asked.add(id);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    asked.delete(id);
    cancel(id);
  };
  const clear = WebGL2RenderingContext.prototype.clear;
  WebGL2RenderingContext.prototype.clear = function (this: WebGL2RenderingContext, mask: number) {
    // Each frame clears the screen's framebuffer once.
    if (this.getParameter(this.FRAMEBUFFER_BINDING) === null) {
      log.frames.push({ began, drawn: performance.now(), theme: document.documentElement.dataset['theme'] });
    }
    clear.call(this, mask);
  };
}

export const logOf = (page: Page): Promise<DeskLog> =>
  page.evaluate(() => (window as LoggedWindow).deskLog ?? { frames: [], keys: [], clicks: [] });

export const stage = (page: Page) => page.locator('[data-desk]');

export async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`${locator} has no box`);
  return box;
}

/** The desk drawn and faded in over its poster. */
export async function openDesk(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await expect(stage(page)).toHaveAttribute('data-desk-state', 'ready');
  await expect(page.locator('[data-desk] canvas')).toHaveCSS('opacity', '1');
}

/**
 * Waits until the scene has drawn nothing for STILL_MS and asks for no frame. A quiet spell alone
 * is not enough: on a busy runner a frame the scene has asked for can come later than STILL_MS,
 * and until it has run the scene is still moving. `timeout` defaults to expect's own.
 */
export async function still(page: Page, { timeout }: { readonly timeout?: number } = {}): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate((stillMs) => {
          const logged = window as LoggedWindow;
          return {
            framesAsked: logged.deskFramesAsked?.size ?? 0,
            quietForStillMs: performance.now() - (logged.deskLog?.frames.at(-1)?.drawn ?? 0) > stillMs,
          };
        }, STILL_MS),
      timeout === undefined ? {} : { timeout },
    )
    .toEqual({ framesAsked: 0, quietForStillMs: true });
}

export interface Flight {
  /** How long after the press the scene drew its last frame, the one the camera landed on. */
  readonly landed: number;
  /** How far into the flight, from its first frame, the frame before that one began. */
  readonly stillFlying: number;
}

/**
 * The camera's flight that a click or key press at `since` (on performance.now()'s
 * clock) set off, as the scene drew it: it lands on its first frame once its
 * time is up, so the frame before that one begins less than its time into it.
 */
export function flightAfter({ frames }: DeskLog, since: number): Flight {
  const after = frames.filter(({ drawn }) => drawn >= since);
  if (after.some(({ began }) => began !== 0 && began < since)) throw new Error('A frame after the press began before it');
  const [first] = after;
  const last = after.at(-1);
  const before = after.at(-2);
  return {
    landed: (last?.drawn ?? since) - since,
    stillFlying: first && before ? before.began - first.began : 0,
  };
}

/** Axe at rest, with motion stopped. */
export async function axeViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
}

/** Whether two boxes (as Playwright measures them) overlap. */
export function overlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
