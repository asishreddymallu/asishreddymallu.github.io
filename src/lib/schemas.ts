/**
 * Content schemas, shared by the Astro collections (src/content.config.ts)
 * and the unit tests. Kept free of `astro:content` so they run in Vitest.
 */
import { z } from 'astro/zod';

const httpsUrl = z.url({ protocol: /^https$/, message: 'Links must be https URLs.' });
const text = z.string().trim().min(1);
const yearMonth = z
  .string()
  .regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/, 'Use YYYY or YYYY-MM.');

export const ACCENTS = ['lamp', 'ball', 'screen'] as const;
export const ACHIEVEMENT_KINDS = ['exam', 'contest', 'sport', 'hackathon'] as const;
/** Where an achievement can take its numbers from at build time (src/lib/live-numbers.ts). */
export const LIVE_SOURCES = ['codeforces'] as const;

const SUMMARY_MAX_LENGTH = 160;
const HEADLINE_MAX_LENGTH = 72;
const STICKER_LABEL_MAX_LENGTH = 12;

/**
 * Builds the project schema. `image` is Astro's image() helper in the build
 * and a plain string schema in tests.
 *
 * Rules for published (non-draft) projects:
 *  - every project has a headline number for its Quick view row;
 *  - public projects need a repo or a demo link;
 *  - private projects need at least one screenshot (and a case-study body,
 *    checked in src/lib/projects.ts because the body is not frontmatter);
 *  - private projects never link their repo, since visitors would get a 404.
 */
export function createProjectSchema<T extends z.ZodType>(image: () => T) {
  return z
    .object({
      title: text,
      /**
       * A shorter title for the project's window on the laptop screen, where a long one
       * is cut. Without one the window shows the title less any parenthetical at its end.
       */
      windowTitle: text.optional(),
      summary: text.max(SUMMARY_MAX_LENGTH),
      /** One verified number for the Quick view row, e.g. "4,363 tests". */
      headline: text.max(HEADLINE_MAX_LENGTH).optional(),
      stack: z.array(text).min(1),
      year: z.number().int().min(2000).max(2100),
      order: z.number().int(),
      role: text.optional(),
      team: z.boolean().default(false),
      private: z.boolean().default(false),
      repo: httpsUrl.optional(),
      demo: httpsUrl.optional(),
      sticker: z.object({
        label: text.max(STICKER_LABEL_MAX_LENGTH),
        accent: z.enum(ACCENTS),
      }),
      screenshots: z
        .array(z.object({ src: image(), alt: text, caption: text.optional() }))
        .default([]),
      draft: z.boolean().default(false),
    })
    .superRefine((project, ctx) => {
      if (project.private && project.repo) {
        ctx.addIssue({
          code: 'custom',
          path: ['repo'],
          message: 'A private project cannot link its repo.',
        });
      }
      if (project.draft) return;
      if (!project.headline) {
        ctx.addIssue({
          code: 'custom',
          path: ['headline'],
          message: 'A published project needs a headline: one verified number for its Quick view row.',
        });
      }
      if (!project.private && !project.repo && !project.demo) {
        ctx.addIssue({
          code: 'custom',
          path: ['repo'],
          message: 'A public project needs a repo or a demo link.',
        });
      }
      if (project.private && project.screenshots.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['screenshots'],
          message: 'A private project needs at least one screenshot.',
        });
      }
    });
}

export const qaSchema = z.object({
  question: text,
  answer: text,
  order: z.number().int(),
});

export const skillSchema = z.object({
  skill: text,
  order: z.number().int(),
  proof: z.array(z.object({ label: text, href: httpsUrl.optional() })).min(1),
});

export const achievementSchema = z.object({
  title: text,
  detail: text.optional(),
  year: z.number().int().optional(),
  kind: z.enum(ACHIEVEMENT_KINDS),
  href: httpsUrl.optional(),
  order: z.number().int(),
  draft: z.boolean().default(false),
  /**
   * The live numbers this achievement shows: its title and detail come from
   * them, and the title and detail written here are kept as the words they replace.
   */
  live: z.enum(LIVE_SOURCES).optional(),
});

export const experienceSchema = z.object({
  title: text,
  org: text,
  start: yearMonth,
  end: yearMonth.optional(),
  expected: z.boolean().default(false),
  summary: text.optional(),
  href: httpsUrl.optional(),
  order: z.number().int(),
  draft: z.boolean().default(false),
});

export type QA = z.infer<typeof qaSchema>;
export type Skill = z.infer<typeof skillSchema>;
export type Achievement = z.infer<typeof achievementSchema>;
export type Experience = z.infer<typeof experienceSchema>;
