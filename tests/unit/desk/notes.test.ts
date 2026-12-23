/**
 * The sticky notes on the laptop's lid (DESIGN.md §1): what each says, how
 * much of it shows on a stage so nothing drawn is under 13 px in the
 * Projects close-up, that it all fits on the paper, that its ink reads on
 * it, and how long the notes take to roll from the poster's numbers.
 */
import { describe, expect, it } from 'vitest';
import { deskCamera, pointsRect } from '../../../src/lib/desk/framing';
import { LAPTOP_SCREEN } from '../../../src/lib/desk/layout';
import {
  closeUpNotePx,
  noteDetail,
  noteFace,
  noteInks,
  noteNumbers,
  notesRollMs,
  NOTE_PAD,
  parseNotes,
  type NoteDetail,
  type NoteFont,
  type NoteMeasure,
  type NoteNumbers,
} from '../../../src/lib/desk/notes';
import { panelCamera, stopOf } from '../../../src/lib/desk/panels';
import { contrast, deskColour } from '../../../src/lib/desk/palette';
import { CODEFORCES_HANDLE } from '../../../src/lib/live-numbers';
import { ROLL_MS, WHEEL_STAGGER_MS } from '../../../src/lib/odometer';
import { THEMES } from '../../../src/lib/theme';
import { MIN_SCREEN_TEXT_PX } from '../../../src/lib/desk/windows';

const NUMBERS: NoteNumbers = { maxRating: 1683, maxRank: 'expert', rating: 1579, rank: 'specialist', solved: 648, contests: 28 };

/** The extremes a note may have to hold. */
const LONGEST: NoteNumbers = {
  maxRating: 3999,
  maxRank: 'legendary grandmaster',
  rating: 3888,
  rank: 'international grandmaster',
  solved: 12_345,
  contests: 1234,
};

/**
 * Text widths in em, close to the site's fonts as Chromium measures them:
 * JetBrains Mono is 0.6 em a character; Manrope's average for these lines is about 0.49 em.
 */
const EM_PER_CHARACTER: Readonly<Record<NoteFont, number>> = { label: 0.6, figure: 0.6, line: 0.49 };
const measure: NoteMeasure = (font, size, text) => text.length * EM_PER_CHARACTER[font] * size;

const texts = (sheet: number, numbers: NoteNumbers, detail: NoteDetail) => noteFace(sheet, numbers, detail, measure).rows.map(({ text }) => text);

/** How big a note is drawn in the Projects close-up on a stage, in CSS pixels. */
function closeUpNote(width: number, height: number): number {
  const stage = { width, height };
  const camera = panelCamera(stopOf('projects'), deskCamera(stage), stage);
  const { top, bottom } = pointsRect(LAPTOP_SCREEN.corners, camera, stage);
  return closeUpNotePx(bottom - top);
}

/** The stages of the 1920x1080, 1440x900, 1280x800 and 1024x768 screens, less the top bar. */
const STAGES = { full: [1920, 1004], wide: [1440, 824], laptop: [1280, 724], small: [1024, 692] } as const;

describe('noteFace', () => {
  it('leads the first note with the best rating, then the current one', () => {
    expect(texts(0, NUMBERS, 'full')).toEqual(['Codeforces', '1683', 'max · Expert', 'now 1579', 'Specialist']);
  });

  it('gives the second note the solved problems and, as a fact of its own, the rated contests', () => {
    expect(texts(1, NUMBERS, 'full')).toEqual(['Solved', '648', 'problems', '28 rated', 'contests']);
  });

  it('says problem and contest for one of each', () => {
    expect(texts(1, { ...NUMBERS, solved: 1, contests: 1 }, 'full')).toEqual(['Solved', '1', 'problem', '1 rated contest']);
  });

  it('counts the rated contests on the second note when the solved count is left out', () => {
    expect(texts(1, { ...NUMBERS, solved: null }, 'full')).toEqual(['Contests', '28', 'rated on', 'Codeforces']);
  });

  it('keeps the label and the number where the lines would be too small, and the number alone where even the label would', () => {
    expect(texts(0, NUMBERS, 'brief')).toEqual(['Codeforces', '1683']);
    expect(texts(1, NUMBERS, 'bare')).toEqual(['648']);
  });

  it('writes a long rank as Codeforces players shorten it', () => {
    expect(texts(0, LONGEST, 'full')).toEqual(['Codeforces', '3999', 'max · LGM', 'now 3888 IGM']);
  });

  it('draws the number in ink and the label and current rating muted', () => {
    const tones = noteFace(0, NUMBERS, 'full', measure).rows.map(({ font, tone }) => `${font} ${tone}`);
    expect(tones).toEqual(['label muted', 'figure ink', 'line ink', 'line muted', 'line muted']);
  });

  it('keeps every row on the paper, inside its margins, for every detail and the longest numbers', () => {
    const details: readonly NoteDetail[] = ['full', 'brief', 'bare'];
    for (const numbers of [NUMBERS, LONGEST, { ...LONGEST, solved: null }])
      for (const detail of details)
        for (const sheet of [0, 1]) {
          const rows = noteFace(sheet, numbers, detail, measure).rows;
          for (const { font, text, size, baseline } of rows) {
            const where = `${detail} ${sheet} "${text}"`;
            expect(NOTE_PAD + measure(font, size, text), where).toBeLessThanOrEqual(1 - NOTE_PAD + 1e-9);
            expect(baseline - size * 0.75, where).toBeGreaterThanOrEqual(NOTE_PAD - 1e-9);
            expect(baseline + size * 0.25, where).toBeLessThanOrEqual(1 - NOTE_PAD + 1e-9);
          }
          const baselines = rows.map(({ baseline }) => baseline);
          expect(baselines, `${detail} ${sheet}`).toEqual([...baselines].sort((a, b) => a - b));
        }
  });
});

describe('noteDetail', () => {
  it('shows every line in the 1440 by 900 and 1920 by 1080 close-ups', () => {
    expect(noteDetail(closeUpNote(...STAGES.full))).toBe('full');
    expect(noteDetail(closeUpNote(...STAGES.wide))).toBe('full');
  });

  it('shows less where the lines would be under 13 px', () => {
    expect(noteDetail(closeUpNote(...STAGES.laptop))).toBe('brief');
    expect(noteDetail(closeUpNote(...STAGES.small))).toBe('bare');
    expect(noteDetail(1)).toBe('bare');
  });

  it('keeps every word on the notes 13 px or larger in the close-up, on every stage', () => {
    for (const [width, height] of Object.values(STAGES)) {
      const notePx = closeUpNote(width, height);
      for (const sheet of [0, 1])
        for (const { size, text } of noteFace(sheet, NUMBERS, noteDetail(notePx), measure).rows)
          expect(size * notePx, `${width}x${height} "${text}"`).toBeGreaterThanOrEqual(MIN_SCREEN_TEXT_PX);
    }
  });
});

describe('noteInks', () => {
  it('prints ink and muted ink that read on the notes at 4.5:1 or more, in both themes', () => {
    for (const theme of THEMES) {
      const paper = deskColour(theme, 'stickyNote');
      const { ink, muted } = noteInks(theme);
      expect(contrast(ink.shown, paper), `${theme} ink`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(muted.shown, paper), `${theme} muted`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('prints colours that, laid on the paper, give the ink meant', () => {
    for (const theme of THEMES) {
      const paper = deskColour(theme, 'stickyNote');
      for (const { printed, shown } of Object.values(noteInks(theme))) {
        expect(printed).toMatch(/^#[0-9A-F]{6}$/);
        const channel = (hex: string, at: number) => Number.parseInt(hex.slice(at, at + 2), 16) / 255;
        const linear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
        for (const at of [1, 3, 5])
          expect(linear(channel(paper, at)) * linear(channel(printed, at)), `${theme} ${printed}`).toBeCloseTo(linear(channel(shown, at)), 2);
      }
    }
  });
});

describe('noteNumbers and parseNotes', () => {
  it('takes what the notes show from the live numbers', () => {
    expect(
      noteNumbers({ handle: CODEFORCES_HANDLE, ...NUMBERS, fetchedAt: '2026-12-23T00:30:00Z' }),
    ).toEqual(NUMBERS);
  });

  it('reads what the page hands the scene: the poster’s numbers and today’s', () => {
    const notes = { poster: NUMBERS, now: { ...NUMBERS, solved: 655 } };
    expect(parseNotes(JSON.parse(JSON.stringify(notes)))).toEqual(notes);
  });

  it('throws, naming what is wrong, on anything else', () => {
    expect(() => parseNotes({ poster: NUMBERS })).toThrow(/now/);
    expect(() => parseNotes({ poster: NUMBERS, now: { ...NUMBERS, contests: 0 } })).toThrow(/contests/);
    expect(() => parseNotes({ poster: { ...NUMBERS, rank: 'wizard' }, now: NUMBERS })).toThrow(/rank/);
    expect(() => parseNotes('notes')).toThrow();
  });
});

describe('notesRollMs', () => {
  it('takes no time when the numbers are the poster’s', () => {
    expect(notesRollMs(NUMBERS, NUMBERS)).toBe(0);
  });

  it('rolls the wheels of a number that changed, and fades words that changed', () => {
    expect(notesRollMs(NUMBERS, { ...NUMBERS, solved: 655 })).toBe(ROLL_MS + WHEEL_STAGGER_MS);
    expect(notesRollMs(NUMBERS, { ...NUMBERS, rank: 'expert', rating: 1610 })).toBe(ROLL_MS);
    expect(notesRollMs(NUMBERS, { ...NUMBERS, solved: 1002 })).toBe(ROLL_MS);
  });
});
