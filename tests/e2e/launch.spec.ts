/**
 * Launch checklist items from CLAUDE.md: social preview tags, robots and
 * sitemap, the 404 page, canonical URLs and the icon set.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { GOATCOUNTER_CODE } from '../../src/data/analytics';
import { caseStudyPath, ORIGIN, publishedProjects } from './projects';

const OG_ALT = 'Asish Reddy Mallu, Computer Science, IIT Hyderabad';

/** Every built page, with the URL used to reach it. The 404 is served for any unknown path. */
const PAGES = [
  { name: 'home', path: '/' },
  { name: 'quick view', path: '/quick/' },
  { name: '404 page', path: '/404.html' },
];

function meta(page: Page, attribute: 'name' | 'property', key: string): Promise<string | null> {
  return page.locator(`head meta[${attribute}="${key}"]`).getAttribute('content');
}

for (const { name, path } of PAGES) {
  test.describe(`${name} head tags`, () => {
    test('has a 1200 by 630 Open Graph image with alt text', async ({ page }) => {
      await page.goto(path);
      expect(await meta(page, 'property', 'og:image')).toBe(`${ORIGIN}/og.png`);
      expect(await meta(page, 'property', 'og:image:width')).toBe('1200');
      expect(await meta(page, 'property', 'og:image:height')).toBe('630');
      expect(await meta(page, 'property', 'og:image:alt')).toBe(OG_ALT);
      expect(await meta(page, 'property', 'og:image:type')).toBe('image/png');
    });

    test('asks for the large Twitter card with the same image', async ({ page }) => {
      await page.goto(path);
      expect(await meta(page, 'name', 'twitter:card')).toBe('summary_large_image');
      expect(await meta(page, 'name', 'twitter:image')).toBe(`${ORIGIN}/og.png`);
      expect(await meta(page, 'name', 'twitter:image:alt')).toBe(OG_ALT);
    });

    test('links the full icon set, SVG first with the PNG as fallback', async ({ page }) => {
      await page.goto(path);
      const icons = await page.locator('head link[rel="icon"]').evaluateAll((links) =>
        links.map((link) => ({
          href: link.getAttribute('href'),
          type: link.getAttribute('type'),
        })),
      );
      expect(icons).toEqual([
        { href: '/favicon.svg', type: 'image/svg+xml' },
        { href: '/favicon.png', type: 'image/png' },
      ]);
      const touch = page.locator('head link[rel="apple-touch-icon"]');
      await expect(touch).toHaveAttribute('href', '/apple-touch-icon.png');
      await expect(touch).toHaveAttribute('sizes', '180x180');
    });

    test('points crawlers at the sitemap', async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('head link[rel="sitemap"]')).toHaveAttribute(
        'href',
        '/sitemap-index.xml',
      );
    });
  });
}

test.describe('canonical URLs', () => {
  test('the home page is its own canonical', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute('href', `${ORIGIN}/`);
    expect(await meta(page, 'property', 'og:url')).toBe(`${ORIGIN}/`);
  });

  test('the Quick view points at the home page, which has the same content', async ({ page }) => {
    await page.goto('/quick/');
    await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute('href', `${ORIGIN}/`);
    expect(await meta(page, 'property', 'og:url')).toBe(`${ORIGIN}/`);
  });

  test('the 404 page has no canonical and asks not to be indexed', async ({ page }) => {
    await page.goto('/404.html');
    await expect(page.locator('head link[rel="canonical"]')).toHaveCount(0);
    expect(await meta(page, 'name', 'robots')).toBe('noindex');
  });

  test('real pages do not ask to be hidden from search', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('head meta[name="robots"]')).toHaveCount(0);
  });
});

test.describe('robots.txt and sitemap', () => {
  test('robots.txt allows crawling and links the sitemap index', async ({ request }) => {
    const response = await request.get('/robots.txt');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/plain');
    const body = await response.text();
    expect(body).toContain('User-agent: *');
    expect(body).toContain('Allow: /');
    expect(body).toContain(`Sitemap: ${ORIGIN}/sitemap-index.xml`);
  });

  test('the sitemap lists the home page and every case study, and nothing else', async ({
    request,
  }) => {
    const index = await request.get('/sitemap-index.xml');
    expect(index.status()).toBe(200);
    const indexBody = await index.text();
    expect(indexBody).toContain(`<loc>${ORIGIN}/sitemap-0.xml</loc>`);

    const sitemap = await request.get('/sitemap-0.xml');
    expect(sitemap.status()).toBe(200);
    const locs = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    const expected = [`${ORIGIN}/`, ...publishedProjects.map(({ id }) => `${ORIGIN}${caseStudyPath(id)}`)];
    expect(locs.toSorted()).toEqual(expected.toSorted());
  });
});

test.describe('icon and image files', () => {
  const FILES = [
    { path: '/og.png', type: 'image/png' },
    { path: '/favicon.svg', type: 'image/svg+xml' },
    { path: '/favicon.png', type: 'image/png' },
    { path: '/apple-touch-icon.png', type: 'image/png' },
  ];

  test('/favicon.ico, asked for by clients that never read the page, is served as an icon', async ({ request }) => {
    const response = await request.get('/favicon.ico');
    expect(response.status()).toBe(200);
    // GitHub Pages names the type image/vnd.microsoft.icon; Vite's preview, image/x-icon.
    expect(response.headers()['content-type']).toMatch(/^image\/(x-icon|vnd\.microsoft\.icon)/);
  });

  for (const { path, type } of FILES) {
    test(`${path} is served as ${type}`, async ({ request }) => {
      const response = await request.get(path);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain(type);
      expect((await response.body()).length).toBeGreaterThan(200);
    });
  }
});

test.describe('analytics', () => {
  /** One page of each kind: the desk, the Quick view, a case study and the 404 page. */
  const VISITED = ['/', '/quick/', ...publishedProjects.slice(0, 1).map(({ id }) => caseStudyPath(id)), '/404.html'];

  /** Every address the page asks GoatCounter for, from here on. */
  function goatCounterRequests(page: Page): string[] {
    const asked: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).hostname.endsWith('goatcounter.com')) asked.push(request.url());
    });
    return asked;
  }

  test('while GoatCounter has no site code, no page carries a beacon or asks GoatCounter for anything', async ({
    page,
  }) => {
    test.skip(GOATCOUNTER_CODE !== null, 'GoatCounter is on');
    const asked = goatCounterRequests(page);
    for (const path of VISITED) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(await page.content(), path).not.toContain('goatcounter');
    }
    expect(asked).toEqual([]);
  });

  test('with a site code, every page carries one beacon, which counts nothing in a test browser', async ({ page }) => {
    test.skip(GOATCOUNTER_CODE === null, 'GoatCounter is off until it has a site code');
    const asked = goatCounterRequests(page);
    for (const path of VISITED) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const beacons = await page.evaluate(
        (endpoint) => [...document.scripts].filter((script) => script.textContent.includes(endpoint)).length,
        `${GOATCOUNTER_CODE}.goatcounter.com/count`,
      );
      expect(beacons, path).toBe(1);
      // The beacon waits for the browser to be idle: wait for idle too before looking for its request.
      await page.evaluate(() => new Promise((resolve) => requestIdleCallback(resolve, { timeout: 6000 })));
    }
    expect(asked).toEqual([]);
  });
});

test.describe('404 page', () => {
  test('is served, with a 404 status, for an address that does not exist', async ({ page }) => {
    const response = await page.goto('/no-such-page/');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
  });

  test('links back to Home and the Quick view', async ({ page }) => {
    await page.goto('/404.html');
    await expect(page.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    await expect(page.getByRole('link', { name: 'Quick view' })).toHaveAttribute('href', '/quick/');
  });

  test('has a lights toggle like the rest of the site', async ({ page }) => {
    await page.goto('/404.html');
    await expect(page.locator('[data-theme-toggle]')).toBeVisible();
  });

  test('does not scroll sideways', async ({ page }) => {
    await page.goto('/404.html');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`has no axe violations in the ${theme} theme`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
      await page.goto('/404.html');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(results.violations.map((v) => v.id)).toEqual([]);
    });
  }
});
