/**
 * The guided tour (DESIGN.md §1 and §5): its stops, what each card shows and
 * offers, where a card sits beside the object's close-up, and where the "Take
 * the tour" pill sits on the stage. Pure maths and names: desk-tour.ts runs
 * the tour with them, the scene flies to each stop's close-up through the same
 * event the panels use, and the tests check both.
 */
import { tourCopy } from '../data/tour';
import { deskCamera, stopRect, type Rect, type Stage } from './desk/framing';
import { DESK_STOPS, type DeskStop } from './desk/layout';
import { panelLayout, stopOf, type PanelId } from './desk/panels';
import { rankShort, rankTitle, type CodeforcesRank } from './live-numbers';

/** Where a caption names the best Codeforces rank (src/data/tour.ts). */
const CODEFORCES = '{codeforces}';
/** The longest sentence a card or a shelf frame holds, in characters. */
const SENTENCE_MAX = 70;

/**
 * `caption` with the best Codeforces rank written in: in full, or as players
 * shorten it where the full name would make a sentence too long.
 */
export function fillCaption(caption: string, maxRank: CodeforcesRank): string {
  const full = caption.replaceAll(CODEFORCES, `Codeforces ${rankTitle(maxRank)}`);
  const fits = full.split(/(?<=[.!?])\s+/).every((sentence) => sentence.length <= SENTENCE_MAX);
  return fits ? full : caption.replaceAll(CODEFORCES, `Codeforces ${rankShort(maxRank)}`);
}

/** One stop on the tour. */
export interface TourStep {
  /** The panel the stop's object opens, and the card's "Open". */
  readonly panel: PanelId;
  /** The object's name, the card's heading. */
  readonly name: string;
  readonly caption: string;
  readonly stop: DeskStop;
  /** The stop's index in DESK_STOPS: what the scene is told to fly to. */
  readonly stopIndex: number;
}

/** The stops in order, from the laptop to the bat and ball. */
export const TOUR_STEPS: readonly TourStep[] = tourCopy.map(({ panel, name, caption }) => {
  const stop = stopOf(panel);
  return { panel, name, caption, stop, stopIndex: DESK_STOPS.indexOf(stop) };
});

const LAST = TOUR_STEPS.length - 1;

/** A caption card: as wide as this, in the panel's column, and no taller than this (its content sets its height). */
export const CARD = { width: 392, maxHeight: 320 } as const;

/** The "Take the tour" pill, in pixels: its size, and how far it stands above the bottom of the stage. */
export const PILL = { width: 160, height: 44, bottom: 16 } as const;

/** "2 of 5" for the second stop (`index` counts from 0). */
export function tourLabel(index: number): string {
  return `${index + 1} of ${TOUR_STEPS.length}`;
}

export type TourMove = 'next' | 'back';

/**
 * The step a move leads to from `index`: the next one, or null after the last
 * (the tour ends); back from the first stays on it.
 */
export function moveTour(index: number, move: TourMove): number | null {
  if (move === 'back') return Math.max(0, index - 1);
  return index < LAST ? index + 1 : null;
}

/** What a step's card shows. */
export interface TourControls {
  /** Back, which the first step has no use for. */
  readonly back: boolean;
  /** What the forward button says: Next, and Finish on the last step. */
  readonly next: 'Next' | 'Finish';
  /** What Open says: it opens the panel of the object shown. */
  readonly open: string;
  /** A "Get in touch" link, which ends the tour at the Contact panel: on the last step only. */
  readonly contact: boolean;
}

export function tourControls(index: number): TourControls {
  const label = TOUR_STEPS[index]?.stop.label ?? '';
  return {
    back: index > 0,
    next: index === LAST ? 'Finish' : 'Next',
    open: `Open ${label}`,
    contact: index === LAST,
  };
}

/**
 * Where a step's card sits on the stage: in the column its panel would take,
 * against the stage's edge on the panel's side, centred up and down. The camera
 * shows the object in the free area beside that column, so the card never covers
 * it, and Open grows the panel into the same view without moving the camera.
 * `height` is the card's own, kept inside the column.
 */
export function cardRect(stop: DeskStop, stage: Stage, height: number): Rect {
  const { side, panel } = panelLayout(stopRect(stop, deskCamera(stage), stage), stage);
  const width = Math.min(CARD.width, panel.right - panel.left);
  const tall = Math.min(height, panel.bottom - panel.top);
  const top = (panel.top + panel.bottom) / 2 - tall / 2;
  return side === 'left'
    ? { left: panel.left, top, right: panel.left + width, bottom: top + tall }
    : { left: panel.right - width, top, right: panel.right, bottom: top + tall };
}

/** Where the pill sits on a stage: bottom centre. */
export function pillRect(stage: Stage): Rect {
  const left = (stage.width - PILL.width) / 2;
  const top = stage.height - PILL.bottom - PILL.height;
  return { left, top, right: left + PILL.width, bottom: top + PILL.height };
}

/**
 * Whether the pill has room on a stage: it stands on no object's hit area. A stage under about
 * 500 px tall (a phone held sideways, a very short window) crowds the Contact phone into the
 * pill's place, and there the pill is left out rather than laid over it.
 */
export function pillClear(stage: Stage): boolean {
  const camera = deskCamera(stage);
  const pill = pillRect(stage);
  return DESK_STOPS.every((stop) => {
    const rect = stopRect(stop, camera, stage);
    return !(pill.left < rect.right && rect.left < pill.right && pill.top < rect.bottom && rect.top < pill.bottom);
  });
}
