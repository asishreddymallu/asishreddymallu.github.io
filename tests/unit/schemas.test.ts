import { z } from 'astro/zod';
import { describe, expect, it } from 'vitest';
import {
  achievementSchema,
  createProjectSchema,
  experienceSchema,
  qaSchema,
  skillSchema,
} from '../../src/lib/schemas';

// In tests a screenshot is just a path; in Astro it is the image() helper.
const projectSchema = createProjectSchema(() => z.string());

const publicProject = {
  title: 'Atlas',
  summary: 'A RISC-V simulator.',
  headline: '4,363 tests',
  stack: ['C++20'],
  year: 2026,
  order: 1,
  repo: 'https://github.com/asishreddymallu/Atlas',
  sticker: { label: 'RISC-V', accent: 'screen' },
};

const privateProject = {
  ...publicProject,
  repo: undefined,
  private: true,
  screenshots: [{ src: 'shot.png', alt: 'The dashboard' }],
};

function issues(input: unknown): string[] {
  const result = projectSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe('project schema', () => {
  it('accepts a public project with a repo', () => {
    expect(issues(publicProject)).toEqual([]);
  });

  it('accepts a public project with only a demo', () => {
    expect(issues({ ...publicProject, repo: undefined, demo: 'https://example.com' })).toEqual([]);
  });

  it('keeps the shorter title a project asks its laptop window to show', () => {
    const project = projectSchema.parse({ ...publicProject, title: 'Atlas Simulator', windowTitle: 'Atlas' });
    expect(project.windowTitle).toBe('Atlas');
  });

  it('does not need a window title', () => {
    expect(projectSchema.parse(publicProject).windowTitle).toBeUndefined();
  });

  it('rejects a blank window title', () => {
    expect(issues({ ...publicProject, windowTitle: '   ' }).length).toBeGreaterThan(0);
  });

  it('rejects a public project with neither repo nor demo', () => {
    expect(issues({ ...publicProject, repo: undefined })).toContain(
      'A public project needs a repo or a demo link.',
    );
  });

  it('accepts a private project with a screenshot', () => {
    expect(issues(privateProject)).toEqual([]);
  });

  it('rejects a private project without a screenshot', () => {
    expect(issues({ ...privateProject, screenshots: [] })).toContain(
      'A private project needs at least one screenshot.',
    );
  });

  it('rejects a repo link on a private project, since visitors would get a 404', () => {
    expect(issues({ ...privateProject, repo: 'https://github.com/a/b' })).toContain(
      'A private project cannot link its repo.',
    );
  });

  it('lets drafts skip the completeness rules', () => {
    expect(issues({ ...publicProject, repo: undefined, draft: true })).toEqual([]);
    expect(issues({ ...privateProject, screenshots: [], draft: true })).toEqual([]);
  });

  it('only accepts https links', () => {
    expect(issues({ ...publicProject, repo: 'http://github.com/a/b' })).not.toEqual([]);
    expect(issues({ ...publicProject, repo: 'javascript:alert(1)' })).not.toEqual([]);
  });

  it('keeps the summary to one line (160 characters)', () => {
    expect(issues({ ...publicProject, summary: 'a'.repeat(161) })).not.toEqual([]);
  });

  it('requires alt text on screenshots', () => {
    expect(issues({ ...privateProject, screenshots: [{ src: 'shot.png', alt: '' }] })).not.toEqual([]);
  });

  it('requires a headline number on published projects, for the Quick view row', () => {
    expect(issues({ ...publicProject, headline: undefined })).toEqual([
      'A published project needs a headline: one verified number for its Quick view row.',
    ]);
  });

  it('lets drafts leave the headline out', () => {
    expect(issues({ ...publicProject, headline: undefined, draft: true })).toEqual([]);
  });

  it('keeps the headline short enough for one line', () => {
    expect(issues({ ...publicProject, headline: 'x'.repeat(73) })).not.toEqual([]);
    expect(issues({ ...publicProject, headline: 'x'.repeat(72) })).toEqual([]);
  });

  it('accepts an optional caption on a screenshot', () => {
    const shot = { src: 'shot.png', alt: 'The dashboard', caption: 'Team project screenshot.' };
    expect(issues({ ...publicProject, screenshots: [shot] })).toEqual([]);
    expect(issues({ ...publicProject, screenshots: [{ ...shot, caption: '' }] })).not.toEqual([]);
  });

  it('applies defaults for private, team, draft and screenshots', () => {
    const parsed = projectSchema.parse(publicProject);
    expect(parsed).toMatchObject({ private: false, team: false, draft: false, screenshots: [] });
  });
});

describe('data schemas', () => {
  it('accepts a Q&A pair and rejects an empty answer', () => {
    expect(qaSchema.safeParse({ question: 'Why CS?', answer: 'Puzzles.', order: 1 }).success).toBe(true);
    expect(qaSchema.safeParse({ question: 'Why CS?', answer: '', order: 1 }).success).toBe(false);
  });

  it('requires at least one proof for every skill', () => {
    expect(skillSchema.safeParse({ skill: 'C++', order: 1, proof: [] }).success).toBe(false);
    expect(
      skillSchema.safeParse({ skill: 'C++', order: 1, proof: [{ label: 'Codeforces' }] }).success,
    ).toBe(true);
  });

  it('limits achievements to the known kinds', () => {
    const base = { title: 'JEE Advanced 2025', order: 1 };
    expect(achievementSchema.safeParse({ ...base, kind: 'exam' }).success).toBe(true);
    expect(achievementSchema.safeParse({ ...base, kind: 'contest' }).success).toBe(true);
    expect(achievementSchema.safeParse({ ...base, kind: 'other' }).success).toBe(false);
  });

  it('lets an achievement take its numbers from a live source, and only a known one', () => {
    const base = { title: 'Codeforces Expert', kind: 'contest', order: 3 };
    expect(achievementSchema.parse({ ...base, live: 'codeforces' }).live).toBe('codeforces');
    expect(achievementSchema.parse(base).live).toBeUndefined();
    expect(achievementSchema.safeParse({ ...base, live: 'github' }).success).toBe(false);
  });

  it('accepts years and year-months on experience entries, and nothing else', () => {
    const base = { title: 'B.Tech', org: 'IIT Hyderabad', order: 1 };
    expect(experienceSchema.safeParse({ ...base, start: '2025', end: '2029' }).success).toBe(true);
    expect(experienceSchema.safeParse({ ...base, start: '2026-12' }).success).toBe(true);
    expect(experienceSchema.safeParse({ ...base, start: 'Dec 2026' }).success).toBe(false);
  });
});
