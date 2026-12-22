/**
 * Draws page 1 of the résumé PDF for the résumé panel, into public/resume/ as
 * AVIF and WebP at the size in src/lib/resume-preview.ts, and writes
 * scripts/resume-preview-manifest.json, the fingerprint of what it was drawn
 * from, which tests/unit/resume-preview.test.ts uses to catch a stale sheet.
 *
 * Run with `npm run resume-preview` after replacing the PDF. Needs Poppler's
 * pdfinfo and pdftoppm (the poppler-utils package). The page is drawn at twice
 * the size it is kept at, then shrunk, so the text keeps smooth edges.
 */
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { RESUME_PREVIEW } from '../src/lib/resume-preview.ts';
import { resumePreviewFingerprint } from '../src/lib/resume-preview-fingerprint.ts';

const run = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pdf = join(root, 'public', RESUME_PREVIEW.pdf);
const manifestPath = join(root, 'scripts/resume-preview-manifest.json');
/** How many times the kept size the page is drawn at before it is shrunk. */
const OVERSAMPLE = 2;
/** How far, in kept pixels, the page's shape may be from the kept size's before the sizes must change. */
const SHAPE_SLACK_PX = 1;
const AVIF = { quality: 60, effort: 9 };
const WEBP = { quality: 82, effort: 6 };

/** Runs one of Poppler's tools and returns what it printed, saying how to get it when it is missing. */
async function poppler(tool, args) {
  try {
    return (await run(tool, args)).stdout;
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`${tool} is missing: install Poppler (poppler-utils).`);
    throw error;
  }
}

/** Fails unless page 1 has the kept size's shape, so the sheet is never stretched. */
async function checkShape() {
  const info = await poppler('pdfinfo', [pdf]);
  const match = /Page size:\s+([\d.]+) x ([\d.]+) pts/.exec(info);
  if (!match) throw new Error(`pdfinfo found no page size in public/${RESUME_PREVIEW.pdf}.`);
  const [width, height] = [Number(match[1]), Number(match[2])];
  const fitting = Math.round((RESUME_PREVIEW.width * height) / width);
  if (Math.abs(fitting - RESUME_PREVIEW.height) > SHAPE_SLACK_PX) {
    throw new Error(
      `Page 1 is ${width} x ${height} pt, so a sheet ${RESUME_PREVIEW.width} px wide is ${fitting} px tall: ` +
        `set RESUME_PREVIEW.height in src/lib/resume-preview.ts to ${fitting}.`,
    );
  }
}

/** Page 1 drawn at OVERSAMPLE times the kept size, as a PNG. */
async function drawPage() {
  const folder = await mkdtemp(join(tmpdir(), 'resume-preview-'));
  try {
    // pdftoppm writes `<root>.png` with -singlefile; it cannot be trusted to write to stdout.
    await poppler('pdftoppm', [
      ...['-f', '1', '-l', '1', '-singlefile', '-png'],
      ...['-scale-to-x', String(RESUME_PREVIEW.width * OVERSAMPLE)],
      ...['-scale-to-y', String(RESUME_PREVIEW.height * OVERSAMPLE)],
      pdf,
      join(folder, 'page'),
    ]);
    return await readFile(join(folder, 'page.png'));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

await checkShape();
const fingerprint = resumePreviewFingerprint(root);
const page = sharp(await drawPage()).resize(RESUME_PREVIEW.width, RESUME_PREVIEW.height, {
  fit: 'fill',
  kernel: 'lanczos3',
});
await mkdir(join(root, 'public/resume'), { recursive: true });
const written = [];
for (const [format, options] of [
  ['avif', AVIF],
  ['webp', WEBP],
]) {
  const path = RESUME_PREVIEW.files[format];
  const { width, height, size } = await page.clone().toFormat(format, options).toFile(join(root, 'public', path));
  if (width !== RESUME_PREVIEW.width || height !== RESUME_PREVIEW.height) {
    throw new Error(`public/${path} is ${width}x${height}, not ${RESUME_PREVIEW.width}x${RESUME_PREVIEW.height}.`);
  }
  written.push(`public/${path} (${Math.round(size / 1024)} KiB)`);
}
await writeFile(manifestPath, `${JSON.stringify({ fingerprint }, null, 2)}\n`);
console.info(`Wrote ${written.join(', ')} and scripts/resume-preview-manifest.json`);
