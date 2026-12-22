/**
 * Integration test: every real content file must pass the same schemas the
 * Astro build uses, so broken content fails here before it fails in CI.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { z } from 'astro/zod';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { validateCaseStudyBody } from '../../src/lib/case-study';
import { ogFingerprint, ogImagePath } from '../../src/lib/og';
import { assertCaseStudy } from '../../src/lib/projects';
import {
  achievementSchema,
  createProjectSchema,
  experienceSchema,
  qaSchema,
  skillSchema,
} from '../../src/lib/schemas';

const root = new URL('../../src/', import.meta.url);
const projectSchema = createProjectSchema(() => z.string());

function readYamlList(name: string): unknown[] {
  const data: unknown = parse(readFileSync(new URL(`data/${name}.yaml`, root), 'utf8'));
  if (!Array.isArray(data)) throw new Error(`${name}.yaml must be a list`);
  return data;
}

function splitFrontmatter(source: string): { data: unknown; body: string } {
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(source);
  if (!match) throw new Error('Missing frontmatter');
  return { data: parse(match[1] ?? ''), body: match[2] ?? '' };
}

// Dashes the design forbids in UI copy (em dash and the horizontal bar).
const FORBIDDEN_DASHES = /[\u2014\u2015]/;

describe.each([
  ['qa', qaSchema, 5],
  ['skills', skillSchema, 1],
  ['achievements', achievementSchema, 7],
  ['experience', experienceSchema, 1],
] as const)('src/data/%s.yaml', (name, schema, minimum) => {
  const entries = readYamlList(name);

  it(`has at least ${minimum} entries`, () => {
    expect(entries.length).toBeGreaterThanOrEqual(minimum);
  });

  it.each(entries.map((e, i) => [i, e] as const))('entry %i matches the schema', (_i, e) => {
    const result = schema.safeParse(e);
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
  });

  it('has unique ids', () => {
    const ids = entries.map((e) => (e as { id?: unknown }).id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has no em dashes', () => {
    expect(readFileSync(new URL(`data/${name}.yaml`, root), 'utf8')).not.toMatch(FORBIDDEN_DASHES);
  });
});

describe('src/content/projects', () => {
  const dir = new URL('content/projects/', root);
  const files = readdirSync(dir).filter((f) => /\.mdx?$/.test(f));

  it('has at least one published project', () => {
    const published = files.filter((f) => {
      const { data } = splitFrontmatter(readFileSync(new URL(f, dir), 'utf8'));
      return !(data as { draft?: boolean }).draft;
    });
    expect(published.length).toBeGreaterThan(0);
  });

  it.each(files)('%s matches the schema and the case-study rule', (file) => {
    const source = readFileSync(new URL(file, dir), 'utf8');
    const { data, body } = splitFrontmatter(source);
    const result = projectSchema.safeParse(data);
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
    if (!result.success) return;
    // Drafts are never published, so the case-study rule applies only to the rest.
    if (!result.data.draft) {
      expect(() => assertCaseStudy({ id: file, body, data: result.data })).not.toThrow();
      expect(validateCaseStudyBody(body)).toEqual([]);
    }
    expect(source).not.toMatch(FORBIDDEN_DASHES);
  });
});

describe('per-project preview images', () => {
  const dir = new URL('content/projects/', root);
  const publicDir = new URL('../public/', root);
  const manifest = JSON.parse(
    readFileSync(new URL('../scripts/og-manifest.json', root), 'utf8'),
  ) as Record<string, string>;
  const published = readdirSync(dir)
    .filter((f) => /\.mdx?$/.test(f))
    .map((file) => {
      const parsed = projectSchema.parse(splitFrontmatter(readFileSync(new URL(file, dir), 'utf8')).data);
      return { id: file.replace(/\.mdx?$/, ''), ...parsed };
    })
    .filter((project) => !project.draft);

  it.each(published.map((p) => [p.id, p] as const))(
    '%s has a 1200 by 630 image made from its current title and summary',
    (id, project) => {
      const file = new URL(ogImagePath(id), publicDir);
      expect(existsSync(file), `Missing public/${ogImagePath(id)}: run npm run assets`).toBe(true);
      const png = PNG.sync.read(readFileSync(file));
      expect([png.width, png.height]).toEqual([1200, 630]);
      expect(manifest[id], `Stale public/${ogImagePath(id)}: run npm run assets`).toBe(
        ogFingerprint({ title: project.title, summary: project.summary, team: project.team }),
      );
    },
  );
});
