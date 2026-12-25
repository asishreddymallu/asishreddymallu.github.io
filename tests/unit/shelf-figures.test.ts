/**
 * The numbers the build draws over the shelf's Projects still
 * (src/lib/astro/shelf-figures.ts): this build's numbers, the ones the desk's
 * notes roll to, never the committed ones the stills were drawn with, in the
 * notes' own bold, cut from the font file the desk loads.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import committed from '../../src/data/live-numbers.json';
import { figureOutline, shelfFigureDrawings } from '../../src/lib/astro/shelf-figures';
import { NOTE_FIGURE_WEIGHT } from '../../src/lib/desk/notes';
import { parseLiveNumbers } from '../../src/lib/live-numbers';

const CACHED = parseLiveNumbers(committed).codeforces;
const given = process.env['LIVE_NUMBERS_FILE'];
let folder: string | null = null;

afterEach(async () => {
  if (given === undefined) delete process.env['LIVE_NUMBERS_FILE'];
  else process.env['LIVE_NUMBERS_FILE'] = given;
  if (folder) await rm(folder, { recursive: true, force: true });
  folder = null;
});

describe('shelfFigureDrawings', () => {
  it("draws this build's fetched numbers, not the ones the stills were drawn with", async () => {
    folder = await mkdtemp(join(tmpdir(), 'shelf-figures-'));
    const file = join(folder, 'live-numbers.json');
    const fetched = { ...committed, codeforces: { ...committed.codeforces, contests: CACHED.contests + 1 } };
    await writeFile(file, JSON.stringify(fetched));
    process.env['LIVE_NUMBERS_FILE'] = file;

    const { figures } = await shelfFigureDrawings();
    expect(figures.map(({ text }) => text)).toEqual([String(CACHED.maxRating), String(CACHED.contests + 1)]);
  });

  it('draws the committed numbers when no fetched file is named, as the desk does', async () => {
    delete process.env['LIVE_NUMBERS_FILE'];
    const { figures } = await shelfFigureDrawings();
    expect(figures.map(({ text }) => text)).toEqual([String(CACHED.maxRating), String(CACHED.contests)]);
  });

  it('gives each number one outline of its digits and a transform onto the still', async () => {
    delete process.env['LIVE_NUMBERS_FILE'];
    const { figures } = await shelfFigureDrawings();
    for (const { path, transform } of figures) {
      expect(path).toMatch(/^M-?\d+ -?\d+[MLQCZmlqcz0-9 -]+z$/);
      expect(transform).toMatch(/^matrix\((-?\d+(\.\d+)? ){5}-?\d+(\.\d+)?\)$/);
    }
  });

  it("gives each theme the notes' own ink", async () => {
    const { inks } = await shelfFigureDrawings();
    expect(inks.light).toMatch(/^#[0-9a-f]{6}$/i);
    expect(inks.dark).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

describe('figureOutline', () => {
  it("cuts the notes' bold, not a lighter weight of the same font", async () => {
    expect(NOTE_FIGURE_WEIGHT).toBe(700);
    expect(await figureOutline('1683', NOTE_FIGURE_WEIGHT)).not.toBe(await figureOutline('1683', 500));
  });

  it('sets each digit one advance further across than the last, so a repeated digit is drawn twice', async () => {
    const eight = await figureOutline('8', NOTE_FIGURE_WEIGHT);
    const eights = await figureOutline('88', NOTE_FIGURE_WEIGHT);
    expect(eights.length).toBeGreaterThan(eight.length);
    expect(eights.startsWith(eight)).toBe(true);
    expect(eights.slice(eight.length)).toMatch(/^M/);
  });
});
