/**
 * The sticky notes' numbers on the shelf's Projects still (DESIGN.md §6).
 * The stills are drawn once, from the committed numbers, but the page is
 * built each day from the day's, which the desk's notes roll to. So the still
 * is drawn with the notes' labels and not their numbers (StickyNotes.tsx),
 * and the page draws this build's numbers over it (DeskShelf.astro). This
 * says where each number goes on the still, as the scene would draw it there:
 * laid out as the notes lay it out (notes.ts), on the note's face as the
 * camera the still is drawn with sees it (shelf.ts).
 */
import { projector } from './framing.ts';
import { add, rotateEuler, type Vec3 } from './geometry.ts';
import { deskObject } from './layout.ts';
import { NOTE_SHEETS, NOTE_SIZE, NOTE_THICKNESS, stickyNoteParts } from './models.ts';
import {
  closeUpNotePx,
  NOTE_PAD,
  noteDetail,
  noteFace,
  type NoteDetail,
  type NoteFace,
  type NoteMeasure,
  type NoteNumbers,
} from './notes.ts';
import { projectsScreenPx, stopOf } from './panels.ts';
import { placePoints } from './parts.ts';
import { SHELF_STILL_STAGE, shelfCamera } from './shelf.ts';

const DEGREE = Math.PI / 180;

/** JetBrains Mono's units to its type's size. */
export const FIGURE_UNITS = 1000;
/** Every glyph's advance in it, at every weight, in its units: the notes' type is monospaced. */
export const FIGURE_ADVANCE = 600;
/** How tall its digits stand over the baseline, in its units. */
export const FIGURE_CAP_HEIGHT = 730;
/** A step across the note, as a share of its side, to read the camera's view off around a number. */
const SLOPE_STEP = 1e-3;

/** Font units, y up from the number's baseline at its first glyph's left, to the still's pixels: an SVG matrix(a b c d e f). */
export type FigureMatrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

/** One note's number on the still. */
export interface ShelfFigure {
  /** Which note: 0 the ratings, 1 the contests (NOTE_SHEETS). */
  readonly sheet: number;
  readonly text: string;
  /** Its size, and its baseline down the note, as shares of the note's side (notes.ts). */
  readonly size: number;
  readonly baseline: number;
  readonly matrix: FigureMatrix;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

/** How much each note says on the still, decided as the scene decides it (Desk.tsx), for the still's own stage. */
export function stillNoteDetail(): NoteDetail {
  return noteDetail(closeUpNotePx(projectsScreenPx(SHELF_STILL_STAGE)));
}

/** The notes' type is monospaced, so a row's width needs no browser; a line of Manrope would. */
const monoMeasure: NoteMeasure = (font, size, text) => {
  if (font === 'line') throw new Error("The shelf still's notes would show a line of Manrope, which only a browser can measure.");
  return (size * FIGURE_ADVANCE * [...text].length) / FIGURE_UNITS;
};

/** What note `sheet` shows on the still of `numbers`, laid out as the scene lays it out. */
export function stillNoteFace(sheet: number, numbers: NoteNumbers): NoteFace {
  return noteFace(sheet, numbers, stillNoteDetail(), monoMeasure);
}

/** Where a spot on note `sheet`'s face shows on the still, in its pixels: `across` and `down` the note as shares of its side. */
export function noteOnStill(sheet: number): (across: number, down: number) => Point {
  const part = stickyNoteParts()[sheet];
  if (!part) throw new Error(`There is no sticky note ${sheet}.`);
  const { at, yaw } = deskObject('sticky-notes');
  const turn: Vec3 = [part.turn[0] * DEGREE, part.turn[1] * DEGREE, part.turn[2] * DEGREE];
  const toStill = projector(shelfCamera(stopOf('projects')), SHELF_STILL_STAGE);
  return (across, down) => {
    // The printed face, its map's left edge at -x and its top at +y (shapes.ts, printOn).
    const onFace: Vec3 = [(across - 0.5) * NOTE_SIZE, (0.5 - down) * NOTE_SIZE, NOTE_THICKNESS / 2];
    const [world] = placePoints([add(rotateEuler(onFace, turn), part.at)], at, yaw);
    if (!world) throw new Error('A spot on a note has no place on the desk.');
    const { x, y } = toStill(world);
    return { x, y };
  };
}

/**
 * Each note's number of `numbers` on the still: what it says and the flat
 * transform that draws its glyphs where the camera shows them, the view's
 * own slope at the number's middle (within a pixel across it, shelf-notes.test.ts).
 */
export function shelfFigures(numbers: NoteNumbers): ShelfFigure[] {
  return NOTE_SHEETS.map((_, sheet) => {
    const row = stillNoteFace(sheet, numbers).rows.find(({ font }) => font === 'figure');
    if (!row) throw new Error(`Sticky note ${sheet} has no number.`);
    const unit = row.size / FIGURE_UNITS;
    const across = NOTE_PAD + (FIGURE_ADVANCE * row.text.length * unit) / 2;
    const down = row.baseline - (FIGURE_CAP_HEIGHT * unit) / 2;
    const onStill = noteOnStill(sheet);
    const middle = onStill(across, down);
    const slope = (from: Point, to: Point): Point => ({ x: (to.x - from.x) / (2 * SLOPE_STEP), y: (to.y - from.y) / (2 * SLOPE_STEP) });
    const right = slope(onStill(across - SLOPE_STEP, down), onStill(across + SLOPE_STEP, down));
    const lower = slope(onStill(across, down - SLOPE_STEP), onStill(across, down + SLOPE_STEP));
    const [dx, dy] = [NOTE_PAD - across, row.baseline - down];
    return {
      sheet,
      text: row.text,
      size: row.size,
      baseline: row.baseline,
      matrix: [
        right.x * unit,
        right.y * unit,
        -lower.x * unit,
        -lower.y * unit,
        middle.x + right.x * dx + lower.x * dy,
        middle.y + right.y * dx + lower.y * dy,
      ],
    };
  });
}
