/**
 * The sticky notes on the laptop's lid (DESIGN.md §1): the live numbers
 * (src/lib/live-numbers.ts), drawn on them as on the screen, on a canvas that
 * is the notes' map (StickyNotes.tsx). The first note leads with the best
 * rating, "max · Expert" under it and the current one below; the second has
 * the problems solved and the rated contests. How much each shows follows the
 * Projects close-up's size, so no word there is under 13 px, as the screen's
 * windows do. Shapes as shares of a note's side, so the tests and the drawing agree.
 */
import type { Theme } from '../theme.ts';
import { parseStanding, rankShort, rankTitle, type CodeforcesNumbers, type CodeforcesStanding } from '../live-numbers.ts';
import { ROLL_MS, rollMs, wheels } from '../odometer.ts';
import { LAPTOP_SCREEN_SIZE, NOTE_SHEETS, NOTE_SIZE } from './models.ts';
import { deskColour, laidOn, linearGrey, luminance, PALETTE, printedOn } from './palette.ts';
import { MIN_SCREEN_TEXT_PX } from './windows.ts';

/** What the notes show. */
export type NoteNumbers = CodeforcesStanding;

/**
 * The notes' drawing, in pixels: a square sheet for each note, side by side
 * (NOTE_SHEETS). A note is drawn at most about 330 device pixels across (a
 * 2560 px wide window's close-up, at the canvas's 1.5 pixel ratio).
 */
export const NOTE_CANVAS = { width: 512 * NOTE_SHEETS.length, height: 512 } as const;

/** The margin round a note's words, as a share of its side. */
export const NOTE_PAD = 0.07;
const ROOM = 1 - 2 * NOTE_PAD;

/**
 * How much a note shows: every line, its label and number, or its number
 * alone, as the close-up has room for at 13 px.
 */
export type NoteDetail = 'full' | 'brief' | 'bare';
const DETAILS: readonly NoteDetail[] = ['full', 'brief', 'bare'];

/** A note's three kinds of type: its label in mono, its number in bold mono, its lines in Manrope. */
export type NoteFont = 'label' | 'figure' | 'line';
export const NOTE_FONTS: readonly NoteFont[] = ['label', 'figure', 'line'];
export type NoteTone = 'ink' | 'muted';
/** How wide `text` is set in `font` at `size`, both as shares of a note's side. */
export type NoteMeasure = (font: NoteFont, size: number, text: string) => number;

/** How heavy a note's number is set: the shelf's still has its numbers drawn in this weight too (src/lib/astro/shelf-figures.ts). */
export const NOTE_FIGURE_WEIGHT = 700;

/** The site's fonts (tokens.css) as the notes set them, with the fallbacks they have there. */
const FACES: Readonly<Record<NoteFont, string>> = {
  label: '500 SIZE "JetBrains Mono Variable", ui-monospace, monospace',
  figure: `${NOTE_FIGURE_WEIGHT} SIZE "JetBrains Mono Variable", ui-monospace, monospace`,
  line: '600 SIZE "Manrope Variable", system-ui, sans-serif',
};

/** `font` as a canvas font at `px`. */
export function noteFont(font: NoteFont, px: number): string {
  return FACES[font].replace('SIZE', `${px}px`);
}

/** Each kind of type's size at each detail, as a share of a note's side; 0 where it is left out. */
const SIZES: Readonly<Record<NoteDetail, Readonly<Record<NoteFont, number>>>> = {
  full: { label: 0.104, figure: 0.27, line: 0.104 },
  brief: { label: 0.14, figure: 0.34, line: 0 },
  bare: { label: 0, figure: 0.44, line: 0 },
};
/** Space under the label, under the number, and between lines, as shares of a note's side. */
const GAPS = { label: 0.03, figure: 0.045, line: 0.016 } as const;
/** How much of a row's size is above its baseline; the rest is below. */
export const NOTE_ASCENT = 0.75;

/** One line of words on a note: what it says, in which type and tone, its size and where its baseline is. */
export interface NoteRow {
  readonly font: NoteFont;
  readonly text: string;
  readonly tone: NoteTone;
  readonly size: number;
  readonly baseline: number;
}

export interface NoteFace {
  readonly rows: readonly NoteRow[];
}

/** A run of words that may wrap: the ways it can be put, first choice first, and how many lines it may take. */
interface Words {
  readonly variants: readonly string[];
  readonly tone: NoteTone;
  readonly lines: number;
}

/** What one note says before it is laid out. */
interface NoteWords {
  readonly label: string;
  readonly figure: string;
  readonly words: readonly Words[];
}

const ranked = (write: (rank: string) => string, rank: CodeforcesStanding['rank']): string[] => [
  write(rankTitle(rank)),
  write(rankShort(rank)),
];

/** What note `sheet` says about `numbers`: the first note the ratings, the second the problems and contests. */
function noteWords(sheet: number, numbers: NoteNumbers): NoteWords {
  if (sheet === 0) {
    return {
      label: 'Codeforces',
      figure: String(numbers.maxRating),
      words: [
        { variants: ranked((rank) => `max · ${rank}`, numbers.maxRank), tone: 'ink', lines: 1 },
        { variants: ranked((rank) => `now ${numbers.rating} ${rank}`, numbers.rank), tone: 'muted', lines: 2 },
      ],
    };
  }
  const contests = `${numbers.contests} rated ${numbers.contests === 1 ? 'contest' : 'contests'}`;
  if (numbers.solved === null) {
    return {
      label: 'Contests',
      figure: String(numbers.contests),
      words: [{ variants: ['rated on Codeforces'], tone: 'ink', lines: 2 }],
    };
  }
  // Two facts, so the note does not say every problem was solved in a contest.
  return {
    label: 'Solved',
    figure: String(numbers.solved),
    words: [
      { variants: [numbers.solved === 1 ? 'problem' : 'problems'], tone: 'ink', lines: 1 },
      { variants: [contests], tone: 'muted', lines: 2 },
    ],
  };
}

/** `text` broken between words into lines that each fit the note at `size`; null if a word alone does not. */
function wrap(text: string, size: number, measure: NoteMeasure): string[] | null {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && measure('line', size, `${last} ${word}`) <= ROOM) lines[lines.length - 1] = `${last} ${word}`;
    else if (measure('line', size, word) <= ROOM) lines.push(word);
    else return null;
  }
  return lines;
}

/** The first way of putting `words` that fits in its lines, or the last way squeezed onto one line. */
function wrapWords({ variants, lines }: Words, size: number, measure: NoteMeasure): { text: string; size: number }[] {
  for (const variant of variants) {
    const wrapped = wrap(variant, size, measure);
    if (wrapped !== null && wrapped.length <= lines) return wrapped.map((text) => ({ text, size }));
  }
  const last = variants.at(-1) ?? '';
  return [{ text: last, size: fitting('line', size, last, measure) }];
}

/** A size no larger than `size` at which `text` fits across the note. */
function fitting(font: NoteFont, size: number, text: string, measure: NoteMeasure): number {
  return Math.min(size, (size * ROOM) / measure(font, size, text));
}

/** What note `sheet` (0 or 1) shows of `numbers` at `detail`, laid out and centred on it. */
export function noteFace(sheet: number, numbers: NoteNumbers, detail: NoteDetail, measure: NoteMeasure): NoteFace {
  const { label, figure, words } = noteWords(sheet, numbers);
  const sizes = SIZES[detail];
  const rows: Omit<NoteRow, 'baseline'>[] = [];
  const gaps: number[] = [];
  if (sizes.label > 0) {
    rows.push({ font: 'label', text: label, tone: 'muted', size: fitting('label', sizes.label, label, measure) });
    gaps.push(GAPS.label);
  }
  rows.push({ font: 'figure', text: figure, tone: 'ink', size: fitting('figure', sizes.figure, figure, measure) });
  if (sizes.line > 0) {
    gaps.push(GAPS.figure);
    for (const run of words) {
      for (const line of wrapWords(run, sizes.line, measure)) {
        rows.push({ font: 'line', tone: run.tone, ...line });
        gaps.push(GAPS.line);
      }
    }
  }
  const between = gaps.slice(0, rows.length - 1).reduce((sum, gap) => sum + gap, 0);
  const height = rows.reduce((sum, { size }) => sum + size, 0) + between;
  let top = NOTE_PAD + Math.max(0, ROOM - height) / 2;
  return {
    rows: rows.map((row, index) => {
      const baseline = top + NOTE_ASCENT * row.size;
      top += row.size + (gaps[index] ?? 0);
      return { ...row, baseline };
    }),
  };
}

/** How big a note is drawn, in CSS pixels, where the Projects close-up draws the screen `screenPx` tall. */
export function closeUpNotePx(screenPx: number): number {
  return (screenPx * NOTE_SIZE) / LAPTOP_SCREEN_SIZE.height;
}

/** The most a note can show with every word MIN_SCREEN_TEXT_PX or larger where it is drawn `notePx` across. */
export function noteDetail(notePx: number): NoteDetail {
  const legible = DETAILS.find((detail) => {
    const words = [SIZES[detail].label, SIZES[detail].line].filter((size) => size > 0);
    return words.every((size) => size * notePx >= MIN_SCREEN_TEXT_PX);
  });
  return legible ?? 'bare';
}

/** An ink: what is printed on the notes' drawing, and how it shows on the paper. */
export interface NoteInk {
  readonly printed: string;
  readonly shown: string;
}

export interface NoteInks {
  readonly ink: NoteInk;
  readonly muted: NoteInk;
}

/** How far the muted ink stands from the paper: over the 4.5:1 that small text needs, with room for rounding. */
const MUTED_CONTRAST = 5;

/**
 * The notes' inks in `theme`. The paper's colour is the material's, which
 * multiplies its map, so the drawing is white where the paper shows and each
 * ink is printed as itself over the paper. A note is the same pen on the
 * same paper by day and at night: the day's ink, and a muted ink that is the
 * paper's own colour, darkened.
 */
export function noteInks(theme: Theme): NoteInks {
  const paper = deskColour(theme, 'stickyNote');
  const ink = printedOn(PALETTE.light.text, paper);
  const lit = luminance(paper);
  const muted = linearGrey(((lit + 0.05) / MUTED_CONTRAST - 0.05) / lit);
  return {
    ink: { printed: ink, shown: laidOn(ink, paper) },
    muted: { printed: muted, shown: laidOn(muted, paper) },
  };
}

/** What the notes show of the live numbers. */
export function noteNumbers({ maxRating, maxRank, rating, rank, solved, contests }: CodeforcesNumbers): NoteNumbers {
  return { maxRating, maxRank, rating, rank, solved, contests };
}

/** What the page hands the scene: the numbers the posters show, and today's, which the notes roll to. */
export interface StageNotes {
  readonly poster: NoteNumbers;
  readonly now: NoteNumbers;
}

/** The notes' data from the page (data-desk-notes), checked; throws naming what is wrong. */
export function parseNotes(value: unknown): StageNotes {
  if (typeof value !== 'object' || value === null) throw new Error('The notes must be an object of numbers.');
  const read = (name: 'poster' | 'now') => {
    try {
      return parseStanding((value as Record<string, unknown>)[name]);
    } catch (error) {
      throw new Error(`The notes' ${name} numbers: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  };
  return { poster: read('poster'), now: read('now') };
}

/**
 * How long the notes take to go from `from` to `to`: a changed number rolls
 * its wheels (src/lib/odometer.ts), or fades if it has more or fewer digits;
 * changed words fade. 0 when nothing changed.
 */
export function notesRollMs(from: NoteNumbers, to: NoteNumbers): number {
  return Math.max(
    ...NOTE_SHEETS.map((_, sheet) => {
      const before = noteWords(sheet, from).figure;
      const after = noteWords(sheet, to).figure;
      const turning = wheels(before, after);
      const figure = before === after ? 0 : turning === null ? ROLL_MS : rollMs(turning);
      return Math.max(figure, noteWordsChange(sheet, from, to) ? ROLL_MS : 0);
    }),
  );
}

/** Whether the words around note `sheet`'s number differ between `from` and `to`, so they fade across. */
export function noteWordsChange(sheet: number, from: NoteNumbers, to: NoteNumbers): boolean {
  const said = (numbers: NoteNumbers) => {
    const { label, words } = noteWords(sheet, numbers);
    return [label, ...words.map(({ variants }) => variants.join('|'))].join('\n');
  };
  return said(from) !== said(to);
}
