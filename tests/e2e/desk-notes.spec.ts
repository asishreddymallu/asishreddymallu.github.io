/**
 * The live numbers on the desk's sticky notes (DESIGN.md §1 and §5,
 * src/components/desk/scene/StickyNotes.tsx). The scene's first frame shows
 * the numbers the poster was drawn with, so it fades in over the poster with
 * nothing changing; once it is on show (the canvas faded in, or FADE_WAIT_MS
 * after it began to, mount.tsx), the notes roll to this build's numbers if
 * they differ, and the scene is still again. With the same numbers, or under
 * reduced motion (where the first frame already shows this build's), the
 * notes draw nothing more. The page's numbers are rewritten here to differ.
 */
import { expect, test, type Page } from '@playwright/test';
import { notesRollMs, parseNotes, type NoteNumbers, type StageNotes } from '../../src/lib/desk/notes';
import { logDesk, logOf, openDesk, still } from './desk-log';

const PHONES = 'Phones show the poster and the shelf, not the scene';
/** mount.tsx's longest wait for the canvas to fade in. */
const FADE_WAIT_MS = 600;
/** How much later than its last digit lands a software-drawn roll may draw its last frame. */
const SLACK_MS = 600;
/** How long a still scene is watched for frames it should not draw. */
const WATCH_MS = 800;

type ShownWindow = Window & { deskReadyAt?: number; deskFadedAt?: number };

/** Notes when the stage turned ready and when the canvas then faded in, as an init script. */
function noteShowing(): void {
  const shown = window as ShownWindow;
  new MutationObserver(() => {
    if (shown.deskReadyAt === undefined && document.querySelector('[data-desk]')?.getAttribute('data-desk-state') === 'ready') {
      shown.deskReadyAt = performance.now();
    }
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-desk-state'] });
  addEventListener(
    'transitionend',
    (event) => {
      if (event.target instanceof HTMLCanvasElement && shown.deskReadyAt !== undefined) shown.deskFadedAt ??= performance.now();
    },
    { capture: true },
  );
}

/** When the scene went on show, by mount.tsx's rule. */
async function shownAt(page: Page): Promise<number> {
  const { readyAt, fadedAt } = await page.evaluate(() => {
    const shown = window as ShownWindow;
    return { readyAt: shown.deskReadyAt, fadedAt: shown.deskFadedAt };
  });
  if (readyAt === undefined) throw new Error('The stage never turned ready.');
  return Math.min(fadedAt ?? Number.POSITIVE_INFINITY, readyAt + FADE_WAIT_MS);
}

/** The frames the scene drew from `since` on. */
async function framesSince(page: Page, since: number): Promise<number[]> {
  const { frames } = await logOf(page);
  return frames.map(({ drawn }) => drawn).filter((drawn) => drawn >= since);
}

/** A poster drawn before a contest: a lower best and current rating, fewer problems and contests, the same ranks. */
function before(now: NoteNumbers): NoteNumbers {
  return { ...now, maxRating: now.maxRating - 25, rating: now.rating - 40, solved: now.solved === null ? null : now.solved - 12, contests: now.contests - 1 };
}

/** Serves `/` with its notes' poster numbers changed by `change`; resolves to the notes it then shows. */
async function servePoster(page: Page, change: (now: NoteNumbers) => NoteNumbers): Promise<StageNotes> {
  let served: StageNotes | undefined;
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch();
      const html = (await response.text()).replace(/data-desk-notes="([^"]*)"/, (_, attribute: string) => {
        const notes = parseNotes(JSON.parse(attribute.replaceAll('&quot;', '"')));
        served = { poster: change(notes.now), now: notes.now };
        return `data-desk-notes="${JSON.stringify(served).replaceAll('"', '&quot;')}"`;
      });
      await route.fulfill({ response, body: html });
    },
  );
  await page.addInitScript(logDesk);
  await page.addInitScript(noteShowing);
  await openDesk(page);
  if (served === undefined) throw new Error('The page had no notes to change.');
  return served;
}

test.describe('the sticky notes', () => {
  test.skip(({ isMobile }) => isMobile, PHONES);

  test('roll to this build’s numbers once the scene is on show, then the scene is still', async ({ page }) => {
    const notes = await servePoster(page, before);
    const rollMs = notesRollMs(notes.poster, notes.now);
    expect(rollMs).toBeGreaterThan(0);
    await still(page);
    const shown = await shownAt(page);
    const rolling = await framesSince(page, shown);
    expect(rolling.length, 'frames drawn as the notes roll').toBeGreaterThanOrEqual(2);
    expect(Math.max(...rolling) - shown, 'the roll ends when its last digit lands').toBeLessThanOrEqual(rollMs + SLACK_MS);
    await page.waitForTimeout(WATCH_MS);
    expect(await framesSince(page, Math.max(...rolling) + 1)).toEqual([]);
  });

  test('draw nothing more when the numbers are the poster’s', async ({ page }) => {
    const notes = await servePoster(page, (now) => now);
    expect(notesRollMs(notes.poster, notes.now)).toBe(0);
    await page.waitForTimeout(FADE_WAIT_MS + WATCH_MS);
    expect(await framesSince(page, await shownAt(page))).toEqual([]);
  });

  test('draw nothing more under reduced motion: the first frame shows this build’s numbers', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await servePoster(page, before);
    await page.waitForTimeout(FADE_WAIT_MS + WATCH_MS);
    expect(await framesSince(page, await shownAt(page))).toEqual([]);
  });
});
