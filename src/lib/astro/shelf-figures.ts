/**
 * The sticky notes' numbers the shelf's Projects still has drawn over it
 * (src/lib/desk/shelf-notes.ts): this build's numbers, the ones the desk's
 * notes roll to (live-numbers.ts), as outlines of the notes' own bold. They
 * are cut at build time from the font file the desk loads, so a phone draws
 * them without loading it, and only the digits the numbers have go into the
 * page. Covered by tests/unit/shelf-figures.test.ts and the e2e tests.
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Blob, Face, Font, Variation } from 'harfbuzzjs';
import { decompress } from 'wawoff2';
import { NOTE_FIGURE_WEIGHT, noteInks, noteNumbers } from '../desk/notes';
import { FIGURE_ADVANCE, shelfFigures } from '../desk/shelf-notes';
import { compactPath } from '../glyph-path';
import { THEMES, type Theme } from '../theme';
import { liveNumbers } from './live-numbers';

/** The font file the desk's notes set their numbers from (src/lib/fonts.ts): JetBrains Mono, 500 to 700. */
const FIGURE_FONT = 'src/assets/fonts/jetbrains-mono-500-700.woff2';
/** Decimal places the transforms keep: well under a hundredth of a pixel across a number. */
const DECIMALS = 4;

let face: Promise<Face> | null = null;

/** The notes' font, unpacked once a build. */
function figureFace(): Promise<Face> {
  face ??= readFile(resolve(FIGURE_FONT))
    .then((woff2) => decompress(woff2))
    .then((font) => new Face(new Blob(font)));
  return face;
}

/** `text`'s glyphs in the notes' font at `weight`, one advance apart, as one SVG path in font units, y up. */
export async function figureOutline(text: string, weight: number): Promise<string> {
  const font = new Font(await figureFace());
  font.setVariations([new Variation('wght', weight)]);
  return [...text]
    .map((character, index) => {
      const glyph = font.nominalGlyph(character.codePointAt(0) ?? 0);
      if (glyph === undefined) throw new Error(`The notes' font has no "${character}".`);
      return compactPath(font.glyphToJson(glyph), index * FIGURE_ADVANCE);
    })
    .join('');
}

/** One note's number, ready for the page: what it says, its outline and the transform onto the still. */
export interface DrawnFigure {
  readonly text: string;
  readonly path: string;
  readonly transform: string;
}

export interface ShelfFigureDrawings {
  readonly figures: readonly DrawnFigure[];
  /** The ink each theme's notes are printed in, which the page multiplies into the still's paper. */
  readonly inks: Readonly<Record<Theme, string>>;
}

/** This build's numbers on the still, in the notes' bold. */
export async function shelfFigureDrawings(): Promise<ShelfFigureDrawings> {
  const figures = await Promise.all(
    shelfFigures(noteNumbers(liveNumbers().codeforces)).map(async ({ text, matrix }) => ({
      text,
      path: await figureOutline(text, NOTE_FIGURE_WEIGHT),
      transform: `matrix(${matrix.map((value) => Number(value.toFixed(DECIMALS))).join(' ')})`,
    })),
  );
  const inks = Object.fromEntries(THEMES.map((theme) => [theme, noteInks(theme).ink.printed])) as Record<Theme, string>;
  return { figures, inks };
}
