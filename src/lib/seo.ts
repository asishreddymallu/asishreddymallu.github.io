/** Pure SEO helpers: absolute URLs, robots.txt and the sitemap filter. */
import { withBase } from './url';

/**
 * Pages kept out of the sitemap. The Quick view has the same content as the
 * home page and names it as its canonical, so listing both would send
 * crawlers two answers; the 404 page is never a destination.
 */
export const EXCLUDED_FROM_SITEMAP: readonly string[] = ['/quick/', '/404/'];

/** `path` on `site`, keeping the base path if the site is served from one. */
export function absoluteUrl(path: string, site: string | URL, base: string = '/'): string {
  return new URL(withBase(path, base), site).href;
}

/** robots.txt: crawl everything and point at the sitemap index. */
export function buildRobotsTxt(sitemapUrl: string): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${sitemapUrl}\n`;
}

/** The `filter` for @astrojs/sitemap: true for pages that belong in it. */
export function isInSitemap(pageUrl: string): boolean {
  const { pathname } = new URL(pageUrl);
  const withSlash = pathname.endsWith('/') ? pathname : `${pathname}/`;
  return !EXCLUDED_FROM_SITEMAP.includes(withSlash);
}
