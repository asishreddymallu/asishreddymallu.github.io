/**
 * Regenerates the committed brand images in public/:
 *   og.png                 1200x630 social preview, night desk palette
 *   favicon.png            192x192 fallback, rendered from favicon.svg
 *   apple-touch-icon.png   180x180, square and opaque (iOS rounds it itself)
 *
 * Run with `npm run assets` after changing favicon.svg, the palette in
 * src/styles/tokens.css or the preview copy below. The preview is drawn by
 * Chromium from the same Fontsource files the site uses, so the name is set
 * in the real Fraunces.
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'public');
const fontFile = (family, name) =>
  pathToFileURL(join(root, 'node_modules/@fontsource-variable', family, 'files', name)).href;

// Night desk tokens (DESIGN.md section 2, src/styles/tokens.css).
const INK = '#14120F';
const TEXT = '#EFE8DA';
const MUTED = '#A39A8B';
const LAMP = '#F2A541';

const OG = {
  name: 'Asish Reddy Mallu',
  line: 'Computer Science, IIT Hyderabad',
  url: 'asishreddymallu.github.io',
};

const GRAIN = encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.96 0 0 0 0 0.93 0 0 0 0 0.88 0 0 0 1 0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`,
);

const ogHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  @font-face { font-family: 'Fraunces'; font-weight: 100 900;
    src: url('${fontFile('fraunces', 'fraunces-latin-full-normal.woff2')}') format('woff2'); }
  @font-face { font-family: 'Manrope'; font-weight: 200 800;
    src: url('${fontFile('manrope', 'manrope-latin-wght-normal.woff2')}') format('woff2'); }
  @font-face { font-family: 'JetBrains Mono'; font-weight: 100 800;
    src: url('${fontFile('jetbrains-mono', 'jetbrains-mono-latin-wght-normal.woff2')}') format('woff2'); }
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body {
    position: relative; width: 1200px; height: 630px; overflow: hidden;
    background: ${INK}; color: ${TEXT};
  }
  /* Eased pool of lamp light from the top left, as on the night desk. */
  .pool {
    position: absolute; inset: 0;
    background: radial-gradient(ellipse 90% 70% at 10% 0%,
      rgba(242,165,65,0.22) 0%, rgba(242,165,65,0.15) 22%,
      rgba(242,165,65,0.07) 45%, rgba(242,165,65,0.02) 70%, rgba(242,165,65,0) 100%);
  }
  .grain {
    position: absolute; inset: 0; opacity: 0.08;
    background-image: url("data:image/svg+xml,${GRAIN}");
  }
  .content {
    position: absolute; inset: 0; padding: 72px 88px;
    display: flex; flex-direction: column; justify-content: space-between;
  }
  .lamp { width: 76px; height: 72px; }
  h1 {
    margin: 0; font-family: 'Fraunces', serif; font-weight: 600; font-size: 112px;
    line-height: 1; letter-spacing: -0.02em; font-optical-sizing: auto;
    font-variation-settings: 'SOFT' 100, 'WONK' 0;
  }
  .line {
    margin: 28px 0 0; font-family: 'Manrope', sans-serif; font-weight: 500;
    font-size: 44px; line-height: 1.2; color: ${MUTED};
  }
  .url {
    margin: 0; font-family: 'JetBrains Mono', monospace; font-size: 26px;
    font-feature-settings: 'zero' 1; color: ${LAMP};
  }
</style>
</head>
<body>
  <div class="pool"></div>
  <div class="grain"></div>
  <div class="content">
    <svg class="lamp" viewBox="13 15 38 36" aria-hidden="true">
      <path d="M21 15h22l8 18H13l8-18Z" fill="${LAMP}"/>
      <rect x="30.5" y="33" width="3" height="15" fill="${LAMP}"/>
      <rect x="21" y="47" width="22" height="4" rx="2" fill="${LAMP}"/>
    </svg>
    <div>
      <h1>${OG.name}</h1>
      <p class="line">${OG.line}</p>
    </div>
    <p class="url">${OG.url}</p>
  </div>
</body>
</html>`;

async function renderOpenGraph() {
  const dir = await mkdtemp(join(tmpdir(), 'og-'));
  const htmlPath = join(dir, 'og.html');
  const browser = await chromium.launch();
  try {
    await writeFile(htmlPath, ogHtml);
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.goto(pathToFileURL(htmlPath).href);
    await page.evaluate(() => document.fonts.ready);
    const loaded = await page.evaluate(() =>
      ['600 20px Fraunces', '500 20px Manrope', '400 20px "JetBrains Mono"'].every((font) =>
        document.fonts.check(font),
      ),
    );
    if (!loaded) throw new Error('A brand font did not load, so the image would use a fallback.');
    const png = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 1200, height: 630 } });
    await writeFile(join(publicDir, 'og.png'), await sharp(png).png({ compressionLevel: 9 }).toBuffer());
  } finally {
    await browser.close();
    await rm(dir, { recursive: true, force: true });
  }
}

async function renderIcons() {
  const svg = await readFile(join(publicDir, 'favicon.svg'), 'utf8');
  const render = (source, size) => sharp(Buffer.from(source), { density: 600 }).resize(size, size);

  await render(svg, 192).png({ compressionLevel: 9 }).toFile(join(publicDir, 'favicon.png'));

  // iOS rounds the corners itself and fills transparency with black, so the
  // touch icon is a full-bleed opaque square.
  const square = svg.replace('rx="14"', 'rx="0"');
  await render(square, 180)
    .flatten({ background: INK })
    .png({ compressionLevel: 9 })
    .toFile(join(publicDir, 'apple-touch-icon.png'));
}

await renderOpenGraph();
await renderIcons();
console.info('Wrote public/og.png, public/favicon.png and public/apple-touch-icon.png');
