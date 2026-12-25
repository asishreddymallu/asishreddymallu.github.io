/**
 * Draws the live numbers on the sticky notes (src/lib/desk/notes.ts) on a
 * canvas that is the notes' map: the paper's colour is the material's, so the
 * drawing is white where paper shows, and the inks are printed over it. It
 * starts with the numbers the posters show, so the scene's first frame
 * matches the poster it fades in over; once the scene is on show (`live`),
 * a number that has changed since rolls to today's like an odometer and the
 * words round it fade across, once. Under reduced motion it starts with
 * today's numbers and nothing moves. It draws again when the theme changes,
 * when the close-up's size calls for more or less on each note, or when a
 * font that came late arrives.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CanvasTexture, SRGBColorSpace, type MeshStandardMaterial } from 'three';
import { nextTask } from '../../../lib/desk/gpu';
import { NOTE_SHEETS } from '../../../lib/desk/models';
import {
  NOTE_ASCENT,
  NOTE_CANVAS,
  NOTE_FONTS,
  NOTE_PAD,
  noteDetail,
  noteFace,
  noteFont,
  noteInks,
  notesRollMs,
  noteWordsChange,
  type NoteDetail,
  type NoteInks,
  type NoteMeasure,
  type NoteNumbers,
  type NoteRow,
  type StageNotes,
} from '../../../lib/desk/notes';
import { digitsAt, ROLL_EASE, ROLL_MS, wheelAt, wheels } from '../../../lib/odometer';
import type { Theme } from '../../../lib/theme';
import { canvasFontsReady } from './ScreenWindows';

/** Resolves once the notes' fonts are loaded, or after the screen's wait (ScreenWindows.tsx). */
export function notesFontsReady(): Promise<void> {
  return canvasFontsReady(NOTE_FONTS.map((font) => noteFont(font, 16)));
}

/** Where the paper shows: white, so the material's own colour does. */
const PAPER = '#FFFFFF';
/** How far apart a wheel's digits stand, in multiples of their size: each rolls clear of its window. */
const WHEEL_PITCH = 1.2;

interface Sheet {
  readonly context: CanvasRenderingContext2D;
  readonly texture: CanvasTexture;
}

function createSheet(): Sheet {
  const canvas = document.createElement('canvas');
  canvas.width = NOTE_CANVAS.width;
  canvas.height = NOTE_CANVAS.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The sticky notes need a 2D canvas to draw their numbers on.');
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return { context, texture };
}

/** Where a note's sheet starts on the drawing, and how big it is, in pixels. */
interface Place {
  readonly left: number;
  readonly side: number;
}

function drawRow(context: CanvasRenderingContext2D, row: NoteRow, { left, side }: Place, inks: NoteInks, alpha: number) {
  if (alpha <= 0) return;
  context.globalAlpha = alpha;
  context.font = noteFont(row.font, row.size * side);
  context.fillStyle = inks[row.tone].printed;
  context.fillText(row.text, left + NOTE_PAD * side, row.baseline * side);
  context.globalAlpha = 1;
}

/**
 * A note's number on its way from `from` to `to`, `elapsedMs` in: each digit
 * on its own wheel, seen through a window one digit tall, or faded across
 * when the two have different numbers of digits.
 */
function drawFigure(
  context: CanvasRenderingContext2D,
  [from, to]: readonly [NoteRow, NoteRow],
  elapsedMs: number,
  place: Place,
  inks: NoteInks,
) {
  const turning = from.text === to.text ? null : wheels(from.text, to.text);
  if (turning === null) {
    const fade = from.text === to.text ? 1 : ROLL_EASE(Math.min(1, elapsedMs / ROLL_MS));
    drawRow(context, from, place, inks, 1 - fade);
    drawRow(context, to, place, inks, fade);
    return;
  }
  const { left, side } = place;
  const px = to.size * side;
  const pitch = WHEEL_PITCH * px;
  const baseline = to.baseline * side;
  const top = baseline - NOTE_ASCENT * px - (pitch - px) / 2;
  context.font = noteFont('figure', px);
  context.fillStyle = inks.ink.printed;
  const cell = context.measureText('0').width;
  turning.forEach((wheel, index) => {
    const { digit, next, offset } = digitsAt(wheelAt(wheel, elapsedMs));
    const x = left + NOTE_PAD * side + index * cell;
    context.save();
    context.beginPath();
    context.rect(x, top, cell, pitch);
    context.clip();
    context.fillText(String(digit), x, baseline - offset * pitch);
    context.fillText(String(next), x, baseline + (1 - offset) * pitch);
    context.restore();
  });
}

interface NotesDrawing {
  readonly from: NoteNumbers;
  readonly to: NoteNumbers;
  /** How far into the roll from `from` to `to`, in milliseconds: 0 shows `from`. */
  readonly elapsedMs: number;
  readonly detail: NoteDetail;
  readonly inks: NoteInks;
  /** Whether the numbers are drawn, or only the words round them. */
  readonly figures: boolean;
}

/** Both notes, each on its sheet of the drawing, part way from one set of numbers to the next. */
function drawNotes(context: CanvasRenderingContext2D, { from, to, elapsedMs, detail, inks, figures }: NotesDrawing) {
  const { width, height } = NOTE_CANVAS;
  context.fillStyle = PAPER;
  context.fillRect(0, 0, width, height);
  context.textBaseline = 'alphabetic';
  context.textAlign = 'left';
  const side = height;
  const measure: NoteMeasure = (font, size, text) => {
    context.font = noteFont(font, size * side);
    return context.measureText(text).width / side;
  };
  const fade = ROLL_EASE(Math.min(1, elapsedMs / ROLL_MS));
  NOTE_SHEETS.forEach(([u0], sheet) => {
    const place = { left: u0 * width, side };
    const before = noteFace(sheet, from, detail, measure).rows;
    const after = noteFace(sheet, to, detail, measure).rows;
    const changed = noteWordsChange(sheet, from, to);
    for (const row of before) if (changed && row.font !== 'figure') drawRow(context, row, place, inks, 1 - fade);
    for (const row of after) if (row.font !== 'figure') drawRow(context, row, place, inks, changed ? fade : 1);
    const figureBefore = before.find(({ font }) => font === 'figure');
    const figureAfter = after.find(({ font }) => font === 'figure');
    if (figures && figureBefore && figureAfter) drawFigure(context, [figureBefore, figureAfter], elapsedMs, place, inks);
  });
}

interface StickyNotesProps {
  /** The numbers the posters show, and today's. */
  readonly notes: StageNotes;
  /** Whether the scene is on show, so a change since the poster rolls now. */
  readonly live: boolean;
  readonly theme: Theme;
  readonly reducedMotion: boolean;
  /** How big a note is drawn in the Projects close-up on this stage, in CSS pixels. */
  readonly notePx: number;
  /**
   * Whether the notes show their numbers. A shelf still leaves them off, and
   * the page draws this build's over it (DeskShelf.astro), so the still never
   * shows a number older than the page's.
   */
  readonly figures: boolean;
  /** The notes' material, whose map the drawing is. */
  readonly material: MeshStandardMaterial;
}

export function StickyNotes({ notes, live, theme, reducedMotion, notePx, figures, material }: StickyNotesProps) {
  const invalidate = useThree((state) => state.invalidate);
  const sheet = useMemo(createSheet, []);
  useEffect(() => () => sheet.texture.dispose(), [sheet]);

  useLayoutEffect(() => {
    material.map = sheet.texture;
    material.needsUpdate = true;
    return () => {
      material.map = null;
      material.needsUpdate = true;
    };
  }, [material, sheet]);

  // Reduced motion starts at today's numbers, so there is nothing to roll.
  const [first] = useState(() => (reducedMotion ? notes.now : notes.poster));
  const rollMs = useMemo(() => notesRollMs(first, notes.now), [first, notes.now]);
  /** When the roll started, by performance.now(); null until the scene is on show. */
  const started = useRef<number | null>(null);
  const rolling = useRef(false);
  const elapsed = useCallback(() => (started.current === null ? 0 : performance.now() - started.current), []);

  const detail = noteDetail(notePx);
  /** Paints the notes `elapsedMs` into the roll, for the next frame drawn. */
  const paint = useCallback(
    (elapsedMs: number) => {
      drawNotes(sheet.context, { from: first, to: notes.now, elapsedMs, detail, inks: noteInks(theme), figures });
      sheet.texture.needsUpdate = true;
    },
    [sheet, first, notes.now, detail, theme, figures],
  );
  const draw = useCallback(() => {
    paint(elapsed());
    invalidate();
  }, [paint, elapsed, invalidate]);

  // The first paint gets a task of its own: the scene's first commit is the desk's longest task
  // (mount.tsx), and a task queued now runs well before the first frame sends the textures to the
  // GPU (drawFirstFrame). Every later change paints at once, for the frame that shows it.
  const painted = useRef(false);
  useLayoutEffect(() => {
    if (painted.current) {
      draw();
      return;
    }
    let cancelled = false;
    void nextTask().then(() => {
      if (cancelled) return;
      painted.current = true;
      draw();
    });
    return () => {
      cancelled = true;
    };
  }, [draw]);
  useEffect(() => {
    document.fonts.addEventListener('loadingdone', draw);
    return () => document.fonts.removeEventListener('loadingdone', draw);
  }, [draw]);

  useEffect(() => {
    if (!live || started.current !== null) return;
    started.current = performance.now();
    if (rollMs === 0) return;
    rolling.current = true;
    invalidate();
  }, [live, rollMs, invalidate]);

  // Each frame of the roll paints the notes where they are by then, and asks for the next until they land.
  useFrame(() => {
    if (!rolling.current) return;
    const at = elapsed();
    paint(at);
    if (at < rollMs) invalidate();
    else rolling.current = false;
  });
  return null;
}
