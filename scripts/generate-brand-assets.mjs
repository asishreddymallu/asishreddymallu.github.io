/**
 * Regenerates the committed brand images in public/:
 *   og.png                 1200x630 social preview, night desk palette
 *   og/<id>.png            1200x630 preview per published project: title + summary
 *   favicon.png            192x192 fallback, rendered from favicon.svg
 *   apple-touch-icon.png   180x180, square and opaque (iOS rounds it itself)
 *   favicon.ico            16, 32 and 48 px, for clients that ask for /favicon.ico
 *                          without reading the page's links; no page links it
 * and scripts/og-manifest.json, the fingerprint of what each project image
 * shows, which tests/unit/content.test.ts uses to catch a stale image.
 *
 * Run with `npm run assets` after changing favicon.svg, the palette in
 * src/styles/tokens.css, the preview copy below, or a project's title,
 * summary or team flag. The previews are drawn by Chromium from the same
 * Fontsource files the site uses, so titles are set in the real Fraunces.
 */
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { parse } from 'yaml';
import { ogFingerprint, ogImagePath } from '../src/lib/og.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'public');
const projectDir = join(root, 'src/content/projects');
const manifestPath = join(root, 'scripts/og-manifest.json');
const SITE_HOST = 'asishreddymallu.github.io';
const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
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
};

const GRAIN = encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.96 0 0 0 0 0.93 0 0 0 0 0.88 0 0 0 1 0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`,
);

const LAMP_ICON = `<svg class="lamp" viewBox="13 15 38 36" aria-hidden="true">
  <path d="M21 15h22l8 18H13l8-18Z" fill="${LAMP}"/>
  <rect x="30.5" y="33" width="3" height="15" fill="${LAMP}"/>
  <rect x="21" y="47" width="22" height="4" rx="2" fill="${LAMP}"/>
</svg>`;

/** The shared page: fonts, the night background, the lamp pool and the grain. */
function card(styles, body) {
  return `<!doctype html>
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
    position: relative; width: ${OG_WIDTH}px; height: ${OG_HEIGHT}px; overflow: hidden;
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
  h1 {
    margin: 0; font-family: 'Fraunces', serif; font-weight: 600;
    line-height: 1; letter-spacing: -0.02em; font-optical-sizing: auto;
    font-variation-settings: 'SOFT' 100, 'WONK' 0;
  }
  .mono {
    margin: 0; font-family: 'JetBrains Mono', monospace; font-size: 26px;
    font-feature-settings: 'zero' 1; color: ${LAMP};
  }
${styles}
</style>
</head>
<body>
  <div class="pool"></div>
  <div class="grain"></div>
  <div class="content">
${body}
  </div>
</body>
</html>`;
}

const siteHtml = card(
  `  .lamp { width: 76px; height: 72px; }
  h1 { font-size: 112px; }
  .line {
    margin: 28px 0 0; font-family: 'Manrope', sans-serif; font-weight: 500;
    font-size: 44px; line-height: 1.2; color: ${MUTED};
  }`,
  `    ${LAMP_ICON}
    <div>
      <h1>${OG.name}</h1>
      <p class="line">${OG.line}</p>
    </div>
    <p class="mono">${SITE_HOST}</p>`,
);

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Long titles step down a size so they still fit on two lines. */
const TITLE_SIZES = [92, 80, 68];

function projectHtml({ title, summary, team }, titleSize) {
  const label = team ? 'Case study · Team project' : 'Case study';
  return card(
    `  .top { display: flex; align-items: center; gap: 20px; }
  .lamp { width: 48px; height: 46px; }
  h1 { font-size: ${titleSize}px; text-wrap: balance; }
  .summary {
    margin: 24px 0 0; max-width: 980px; font-family: 'Manrope', sans-serif; font-weight: 500;
    font-size: 32px; line-height: 1.35; color: ${MUTED}; text-wrap: pretty;
  }
  .bottom { display: flex; justify-content: space-between; align-items: baseline; }
  .name { margin: 0; font-family: 'Manrope', sans-serif; font-weight: 600; font-size: 28px; }`,
    `    <div class="top">${LAMP_ICON}<p class="mono">${label}</p></div>
    <div>
      <h1>${escapeHtml(title)}</h1>
      <p class="summary">${escapeHtml(summary)}</p>
    </div>
    <div class="bottom"><p class="name">${OG.name}</p><p class="mono">${SITE_HOST}</p></div>`,
  );
}

/** Renders `html` and returns the PNG, after checking the brand fonts loaded. */
async function screenshot(browser, html) {
  const dir = await mkdtemp(join(tmpdir(), 'og-'));
  const htmlPath = join(dir, 'card.html');
  try {
    await writeFile(htmlPath, html);
    const page = await browser.newPage({ viewport: { width: OG_WIDTH, height: OG_HEIGHT } });
    await page.goto(pathToFileURL(htmlPath).href);
    await page.evaluate(() => document.fonts.ready);
    const loaded = await page.evaluate(() =>
      ['600 20px Fraunces', '500 20px Manrope', '400 20px "JetBrains Mono"'].every((font) =>
        document.fonts.check(font),
      ),
    );
    if (!loaded) throw new Error('A brand font did not load, so the image would use a fallback.');
    const fits = await page.evaluate(() => {
      const content = document.querySelector('.content');
      const title = document.querySelector('h1');
      const lineHeight = parseFloat(getComputedStyle(title).lineHeight);
      return content.scrollHeight <= content.clientHeight && title.offsetHeight <= lineHeight * 2.05;
    });
    const png = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: OG_WIDTH, height: OG_HEIGHT } });
    await page.close();
    return { fits, png: await sharp(png).png({ compressionLevel: 9 }).toBuffer() };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Published projects from the content files, as the site and the tests read them. */
async function publishedProjects() {
  const files = (await readdir(projectDir)).filter((file) => /\.mdx?$/.test(file));
  const projects = await Promise.all(
    files.map(async (file) => {
      const source = await readFile(join(projectDir, file), 'utf8');
      const frontmatter = /^---\n([\s\S]*?)\n---/.exec(source)?.[1];
      if (!frontmatter) throw new Error(`${file} has no frontmatter.`);
      const data = parse(frontmatter);
      return { id: file.replace(/\.mdx?$/, ''), ...data, team: data.team ?? false };
    }),
  );
  return projects.filter((project) => !project.draft).toSorted((a, b) => a.id.localeCompare(b.id));
}

async function renderProject(browser, project) {
  for (const size of TITLE_SIZES) {
    const { fits, png } = await screenshot(browser, projectHtml(project, size));
    if (fits) return png;
  }
  throw new Error(`"${project.title}" does not fit its preview image; shorten the title or summary.`);
}

async function renderOpenGraph() {
  const browser = await chromium.launch();
  try {
    const site = await screenshot(browser, siteHtml);
    await writeFile(join(publicDir, 'og.png'), site.png);

    await mkdir(join(publicDir, 'og'), { recursive: true });
    const manifest = {};
    for (const project of await publishedProjects()) {
      await writeFile(join(publicDir, ogImagePath(project.id)), await renderProject(browser, project));
      manifest[project.id] = ogFingerprint(project);
    }
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    return Object.keys(manifest);
  } finally {
    await browser.close();
  }
}

/** The sizes in favicon.ico, the ones browsers and feed readers pick from. */
const ICO_SIZES = [16, 32, 48];
/** The ICO format's header, and each image's entry in its directory, in bytes. */
const ICO_HEADER_BYTES = 6;
const ICO_ENTRY_BYTES = 16;

/** An ICO file holding PNG images (allowed since Windows Vista, read by every browser), smallest first. */
function icoOf(images) {
  const header = Buffer.alloc(ICO_HEADER_BYTES);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = ICO_HEADER_BYTES + ICO_ENTRY_BYTES * images.length;
  const entries = images.map(({ size, png }) => {
    const entry = Buffer.alloc(ICO_ENTRY_BYTES);
    entry.writeUInt8(size, 0);
    entry.writeUInt8(size, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images.map(({ png }) => png)]);
}

async function renderIcons() {
  const svg = await readFile(join(publicDir, 'favicon.svg'), 'utf8');
  const render = (source, size) => sharp(Buffer.from(source), { density: 600 }).resize(size, size);

  await render(svg, 192).png({ compressionLevel: 9 }).toFile(join(publicDir, 'favicon.png'));

  const small = await Promise.all(
    ICO_SIZES.map(async (size) => ({ size, png: await render(svg, size).png({ compressionLevel: 9 }).toBuffer() })),
  );
  await writeFile(join(publicDir, 'favicon.ico'), icoOf(small));

  // iOS rounds the corners itself and fills transparency with black, so the
  // touch icon is a full-bleed opaque square.
  const square = svg.replace('rx="14"', 'rx="0"');
  await render(square, 180)
    .flatten({ background: INK })
    .png({ compressionLevel: 9 })
    .toFile(join(publicDir, 'apple-touch-icon.png'));
}

const ids = await renderOpenGraph();
await renderIcons();
console.info(
  `Wrote public/og.png, ${ids.map((id) => `public/${ogImagePath(id)}`).join(', ')}, ` +
    'public/favicon.png, public/apple-touch-icon.png, public/favicon.ico and scripts/og-manifest.json',
);
