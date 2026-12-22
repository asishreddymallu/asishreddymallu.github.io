/**
 * Draws the desk's posters from the live scene, in both themes, into public/desk/:
 *   poster-desk-<theme>.<avif|webp>   the scene on a 2.4:1 stage, under the desk on landscape screens
 *   poster-phone-<theme>.<avif|webp>  the scene on an almost square stage, cut to 4:3, on phones
 *                                     and under the desk on upright tablets
 * each with the edges of its cut copied outwards, smoothed (POSTER_PAD in src/lib/desk/poster.ts),
 * and scripts/desk-poster-manifest.json, the fingerprint of what they were drawn from,
 * which tests/unit/desk/poster.test.ts uses to catch stale posters.
 *
 * Run with `npm run posters` (it builds the site first) after changing the scene.
 * Chromium draws the built page at one device pixel per CSS pixel, with reduced
 * motion so nothing idles, and only the canvas is kept: no hero, links, labels,
 * grain or lamp pool, which the page lays over the poster as over the scene.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { preview } from 'astro';
import sharp from 'sharp';
import {
  POSTER_KINDS,
  POSTER_PAD,
  POSTER_RENDERS,
  TOPBAR_REM,
  posterFileSize,
  posterPath,
} from '../src/lib/desk/poster.ts';
import { posterFingerprint } from '../src/lib/desk/poster-fingerprint.ts';
import { THEMES } from '../src/lib/theme.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = join(root, 'scripts/desk-poster-manifest.json');
const PORT = 4330;
const ORIGIN = `http://localhost:${PORT}`;
const READY_WAIT_MS = 60_000;
/** Chromium's default root font size, which the top bar's rem height is measured in. */
const ROOT_FONT_PX = 16;
/** Only the scene: everything else on the stage hidden, the canvas shown at once. */
const SCENE_ONLY = `
  [data-desk] > :not(canvas) { visibility: hidden !important; }
  [data-desk] > canvas { opacity: 1 !important; transition: none !important; }
`;
const AVIF = { quality: 64, effort: 9 };
const WEBP = { quality: 85, effort: 6 };
/** How far an edge is smoothed along its length before it is copied outwards, in poster pixels. */
const EDGE_SMOOTHING_SIGMA = 24;

/**
 * The stage held to the poster's size, whatever the page's own rules make of the render's window.
 * The phone poster's is almost square and a pixel taller than wide, which the page counts as
 * upright and holds to a share of its width (DeskStage.astro).
 */
const stageCss = ({ width, height }) =>
  `[data-desk] { width: ${width}px !important; height: ${height}px !important; aspect-ratio: auto !important; }`;

/** The scene on a poster's stage, in one theme, as a PNG the stage's size. */
async function drawScene(browser, kind, theme) {
  const { stage } = POSTER_RENDERS[kind];
  const page = await browser.newPage({
    viewport: { width: stage.width, height: stage.height + TOPBAR_REM * ROOT_FONT_PX },
    deviceScaleFactor: 1,
    colorScheme: theme,
    reducedMotion: 'reduce',
  });
  try {
    // In the page's own head, so the stage has its size before the scene is made for it.
    await page.route(`${ORIGIN}/`, async (route) => {
      const response = await route.fetch();
      const html = (await response.text()).replace('</head>', `<style>${stageCss(stage)}</style></head>`);
      await route.fulfill({ response, body: html });
    });
    await page.goto(`${ORIGIN}/`);
    const settled = page.locator('[data-desk][data-desk-state="ready"], [data-desk][data-desk-state="failed"]');
    await settled.waitFor({ timeout: READY_WAIT_MS });
    if ((await settled.getAttribute('data-desk-state')) !== 'ready') {
      throw new Error(`The ${kind} stage did not draw in the ${theme} theme: see the page's console.`);
    }
    const canvas = page.locator('[data-desk] > canvas');
    const box = await canvas.boundingBox();
    if (box?.width !== stage.width || box.height !== stage.height) {
      throw new Error(`The ${kind} stage is ${box?.width}x${box?.height}, not ${stage.width}x${stage.height}.`);
    }
    if ((await page.locator('html').getAttribute('data-theme')) !== theme) {
      throw new Error(`The page did not take the ${theme} theme.`);
    }
    await page.addStyleTag({ content: SCENE_ONLY });
    return await canvas.screenshot({ animations: 'disabled' });
  } finally {
    await page.close();
  }
}

/**
 * A margin `depth` deep, copied out from one line of pixels at the edge of
 * `image`, a PNG: smoothed along the line first, so the copy does not streak.
 */
async function marginFrom(image, line, depth) {
  const across = line.height === 1;
  const smoothed = await sharp(image).extract(line).blur(EDGE_SMOOTHING_SIGMA).png().toBuffer();
  const size = across ? { width: line.width, height: depth } : { width: depth, height: line.height };
  return sharp(smoothed)
    .resize({ ...size, fit: 'fill', kernel: 'nearest' })
    .png()
    .toBuffer();
}

/** `parts` laid out on a canvas of `size`: each { input, left, top }. */
function laidOut(size, parts) {
  return sharp({ create: { ...size, channels: 3, background: '#000000' } })
    .composite(parts)
    .png()
    .toBuffer();
}

/** The cut of a scene shot with its margin round it (POSTER_PAD), as a PNG the poster file's size. */
async function padded(shot, kind) {
  const { cut } = POSTER_RENDERS[kind];
  const { top, side, bottom } = POSTER_PAD[kind];
  const kept = await sharp(shot).extract(cut).png().toBuffer();
  const { width, height } = cut;
  const wide = await laidOut({ width: width + 2 * side, height }, [
    { input: await marginFrom(kept, { left: 0, top: 0, width: 1, height }, side), left: 0, top: 0 },
    { input: kept, left: side, top: 0 },
    { input: await marginFrom(kept, { left: width - 1, top: 0, width: 1, height }, side), left: side + width, top: 0 },
  ]);
  const across = width + 2 * side;
  return laidOut(posterFileSize(kind), [
    { input: await marginFrom(wide, { left: 0, top: 0, width: across, height: 1 }, top), left: 0, top: 0 },
    { input: wide, left: 0, top },
    {
      input: await marginFrom(wide, { left: 0, top: height - 1, width: across, height: 1 }, bottom),
      left: 0,
      top: top + height,
    },
  ]);
}

/** Writes a scene shot as its poster in both formats. */
async function writePoster(shot, kind, theme) {
  const poster = sharp(await padded(shot, kind));
  const size = posterFileSize(kind);
  const written = [];
  for (const [format, options] of [
    ['avif', AVIF],
    ['webp', WEBP],
  ]) {
    const path = posterPath(kind, theme, format);
    const { width, height } = await poster.clone().toFormat(format, options).toFile(join(root, 'public', path));
    if (width !== size.width || height !== size.height) {
      throw new Error(`public/${path} is ${width}x${height}, not ${size.width}x${size.height}.`);
    }
    written.push(`public/${path}`);
  }
  return written;
}

const fingerprint = posterFingerprint(root);
const server = await preview({ root, logLevel: 'error', server: { port: PORT } });
let browser;
try {
  browser = await chromium.launch();
  await mkdir(join(root, 'public/desk'), { recursive: true });
  const written = [];
  for (const kind of POSTER_KINDS) {
    for (const theme of THEMES) {
      written.push(...(await writePoster(await drawScene(browser, kind, theme), kind, theme)));
    }
  }
  await writeFile(manifestPath, `${JSON.stringify({ fingerprint }, null, 2)}\n`);
  console.info(`Wrote ${written.join(', ')} and scripts/desk-poster-manifest.json`);
} finally {
  await browser?.close();
  await server.stop();
}
