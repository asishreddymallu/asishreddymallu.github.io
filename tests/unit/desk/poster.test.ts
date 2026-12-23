/**
 * The desk's posters: which one a stage shows, where it sits so it lines up
 * with the live scene it stands in for, and the committed images, drawn from
 * the scene as it is now (scripts/generate-desk-posters.mjs).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { deskCamera, projector, type Stage } from '../../../src/lib/desk/framing';
import { DESK_OBJECTS } from '../../../src/lib/desk/layout';
import {
  DESK_POSTER,
  DESK_POSTER_COVER,
  PHONE_POSTER,
  PHONE_POSTER_ON_DESK,
  PHONE_POSTER_CROP,
  PHONE_POSTER_STAGE,
  POSTER_COVERS,
  POSTER_FORMATS,
  POSTER_KINDS,
  POSTER_PAD,
  POSTER_RENDERS,
  TOPBAR_REM,
  posterFileSize,
  posterFit,
  posterKind,
  posterPath,
  type PosterFit,
  type PosterKind,
  type PosterPlacement,
} from '../../../src/lib/desk/poster';
import {
  noteFields,
  POSTER_INPUTS,
  POSTER_NUMBERS,
  POSTER_PROJECTS,
  posterFingerprint,
  windowFrontmatter,
} from '../../../src/lib/desk/poster-fingerprint';
import { THEMES } from '../../../src/lib/theme';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
/** Stages from 16:10 up share the desktop poster's camera (framing.test.ts). */
const WIDE: readonly Stage[] = [
  { width: 1440, height: 824 },
  { width: 1280, height: 724 },
  { width: 1366, height: 692 },
  { width: 1920, height: 1004 },
  { width: 2560, height: 1004 },
  { width: 915, height: 336 },
  DESK_POSTER,
];
/** Stages where the camera stands back to fit the desk's width: 4:3 and 5:4 windows, upright tablets. */
const NARROW: readonly Stage[] = [
  { width: 1024, height: 692 },
  { width: 1180, height: 744 },
  { width: 1280, height: 948 },
  { width: 768, height: 660 },
  { width: 820, height: 705 },
  { width: 1024, height: 881 },
];
/** On those the poster may miss the scene by this share of the stage's width: a nudge under the crossfade. */
const MAX_MISS_SHARE = 0.014;
/** Near the switch either poster will do: they land this close to each other. */
const SWITCH_SLACK_SHARE = 0.001;
const ASPECT_STEP = 0.02;
/** Fitting both posters to every stage shape takes ~5 s under coverage instrumentation. */
const SWEEP_TIMEOUT_MS = 20_000;
const POINTS = DESK_OBJECTS.flatMap(({ outline }) => outline);

/** Stages of every shape the posters cover, 1000 px tall. */
function coveredStages(): Stage[] {
  const stages: Stage[] = [];
  for (let aspect = POSTER_COVERS.narrowest; aspect < POSTER_COVERS.widest; aspect += ASPECT_STEP) {
    stages.push({ width: 1000 * aspect, height: 1000 });
  }
  return [...stages, { width: 1000 * POSTER_COVERS.widest, height: 1000 }];
}

/** The furthest any object's outline on the placed poster lands from the live scene's, in CSS pixels. */
function worstMiss(kind: PosterKind, stage: Stage, fit: PosterFit = posterFit(kind, stage)): number {
  const scale = fit.width / posterFileSize(kind).width;
  const { stage: drawnOn, cut } = POSTER_RENDERS[kind];
  const pad = POSTER_PAD[kind];
  const onPoster = projector(deskCamera(drawnOn), drawnOn);
  const onStage = projector(deskCamera(stage), stage);
  let worst = 0;
  for (const point of POINTS) {
    const drawn = onPoster(point);
    const live = onStage(point);
    const x = fit.left + (drawn.x - cut.left + pad.side) * scale;
    const y = fit.top + (drawn.y - cut.top + pad.top) * scale;
    worst = Math.max(worst, Math.hypot(x - live.x, y - live.y));
  }
  return worst;
}

/** Where a browser puts a poster placed by CSS background-size and background-position in `box`. */
function placedByCss(kind: PosterKind, { size, position }: PosterPlacement, box: Stage): PosterFit {
  const file = posterFileSize(kind);
  const [sizeX = '', sizeY = ''] = size.split(' ');
  const share = (value: string) => Number.parseFloat(value) / 100;
  const width = sizeX === 'auto' ? share(sizeY) * box.height * (file.width / file.height) : share(sizeX) * box.width;
  const height = (width * file.height) / file.width;
  const [atX = Number.NaN, atY = Number.NaN] = position.split(' ').map(share);
  return { width, left: atX * (box.width - width), top: atY * (box.height - height) };
}

describe('posterKind', () => {
  it('shows whichever poster lands closer to the scene, on every shape of stage it covers', () => {
    for (const stage of coveredStages()) {
      const chosen = posterKind(stage);
      const other = chosen === 'desk' ? 'phone' : 'desk';
      expect(worstMiss(chosen, stage), `${stage.width / stage.height}`).toBeLessThanOrEqual(
        worstMiss(other, stage) + stage.width * SWITCH_SLACK_SHARE,
      );
    }
  }, SWEEP_TIMEOUT_MS);

  it('shows the desktop poster on landscape stages and the phone one on upright tablets', () => {
    expect(WIDE.map(posterKind)).toEqual(WIDE.map(() => 'desk'));
    expect(posterKind({ width: 768, height: 660 })).toBe('phone');
  });
});

describe('posterFit', () => {
  it.each(WIDE)('fills the height of a $width by $height stage with the cut, centred, exactly', (stage) => {
    const fit = posterFit('desk', stage);
    const scale = stage.height / DESK_POSTER.height;
    expect(fit.width).toBeCloseTo(posterFileSize('desk').width * scale, 6);
    expect(fit.left).toBeCloseTo((stage.width - fit.width) / 2, 6);
    expect(fit.top).toBeCloseTo(-POSTER_PAD.desk.top * scale, 6);
    expect(worstMiss('desk', stage)).toBeLessThan(0.01);
  });

  it.each(NARROW)('keeps the poster within 1.4% of the stage of the scene on a $width by $height stage', (stage) => {
    expect(worstMiss(posterKind(stage), stage)).toBeLessThan(stage.width * MAX_MISS_SHARE);
  });

  it('covers every shape of stage from an upright tablet to a phone on its side, so no edge shows', () => {
    for (const stage of coveredStages()) {
      const kind = posterKind(stage);
      const fit = posterFit(kind, stage);
      const height = (fit.width * posterFileSize(kind).height) / posterFileSize(kind).width;
      const at = `${kind} on ${stage.width / stage.height}`;
      expect(fit.left, at).toBeLessThanOrEqual(0);
      expect(fit.top, at).toBeLessThanOrEqual(0);
      expect(fit.left + fit.width, at).toBeGreaterThanOrEqual(stage.width);
      expect(fit.top + height, at).toBeGreaterThanOrEqual(stage.height);
    }
  });
});

describe('the placements before the stage is measured', () => {
  it.each(WIDE)('put the desktop poster where posterFit does on a $width by $height stage', (stage) => {
    const placed = placedByCss('desk', DESK_POSTER_COVER, stage);
    const fit = posterFit('desk', stage);
    expect(placed.width).toBeCloseTo(fit.width, 6);
    expect(placed.left).toBeCloseTo(fit.left, 6);
    expect(placed.top).toBeCloseTo(fit.top, 6);
  });

  it.each(NARROW.filter((stage) => posterKind(stage) === 'phone'))(
    'put the phone poster within 1.4% of posterFit on a $width by $height desk stage, and cover it',
    (stage) => {
      const placed = placedByCss('phone', PHONE_POSTER_ON_DESK, stage);
      const height = (placed.width * posterFileSize('phone').height) / posterFileSize('phone').width;
      expect(worstMiss('phone', stage, placed)).toBeLessThan(stage.width * MAX_MISS_SHARE);
      expect(placed.left).toBeLessThanOrEqual(0);
      expect(placed.top).toBeLessThanOrEqual(0);
      expect(placed.left + placed.width).toBeGreaterThanOrEqual(stage.width);
      expect(placed.top + height).toBeGreaterThanOrEqual(stage.height);
    },
  );

  it('take the top bar off the window as the page does', () => {
    const tokens = readFileSync(join(ROOT, 'src/styles/tokens.css'), 'utf8');
    expect(tokens).toContain(`--topbar-height: ${TOPBAR_REM}rem;`);
  });
});

describe('the phone poster', () => {
  it('is cut to 4 by 3 from the bottom of its stage, below the band the hero keeps clear', () => {
    expect(PHONE_POSTER.width / PHONE_POSTER.height).toBeCloseTo(4 / 3, 6);
    expect(PHONE_POSTER_CROP.width).toBe(PHONE_POSTER_STAGE.width);
    expect(PHONE_POSTER_CROP.top + PHONE_POSTER_CROP.height).toBe(PHONE_POSTER_STAGE.height);
    expect([PHONE_POSTER_CROP.width, PHONE_POSTER_CROP.height]).toEqual([PHONE_POSTER.width, PHONE_POSTER.height]);
  });

  it('keeps every object inside the cut', () => {
    const onStage = projector(deskCamera(PHONE_POSTER_STAGE), PHONE_POSTER_STAGE);
    for (const point of POINTS) {
      const { x, y } = onStage(point);
      expect(x).toBeGreaterThanOrEqual(PHONE_POSTER_CROP.left);
      expect(x).toBeLessThanOrEqual(PHONE_POSTER_CROP.left + PHONE_POSTER_CROP.width);
      expect(y).toBeGreaterThanOrEqual(PHONE_POSTER_CROP.top);
      expect(y).toBeLessThanOrEqual(PHONE_POSTER_CROP.top + PHONE_POSTER_CROP.height);
    }
  });
});

describe('posterPath', () => {
  it('names one file per kind, theme and format under desk/', () => {
    const paths = POSTER_KINDS.flatMap((kind) =>
      THEMES.flatMap((theme) => POSTER_FORMATS.map((format) => posterPath(kind, theme, format))),
    );
    expect(new Set(paths).size).toBe(POSTER_KINDS.length * THEMES.length * POSTER_FORMATS.length);
    expect(posterPath('desk', 'dark', 'avif')).toBe('desk/poster-desk-dark.avif');
  });
});

describe('windowFrontmatter', () => {
  const project = (frontmatter: string, body = 'The case study.') => `---\n${frontmatter}\n---\n\n${body}\n`;
  const ATLAS = [
    '# A note for the author.',
    'title: Atlas',
    'windowTitle: Atlas Lab',
    'summary: >-',
    '  A RISC-V simulator',
    '',
    '  for learning microarchitecture.',
    'headline: 4,363 tests',
    'stack: [C++20, Qt 6]',
    'year: 2026',
    'order: 1',
    'sticker: { label: RISC-V, accent: screen }',
    'screenshots:',
    '  - src: ../../assets/projects/atlas.webp',
  ].join('\n');

  it('keeps the fields a laptop window shows, with the lines that carry them on, and drops the rest', () => {
    expect(windowFrontmatter(project(ATLAS))).toBe(
      [
        'title: Atlas',
        'windowTitle: Atlas Lab',
        'summary: >-',
        '  A RISC-V simulator',
        '',
        '  for learning microarchitecture.',
        'year: 2026',
        'order: 1',
        'sticker: { label: RISC-V, accent: screen }',
      ].join('\n'),
    );
  });

  it('changes when what a window shows changes, or whether it shows', () => {
    const before = windowFrontmatter(project(ATLAS));
    expect(windowFrontmatter(project(ATLAS.replace('title: Atlas', 'title: Atlas 2')))).not.toBe(before);
    expect(windowFrontmatter(project(ATLAS.replace('windowTitle: Atlas Lab', 'windowTitle: Atlas')))).not.toBe(before);
    expect(windowFrontmatter(project(`${ATLAS}\ndraft: true`))).not.toBe(before);
    expect(windowFrontmatter(project(ATLAS.replace('accent: screen', 'accent: lamp')))).not.toBe(before);
  });

  it('stays the same when only the case study, the stack or the screenshots change', () => {
    const before = windowFrontmatter(project(ATLAS));
    expect(windowFrontmatter(project(ATLAS, 'A longer case study.'))).toBe(before);
    expect(windowFrontmatter(project(ATLAS.replace('Qt 6', 'Qt 6, Lua')))).toBe(before);
    expect(windowFrontmatter(project(`${ATLAS}\n  - src: ../../assets/projects/cache.webp`))).toBe(before);
  });

  it('reads a file with no frontmatter as showing nothing', () => {
    expect(windowFrontmatter('Just a body.')).toBe('');
  });
});

describe('noteFields', () => {
  const CODEFORCES = {
    handle: 'Asish_Uchiha',
    rating: 1579,
    rank: 'specialist',
    maxRating: 1683,
    maxRank: 'expert',
    solved: 648,
    contests: 28,
    fetchedAt: '2026-12-23T00:30:00.000Z',
  };
  const cache = (fields: Record<string, unknown> = {}) => JSON.stringify({ codeforces: { ...CODEFORCES, ...fields } }, null, 2);

  it('changes when a number or rank the sticky notes show changes', () => {
    const before = noteFields(cache());
    for (const change of [{ maxRating: 1700 }, { rating: 1600 }, { rank: 'expert' }, { solved: 655 }, { contests: 29 }, { solved: null }])
      expect(noteFields(cache(change)), JSON.stringify(change)).not.toBe(before);
  });

  it('stays the same when only the day the numbers were fetched changes, so a daily build leaves the posters as they are', () => {
    expect(noteFields(cache({ fetchedAt: '2026-12-24T00:30:00.000Z' }))).toBe(noteFields(cache()));
    expect(noteFields(JSON.stringify({ codeforces: CODEFORCES }))).toBe(noteFields(cache()));
  });

  it('rejects a cache the build would reject', () => {
    expect(() => noteFields(cache({ contests: 0 }))).toThrow(/contests/);
  });
});

describe('the committed posters', () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'scripts/desk-poster-manifest.json'), 'utf8')) as {
    fingerprint: string;
  };

  it('were drawn from the scene as it is now', () => {
    expect(manifest.fingerprint, 'Stale desk posters: run npm run posters').toBe(posterFingerprint(ROOT));
  });

  it('are fingerprinted from files and folders that exist', () => {
    expect(POSTER_INPUTS.length).toBeGreaterThan(0);
    for (const input of [...POSTER_INPUTS, POSTER_PROJECTS, POSTER_NUMBERS]) expect(existsSync(join(ROOT, input)), input).toBe(true);
  });

  it.each(
    POSTER_KINDS.flatMap((kind) =>
      THEMES.flatMap((theme) => POSTER_FORMATS.map((format) => [posterPath(kind, theme, format), kind] as const)),
    ),
  )('public/%s has its size and format', async (path, kind) => {
    const { width, height, format } = await sharp(join(ROOT, 'public', path)).metadata();
    const size = posterFileSize(kind);
    expect([width, height]).toEqual([size.width, size.height]);
    expect(path.endsWith(format === 'heif' ? 'avif' : (format ?? ''))).toBe(true);
  });
});
