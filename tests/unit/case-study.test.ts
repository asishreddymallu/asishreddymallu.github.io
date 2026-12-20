import { describe, expect, it } from 'vitest';
import {
  assertCaseStudyBody,
  CASE_STUDY_SECTIONS,
  LINKS_SECTION,
  sectionsIn,
  validateCaseStudyBody,
} from '../../src/lib/case-study';

const body = (...lines: string[]): string => lines.join('\n');

describe('CASE_STUDY_SECTIONS', () => {
  it('lists the written sections in their fixed order', () => {
    expect(CASE_STUDY_SECTIONS).toEqual([
      'Problem',
      'What I built',
      'Architecture',
      'Hardest bug and how I found it',
      'Results',
    ]);
  });

  it('leaves Links to the page template', () => {
    expect(CASE_STUDY_SECTIONS).not.toContain(LINKS_SECTION);
  });
});

describe('sectionsIn', () => {
  it('returns the level-two headings in order', () => {
    expect(sectionsIn(body('## Problem', 'text', '### A detail', '## Results', 'more'))).toEqual([
      'Problem',
      'Results',
    ]);
  });

  it('ignores headings inside fenced code', () => {
    expect(sectionsIn(body('## Problem', '```md', '## Not a heading', '```'))).toEqual([
      'Problem',
    ]);
  });

  it('trims trailing spaces and closing hashes', () => {
    expect(sectionsIn('## Results  ##  ')).toEqual(['Results']);
  });
});

describe('validateCaseStudyBody', () => {
  it('accepts every section in order', () => {
    const all = CASE_STUDY_SECTIONS.flatMap((title) => [`## ${title}`, 'Something real.']);
    expect(validateCaseStudyBody(body(...all))).toEqual([]);
  });

  it('accepts a subset, because sections without verified content are left out', () => {
    expect(validateCaseStudyBody(body('## What I built', 'x', '## Results', 'y'))).toEqual([]);
  });

  it('allows imports and MDX comments before the first section', () => {
    const source = body(
      "import Diagram from '../../components/diagrams/Atlas.astro';",
      '',
      '{/* TODO(asish): approve the wording */}',
      '## Problem',
      'x',
    );
    expect(validateCaseStudyBody(source)).toEqual([]);
  });

  it('allows an import and an MDX comment that run over several lines', () => {
    const source = body(
      'import {',
      '  Diagram,',
      '  Screenshot,',
      "} from '../../components/case-study';",
      '{/*',
      '  TODO(asish): approve the wording.',
      '*/}',
      '## Problem',
      'x',
    );
    expect(validateCaseStudyBody(source)).toEqual([]);
  });

  it('treats a section holding only a comment as empty', () => {
    const source = body('## Problem', '{/*', '  TODO: the hardest bug goes here.', '*/}', '## Results', 'y');
    expect(validateCaseStudyBody(source)).toEqual([
      'Section "Problem" is empty. Leave it out until there is verified content.',
    ]);
  });

  it('still counts prose that follows a comment on the same section', () => {
    expect(validateCaseStudyBody(body('## Problem', '{/*', 'note', '*/}', 'Real text.'))).toEqual([]);
  });

  it('rejects prose before the first section', () => {
    expect(validateCaseStudyBody(body('An intro.', '## Problem', 'x'))).toEqual([
      'Content before the first section. Start the body with a "## " heading.',
    ]);
  });

  it('rejects a section that is not in the fixed list', () => {
    expect(validateCaseStudyBody(body('## Overview', 'x'))).toEqual([
      'Unknown section "Overview". Use one of: Problem, What I built, Architecture, Hardest bug and how I found it, Results.',
    ]);
  });

  it('rejects a hand-written Links section', () => {
    expect(validateCaseStudyBody(body('## Links', 'x'))).toEqual([
      'Do not write a "Links" section; the page builds it from repo and demo.',
    ]);
  });

  it('rejects sections out of order', () => {
    expect(validateCaseStudyBody(body('## Results', 'x', '## Problem', 'y'))).toEqual([
      'Section "Problem" must come before "Results".',
    ]);
  });

  it('rejects a repeated section', () => {
    expect(validateCaseStudyBody(body('## Results', 'x', '## Results', 'y'))).toEqual([
      'Section "Results" appears twice.',
    ]);
  });

  it('rejects an empty section, since empty sections are left out instead', () => {
    expect(validateCaseStudyBody(body('## Problem', '', '## Results', 'y'))).toEqual([
      'Section "Problem" is empty. Leave it out until there is verified content.',
    ]);
  });

  it('rejects a level-one heading, since the page title is the only h1', () => {
    expect(validateCaseStudyBody(body('# Atlas', '## Problem', 'x'))).toEqual([
      'Remove the "# " heading; the page title is the h1.',
    ]);
  });

  it('rejects a body with no sections', () => {
    expect(validateCaseStudyBody('')).toEqual(['The case study has no sections.']);
  });
});

describe('assertCaseStudyBody', () => {
  it('passes a valid body', () => {
    expect(() => assertCaseStudyBody('atlas', body('## Problem', 'x'))).not.toThrow();
  });

  it('fails the build with the project id and every problem', () => {
    expect(() => assertCaseStudyBody('atlas', body('Intro.', '## Overview', 'x'))).toThrow(
      /atlas[\s\S]*Content before[\s\S]*Unknown section "Overview"/,
    );
  });
});
