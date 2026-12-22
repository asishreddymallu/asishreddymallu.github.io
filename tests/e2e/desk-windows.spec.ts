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
import {
  projectWindow,
  SCREEN_CANVAS,
  screenFont,
  screenLayout,
  windowDetail,
  windowLine,
  type ScreenFont,
} from '../../src/lib/desk/windows';
import { THEMES } from '../../src/lib/theme';
import { publishedProjects } from './projects';

const ON_PHONES_THE_POSTER_STAYS = 'Phones get the poster until the mobile shelf (Phase 7)';
/** The screen the windows were laid out for: their title and one-line summary show there. */
const WIDE = { width: 1440, height: 900 } as const;
/** A pixel counts as a window's paper when it is this light in every channel, and about as red as it is blue. */
const PAPER = { least: 150, redOverBlue: 40 } as const;
/** Fewer pixels than this in a row is a stray light pixel, not a window. */
const LEAST_RUN_PX = 3;

/** Screens from a laptop's up: no window's title is cut on any of them. */
const SCREENS = [
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
] as const;

const stage = (page: Page) => page.locator('[data-desk]');

/** Where the Projects close-up draws the laptop screen on a stage: its four corners, and how tall it is. */
function projectsScreen(size: { width: number; height: number }) {
  const camera = panelCamera(stopOf('projects'), deskCamera(size), size);
  const corners = LAPTOP_SCREEN.corners.map((corner) => project(corner, camera, size));
  const ys = corners.map(({ y }) => y);
  return { corners, screenPx: Math.max(...ys) - Math.min(...ys) };
}

test('lists every published project for the laptop screen, in order, under the title its window shows', async ({
  page,
}) => {
  await page.goto('/');
  await expect(stage(page)).toHaveAttribute('data-desk-windows', String(publishedProjects.length));
  const listed = JSON.parse((await stage(page).getAttribute('data-desk-projects')) ?? 'null') as { title: string }[];
  expect(listed.map(({ title }) => title)).toEqual(publishedProjects.map((one) => projectWindow(one).title));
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

  for (const screen of SCREENS) {
    test(`cuts no window's title on a ${screen.width}x${screen.height} screen`, async ({ page }) => {
      await page.setViewportSize(screen);
      await page.goto('/');
      await expect(stage(page)).toHaveAttribute('data-desk-state', 'ready');
      const box = await stage(page).boundingBox();
      if (!box) throw new Error('The stage has no box');
      const { screenPx } = projectsScreen({ width: box.width, height: box.height });
      const windows = publishedProjects.map(projectWindow);
      const layout = screenLayout(windows.length, windowDetail(windows.length, screenPx));

      // Every word the line is made of, measured in the fonts the page drew it in.
      const words = windows.flatMap(({ title, year, sticker }) => [
        { name: 'mono' as const, px: layout.text, text: sticker.label },
        { name: 'mono' as const, px: layout.text, text: String(year) },
        { name: 'title' as const, px: layout.title, text: title },
      ]);
      const widths = await page.evaluate(async (asked) => {
        await Promise.all(asked.map(({ font }) => document.fonts.load(font)));
        const context = document.createElement('canvas').getContext('2d');
        if (!context) throw new Error('No 2D canvas to measure with');
        return asked.map(({ font, text }) => {
          context.font = font;
          return context.measureText(text).width;
        });
      }, words.map(({ name, px, text }) => ({ font: screenFont(name, px), text })));
      const measure = (name: ScreenFont, px: number, text: string): number => {
        const at = words.findIndex((word) => word.name === name && word.px === px && word.text === text);
        const width = widths[at];
        if (width === undefined) throw new Error(`Nothing measured for ${name} ${px} "${text}"`);
        return width;
      };

      for (const [index, window] of windows.entries()) {
        const place = layout.windows[index];
        if (!place) throw new Error(`No place for window ${index + 1}`);
        const { titleLeft, titleRight } = windowLine(window, place, layout, measure);
        const room = titleRight - titleLeft;
        const needs = measure('title', layout.title, window.title);
        expect(needs, `"${window.title}" needs ${needs.toFixed(1)} of the ${room.toFixed(1)} px its line has`).toBeLessThanOrEqual(room);
      }
    });
  }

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
      const { corners, screenPx } = projectsScreen(size);
      const count = publishedProjects.length;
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
