// @ts-check
import { defineConfig } from 'astro/config';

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
  trailingSlash: 'ignore',
  devToolbar: { enabled: false },
  build: {
    // Inline small stylesheets to save a request on the Quick view.
    inlineStylesheets: 'auto',
  },
});
