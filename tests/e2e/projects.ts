/**
 * The projects as the e2e tests expect to see them, read straight from the
 * content files, so the tests follow the content instead of repeating it.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import type { WindowAccent } from '../../src/lib/desk/windows';

export const ORIGIN = 'https://asishreddymallu.github.io';

export interface ProjectFixture {
  id: string;
  title: string;
  /** The shorter title its laptop window shows, if the project asks for one. */
  windowTitle?: string;
  summary: string;
  year: number;
  sticker: { label: string; accent: WindowAccent };
  headline?: string;
  order: number;
  team?: boolean;
  private?: boolean;
  draft?: boolean;
  repo?: string;
  demo?: string;
  screenshots?: { alt: string; caption?: string }[];
}

const projectDir = join(process.cwd(), 'src/content/projects');

export const allProjects: ProjectFixture[] = readdirSync(projectDir)
  .filter((file) => /\.mdx?$/.test(file))
  .map((file) => {
    const source = readFileSync(join(projectDir, file), 'utf8');
    const frontmatter = /^---\n([\s\S]*?)\n---/.exec(source)?.[1] ?? '';
    return { id: file.replace(/\.mdx?$/, ''), ...(parse(frontmatter) as Omit<ProjectFixture, 'id'>) };
  });

/** Published projects in display order, as the site sorts them. */
export const publishedProjects = allProjects
  .filter((project) => !project.draft)
  .toSorted((a, b) => a.order - b.order || a.title.localeCompare(b.title));

export const draftProjects = allProjects.filter((project) => project.draft);

export const caseStudyPath = (id: string): string => `/projects/${id}/`;
