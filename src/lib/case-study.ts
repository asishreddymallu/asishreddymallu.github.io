/**
 * The case-study section contract. Bodies are MDX with level-two headings
 * from a fixed list, in a fixed order. A section without verified content is
 * left out, never padded, so adding one later is a content-only change.
 */

export const CASE_STUDY_SECTIONS = [
  'Problem',
  'What I built',
  'Architecture',
  'Hardest bug and how I found it',
  'Results',
] as const;

/** Built by the page from the project's repo and demo links, never written by hand. */
export const LINKS_SECTION = 'Links';

const FENCE = /^\s*(```|~~~)/;
const H1 = /^#\s+\S/;
const H2 = /^##\s+(.+?)\s*#*\s*$/;
const STATEMENT = /^\s*(import|export)\s/;
const COMMENT_START = /^\s*\{\/\*/;
const COMMENT_END = /\*\/\}\s*$/;

interface Line {
  text: string;
  inFence: boolean;
  /** Blank, or part of an import/export statement or an MDX comment: not content. */
  ignorable: boolean;
}

function braceDepth(text: string): number {
  return (text.match(/\{/g)?.length ?? 0) - (text.match(/\}/g)?.length ?? 0);
}

/**
 * Splits a body into lines and marks what is not content. Import/export
 * statements and {/* comments *\/} may run over several lines: a statement
 * lasts until its braces close, a comment until its closing *\/}.
 */
function lines(body: string): Line[] {
  let inFence = false;
  let inComment = false;
  let statementDepth = 0;
  return body.split('\n').map((text) => {
    const isFence = FENCE.test(text);
    let ignorable: boolean;
    if (inFence || isFence) {
      ignorable = false;
    } else if (inComment || COMMENT_START.test(text)) {
      ignorable = true;
      inComment = !COMMENT_END.test(text);
    } else if (statementDepth > 0 || STATEMENT.test(text)) {
      ignorable = true;
      statementDepth = Math.max(0, statementDepth + braceDepth(text));
    } else {
      ignorable = text.trim() === '';
    }
    const line = { text, inFence: inFence || isFence, ignorable };
    if (isFence) inFence = !inFence;
    return line;
  });
}

function headingOf(line: Line): string | null {
  if (line.inFence || line.ignorable) return null;
  return H2.exec(line.text)?.[1] ?? null;
}

/** The level-two headings of a Markdown or MDX body, in order. */
export function sectionsIn(body: string): string[] {
  return lines(body).flatMap((line) => headingOf(line) ?? []);
}

function isIgnorable(line: Line): boolean {
  return line.ignorable;
}

function leadProblems(all: Line[]): string[] {
  const firstSection = all.findIndex((line) => headingOf(line) !== null);
  const lead = firstSection === -1 ? all : all.slice(0, firstSection);
  // A stray "# " title is reported on its own, not also as lead content.
  return lead.some((line) => !isIgnorable(line) && !H1.test(line.text))
    ? ['Content before the first section. Start the body with a "## " heading.']
    : [];
}

function emptySections(all: Line[]): string[] {
  const problems: string[] = [];
  let current: string | null = null;
  let hasContent = false;
  const close = (): void => {
    if (current !== null && !hasContent) {
      problems.push(`Section "${current}" is empty. Leave it out until there is verified content.`);
    }
  };
  for (const line of all) {
    const heading = headingOf(line);
    if (heading !== null) {
      close();
      current = heading;
      hasContent = false;
    } else if (!isIgnorable(line)) {
      hasContent = true;
    }
  }
  close();
  return problems;
}

function orderProblems(sections: readonly string[]): string[] {
  const allowed: readonly string[] = CASE_STUDY_SECTIONS;
  const problems: string[] = [];
  const seen = new Set<string>();
  let lastIndex = -1;
  let lastTitle = '';
  for (const title of sections) {
    if (title === LINKS_SECTION) {
      problems.push('Do not write a "Links" section; the page builds it from repo and demo.');
      continue;
    }
    const index = allowed.indexOf(title);
    if (index === -1) {
      problems.push(`Unknown section "${title}". Use one of: ${allowed.join(', ')}.`);
    } else if (seen.has(title)) {
      problems.push(`Section "${title}" appears twice.`);
    } else if (index < lastIndex) {
      problems.push(`Section "${title}" must come before "${lastTitle}".`);
    } else {
      lastIndex = index;
      lastTitle = title;
    }
    seen.add(title);
  }
  return problems;
}

/** Every way the body breaks the contract; empty when it is valid. */
export function validateCaseStudyBody(body: string): string[] {
  const all = lines(body);
  const sections = sectionsIn(body);
  if (sections.length === 0 && all.every(isIgnorable)) return ['The case study has no sections.'];
  const h1 = all.some((line) => !line.inFence && H1.test(line.text))
    ? ['Remove the "# " heading; the page title is the h1.']
    : [];
  return [...h1, ...leadProblems(all), ...orderProblems(sections), ...emptySections(all)];
}

/** Fails the build, naming the project, when its body breaks the contract. */
export function assertCaseStudyBody(id: string, body: string): void {
  const problems = validateCaseStudyBody(body);
  if (problems.length > 0) {
    throw new Error(`Case study "${id}" breaks the section rules:\n- ${problems.join('\n- ')}`);
  }
}
