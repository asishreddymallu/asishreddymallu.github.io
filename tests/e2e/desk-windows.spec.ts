/**
 * The project windows on the laptop screen (DESIGN.md §1): the page lists
 * every published project for the scene, in the site's order, and the scene
 * draws a paper window for each on the screen, in both themes. Adding a
 * project file adds a window.
 */
import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { deskCamera, project } from '../../src/lib/desk/framing';
import { LAPTOP_SCREEN } from '../../src/lib/desk/layout';
import { panelCamera, stopOf } from '../../src/lib/desk/panels';
import { SCREEN_CANVAS, screenLayout, windowDetail } from '../../src/lib/desk/windows';
import { THEMES } from '../../src/lib/theme';
import { publishedProjects } from './projects';

const ON_PHONES_THE_POSTER_STAYS = 'Phones get the poster until the mobile shelf (Phase 7)';
/** The screen the windows were laid out for: their title and one-line summary show there. */
const WIDE = { width: 1440, height: 900 } as const;
/** A pixel counts as a window's paper when it is this light in every channel, and about as red as it is blue. */
const PAPER = { least: 150, redOverBlue: 40 } as const;
/** Fewer pixels than this in a row is a stray light pixel, not a window. */
const LEAST_RUN_PX = 3;

const stage = (page: Page) => page.locator('[data-desk]');

test('lists every published project for the laptop screen, in order', async ({ page }) => {
  await page.goto('/');
  await expect(stage(page)).toHaveAttribute('data-desk-windows', String(publishedProjects.length));
  const listed = JSON.parse((await stage(page).getAttribute('data-desk-projects')) ?? 'null') as { title: string }[];
  expect(listed.map(({ title }) => title)).toEqual(publishedProjects.map(({ title }) => title));
});

/**
 * Where a point of the screen's drawing shows on the page: across its face
 * between the screen's drawn corners (top left, top right, bottom right,
 * bottom left), near enough for a screen seen almost face on.
 */
function onPage(corners: readonly { x: number; y: number }[], x: number, y: number) {
  const [topLeft, topRight, bottomRight, bottomLeft] = corners;
  if (!topLeft || !topRight || !bottomRight || !bottomLeft) throw new Error('The screen has four corners');
  const u = x / SCREEN_CANVAS.width;
  const v = y / SCREEN_CANVAS.height;
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return {
    x: mix(mix(topLeft.x, topRight.x, u), mix(bottomLeft.x, bottomRight.x, u), v),
    y: mix(mix(topLeft.y, topRight.y, u), mix(bottomLeft.y, bottomRight.y, u), v),
  };
}

test.describe('on a desktop', () => {
  test.skip(({ isMobile }) => isMobile, ON_PHONES_THE_POSTER_STAYS);

  for (const theme of THEMES) {
    test(`draws a window for each project on the laptop screen, ${theme}`, async ({ page }) => {
      await page.setViewportSize(WIDE);
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.goto('/');
      await expect(stage(page)).toHaveAttribute('data-desk-state', 'ready');
      await page.getByRole('navigation', { name: 'Desk' }).getByRole('button', { name: 'Projects', exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();

      // Where the close-up draws the screen, and down which line of it the windows' paper shows.
      const box = await stage(page).boundingBox();
      if (!box) throw new Error('The stage has no box');
      const size = { width: box.width, height: box.height };
      const camera = panelCamera(stopOf('projects'), deskCamera(size), size);
      const corners = LAPTOP_SCREEN.corners.map((corner) => project(corner, camera, size));
      const count = publishedProjects.length;
      const screenPx = Math.max(...corners.map(({ y }) => y)) - Math.min(...corners.map(({ y }) => y));
      const layout = screenLayout(count, windowDetail(count, screenPx));
      // Inside each window, left of its sticker chip: paper only.
      const across = (layout.windows[0]?.box.left ?? 0) + layout.padX / 2;
      const top = onPage(corners, across, layout.bar.bottom);
      const bottom = onPage(corners, across, SCREEN_CANVAS.height);

      // The camera lands at once with reduced motion; wait for that frame on the page.
      await expect
        .poll(async () => {
          const shot = PNG.sync.read(
            await page.screenshot({
              clip: { x: box.x + top.x, y: box.y + top.y, width: 1, height: bottom.y - top.y },
            }),
          );
          let runs = 0;
          let run = 0;
          for (let row = 0; row < shot.height; row += 1) {
            const at = row * shot.width * 4;
            const [red, green, blue] = [shot.data[at] ?? 0, shot.data[at + 1] ?? 0, shot.data[at + 2] ?? 0];
            const paper = Math.min(red, green, blue) >= PAPER.least && Math.abs(red - blue) <= PAPER.redOverBlue;
            run = paper ? run + 1 : 0;
            if (run === LEAST_RUN_PX) runs += 1;
          }
          return runs;
        })
        .toBe(count);
    });
  }
});
