/**
 * The résumé panel's sheet: page 1 of the résumé PDF as an image, drawn by
 * scripts/generate-resume-preview.mjs (`npm run resume-preview`), so the panel
 * shows a sheet of paper instead of embedding the PDF. Paper looks the same in
 * both themes, so there is one page, not one per theme.
 */
import { profile } from '../data/profile.ts';

export interface ResumePreview {
  /** The résumé PDF, under public/. */
  readonly pdf: string;
  /** Page 1 in each image format, under public/, the smallest first. */
  readonly files: Readonly<Record<'avif' | 'webp', string>>;
  /** The page's size in image pixels: twice the widest the panel shows it, for sharp text on 2x screens. */
  readonly width: number;
  readonly height: number;
}

export const RESUME_PREVIEW: ResumePreview = {
  pdf: profile.resume.href,
  files: { avif: 'resume/page-1.avif', webp: 'resume/page-1.webp' },
  // An A4 page, 595 x 842 pt, 1024 px wide.
  width: 1024,
  height: 1449,
};
