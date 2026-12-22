/**
 * What the résumé's sheet was drawn from: a fingerprint of the PDF, the sheet's
 * sizes and the script that draws it, kept in scripts/resume-preview-manifest.json
 * when the sheet is drawn, so a unit test catches a sheet that no longer matches
 * the PDF. Node only; scripts/generate-resume-preview.mjs loads this file directly.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RESUME_PREVIEW } from './resume-preview.ts';

/** Bump when something outside RESUME_PREVIEW_INPUTS changes how the sheet looks, so it is marked stale. */
export const RESUME_PREVIEW_VERSION = 1;

/** Everything the sheet is drawn from, as files from the repository's root. */
export const RESUME_PREVIEW_INPUTS: readonly string[] = [
  `public/${RESUME_PREVIEW.pdf}`,
  'src/lib/resume-preview.ts',
  'scripts/generate-resume-preview.mjs',
];

/** The fingerprint of every input under `root`, the repository's root. */
export function resumePreviewFingerprint(root: string): string {
  const hash = createHash('sha256').update(`resume preview ${RESUME_PREVIEW_VERSION}\n`);
  for (const path of RESUME_PREVIEW_INPUTS) {
    hash.update(`${path}\n`).update(readFileSync(join(root, path))).update('\n');
  }
  return hash.digest('hex');
}
