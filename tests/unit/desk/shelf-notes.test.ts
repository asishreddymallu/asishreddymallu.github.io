/**
 * The sticky notes' numbers on the shelf's Projects still (src/lib/desk/shelf-notes.ts):
 * the still is drawn with the notes' labels but not their numbers, and the
 * page draws each number over it, from this build's numbers, where the
 * scene would have drawn it. Checked against the committed stills themselves.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import committed from '../../../src/data/live-numbers.json';
import { NOTE_SHEETS } from '../../../src/lib/desk/models';
import { NOTE_ASCENT, NOTE_PAD, noteNumbers } from '../../../src/lib/desk/notes';
import { SHELF_STILL_STAGE, shelfStillPath } from '../../../src/lib/desk/shelf';
import {
  FIGURE_ADVANCE,
  FIGURE_CAP_HEIGHT,
  noteOnStill,
  shelfFigures,
  stillNoteDetail,
  stillNoteFace,
  type FigureMatrix,
} from '../../../src/lib/desk/shelf-notes';
import { parseLiveNumbers } from '../../../src/lib/live-numbers';
import { THEMES } from '../../../src/lib/theme';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const NUMBERS = noteNumbers(parseLiveNumbers(committed).codeforces);
/** How far the flat transform may stray from the camera's own view across a number, in the still's pixels. */
const FIT_SLACK_PX = 1;
/** Pixels left out round a box's edge, where the paper's own edge or the next row's antialiasing may show. */
const INSET_PX = 2;

interface Point {
  readonly x: number;
  readonly y: number;
}

const apply = ([a, b, c, d, e, f]: FigureMatrix, x: number, y: number): Point => ({ x: a * x + c * y + e, y: b * x + d * y + f });

/** A number's corners in font units: its baseline from its first glyph to its last, and its cap height. */
const figureCorners = (text: string): Point[] => {
  const right = FIGURE_ADVANCE * text.length;
  return [
    { x: 0, y: 0 },
    { x: right, y: 0 },
    { x: 0, y: FIGURE_CAP_HEIGHT },
    { x: right, y: FIGURE_CAP_HEIGHT },
  ];
};

/** The smallest pixel box round `points`, pulled in by INSET_PX. */
const boxRound = (points: readonly Point[]) => ({
  left: Math.ceil(Math.min(...points.map(({ x }) => x))) + INSET_PX,
  top: Math.ceil(Math.min(...points.map(({ y }) => y))) + INSET_PX,
  right: Math.floor(Math.max(...points.map(({ x }) => x))) - INSET_PX,
  bottom: Math.floor(Math.max(...points.map(({ y }) => y))) - INSET_PX,
});

interface Still {
  readonly data: Buffer;
  readonly width: number;
  readonly channels: number;
}

async function stillOf(theme: (typeof THEMES)[number]): Promise<Still> {
  const { data, info } = await sharp(join(ROOT, 'public', shelfStillPath('projects', theme, 1080, 'webp')))
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect(info.width).toBe(SHELF_STILL_STAGE.width);
  return { data, width: info.width, channels: info.channels };
}

/** The darkest pixel in `box` as a share of its middling one, by luminance: near 1 on bare paper, far under it where ink is. */
function darkestShare({ data, width, channels }: Still, box: ReturnType<typeof boxRound>): number {
  const lit: number[] = [];
  for (let y = box.top; y <= box.bottom; y += 1) {
    for (let x = box.left; x <= box.right; x += 1) {
      const at = (y * width + x) * channels;
      lit.push(0.2126 * (data[at] ?? 0) + 0.7152 * (data[at + 1] ?? 0) + 0.0722 * (data[at + 2] ?? 0));
    }
  }
  const sorted = [...lit].sort((a, b) => a - b);
  return (sorted[0] ?? 0) / (sorted[Math.floor(sorted.length / 2)] ?? 1);
}

describe("the shelf's Projects still", () => {
  it('shows each note at a detail with only mono type on it, which a build can lay out without a browser', () => {
    expect(['brief', 'bare']).toContain(stillNoteDetail());
  });

  it("puts the best rating on the first note and the contests on the second, from the numbers it is given", () => {
    const figures = shelfFigures(NUMBERS);
    expect(figures.map(({ sheet, text }) => [sheet, text])).toEqual([
      [0, String(NUMBERS.maxRating)],
      [1, String(NUMBERS.contests)],
    ]);
    const more = shelfFigures({ ...NUMBERS, contests: NUMBERS.contests + 1 });
    expect(more[1]?.text).toBe(String(NUMBERS.contests + 1));
  });

  it("draws each number within a pixel of where the still's camera shows that spot of its note", () => {
    for (const { sheet, text, matrix, size, baseline } of shelfFigures(NUMBERS)) {
      const onStill = noteOnStill(sheet);
      for (const corner of figureCorners(text)) {
        const drawn = apply(matrix, corner.x, corner.y);
        const seen = onStill(NOTE_PAD + (corner.x / 1000) * size, baseline - (corner.y / 1000) * size);
        expect(Math.hypot(drawn.x - seen.x, drawn.y - seen.y), `${text} at ${corner.x}, ${corner.y}`).toBeLessThan(FIT_SLACK_PX);
      }
    }
  });

  it('keeps every number on its own note, clear of the still’s edge', () => {
    expect(NOTE_SHEETS).toHaveLength(2);
    for (const { text, matrix } of shelfFigures(NUMBERS)) {
      for (const corner of figureCorners(text)) {
        const { x, y } = apply(matrix, corner.x, corner.y);
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(SHELF_STILL_STAGE.width);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(SHELF_STILL_STAGE.height);
      }
    }
  });

  for (const theme of THEMES) {
    it(`leaves the paper bare where each number goes, under labels it does print, in the ${theme} still`, async () => {
      const still = await stillOf(theme);
      for (const { sheet, text, matrix } of shelfFigures(NUMBERS)) {
        const figure = boxRound(figureCorners(text).map(({ x, y }) => apply(matrix, x, y)));
        expect(darkestShare(still, figure), `under note ${sheet + 1}'s number`).toBeGreaterThan(0.75);

        const label = stillNoteFace(sheet, NUMBERS).rows.find(({ font }) => font === 'label');
        if (!label) continue;
        const onStill = noteOnStill(sheet);
        const top = label.baseline - NOTE_ASCENT * label.size;
        const right = NOTE_PAD + (FIGURE_ADVANCE / 1000) * label.size * label.text.length;
        const corners = [onStill(NOTE_PAD, top), onStill(right, top), onStill(NOTE_PAD, label.baseline), onStill(right, label.baseline)];
        expect(darkestShare(still, boxRound(corners)), `on note ${sheet + 1}'s label`).toBeLessThan(0.6);
      }
    });
  }
});
