/**
 * The project windows on the laptop screen (src/lib/desk/windows.ts): the
 * data the page hands the scene, where each window goes on the screen's
 * drawing, how much of each project it shows for the close-up's size, and
 * the colours it is drawn in.
 */
import { describe, expect, it } from 'vitest';
import { deskCamera, pointsRect, type Rect } from '../../../src/lib/desk/framing';
import { LAPTOP_SCREEN } from '../../../src/lib/desk/layout';
import { LAPTOP_SCREEN_SIZE, stickyNoteParts } from '../../../src/lib/desk/models';
import { deskColour, glow, PALETTE } from '../../../src/lib/desk/palette';
import { panelCamera, stopOf } from '../../../src/lib/desk/panels';
import { partPoints } from '../../../src/lib/desk/parts';
import {
  CHIP,
  fitText,
  MIN_SCREEN_TEXT_PX,
  onScreenPx,
  parseWindows,
  projectWindow,
  SCREEN_CANVAS,
  SCREEN_CLEAR,
  SCREEN_GLOW,
  screenColours,
  screenFont,
  screenLayout,
  WINDOW_ACCENTS,
  windowDetail,
  windowLine,
  windowsHeader,
  windowTitleOf,
  type ProjectWindow,
} from '../../../src/lib/desk/windows';
import { ACCENTS } from '../../../src/lib/schemas';
import { THEMES } from '../../../src/lib/theme';

const ATLAS: ProjectWindow = {
  title: 'Atlas',
  summary: 'A RISC-V simulator for learning microarchitecture.',
  year: 2026,
  sticker: { label: 'RISC-V', accent: 'screen' },
};

/** How tall the laptop screen is drawn in the Projects close-up on a stage, in CSS pixels. */
function closeUpScreenPx(width: number, height: number): number {
  const stage = { width, height };
  const camera = panelCamera(stopOf('projects'), deskCamera(stage), stage);
  const { top, bottom } = pointsRect(LAPTOP_SCREEN.corners, camera, stage);
  return bottom - top;
}

/** The stages of the 1440x900, 1024x768 and 768x1024 screens: the window less the 4.75 rem top bar, and upright no taller than 0.86 of its width. */
const STAGES = { wide: [1440, 824], laptop: [1024, 692], upright: [768, 660] } as const;

const inside = (inner: Rect, outer: Rect) =>
  inner.left >= outer.left && inner.right <= outer.right && inner.top >= outer.top && inner.bottom <= outer.bottom;

describe('parseWindows', () => {
  it('reads the windows the page hands the scene, in order', () => {
    const second = { ...ATLAS, title: 'Digital Circuits Suite', sticker: { label: 'Logic', accent: 'lamp' } };
    expect(parseWindows([ATLAS, second])).toEqual([ATLAS, second]);
  });

  it('reads no projects as no windows', () => {
    expect(parseWindows([])).toEqual([]);
  });

  it('keeps only the fields it draws', () => {
    expect(parseWindows([{ ...ATLAS, headline: '4,363 tests' }])).toEqual([ATLAS]);
  });

  it.each([
    ['not a list', { title: 'Atlas' }, /list/],
    ['a window that is not an object', ['Atlas'], /Window 1/],
    ['a missing title', [{ ...ATLAS, title: undefined }], /Window 1.*title/],
    ['an empty title', [{ ...ATLAS, title: '  ' }], /Window 1.*title/],
    ['a summary that is not text', [{ ...ATLAS, summary: 3 }], /Window 1.*summary/],
    ['a year that is not a whole number', [ATLAS, { ...ATLAS, year: 2026.5 }], /Window 2.*year/],
    ['no sticker', [{ ...ATLAS, sticker: null }], /Window 1.*sticker/],
    ['a sticker with no label', [{ ...ATLAS, sticker: { label: '', accent: 'lamp' } }], /Window 1.*sticker/],
    ['an accent that is not in the palette', [{ ...ATLAS, sticker: { label: 'RISC-V', accent: 'neon' } }], /Window 1.*accent/],
  ])('refuses %s, naming what is wrong', (_, value, message) => {
    expect(() => parseWindows(value)).toThrow(message);
  });

  it('knows every accent a project sticker may have', () => {
    expect([...WINDOW_ACCENTS].sort()).toEqual([...ACCENTS].sort());
  });
});

describe('the screen drawing', () => {
  it('has the laptop screen’s shape, 1024 pixels across', () => {
    expect(SCREEN_CANVAS.width).toBe(1024);
    expect(SCREEN_CANVAS.height).toBe(Math.round((1024 * LAPTOP_SCREEN_SIZE.height) / LAPTOP_SCREEN_SIZE.width));
  });

  it('keeps the windows left of the sticky notes stuck over the screen’s right edge', () => {
    const screenLeft = -LAPTOP_SCREEN_SIZE.width / 2;
    // The lid turns about the laptop's x axis only, so across the screen is x.
    const notesLeft = Math.min(...stickyNoteParts().flatMap((part) => partPoints(part).map(([x]) => x)));
    const clearRight = screenLeft + SCREEN_CLEAR * LAPTOP_SCREEN_SIZE.width;
    expect(clearRight).toBeLessThanOrEqual(notesLeft + 1e-9);
    // And no more is given up than the notes cover.
    expect(notesLeft - clearRight).toBeLessThan(0.002);
  });
});

describe('windowDetail', () => {
  it('shows a title and a one-line summary at 1440 by 900', () => {
    expect(windowDetail(4, closeUpScreenPx(...STAGES.wide))).toBe('summary');
  });

  it('shows the title and the sticker alone at 1024 by 768', () => {
    expect(windowDetail(4, closeUpScreenPx(...STAGES.laptop))).toBe('title');
  });

  it('shows the title and the sticker alone where nothing more would be legible', () => {
    expect(windowDetail(4, closeUpScreenPx(...STAGES.upright))).toBe('title');
    expect(windowDetail(4, 1)).toBe('title');
  });

  it('keeps every word on the screen 13 px or larger in the 1440 by 900 and 1024 by 768 close-ups', () => {
    for (const [width, height] of [STAGES.wide, STAGES.laptop]) {
      const screenPx = closeUpScreenPx(width, height);
      const layout = screenLayout(4, windowDetail(4, screenPx));
      expect(onScreenPx(layout.text, screenPx), `${width}x${height}`).toBeGreaterThanOrEqual(MIN_SCREEN_TEXT_PX);
    }
  });

  it('shows more of each project when there are fewer of them', () => {
    const screenPx = closeUpScreenPx(...STAGES.laptop);
    expect(windowDetail(2, screenPx)).toBe('summary');
    expect(windowDetail(12, closeUpScreenPx(...STAGES.wide))).toBe('title');
  });
});

describe('screenLayout', () => {
  const screen: Rect = { left: 0, top: 0, right: SCREEN_CANVAS.width, bottom: SCREEN_CANVAS.height };
  const clearRight = SCREEN_CLEAR * SCREEN_CANVAS.width;

  it.each([0, 1, 2, 4, 7, 12])('draws one window for each of %i projects', (count) => {
    for (const detail of ['summary', 'title'] as const) {
      expect(screenLayout(count, detail).windows).toHaveLength(count);
    }
  });

  it.each([1, 4, 12])('stacks %i windows under the bar, in order, on the screen and clear of the notes', (count) => {
    for (const detail of ['summary', 'title'] as const) {
      const { bar, windows } = screenLayout(count, detail);
      expect(inside(bar, screen)).toBe(true);
      let above = bar.bottom;
      for (const { box } of windows) {
        expect(box.top).toBeGreaterThan(above);
        expect(inside(box, screen)).toBe(true);
        expect(box.right).toBeLessThanOrEqual(clearRight);
        above = box.bottom;
      }
    }
  });

  it('puts every window on one left edge, as wide as the others', () => {
    const { windows } = screenLayout(4, 'summary');
    expect(new Set(windows.map(({ box }) => box.left)).size).toBe(1);
    expect(new Set(windows.map(({ box }) => box.right)).size).toBe(1);
  });

  it('sets each window’s title above its summary, both inside it', () => {
    for (const { box, title, summary } of screenLayout(4, 'summary').windows) {
      expect(title).toBeGreaterThan(box.top);
      expect(summary).not.toBeNull();
      expect(summary ?? 0).toBeGreaterThan(title);
      expect(summary ?? 0).toBeLessThan(box.bottom);
    }
  });

  it('draws no summary line when only titles show', () => {
    for (const { summary } of screenLayout(4, 'title').windows) expect(summary).toBeNull();
  });

  it('grows the text no larger than a twentieth of the screen across, however few the projects', () => {
    expect(screenLayout(1, 'title').text).toBeLessThanOrEqual(SCREEN_CANVAS.width / 20);
    expect(screenLayout(1, 'summary').text).toBeLessThanOrEqual(SCREEN_CANVAS.width / 20);
  });

  it('fills the screen’s height with four projects, so their text is as large as it can be', () => {
    const { windows } = screenLayout(4, 'summary');
    const last = windows.at(-1)?.box.bottom ?? 0;
    expect(last).toBeGreaterThan(SCREEN_CANVAS.height * 0.9);
  });
});

describe('onScreenPx', () => {
  it('scales the drawing’s pixels to the screen’s drawn height', () => {
    expect(onScreenPx(SCREEN_CANVAS.height, 200)).toBeCloseTo(200);
    expect(onScreenPx(SCREEN_CANVAS.height / 2, 300)).toBeCloseTo(150);
  });
});

describe('windowsHeader', () => {
  it('counts the projects in words', () => {
    expect(windowsHeader(1)).toBe('1 project');
    expect(windowsHeader(4)).toBe('4 projects');
    expect(windowsHeader(0)).toBe('0 projects');
  });
});

describe('fitText', () => {
  /** Ten pixels a character. */
  const measure = (text: string) => text.length * 10;

  it('keeps text that fits whole', () => {
    expect(fitText('Atlas', 50, measure)).toBe('Atlas');
  });

  it('cuts text that runs over at a word, with an ellipsis', () => {
    expect(fitText('A RISC-V simulator for learning', 140, measure)).toBe('A RISC-V…');
  });

  it('cuts a single long word between letters when no word boundary fits', () => {
    expect(fitText('Microarchitecture', 60, measure)).toBe('Micro…');
  });

  it('never leaves a space or a comma before the ellipsis', () => {
    expect(fitText('Boolean minimisation, circuits', 230, measure)).toBe('Boolean minimisation…');
  });

  it('draws nothing where not even the ellipsis fits', () => {
    expect(fitText('Atlas', 5, measure)).toBe('');
  });
});

describe('screenColours', () => {
  /** WCAG contrast between two #RRGGBB colours. */
  function contrast(a: string, b: string): number {
    const channel = (hex: string, at: number) => {
      const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
      return value <= 0.040_45 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (hex: string) => 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
    return (light + 0.05) / (dark + 0.05);
  }

  it.each(THEMES)('keeps the screen the teal it glowed before the windows, in the %s theme', (theme) => {
    const colours = screenColours(theme);
    expect(colours.wallpaper.at(-1)?.[1]).toBe(glow(deskColour(theme, 'laptopScreen'), SCREEN_GLOW[theme]));
  });

  it.each(THEMES)('eases the wallpaper from top to bottom, never in straight steps, in the %s theme', (theme) => {
    const { wallpaper } = screenColours(theme);
    expect(wallpaper[0]?.[0]).toBe(0);
    expect(wallpaper.at(-1)?.[0]).toBe(1);
    expect(wallpaper.length).toBeGreaterThanOrEqual(5);
    expect(new Set(wallpaper.map(([, colour]) => colour)).size).toBeGreaterThan(2);
  });

  it.each(THEMES)('draws the windows on the desk’s own paper, in the %s theme', (theme) => {
    expect(screenColours(theme).card).toBe(deskColour(theme, 'paper'));
  });

  it.each(THEMES)('keeps every word legible in the %s theme', (theme) => {
    const colours = screenColours(theme);
    expect(contrast(colours.ink, colours.card)).toBeGreaterThanOrEqual(7);
    expect(contrast(colours.muted, colours.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colours.barText, colours.bar)).toBeGreaterThanOrEqual(4.5);
    for (const accent of WINDOW_ACCENTS) {
      const chip = colours.chips[accent];
      expect(contrast(chip.text, chip.fill), accent).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('prints each sticker chip in its accent’s day colour, as the paper it sits on is light in both themes', () => {
    for (const theme of THEMES) {
      for (const accent of WINDOW_ACCENTS) expect(screenColours(theme).chips[accent].fill).toBe(PALETTE.light[accent]);
    }
  });
});

describe('windowTitleOf', () => {
  it('shows the window title a project gives', () => {
    expect(windowTitleOf('Digital Circuits Suite', 'Digital Circuits')).toBe('Digital Circuits');
  });

  it('otherwise drops a trailing parenthetical from the title', () => {
    expect(windowTitleOf('MailTrace (team VERTEX)')).toBe('MailTrace');
    expect(windowTitleOf('MailTrace   (team VERTEX) ')).toBe('MailTrace');
  });

  it('drops only the last of several trailing parentheticals', () => {
    expect(windowTitleOf('Atlas (RISC-V) (v2)')).toBe('Atlas (RISC-V)');
  });

  it('keeps a title with no parenthetical at its end', () => {
    expect(windowTitleOf('Atlas')).toBe('Atlas');
    expect(windowTitleOf('Atlas (v2) simulator')).toBe('Atlas (v2) simulator');
  });

  it('keeps a title that is nothing but a parenthetical, which would leave the window nameless', () => {
    expect(windowTitleOf('(Beta)')).toBe('(Beta)');
  });
});

describe('projectWindow', () => {
  const VERTEX = {
    title: 'MailTrace (team VERTEX)',
    summary: 'Email forensics.',
    year: 2026,
    sticker: { label: 'SIH 2026', accent: 'ball' },
    headline: 'not a window field',
  } as const;

  it('hands the scene what a window shows, its title as the window shows it', () => {
    expect(projectWindow(VERTEX)).toEqual({
      title: 'MailTrace',
      summary: 'Email forensics.',
      year: 2026,
      sticker: { label: 'SIH 2026', accent: 'ball' },
    });
  });

  it('shows the window title the project asks for', () => {
    expect(projectWindow({ ...VERTEX, windowTitle: 'VERTEX' }).title).toBe('VERTEX');
  });

  it('hands over what parseWindows accepts', () => {
    expect(parseWindows([projectWindow(VERTEX)])).toHaveLength(1);
  });
});

describe('windowLine', () => {
  /** Every letter is as wide as half its font size, in every font. */
  const half = (_font: string, px: number, text: string) => text.length * px * 0.5;
  const SIX = { ...ATLAS, title: 'Atlas', year: 2026 };

  it('sets the chip at the window’s left padding, as wide as its label and padding, and as high as its line', () => {
    const layout = screenLayout(2, 'summary');
    const place = layout.windows[0];
    if (!place) throw new Error('two windows');
    const { chip } = windowLine(SIX, place, layout, half);
    const label = 'RISC-V'.length * layout.text * 0.5;
    expect(chip.left).toBe(place.box.left + layout.padX);
    expect(chip.right - chip.left).toBeCloseTo(label + 2 * CHIP.padX * layout.text, 6);
    expect(chip.bottom - chip.top).toBeCloseTo(CHIP.height * layout.text, 6);
    expect((chip.top + chip.bottom) / 2).toBeCloseTo(place.title, 6);
  });

  it('starts the title a gap after the chip and, with titles alone, ends it at the window’s right padding', () => {
    const layout = screenLayout(3, 'title');
    const place = layout.windows[1];
    if (!place) throw new Error('three windows');
    const line = windowLine(SIX, place, layout, half);
    expect(line.titleLeft).toBeCloseTo(line.chip.right + CHIP.gap * layout.text, 6);
    expect(line.titleRight).toBe(place.box.right - layout.padX);
  });

  it('leaves the year its room at the end of the line when a summary shows', () => {
    const layout = screenLayout(3, 'summary');
    const place = layout.windows[1];
    if (!place) throw new Error('three windows');
    const year = '2026'.length * layout.text * 0.5;
    expect(windowLine(SIX, place, layout, half).titleRight).toBeCloseTo(
      place.box.right - layout.padX - year - CHIP.gap * layout.text,
      6,
    );
  });

  it('measures the label and the year in the mono font at the small text size', () => {
    const layout = screenLayout(2, 'summary');
    const place = layout.windows[0];
    if (!place) throw new Error('two windows');
    const asked: string[] = [];
    windowLine(SIX, place, layout, (font, px, text) => {
      asked.push(`${font} ${px} ${text}`);
      return 0;
    });
    expect(asked).toEqual([`mono ${layout.text} RISC-V`, `mono ${layout.text} 2026`]);
  });
});

describe('screenFont', () => {
  it('names the site’s fonts, each with its fallbacks, at the size asked', () => {
    expect(screenFont('title', 24)).toBe('600 24px "Fraunces Variable", "Iowan Old Style", Georgia, serif');
    expect(screenFont('body', 13.5)).toBe('400 13.5px "Manrope Variable", system-ui, sans-serif');
    expect(screenFont('mono', 12)).toBe('500 12px "JetBrains Mono Variable", ui-monospace, monospace');
  });
});

describe('glow', () => {
  it('leaves a colour as it is at a glow of 1', () => {
    expect(glow('#2F7F7A', 1)).toBe('#2F7F7A');
  });

  it('brightens a colour in linear light, and stops at white', () => {
    expect(glow('#808080', 2)).toBe('#B0B0B0');
    expect(glow('#FFFFFF', 3)).toBe('#FFFFFF');
  });
});
