/**
 * What the desk's posters were drawn from: a fingerprint of the scene's code
 * and data, kept in scripts/desk-poster-manifest.json when the posters are
 * drawn, so a unit test catches posters that no longer match the scene.
 * Node only; scripts/generate-desk-posters.mjs loads this file directly.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseLiveNumbers } from '../live-numbers.ts';
import { noteNumbers } from './notes.ts';

/** Bump when something outside POSTER_INPUTS changes how the posters look, so they are marked stale. */
export const POSTER_VERSION = 1;

/** Everything the posters are drawn from, from the repository's root: files, or folders taken whole. */
export const POSTER_INPUTS: readonly string[] = [
  'src/lib/desk',
  'src/components/desk/scene',
  'scripts/generate-desk-posters.mjs',
];

/**
 * The projects, a window each on the laptop screen the posters show
 * (src/lib/desk/windows.ts). Only what the windows show counts, so a new case
 * study or screenshot leaves the posters as they are.
 */
export const POSTER_PROJECTS = 'src/content/projects';
/** The frontmatter fields that decide the windows: which projects show, in what order, and what each says. */
const WINDOW_FIELDS: ReadonlySet<string> = new Set([
  'title',
  'windowTitle',
  'summary',
  'year',
  'order',
  'draft',
  'sticker',
]);

/**
 * The committed live numbers, which the posters' sticky notes show
 * (src/lib/desk/notes.ts). Only what the notes show counts, so the day the
 * numbers were fetched, which changes with every refresh, leaves the posters as they are.
 */
export const POSTER_NUMBERS = 'src/data/live-numbers.json';

/** What the sticky notes show of a live-numbers cache, `source` its JSON; throws if the build would reject it. */
export function noteFields(source: string): string {
  return JSON.stringify(noteNumbers(parseLiveNumbers(JSON.parse(source)).codeforces));
}

/** The files at `path`, or under it if it is a folder, in an order that is the same on every machine. */
function filesAt(root: string, path: string): string[] {
  if (!statSync(join(root, path)).isDirectory()) return [path];
  return readdirSync(join(root, path))
    .sort()
    .flatMap((name) => filesAt(root, `${path}/${name}`));
}

/**
 * The lines of a project file's frontmatter that set the fields its window
 * shows, with the lines that carry each on (indented or blank).
 */
export function windowFrontmatter(source: string): string {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source)?.[1] ?? '';
  const kept: string[] = [];
  let keeping = false;
  for (const line of frontmatter.split(/\r?\n/)) {
    const field = /^([A-Za-z_][\w-]*)\s*:/.exec(line)?.[1];
    if (field !== undefined) keeping = WINDOW_FIELDS.has(field);
    else if (line.trim() !== '' && !/^\s/.test(line)) keeping = false;
    if (keeping) kept.push(line);
  }
  return kept.join('\n');
}

/** The fingerprint of every input under `root`, the repository's root, and of the projects' windows. */
export function posterFingerprint(root: string): string {
  const hash = createHash('sha256').update(`desk posters ${POSTER_VERSION}\n`);
  for (const path of POSTER_INPUTS.flatMap((input) => filesAt(root, input))) {
    hash.update(`${path}\n`).update(readFileSync(join(root, path))).update('\n');
  }
  for (const path of filesAt(root, POSTER_PROJECTS).filter((file) => /\.mdx?$/.test(file))) {
    hash.update(`${path}\n${windowFrontmatter(readFileSync(join(root, path), 'utf8'))}\n`);
  }
  hash.update(`${POSTER_NUMBERS}\n${noteFields(readFileSync(join(root, POSTER_NUMBERS), 'utf8'))}\n`);
  return hash.digest('hex');
}
