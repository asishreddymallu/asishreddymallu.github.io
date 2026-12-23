/**
 * Cuts the site's fonts down to what it sets (src/lib/fonts.ts): each cut
 * from its @fontsource-variable file, to FONT_TEXT's characters, with the
 * axes it pins pinned and every other axis and OpenType feature kept (the
 * slashed zero, the optical sizes, WONK's swashes). Writes them to src/assets/fonts/,
 * their @font-face rules to src/styles/fonts.css, and the fingerprint of what
 * they were cut from to scripts/fonts-manifest.json, which a unit test checks
 * (tests/unit/fonts.test.ts). Run it with `npm run fonts` after changing a cut
 * or adding a character the copy needs.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';
import { fontFingerprint } from '../src/lib/font-fingerprint.ts';
import { FONT_CUTS, FONT_TEXT, fontFaceCss } from '../src/lib/fonts.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'src/assets/fonts');
const cssPath = join(root, 'src/styles/fonts.css');
const manifestPath = join(root, 'scripts/fonts-manifest.json');

await mkdir(outDir, { recursive: true });
const bytes = {};
for (const cut of FONT_CUTS) {
  const source = await readFile(join(root, 'node_modules', cut.source));
  const font = await subsetFont(source, FONT_TEXT, { targetFormat: 'woff2', variationAxes: cut.axes });
  await writeFile(join(outDir, cut.file), font);
  bytes[cut.file] = font.length;
  console.info(`${cut.file.padEnd(28)} ${String(source.length).padStart(7)} B -> ${String(font.length).padStart(7)} B`);
}
await writeFile(cssPath, fontFaceCss());
await writeFile(manifestPath, `${JSON.stringify({ fingerprint: fontFingerprint(root), bytes }, null, 2)}\n`);
console.info('Wrote src/assets/fonts/, src/styles/fonts.css and scripts/fonts-manifest.json');
