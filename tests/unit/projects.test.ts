import { describe, expect, it } from 'vitest';
import {
  assertCaseStudy,
  MIN_CASE_STUDY_LENGTH,
  neighbours,
  projectPath,
  publishedProjects,
  transitionName,
  type ProjectEntryLike,
} from '../../src/lib/projects';

function entry(
  id: string,
  data: Partial<ProjectEntryLike['data']> = {},
  body = '',
): ProjectEntryLike {
  return { id, body, data: { order: 10, draft: false, private: false, title: id, ...data } };
}

describe('publishedProjects', () => {
  it('hides drafts', () => {
    const result = publishedProjects([entry('a'), entry('b', { draft: true })]);
    expect(result.map((p) => p.id)).toEqual(['a']);
  });

  it('sorts by order, then by title', () => {
    const result = publishedProjects([
      entry('c', { order: 2 }),
      entry('b', { order: 1, title: 'Beta' }),
      entry('a', { order: 1, title: 'Alpha' }),
    ]);
    expect(result.map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });

  it('does not mutate the input array', () => {
    const input = [entry('b', { order: 2 }), entry('a', { order: 1 })];
    publishedProjects(input);
    expect(input.map((p) => p.id)).toEqual(['b', 'a']);
  });

  it('fails the build when a published private project has no case study', () => {
    expect(() => publishedProjects([entry('secret', { private: true }, 'Too short.')])).toThrow(
      /secret/,
    );
  });
});

describe('assertCaseStudy', () => {
  it('passes public projects without a body', () => {
    expect(() => assertCaseStudy(entry('a'))).not.toThrow();
  });

  it('passes a private project with a long enough body', () => {
    const body = 'x'.repeat(MIN_CASE_STUDY_LENGTH);
    expect(() => assertCaseStudy(entry('a', { private: true }, body))).not.toThrow();
  });

  it('ignores surrounding whitespace when measuring the body', () => {
    const body = `   ${'x'.repeat(MIN_CASE_STUDY_LENGTH - 1)}   `;
    expect(() => assertCaseStudy(entry('a', { private: true }, body))).toThrow();
  });

  it('treats a missing body as empty', () => {
    const noBody = { ...entry('a', { private: true }), body: undefined };
    expect(() => assertCaseStudy(noBody)).toThrow(/case-study/);
  });
});

describe('projectPath', () => {
  it('is the case-study path under /projects/, with a trailing slash', () => {
    expect(projectPath('atlas')).toBe('projects/atlas/');
  });
});

describe('transitionName', () => {
  it('names the title morph after the project id', () => {
    expect(transitionName('kla-image-restoration')).toBe('project-title-kla-image-restoration');
  });

  it('turns characters a CSS name cannot hold into hyphens', () => {
    expect(transitionName('a b/c.d')).toBe('project-title-a-b-c-d');
  });
});

describe('neighbours', () => {
  const list = [entry('a'), entry('b'), entry('c')];

  it('gives the previous and the next project in display order', () => {
    const { previous, next } = neighbours(list, 'b');
    expect([previous?.id, next?.id]).toEqual(['a', 'c']);
  });

  it('has no previous project for the first one, and does not wrap around', () => {
    const { previous, next } = neighbours(list, 'a');
    expect([previous, next?.id]).toEqual([undefined, 'b']);
  });

  it('has no next project for the last one', () => {
    const { previous, next } = neighbours(list, 'c');
    expect([previous?.id, next]).toEqual(['b', undefined]);
  });

  it('has neither for a single project', () => {
    expect(neighbours([entry('a')], 'a')).toEqual({ previous: undefined, next: undefined });
  });

  it('fails loudly for an id that is not in the list', () => {
    expect(() => neighbours(list, 'zzz')).toThrow(/zzz/);
  });
});
