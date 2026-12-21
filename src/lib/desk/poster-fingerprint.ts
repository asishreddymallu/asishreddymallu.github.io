/**
 * What the desk's posters were drawn from: a fingerprint of the scene's code
 * and data, kept in scripts/desk-poster-manifest.json when the posters are
 * drawn, so a unit test catches posters that no longer match the scene.
 * Node only; scripts/generate-desk-posters.mjs loads this file directly.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Bump when something outside POSTER_INPUTS changes how the posters look, so they are marked stale. */
export const POSTER_VERSION = 1;

/** Everything the posters are drawn from, from the repository's root: files, or folders taken whole. */
export const POSTER_INPUTS: readonly string[] = [
  'src/lib/desk',
  'src/components/desk/scene',
  'scripts/generate-desk-posters.mjs',
];

/** The files at `path`, or under it if it is a folder, in an order that is the same on every machine. */
function filesAt(root: string, path: string): string[] {
  if (!statSync(join(root, path)).isDirectory()) return [path];
  return readdirSync(join(root, path))
    .sort()
    .flatMap((name) => filesAt(root, `${path}/${name}`));
}

/** The fingerprint of every input under `root`, the repository's root. */
export function posterFingerprint(root: string): string {
  const hash = createHash('sha256').update(`desk posters ${POSTER_VERSION}\n`);
  for (const path of POSTER_INPUTS.flatMap((input) => filesAt(root, input))) {
    hash.update(`${path}\n`).update(readFileSync(join(root, path))).update('\n');
  }
  return hash.digest('hex');
}
