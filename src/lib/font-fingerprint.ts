/**
 * What the site's font files were cut from: a fingerprint of the cuts
 * (src/lib/fonts.ts), the script that cuts them, the @fontsource-variable
 * files and the cutter's own version, kept in scripts/fonts-manifest.json when
 * the fonts are cut, so a unit test catches fonts that no longer match. Node
 * only; scripts/subset-fonts.mjs loads this file directly.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FONT_CUTS } from './fonts.ts';

/** The files the cuts are made by, from the repository's root. */
export const FONT_INPUTS: readonly string[] = ['src/lib/fonts.ts', 'scripts/subset-fonts.mjs'];
/** The packages that cut them, whose versions decide the bytes. */
const CUTTERS: readonly string[] = ['subset-font', 'harfbuzzjs'];

export function fontFingerprint(root: string): string {
  const hash = createHash('sha256');
  for (const path of FONT_INPUTS) hash.update(path).update(readFileSync(join(root, path)));
  for (const source of new Set(FONT_CUTS.map((cut) => cut.source))) {
    hash.update(source).update(readFileSync(join(root, 'node_modules', source)));
  }
  for (const name of CUTTERS) {
    const { version } = JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8')) as {
      version: string;
    };
    hash.update(`${name}@${version}`);
  }
  return hash.digest('hex');
}
