/**
 * Thin Astro-side queries over the content collections. The rules live in
 * the pure helpers (../projects.ts, ../schemas.ts), which are unit tested;
 * this glue is covered by the e2e tests instead.
 */
import { getCollection, type CollectionEntry } from 'astro:content';
import { publishedProjects } from '../projects';

interface Ordered {
  data: { order: number };
}

function byOrder(a: Ordered, b: Ordered): number {
  return a.data.order - b.data.order;
}

export async function getPublishedProjects(): Promise<CollectionEntry<'projects'>[]> {
  return publishedProjects(await getCollection('projects'));
}

export async function getQA(): Promise<CollectionEntry<'qa'>[]> {
  return (await getCollection('qa')).toSorted(byOrder);
}

export async function getSkills(): Promise<CollectionEntry<'skills'>[]> {
  return (await getCollection('skills')).toSorted(byOrder);
}

export async function getAchievements(): Promise<CollectionEntry<'achievements'>[]> {
  return (await getCollection('achievements', ({ data }) => !data.draft)).toSorted(byOrder);
}

export async function getExperience(): Promise<CollectionEntry<'experience'>[]> {
  return (await getCollection('experience', ({ data }) => !data.draft)).toSorted(byOrder);
}
