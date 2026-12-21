// @ts-check
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { deskDay, deskNight } from './src/lib/astro/shiki-themes.ts';
import { isInSitemap } from './src/lib/seo.ts';

/**
 * The repo will be renamed to asishreddymallu.github.io before the first
 * deploy, which makes this a GitHub Pages user site served from "/".
 * All internal links go through `withBase()` in src/lib/url.ts, so if the
 * base ever changes only these two lines need to change.
 */
export const SITE = 'https://asishreddymallu.github.io';
export const BASE = '/';

export default defineConfig({
  site: SITE,
  base: BASE,
  // React only builds the desk scene's .tsx; nothing on the site hydrates as an island.
  integrations: [mdx(), react(), sitemap({ filter: isInSitemap })],
  markdown: {
    // Both themes are emitted as CSS variables; base.css picks one by [data-theme].
    shikiConfig: { themes: { light: deskDay, dark: deskNight }, defaultColor: false },
  },
  trailingSlash: 'ignore',
  devToolbar: { enabled: false },
  build: {
    // Inline small stylesheets to save a request on the Quick view.
    inlineStylesheets: 'auto',
  },
});
