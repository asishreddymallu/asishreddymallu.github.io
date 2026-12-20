/** Pure helpers for the projects collection (no astro:content import). */

/** A private project's case study must be at least this many characters. */
export const MIN_CASE_STUDY_LENGTH = 200;

export interface ProjectEntryLike {
  id: string;
  body?: string | undefined;
  data: {
    title: string;
    order: number;
    draft: boolean;
    private: boolean;
  };
}

/**
 * Private projects have no repo to show, so their case study has to carry
 * the proof. Throws (and so fails the build) when it is missing.
 */
export function assertCaseStudy(entry: ProjectEntryLike): void {
  if (!entry.data.private) return;
  const length = (entry.body ?? '').trim().length;
  if (length < MIN_CASE_STUDY_LENGTH) {
    throw new Error(
      `Project "${entry.id}" is private, so it needs a case-study body of at least ` +
        `${MIN_CASE_STUDY_LENGTH} characters (found ${length}). Add one or mark it draft: true.`,
    );
  }
}

/** Published projects in display order. Returns a new array. */
export function publishedProjects<T extends ProjectEntryLike>(entries: readonly T[]): T[] {
  const published = entries.filter((entry) => !entry.data.draft);
  published.forEach(assertCaseStudy);
  return published.toSorted(
    (a, b) => a.data.order - b.data.order || a.data.title.localeCompare(b.data.title),
  );
}
