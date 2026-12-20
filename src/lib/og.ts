/**
 * Per-project preview images. They are drawn by scripts/generate-brand-assets.mjs
 * and committed; the fingerprint lets a unit test catch an image that no longer
 * matches its project. No relative imports, so the Node script can load this
 * file directly.
 */
import { createHash } from 'node:crypto';

/** Bump when the image template changes, so every image is marked stale. */
export const OG_TEMPLATE_VERSION = 1;

export interface OgContent {
  title: string;
  summary: string;
  team: boolean;
}

export function ogFingerprint({ title, summary, team }: OgContent): string {
  const content = JSON.stringify([OG_TEMPLATE_VERSION, title, summary, team]);
  return createHash('sha256').update(content).digest('hex');
}

/** Site path of a project's preview image (pass through withBase). */
export function ogImagePath(id: string): string {
  return `og/${id}.png`;
}

/** Alt text for a project's preview image: what it shows, in words. */
export function ogImageAlt(title: string, summary: string): string {
  const lead = title.endsWith('.') ? title : `${title}.`;
  return `${lead} ${summary}`;
}
