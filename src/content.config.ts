import { defineCollection } from 'astro:content';
import { file, glob } from 'astro/loaders';
import {
  achievementSchema,
  createProjectSchema,
  experienceSchema,
  qaSchema,
  skillSchema,
} from './lib/schemas';

/** One Markdown file = one laptop window (with its sticker chip) + one case study. */
const projects = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/projects' }),
  schema: ({ image }) => createProjectSchema(image),
});

const qa = defineCollection({ loader: file('src/data/qa.yaml'), schema: qaSchema });
const skills = defineCollection({ loader: file('src/data/skills.yaml'), schema: skillSchema });
const achievements = defineCollection({
  loader: file('src/data/achievements.yaml'),
  schema: achievementSchema,
});
const experience = defineCollection({
  loader: file('src/data/experience.yaml'),
  schema: experienceSchema,
});

export const collections = { projects, qa, skills, achievements, experience };
