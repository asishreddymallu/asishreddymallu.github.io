/**
 * Screenshot checks for the page background (DESIGN.md section 2):
 * paper grain in the day theme, a grainy lamp pool in the night theme.
 * Content is hidden so only the background is measured.
 */
import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Stats {
  mean: number;
  /**
   * Mean absolute difference between horizontal neighbours. A flat fill or
   * a smooth gradient scores about 0; grain scores well above it.
   */
  roughness: number;
}

// Measured at 1280x900: grain scores 1.4 to 2.8, while a flat fill scores 0
// and Chrome's dithering of a smooth gradient scores up to about 0.5.
const MIN_GRAIN_ROUGHNESS = 0.8;
// The lamp pool lifts the mean grey level under the lamp by about 13 levels.
const MIN_POOL_LIFT = 6;

const VIEWPORT = { width: 1280, height: 900 };
// The lamp sits top left; the pool fades out well before the bottom right.
const UNDER_LAMP: Region = { x: 40, y: 0, width: 360, height: 200 };
const FAR_CORNER: Region = { x: 900, y: 700, width: 340, height: 180 };

function grey(png: PNG, x: number, y: number): number {
  const i = (png.width * y + x) * 4;
  return 0.2126 * (png.data[i] ?? 0) + 0.7152 * (png.data[i + 1] ?? 0) + 0.0722 * (png.data[i + 2] ?? 0);
}

/** Grey-level mean and grain roughness of a region of a PNG screenshot. */
function regionStats(png: PNG, region: Region): Stats {
  let sum = 0;
  let steps = 0;
  let count = 0;
  for (let y = region.y; y < region.y + region.height; y++) {
    for (let x = region.x; x < region.x + region.width; x++) {
      const value = grey(png, x, y);
      sum += value;
      count++;
      if (x > region.x) steps += Math.abs(value - grey(png, x - 1, y));
    }
  }
  return { mean: sum / count, roughness: steps / (count - region.height) };
}

async function backgroundShot(page: Page, theme: 'light' | 'dark'): Promise<PNG> {
  await page.setViewportSize(VIEWPORT);
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
  await page.goto('/quick/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await page.addStyleTag({ content: 'body > * { visibility: hidden !important; }' });
  const buffer = await page.screenshot();
  await test.info().attach(`background-${theme}.png`, { body: buffer, contentType: 'image/png' });
  return PNG.sync.read(buffer);
}

test.describe('page background', () => {
  test.skip(({ isMobile }) => isMobile, 'Measured once, on the desktop viewport');

  test('shows paper grain in the day theme', async ({ page }) => {
    const png = await backgroundShot(page, 'light');
    expect(regionStats(png, UNDER_LAMP).roughness).toBeGreaterThan(MIN_GRAIN_ROUGHNESS);
    expect(regionStats(png, FAR_CORNER).roughness).toBeGreaterThan(MIN_GRAIN_ROUGHNESS);
  });

  test('shows a grainy lamp pool in the night theme', async ({ page }) => {
    const png = await backgroundShot(page, 'dark');
    const underLamp = regionStats(png, UNDER_LAMP);
    const farCorner = regionStats(png, FAR_CORNER);
    expect(underLamp.roughness, 'grain under the lamp').toBeGreaterThan(MIN_GRAIN_ROUGHNESS);
    expect(farCorner.roughness, 'grain away from the lamp').toBeGreaterThan(MIN_GRAIN_ROUGHNESS);
    // The pool is brighter under the lamp than in the far corner.
    expect(underLamp.mean - farCorner.mean, 'lamp pool').toBeGreaterThan(MIN_POOL_LIFT);
  });
});
