import { describe, expect, test } from 'vitest';
import {
  absoluteUrl,
  buildRobotsTxt,
  EXCLUDED_FROM_SITEMAP,
  isInSitemap,
} from '../../src/lib/seo';

const SITE = 'https://asishreddymallu.github.io';

describe('absoluteUrl', () => {
  test('joins a site path onto the site origin', () => {
    expect(absoluteUrl('og.png', SITE)).toBe('https://asishreddymallu.github.io/og.png');
  });

  test('treats a leading slash the same as none', () => {
    expect(absoluteUrl('/og.png', SITE)).toBe(absoluteUrl('og.png', SITE));
  });

  test('keeps the base path when the site is served from a subpath', () => {
    expect(absoluteUrl('og.png', SITE, '/desk/')).toBe('https://asishreddymallu.github.io/desk/og.png');
  });

  test('returns the root for an empty or root path', () => {
    expect(absoluteUrl('/', SITE)).toBe('https://asishreddymallu.github.io/');
    expect(absoluteUrl('', SITE)).toBe('https://asishreddymallu.github.io/');
  });

  test('accepts a URL object as the site', () => {
    expect(absoluteUrl('quick/', new URL(SITE))).toBe('https://asishreddymallu.github.io/quick/');
  });
});

describe('buildRobotsTxt', () => {
  const robots = buildRobotsTxt('https://asishreddymallu.github.io/sitemap-index.xml');

  test('allows all crawlers', () => {
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Allow: /');
  });

  test('links the sitemap by absolute URL', () => {
    expect(robots).toContain('Sitemap: https://asishreddymallu.github.io/sitemap-index.xml');
  });

  test('ends with a newline and has no blank first line', () => {
    expect(robots.endsWith('\n')).toBe(true);
    expect(robots.startsWith('\n')).toBe(false);
  });
});

describe('isInSitemap', () => {
  test('lists the home page', () => {
    expect(isInSitemap(`${SITE}/`)).toBe(true);
  });

  test.each(EXCLUDED_FROM_SITEMAP)('leaves out %s', (path) => {
    expect(isInSitemap(`${SITE}${path}`)).toBe(false);
  });

  test('ignores a missing trailing slash on an excluded page', () => {
    expect(isInSitemap(`${SITE}/quick`)).toBe(false);
  });

  test('leaves out the Quick view, whose canonical is the home page', () => {
    expect(EXCLUDED_FROM_SITEMAP).toContain('/quick/');
  });

  test('leaves out the 404 page', () => {
    expect(EXCLUDED_FROM_SITEMAP).toContain('/404/');
  });
});
