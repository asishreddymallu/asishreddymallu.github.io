import type { APIRoute } from 'astro';
import { absoluteUrl, buildRobotsTxt } from '../lib/seo';

/**
 * Built from `site` in astro.config.mjs so the Sitemap line always matches
 * the domain. The sitemap index is written by @astrojs/sitemap.
 */
export const GET: APIRoute = ({ site }) => {
  if (!site) throw new Error('astro.config.mjs needs a `site` to build robots.txt.');
  const sitemap = absoluteUrl('sitemap-index.xml', site, import.meta.env.BASE_URL);
  return new Response(buildRobotsTxt(sitemap), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
