/**
 * Draws the project windows (src/lib/desk/windows.ts) on a canvas that
 * lights the laptop screen: the screen material's emissive map, so what is
 * drawn is what shows. It is drawn as the scene mounts, in the site's own
 * fonts (mount.tsx waits for them first), and again when the theme changes,
 * when the Projects close-up's size calls for more or less of each project,
 * or when a font that came late arrives.
 */
import { useThree } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useMemo } from 'react';
import { CanvasTexture, SRGBColorSpace, type MeshStandardMaterial } from 'three';
import type { Rect } from '../../../lib/desk/framing';
import {
  CHIP,
  fitText,
  SCREEN_CANVAS,
  screenColours,
  screenFont,
  screenLayout,
  windowDetail,
  windowLine,
  windowsHeader,
  type Measure,
  type ProjectWindow,
  type ScreenColours,
  type ScreenFont,
  type ScreenLayout,
  type WindowPlace,
} from '../../../lib/desk/windows';
import type { Theme } from '../../../lib/theme';

/** The fonts the screen is drawn in (windows.ts), to wait for. */
const FONT_NAMES: readonly ScreenFont[] = ['title', 'body', 'mono'];

/** How long the scene waits for the fonts before it draws the windows in their fallbacks. */
const FONT_WAIT_MS = 3000;

/**
 * Resolves once `fonts`, as a canvas names them, are loaded, or after
 * FONT_WAIT_MS. A font that fails to load is not an error here: what is drawn
 * in it is drawn in its fallback, and again in the font if it arrives later.
 */
export function canvasFontsReady(fonts: readonly string[]): Promise<void> {
  return new Promise((resolve) => {
    const waited = setTimeout(resolve, FONT_WAIT_MS);
    const done = () => {
      clearTimeout(waited);
      resolve();
    };
    Promise.all(fonts.map((font) => document.fonts.load(font))).then(done, done);
  });
}

/** Resolves once the screen's fonts are loaded, or after FONT_WAIT_MS. */
export function screenFontsReady(): Promise<void> {
  return canvasFontsReady(FONT_NAMES.map((name) => screenFont(name, 16)));
}

/** How round the windows' corners are, in multiples of the smallest text. */
const WINDOW_RADIUS = 0.3;

interface Screen {
  readonly context: CanvasRenderingContext2D;
  readonly texture: CanvasTexture;
}

function createScreen(): Screen {
  const canvas = document.createElement('canvas');
  canvas.width = SCREEN_CANVAS.width;
  canvas.height = SCREEN_CANVAS.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The laptop screen needs a 2D canvas to draw its windows on.');
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return { context, texture };
}

function fillRounded(context: CanvasRenderingContext2D, { left, top, right, bottom }: Rect, radius: number, colour: string) {
  context.fillStyle = colour;
  context.beginPath();
  context.roundRect(left, top, right - left, bottom - top, radius);
  context.fill();
}

/** Writes `text` from `x`, on the line whose middle is `y`, cut to `width`. */
function write(context: CanvasRenderingContext2D, text: string, x: number, y: number, width: number) {
  context.fillText(fitText(text, width, (line) => context.measureText(line).width), x, y);
}

/** One project's window: its paper, its sticker chip and title (and year), and its summary under them. */
function drawWindow(
  context: CanvasRenderingContext2D,
  project: ProjectWindow,
  place: WindowPlace,
  layout: ScreenLayout,
  colours: ScreenColours,
) {
  const { box, title, summary } = place;
  const { text, padX } = layout;
  fillRounded(context, box, WINDOW_RADIUS * text, colours.card);

  const measure: Measure = (name, px, line) => {
    context.font = screenFont(name, px);
    return context.measureText(line).width;
  };
  const { chip, titleLeft, titleRight } = windowLine(project, place, layout, measure);
  const accent = colours.chips[project.sticker.accent];
  fillRounded(context, chip, CHIP.radius * text, accent.fill);
  context.font = screenFont('mono', text);
  context.fillStyle = accent.text;
  context.fillText(project.sticker.label, chip.left + CHIP.padX * text, title);

  if (summary !== null) {
    context.fillStyle = colours.muted;
    context.textAlign = 'right';
    context.fillText(String(project.year), box.right - padX, title);
    context.textAlign = 'left';
  }

  context.font = screenFont('title', layout.title);
  context.fillStyle = colours.ink;
  write(context, project.title, titleLeft, title, titleRight - titleLeft);

  if (summary !== null) {
    context.font = screenFont('body', text);
    context.fillStyle = colours.muted;
    write(context, project.summary, box.left + padX, summary, box.right - padX - (box.left + padX));
  }
}

/** The whole screen: the eased teal wallpaper, the bar counting the projects, and a window for each. */
function drawScreen(
  context: CanvasRenderingContext2D,
  windows: readonly ProjectWindow[],
  layout: ScreenLayout,
  colours: ScreenColours,
) {
  const { width, height } = SCREEN_CANVAS;
  const wallpaper = context.createLinearGradient(0, 0, 0, height);
  for (const [offset, colour] of colours.wallpaper) wallpaper.addColorStop(offset, colour);
  context.fillStyle = wallpaper;
  context.fillRect(0, 0, width, height);

  const { bar, barText } = layout;
  context.fillStyle = colours.bar;
  context.fillRect(bar.left, bar.top, bar.right - bar.left, bar.bottom - bar.top);
  context.textBaseline = 'middle';
  context.textAlign = 'left';
  context.font = screenFont('mono', layout.text);
  context.fillStyle = colours.barText;
  context.fillText(windowsHeader(windows.length), barText.x, barText.y);

  windows.forEach((project, index) => {
    const place = layout.windows[index];
    if (place) drawWindow(context, project, place, layout, colours);
  });
}

interface ScreenWindowsProps {
  readonly windows: readonly ProjectWindow[];
  readonly theme: Theme;
  /** How tall the screen is drawn in the Projects close-up on this stage, in CSS pixels. */
  readonly screenPx: number;
  /** The laptop screen's material, which the drawing lights. */
  readonly material: MeshStandardMaterial;
}

export function ScreenWindows({ windows, theme, screenPx, material }: ScreenWindowsProps) {
  const invalidate = useThree((state) => state.invalidate);
  const screen = useMemo(createScreen, []);
  useEffect(() => () => screen.texture.dispose(), [screen]);

  useLayoutEffect(() => {
    material.emissiveMap = screen.texture;
    material.needsUpdate = true;
    return () => {
      material.emissiveMap = null;
      material.needsUpdate = true;
    };
  }, [material, screen]);

  const detail = windowDetail(windows.length, screenPx);
  const layout = useMemo(() => screenLayout(windows.length, detail), [windows.length, detail]);
  const draw = useCallback(() => {
    drawScreen(screen.context, windows, layout, screenColours(theme));
    screen.texture.needsUpdate = true;
    invalidate();
  }, [screen, windows, layout, theme, invalidate]);

  useLayoutEffect(draw, [draw]);
  useEffect(() => {
    document.fonts.addEventListener('loadingdone', draw);
    return () => document.fonts.removeEventListener('loadingdone', draw);
  }, [draw]);
  return null;
}
