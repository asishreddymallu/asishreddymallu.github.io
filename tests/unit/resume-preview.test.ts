/**
 * The résumé panel's page: page 1 of the résumé PDF as an image, drawn by
 * scripts/generate-resume-preview.mjs. It must match the PDF it shows and
 * the size the panel sets aside for it.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { RESUME_PREVIEW } from '../../src/lib/resume-preview';
import { RESUME_PREVIEW_INPUTS, resumePreviewFingerprint } from '../../src/lib/resume-preview-fingerprint';

const ROOT = process.cwd();
const MANIFEST = 'scripts/resume-preview-manifest.json';

describe("the résumé's page", () => {
  it('was drawn from the résumé PDF as it is now', () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, MANIFEST), 'utf8')) as { fingerprint: string };
    expect(manifest.fingerprint, 'Stale résumé preview: run npm run resume-preview').toBe(
      resumePreviewFingerprint(ROOT),
    );
  });

  it('is fingerprinted from files that exist, the PDF among them', () => {
    expect(RESUME_PREVIEW_INPUTS).toContain(`public/${RESUME_PREVIEW.pdf}`);
    for (const path of RESUME_PREVIEW_INPUTS) expect(() => readFileSync(join(ROOT, path)), path).not.toThrow();
  });

  it.each(Object.entries(RESUME_PREVIEW.files))('is a %s file of the size the panel sets aside', async (kind, path) => {
    const { width, height, format } = await sharp(join(ROOT, 'public', path)).metadata();
    expect(format === 'heif' ? 'avif' : format).toBe(kind);
    expect([width, height]).toEqual([RESUME_PREVIEW.width, RESUME_PREVIEW.height]);
  });
});
