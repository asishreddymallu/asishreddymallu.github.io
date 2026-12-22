/**
 * The project windows on the laptop screen: one paper card per published
 * project, with its sticker chip, title and year and a one-line summary, on
 * the screen's teal, under a bar that counts them (DESIGN.md §1). The page
 * hands the scene the projects (DeskStage.astro); here is what it may hand
 * over, where each window goes on the screen's drawing, how much of each
 * project shows, and the colours. The drawing itself is in
 * src/components/desk/scene/ScreenWindows.tsx. Plain functions, so the tests
 * run them without a canvas.
 */
import type { ACCENTS } from '../schemas.ts';
import type { Theme } from '../theme.ts';
import type { Rect } from './framing.ts';
import { LAPTOP_SCREEN_SIZE, stickyNoteParts } from './models.ts';
import { contrast, deskColour, glow, oklch, PALETTE, shade } from './palette.ts';
import { partPoints } from './parts.ts';

export type WindowAccent = (typeof ACCENTS)[number];
/** The accents a sticker may have, as the project schema lists them (a test keeps the two in step). */
export const WINDOW_ACCENTS: readonly WindowAccent[] = ['lamp', 'ball', 'screen'];

/** What a window shows of its project. */
export interface ProjectWindow {
  readonly title: string;
  readonly summary: string;
  readonly year: number;
  readonly sticker: { readonly label: string; readonly accent: WindowAccent };
}

/** What a project's frontmatter gives a window (src/lib/schemas.ts), among the rest of it. */
export interface WindowSource {
  readonly title: string;
  /** The shorter title the project asks its window to show. */
  readonly windowTitle?: string | undefined;
  readonly summary: string;
  readonly year: number;
  readonly sticker: ProjectWindow['sticker'];
}

/** A title's last parenthetical, with the space before it: "MailTrace (team VERTEX)" ends in " (team VERTEX)". */
const TRAILING_PARENTHETICAL = /\s*\([^()]*\)\s*$/u;

/**
 * The title a window shows: the one its project asks for, else the project's
 * title without a parenthetical at its end, which says who built it rather
 * than what it is. A title that is nothing but a parenthetical stays whole.
 */
export function windowTitleOf(title: string, windowTitle?: string): string {
  if (windowTitle !== undefined) return windowTitle;
  return title.replace(TRAILING_PARENTHETICAL, '') || title;
}

/** What the page hands the scene for a project: its window. */
export function projectWindow({ title, windowTitle, summary, year, sticker }: WindowSource): ProjectWindow {
  return { title: windowTitleOf(title, windowTitle), summary, year, sticker };
}

type Fields = Readonly<Record<string, unknown>>;

const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null;
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const isAccent = (value: unknown): value is WindowAccent => WINDOW_ACCENTS.some((accent) => accent === value);

function readWindow(value: unknown, at: number): ProjectWindow {
  const wrong = (what: string) => new Error(`Window ${at}: ${what}.`);
  if (!isFields(value)) throw wrong('expected a project, with a title, summary, year and sticker');
  const { title, summary, year, sticker } = value;
  if (!isText(title)) throw wrong('the title must be text');
  if (typeof summary !== 'string') throw wrong('the summary must be text');
  if (typeof year !== 'number' || !Number.isInteger(year)) throw wrong('the year must be a whole number');
  if (!isFields(sticker) || !isText(sticker['label'])) throw wrong('the sticker needs a label');
  const { label, accent } = sticker;
  if (!isAccent(accent)) throw wrong(`the sticker's accent must be one of ${WINDOW_ACCENTS.join(', ')}`);
  return { title, summary, year, sticker: { label: String(label), accent } };
}

/**
 * The windows the page hands the scene, checked, in order. Throws, naming the
 * window and what is wrong, on anything else: the desk then stays on its poster.
 */
export function parseWindows(value: unknown): ProjectWindow[] {
  if (!Array.isArray(value)) throw new Error('The laptop screen expected a list of projects.');
  return value.map((window: unknown, index) => readWindow(window, index + 1));
}

// ---- Where the windows go ----

/** The screen's drawing, in pixels: 1024 across, the screen's own shape. */
export const SCREEN_CANVAS = {
  width: 1024,
  height: Math.round((1024 * LAPTOP_SCREEN_SIZE.height) / LAPTOP_SCREEN_SIZE.width),
} as const;

/**
 * How much of the screen's width, from its left edge, the sticky notes stuck
 * over its right edge leave clear: the windows keep to it, so no year or
 * word hides under a note.
 */
export const SCREEN_CLEAR = (() => {
  const notesLeft = Math.min(...stickyNoteParts().flatMap((part) => partPoints(part).map(([x]) => x)));
  return (notesLeft + LAPTOP_SCREEN_SIZE.width / 2) / LAPTOP_SCREEN_SIZE.width;
})();

/** The smallest text on the screen, in CSS pixels where the close-up draws it (DESIGN.md: never thin, small text). */
export const MIN_SCREEN_TEXT_PX = 13;

/** What each window shows: its title and a line of summary, or its title alone. Its sticker chip shows in both. */
export type WindowDetail = 'summary' | 'title';
const DETAILS: readonly WindowDetail[] = ['summary', 'title'];

/**
 * The layout's measures, in multiples of its smallest text. The title is set
 * larger than the rest when the summary shows; its line also holds the chip.
 */
const UNITS = {
  bar: 1.7,
  /** Between the bar and the first window, between windows, and below the last. */
  barGap: 0.4,
  gap: 0.35,
  bottom: 0.4,
  /** Left of the windows, and between their right edge and the notes. */
  margin: 0.4,
  /** Inside each window, above and below its lines, and at its sides. */
  padY: 0.45,
  padX: 0.5,
  titleLine: 1.5,
  /** The title's size over the smallest text's, when the summary shows under it. */
  title: 1.2,
  summaryGap: 0.15,
  summaryLine: 1.3,
} as const;

/** The largest the smallest text grows when only a few projects share the screen: a twentieth of its width. */
const MAX_TEXT = SCREEN_CANVAS.width / 20;

function windowHeight(detail: WindowDetail): number {
  const lines = detail === 'summary' ? UNITS.titleLine + UNITS.summaryGap + UNITS.summaryLine : UNITS.titleLine;
  return 2 * UNITS.padY + lines;
}

/** How tall the bar and `count` windows stand, in multiples of the smallest text. */
function stackHeight(count: number, detail: WindowDetail): number {
  return UNITS.bar + UNITS.barGap + count * windowHeight(detail) + Math.max(0, count - 1) * UNITS.gap + UNITS.bottom;
}

/** The size of the smallest text that fits `count` windows on the screen, in the drawing's pixels. */
function textSize(count: number, detail: WindowDetail): number {
  return Math.min(MAX_TEXT, SCREEN_CANVAS.height / stackHeight(count, detail));
}

/** How big `drawingPx` of the screen's drawing shows where the screen is drawn `screenPx` tall. */
export function onScreenPx(drawingPx: number, screenPx: number): number {
  return (drawingPx * screenPx) / SCREEN_CANVAS.height;
}

/**
 * The most each of `count` windows can show while every word stays
 * MIN_SCREEN_TEXT_PX or larger on a screen drawn `screenPx` tall in the
 * Projects close-up; titles alone where even those would be smaller.
 */
export function windowDetail(count: number, screenPx: number): WindowDetail {
  const legible = DETAILS.find((detail) => onScreenPx(textSize(count, detail), screenPx) >= MIN_SCREEN_TEXT_PX);
  return legible ?? 'title';
}

/** A window on the drawing, and the middles of its lines of text. */
export interface WindowPlace {
  readonly box: Rect;
  /** The middle of the line with its chip and title (and year, with the summary). */
  readonly title: number;
  /** The middle of its summary's line, or null where only titles show. */
  readonly summary: number | null;
}

export interface ScreenLayout {
  readonly detail: WindowDetail;
  /** The smallest text's size, in the drawing's pixels: the bar's, the chips', the summaries', the years'. */
  readonly text: number;
  /** The titles' size. */
  readonly title: number;
  /** Inside each window, at its sides. */
  readonly padX: number;
  /** The bar across the top, and where its words start. */
  readonly bar: Rect;
  readonly barText: { readonly x: number; readonly y: number };
  readonly windows: readonly WindowPlace[];
}

/** Where everything goes for `count` windows showing `detail`: the windows stacked under the bar, on one left edge. */
export function screenLayout(count: number, detail: WindowDetail): ScreenLayout {
  const text = textSize(count, detail);
  const units = (n: number) => n * text;
  const bar: Rect = { left: 0, top: 0, right: SCREEN_CANVAS.width, bottom: units(UNITS.bar) };
  const left = units(UNITS.margin);
  const right = SCREEN_CLEAR * SCREEN_CANVAS.width - units(UNITS.margin);
  const height = units(windowHeight(detail));
  const windows = Array.from({ length: count }, (_, index): WindowPlace => {
    const top = bar.bottom + units(UNITS.barGap) + index * (height + units(UNITS.gap));
    const title = top + units(UNITS.padY + UNITS.titleLine / 2);
    const summary =
      detail === 'summary' ? title + units(UNITS.titleLine / 2 + UNITS.summaryGap + UNITS.summaryLine / 2) : null;
    return { box: { left, top, right, bottom: top + height }, title, summary };
  });
  return {
    detail,
    text,
    title: detail === 'summary' ? units(UNITS.title) : text,
    padX: units(UNITS.padX),
    bar,
    barText: { x: left + units(UNITS.padX), y: bar.bottom / 2 },
    windows,
  };
}

/** The site's fonts (tokens.css) on the screen, each with the fallbacks it has there. */
export type ScreenFont = 'title' | 'body' | 'mono';
const FONTS: Readonly<Record<ScreenFont, string>> = {
  title: '600 SIZE "Fraunces Variable", "Iowan Old Style", Georgia, serif',
  body: '400 SIZE "Manrope Variable", system-ui, sans-serif',
  mono: '500 SIZE "JetBrains Mono Variable", ui-monospace, monospace',
};

/** `name` as a canvas font at `px`. */
export function screenFont(name: ScreenFont, px: number): string {
  return FONTS[name].replace('SIZE', `${px}px`);
}

/** How wide `text` is in `font` at `px`: a canvas's measureText, in the drawing, and in the tests. */
export type Measure = (font: ScreenFont, px: number, text: string) => number;

/** The chip round a sticker's label, and the gap on its line, in multiples of the smallest text. */
export const CHIP = { height: 1.3, padX: 0.4, radius: 0.22, gap: 0.45 } as const;

/** Where the first line of a window goes: its sticker chip, then its title, up to where the year starts. */
export interface WindowLine {
  readonly chip: Rect;
  readonly titleLeft: number;
  readonly titleRight: number;
}

/**
 * The first line of a window: the sticker chip, sized to its label, then the
 * title in the room left to it. With a summary showing, the year takes the
 * line's end. Shared by the drawing and the tests, so what they find to fit is
 * what is drawn.
 */
export function windowLine(
  project: ProjectWindow,
  { box, title, summary }: WindowPlace,
  { text, padX }: ScreenLayout,
  measure: Measure,
): WindowLine {
  const chipLeft = box.left + padX;
  const chipRight = chipLeft + measure('mono', text, project.sticker.label) + 2 * CHIP.padX * text;
  const half = (CHIP.height * text) / 2;
  let titleRight = box.right - padX;
  if (summary !== null) titleRight -= measure('mono', text, String(project.year)) + CHIP.gap * text;
  return {
    chip: { left: chipLeft, top: title - half, right: chipRight, bottom: title + half },
    titleLeft: chipRight + CHIP.gap * text,
    titleRight,
  };
}

/** What the bar says: how many projects there are. */
export function windowsHeader(count: number): string {
  return `${count} ${count === 1 ? 'project' : 'projects'}`;
}

const ELLIPSIS = '…';
/** What may not end a cut line, before its ellipsis. */
const TRAILING = /[\s,;:.·-]+$/u;

/**
 * `text` cut to fit `width`, as `measure` sizes it: whole if it fits, else at
 * the last word that fits, with an ellipsis, or between letters if not even
 * one word does; empty if not even the ellipsis fits.
 */
export function fitText(text: string, width: number, measure: (text: string) => number): string {
  if (measure(text) <= width) return text;
  const fits = (cut: string) => measure(cut + ELLIPSIS) <= width;
  const words = text.split(/(?<=\s)/u);
  let byWords = '';
  for (const word of words) {
    const next = (byWords + word).replace(TRAILING, '');
    if (!fits(next)) break;
    byWords = byWords + word;
  }
  const cutWords = byWords.replace(TRAILING, '');
  if (cutWords !== '') return cutWords + ELLIPSIS;
  let byLetters = '';
  for (const letter of text) {
    if (!fits(byLetters + letter)) break;
    byLetters += letter;
  }
  const cutLetters = byLetters.replace(TRAILING, '');
  return cutLetters === '' && !fits('') ? '' : cutLetters + ELLIPSIS;
}

// ---- Colours ----

/**
 * How brightly the screen glows over its own colour, in linear light: it
 * glowed this much before the windows were drawn on it, so its teal stays the
 * teal the night-light check measured.
 */
export const SCREEN_GLOW: Readonly<Record<Theme, number>> = { light: 1.5, dark: 1.2 };

/** How much lighter the wallpaper is at the top of the screen than at the bottom, in OKLCH lightness. */
const WALLPAPER_LIFT = 0.05;
/** How many colour stops the wallpaper eases through. */
const WALLPAPER_STOPS = 7;
/** How much darker the bar is than the wallpaper. */
const BAR_SHADE = -0.1;

const easeInOut = (t: number) => t * t * (3 - 2 * t);

export interface ScreenColours {
  /** The wallpaper's colour stops from the top of the screen (0) to the bottom (1). */
  readonly wallpaper: readonly (readonly [offset: number, colour: string])[];
  readonly bar: string;
  readonly barText: string;
  /** The windows' paper, their titles and the rest of their words. */
  readonly card: string;
  readonly ink: string;
  readonly muted: string;
  readonly chips: Readonly<Record<WindowAccent, { readonly fill: string; readonly text: string }>>;
}

/** Of `options`, the one that stands out most on `fill`. */
function legibleOn(fill: string, options: readonly string[]): string {
  return options.reduce((best, option) => (contrast(option, fill) > contrast(best, fill) ? option : best));
}

/**
 * The screen's colours in `theme`: these are what shows, as the screen makes
 * its own light. The windows are the desk's own paper, light in both themes,
 * so their words and sticker chips are the day's inks.
 */
export function screenColours(theme: Theme): ScreenColours {
  const teal = glow(deskColour(theme, 'laptopScreen'), SCREEN_GLOW[theme]);
  const wallpaper = Array.from({ length: WALLPAPER_STOPS }, (_, index) => {
    const offset = index / (WALLPAPER_STOPS - 1);
    const lift = WALLPAPER_LIFT * (1 - easeInOut(offset));
    return [offset, offset === 1 ? teal : shade(teal, { lightness: lift })] as const;
  });
  const card = deskColour(theme, 'paper');
  const ink = deskColour(theme, 'ink');
  const day = PALETTE.light;
  // The day's muted ink, made as much darker as this paper is than the day's.
  const muted = shade(day.muted, { lightness: oklch(card).l - oklch(day.surface).l });
  const bar = shade(teal, { lightness: BAR_SHADE });
  const chip = (accent: WindowAccent) => ({ fill: day[accent], text: legibleOn(day[accent], [day.text, day.surface]) });
  return {
    wallpaper,
    bar,
    barText: legibleOn(bar, [ink, card]),
    card,
    ink,
    muted,
    chips: { lamp: chip('lamp'), ball: chip('ball'), screen: chip('screen') },
  };
}
