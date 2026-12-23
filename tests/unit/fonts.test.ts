/**
 * The site's fonts, cut down to what it sets (src/lib/fonts.ts): every
 * printable ASCII character and the few others the copy uses, only the
 * weights the styles ask for, and the committed files and @font-face rules
 * cut from the cuts as they are now (npm run fonts).
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { tourCopy } from '../../src/data/tour';
import { fontFingerprint, FONT_INPUTS } from '../../src/lib/font-fingerprint';
import { FONT_CUTS, FONT_TEXT, fontFaceCss } from '../../src/lib/fonts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const FIRST_PRINTABLE = 0x20;
const LAST_PRINTABLE = 0x7e;

interface Manifest {
  readonly fingerprint: string;
  readonly bytes: Readonly<Record<string, number>>;
}

const manifest = (): Manifest => JSON.parse(readFileSync(join(ROOT, 'scripts/fonts-manifest.json'), 'utf8')) as Manifest;

describe('the characters the fonts carry', () => {
  it('include all of printable ASCII, each once', () => {
    for (let code = FIRST_PRINTABLE; code <= LAST_PRINTABLE; code += 1) {
      expect(FONT_TEXT, `U+${code.toString(16)}`).toContain(String.fromCharCode(code));
    }
    expect(new Set(FONT_TEXT).size).toBe([...FONT_TEXT].length);
  });

  it('include every character of the tour', () => {
    for (const { name, caption } of tourCopy) {
      for (const character of name + caption) expect(FONT_TEXT, `${character} in ${name}`).toContain(character);
    }
  });

  it('leave out the em dash (CLAUDE.md)', () => {
    expect(FONT_TEXT).not.toContain('\u2014');
  });
});

describe('the cuts', () => {
  it('serve each family its weights, from a file each, without two serving one weight', () => {
    const files = FONT_CUTS.map(({ file }) => file);
    expect(new Set(files).size).toBe(files.length);
    for (const family of new Set(FONT_CUTS.map((cut) => cut.family))) {
      const ranges = FONT_CUTS.filter((cut) => cut.family === family)
        .map((cut) => cut.weight)
        .toSorted(([a], [b]) => a - b);
      for (const [index, [lightest, heaviest]] of ranges.entries()) {
        expect(lightest).toBeLessThanOrEqual(heaviest);
        const before = ranges[index - 1];
        if (before) expect(lightest, family).toBeGreaterThan(before[1]);
      }
    }
  });

  it('serve only the weight a cut pins its weight axis at', () => {
    for (const { file, weight, axes } of FONT_CUTS) {
      const wght = axes['wght'];
      if (wght !== undefined) expect(weight, file).toEqual([wght, wght]);
    }
  });

  it('are declared in src/styles/fonts.css as fontFaceCss() writes them', () => {
    const css = fontFaceCss();
    for (const { file, family } of FONT_CUTS) {
      expect(css).toContain(`url('../assets/fonts/${file}') format('woff2')`);
      expect(css).toContain(`font-family: '${family}';`);
    }
    expect(readFileSync(join(ROOT, 'src/styles/fonts.css'), 'utf8'), 'Stale fonts.css: run npm run fonts').toBe(css);
  });
});

describe('the committed fonts', () => {
  it('were cut from the cuts and the source files as they are now', () => {
    expect(manifest().fingerprint, 'Stale fonts: run npm run fonts').toBe(fontFingerprint(ROOT));
  });

  it('are each in src/assets/fonts at the size they were cut to', () => {
    const { bytes } = manifest();
    for (const { file } of FONT_CUTS) {
      const path = join(ROOT, 'src/assets/fonts', file);
      expect(existsSync(path), file).toBe(true);
      expect(statSync(path).size, file).toBe(bytes[file]);
    }
  });

  it('are fingerprinted from files that exist', () => {
    for (const path of FONT_INPUTS) expect(existsSync(join(ROOT, path)), path).toBe(true);
    for (const { source } of FONT_CUTS) expect(existsSync(join(ROOT, 'node_modules', source)), source).toBe(true);
  });
});
