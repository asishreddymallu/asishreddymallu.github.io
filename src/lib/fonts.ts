/**
 * The site's three typefaces (DESIGN.md §2), cut down to the characters its
 * copy uses, with every axis kept whole so not a pixel looks different.
 * Fraunces keeps weight, optical size, SOFT (soft in the headings and the
 * email, plain in the skill names, the case studies' next and previous links
 * and the laptop screen's titles) and WONK (the name's swashes). Narrowing an
 * axis to the weights in use would save 12.6 KB more, but HarfBuzz rounds the
 * narrowed outlines, which moves glyph edges by a fraction of a pixel; pinning
 * an axis at the font's own default changes nothing. So JetBrains Mono is two
 * files: its regular weight, pinned at that default, which is all most pages
 * and a phone's first visit set, and the whole font, loaded only where a page
 * sets it heavier (the laptop screen, the case studies' tables and diagrams).
 * scripts/subset-fonts.mjs cuts them from the @fontsource-variable files into
 * src/assets/fonts/ and writes src/styles/fonts.css from fontFaceCss();
 * tests/e2e/fonts.spec.ts checks that every character the pages draw is in
 * FONT_TEXT.
 */

/** Printable ASCII, all of it, so new copy in plain English always has its glyphs. */
const ASCII = Array.from({ length: 0x7e - 0x20 + 1 }, (_, index) => String.fromCharCode(0x20 + index)).join('');
/**
 * The few others the copy uses: a no-break space, the copyright sign, the
 * middle dot, the multiplication sign, é (Résumé), curly quotes, the en dash,
 * the ellipsis, and the shelf's two arrows.
 */
const EXTRAS = '\u00a0\u00a9\u00b7\u00d7\u00e9\u2018\u2019\u201c\u201d\u2013\u2026\u2192\u2193';

/** Every character the site's fonts carry. */
export const FONT_TEXT = ASCII + EXTRAS;

/** Axes pinned to one value, each at the font's own default; the ones not named are kept whole. */
export type FontAxes = Readonly<Record<string, number>>;

/** One font file the site serves. */
export interface FontCut {
  /** The file it is written to, in src/assets/fonts/. */
  readonly file: string;
  /** The @fontsource-variable file it is cut from, under node_modules. */
  readonly source: string;
  /** The family the styles name (tokens.css). */
  readonly family: string;
  /** The weights it serves, lightest and heaviest: @font-face's font-weight. */
  readonly weight: readonly [number, number];
  readonly axes: FontAxes;
}

const JETBRAINS_MONO = '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2';

export const FONT_CUTS: readonly FontCut[] = [
  {
    // Body copy at 400, buttons at 600, the call to action and strong text at 700.
    file: 'manrope.woff2',
    source: '@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2',
    family: 'Manrope Variable',
    weight: [400, 700],
    axes: {},
  },
  {
    // The email at 400, headings at 560, the name and the laptop screen's titles at 600.
    file: 'fraunces.woff2',
    source: '@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2',
    family: 'Fraunces Variable',
    weight: [400, 600],
    axes: {},
  },
  {
    // Labels, numbers and code: regular almost everywhere. 400 is the font's own default.
    file: 'jetbrains-mono-400.woff2',
    source: JETBRAINS_MONO,
    family: 'JetBrains Mono Variable',
    weight: [400, 400],
    axes: { wght: 400 },
  },
  {
    // The laptop screen and table heads at 500, the case studies' diagrams at 700: loaded only where they are set.
    file: 'jetbrains-mono-500-700.woff2',
    source: JETBRAINS_MONO,
    family: 'JetBrains Mono Variable',
    weight: [500, 700],
    axes: {},
  },
];

/** The @font-face rules for every cut, as src/styles/fonts.css holds them. */
export function fontFaceCss(): string {
  const rules = FONT_CUTS.map(({ file, family, weight: [lightest, heaviest] }) =>
    [
      '@font-face {',
      `  font-family: '${family}';`,
      '  font-style: normal;',
      '  font-display: swap;',
      `  font-weight: ${lightest === heaviest ? lightest : `${lightest} ${heaviest}`};`,
      `  src: url('../assets/fonts/${file}') format('woff2');`,
      '}',
    ].join('\n'),
  );
  const header = [
    '/*',
    " * The site's fonts, cut down to what it sets (src/lib/fonts.ts).",
    ' * Written by scripts/subset-fonts.mjs (npm run fonts): do not edit by hand.',
    ' */',
  ].join('\n');
  return `${[header, ...rules].join('\n\n')}\n`;
}
