/**
 * Case-study pages (/projects/[slug]/): the section contract, reading aids,
 * links, footer, head tags, view-transition names and accessibility.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { CASE_STUDY_SECTIONS, LINKS_SECTION } from '../../src/lib/case-study';
import { caseStudyPath, draftProjects, ORIGIN, publishedProjects } from './projects';

const SECTION_ORDER: readonly string[] = [...CASE_STUDY_SECTIONS, LINKS_SECTION];
const FORBIDDEN_DASHES = /[\u2014\u2015]/;

function meta(page: Page, attribute: 'name' | 'property', key: string): Promise<string | null> {
  return page.locator(`head meta[${attribute}="${key}"]`).getAttribute('content');
}

/**
 * Resizes, then waits out the transitions the resize started. Under reduced
 * motion every property still gets a 0.01 ms transition, so layout read in the
 * same frame as the resize can be the old width.
 */
async function resize(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation instanceof CSSTransition)
        .map((transition) => transition.finished.catch(() => undefined)),
    ),
  );
}

interface TitleMorph {
  name: string;
  /** Top of the title before and after the morph, in viewport pixels. */
  from: number;
  to: number;
  viewport: number;
}

/** Headless Chromium now and then skips a cross-document view transition. */
const MORPH_ATTEMPTS = 5;
/** With touch emulation on it skips most of them here, so phones are checked by hand. */
const HEADLESS_TOUCH_SKIPS_MORPHS = 'Headless Chromium with touch rarely runs these transitions';

/**
 * Records, on every page this tab opens, the title groups its view transition
 * animates, or null when the page arrived without one.
 */
async function recordTitleMorphs(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const top = (transform: unknown): number => new DOMMatrix(String(transform)).f;
    addEventListener('pagereveal', (event) => {
      const transition = (event as Event & { viewTransition: ViewTransition | null }).viewTransition;
      const store = window as unknown as { titleMorphs?: unknown[] | null };
      if (!transition) {
        store.titleMorphs = null;
        return;
      }
      void transition.ready.then(() => {
        store.titleMorphs = document
          .getAnimations()
          .map((animation) => animation.effect as KeyframeEffect | null)
          .filter((effect) => effect?.pseudoElement?.startsWith('::view-transition-group(project-title'))
          .map((effect) => {
            const frames = effect?.getKeyframes() ?? [];
            return {
              name: /\((.+)\)/.exec(effect?.pseudoElement ?? '')?.[1] ?? '',
              from: top(frames[0]?.['transform']),
              to: top(frames.at(-1)?.['transform']),
              viewport: innerHeight,
            };
          });
      });
    });
  });
}

/** Runs `navigate` until a view transition runs, then returns its title groups. */
async function titleMorphsOf(page: Page, navigate: () => Promise<void>): Promise<TitleMorph[]> {
  await recordTitleMorphs(page);
  for (let attempt = 0; attempt < MORPH_ATTEMPTS; attempt += 1) {
    await navigate();
    await page.waitForFunction(() => 'titleMorphs' in window);
    const morphs = await page.evaluate(
      () => (window as unknown as { titleMorphs: TitleMorph[] | null }).titleMorphs,
    );
    if (morphs) return morphs;
  }
  throw new Error(`No view transition ran in ${MORPH_ATTEMPTS} tries.`);
}

async function sectionTitles(page: Page): Promise<string[]> {
  return page.locator('article h2').allTextContents();
}

test('every published project has a case study and drafts have none', async ({ request }) => {
  for (const { id } of publishedProjects) {
    expect((await request.get(caseStudyPath(id))).status(), id).toBe(200);
  }
  for (const { id } of draftProjects) {
    expect((await request.get(caseStudyPath(id))).status(), id).toBe(404);
  }
});

for (const [index, project] of publishedProjects.entries()) {
  const path = caseStudyPath(project.id);
  const previous = publishedProjects[index - 1];
  const next = publishedProjects[index + 1];

  test.describe(`${project.title} case study`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(path);
    });

    test('shows the title, summary and stack in the header', async ({ page }) => {
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(project.title);
      await expect(page.locator('header.case-head').getByText(project.summary)).toBeVisible();
    });

    test('labels team work as a team project', async ({ page }) => {
      const label = page.locator('header.case-head').getByText('Team project', { exact: true });
      await expect(label).toHaveCount(project.team ? 1 : 0);
    });

    test('keeps the fixed section order and leaves out what is missing', async ({ page }) => {
      const titles = await sectionTitles(page);
      expect(titles.length).toBeGreaterThan(1);
      const positions = titles.map((title) => SECTION_ORDER.indexOf(title));
      expect(positions, titles.join(', ')).not.toContain(-1);
      expect(positions).toEqual(positions.toSorted((a, b) => a - b));
    });

    test('has no empty section', async ({ page }) => {
      const empty = await page.locator('article h2').evaluateAll((headings) =>
        headings
          .filter((h) => {
            const next = h.nextElementSibling;
            return !next || next.tagName === 'H2';
          })
          .map((h) => h.textContent),
      );
      expect(empty).toEqual([]);
    });

    test('ends with Links built from the repo and the demo, never a private repo', async ({
      page,
    }) => {
      const expected = [project.private ? undefined : project.repo, project.demo].filter(Boolean);
      const titles = await sectionTitles(page);
      if (expected.length === 0) {
        expect(titles).not.toContain(LINKS_SECTION);
        return;
      }
      expect(titles.at(-1)).toBe(LINKS_SECTION);
      const hrefs = await page
        .locator('#links + ul a')
        .evaluateAll((links) => links.map((a) => a.getAttribute('href')));
      expect(hrefs).toEqual(expected);
    });

    test('lists every section in the table of contents', async ({ page }) => {
      const toc = page.getByRole('navigation', { name: 'On this page' });
      const links = await toc.getByRole('link').evaluateAll((items) =>
        items.map((a) => ({ text: a.textContent?.trim(), href: a.getAttribute('href') })),
      );
      const ids = await page.locator('article h2').evaluateAll((hs) => hs.map((h) => h.id));
      const titles = await sectionTitles(page);
      expect(links).toEqual(titles.map((text, i) => ({ text, href: `#${ids[i]}` })));
    });

    test('links the previous and next projects and a way to get in touch', async ({ page }) => {
      const footer = page.getByRole('navigation', { name: 'More projects' });
      const prev = footer.locator('a[rel="prev"]');
      const nextLink = footer.locator('a[rel="next"]');
      await expect(prev).toHaveCount(previous ? 1 : 0);
      await expect(nextLink).toHaveCount(next ? 1 : 0);
      if (previous) {
        await expect(prev).toHaveAttribute('href', caseStudyPath(previous.id));
        await expect(prev).toContainText(previous.title);
      }
      if (next) {
        await expect(nextLink).toHaveAttribute('href', caseStudyPath(next.id));
        await expect(nextLink).toContainText(next.title);
      }
      await expect(page.getByRole('link', { name: 'Get in touch' })).toHaveAttribute(
        'href',
        '/#contact',
      );
    });

    test('has its own description, canonical and preview image', async ({ page }) => {
      await expect(page).toHaveTitle(`${project.title} | Asish Reddy Mallu`);
      expect(await meta(page, 'name', 'description')).toBe(project.summary);
      await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute(
        'href',
        `${ORIGIN}${path}`,
      );
      const image = `${ORIGIN}/og/${project.id}.png`;
      expect(await meta(page, 'property', 'og:image')).toBe(image);
      expect(await meta(page, 'name', 'twitter:image')).toBe(image);
      expect(await meta(page, 'property', 'og:image:alt')).toBe(
        `${project.title}. ${project.summary}`,
      );
      const response = await page.request.get(`/og/${project.id}.png`);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain('image/png');
    });

    test('gives every image alt text and a blur-up placeholder', async ({ page }) => {
      const frames = page.locator('article [data-blur-up]');
      await expect(frames).toHaveCount(project.screenshots?.length ?? 0);
      for (const frame of await frames.all()) {
        expect(await frame.getAttribute('style')).toMatch(/--placeholder: url\(/);
        const alt = await frame.locator('img').getAttribute('alt');
        expect(alt?.length).toBeGreaterThan(20);
        await frame.scrollIntoViewIfNeeded();
        await expect(frame).not.toHaveAttribute('data-blur-up', 'pending');
      }
    });

    test('labels team screenshots as team work', async ({ page }) => {
      test.skip(!project.team || !project.screenshots?.length, 'No team screenshots');
      for (const caption of await page.locator('article figure.shot figcaption').allTextContents()) {
        expect(caption.toLowerCase()).toContain('team project');
      }
    });

    test('draws the architecture as a labelled diagram', async ({ page }) => {
      const titles = await sectionTitles(page);
      test.skip(!titles.includes('Architecture'), 'No Architecture section');
      const diagram = page.locator('#architecture ~ figure svg[role="img"]').first();
      await expect(diagram).toHaveAccessibleName(/architecture/i);
      await expect(diagram).toHaveAccessibleDescription(/.{60,}/);
    });

    test('sets code in JetBrains Mono with the theme colours', async ({ page }) => {
      const blocks = page.locator('article pre.astro-code');
      test.skip((await blocks.count()) === 0, 'No code on this page');
      const font = await blocks.first().evaluate((pre) => getComputedStyle(pre).fontFamily);
      expect(font).toContain('JetBrains Mono');
      const token = blocks.first().locator('span[style*="--shiki-dark"]').first();
      const dark = await token.evaluate((span) => span.style.getPropertyValue('--shiki-dark'));
      await page.getByRole('button', { name: /lights/i }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      const colour = await token.evaluate((span) => getComputedStyle(span).color);
      const hex = dark.trim().toLowerCase();
      const rgb = `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
      expect(colour).toBe(rgb);
    });

    test('shares its title morph name with its Quick view row', async ({ page }) => {
      const name = `project-title-${project.id}`;
      await expect(page.getByRole('heading', { level: 1 })).toHaveAttribute('data-morph', name);
      await page.goto('/quick/');
      const row = page.getByRole('region', { name: 'Projects' }).getByRole('heading', {
        name: project.title,
        level: 3,
      });
      await expect(row).toHaveAttribute('data-morph', name);
    });

    test('has no em dashes', async ({ page }) => {
      expect(await page.locator('main').innerText()).not.toMatch(FORBIDDEN_DASHES);
    });

    test('keeps all text at 13 px or larger', async ({ page }) => {
      const tooSmall = await page.evaluate(() => {
        const found: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>('body *')) {
          if (el.closest('svg, .visually-hidden')) continue;
          const hasText = [...el.childNodes].some(
            (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
          );
          if (hasText && parseFloat(getComputedStyle(el).fontSize) < 13) {
            found.push(el.outerHTML.slice(0, 80));
          }
        }
        return found;
      });
      expect(tooSmall).toEqual([]);
    });

    test('never scrolls sideways, not even inside a code block or table', async ({ page }) => {
      for (const width of [320, 375, 768, 1280]) {
        await resize(page, width);
        // body clips sideways overflow, so look for elements that stick out, too.
        const overflowing = await page.evaluate(() => {
          const root = document.documentElement;
          const found = root.scrollWidth > root.clientWidth ? ['page'] : [];
          for (const el of document.querySelectorAll<HTMLElement>('main *')) {
            if (el.closest('.visually-hidden, .frame')) continue;
            const scrolls = /auto|scroll/.test(getComputedStyle(el).overflowX);
            const sticksOut = el.getBoundingClientRect().right > root.clientWidth + 1;
            if ((scrolls && el.scrollWidth > el.clientWidth + 1) || sticksOut) {
              found.push(el.outerHTML.slice(0, 60));
            }
          }
          return found;
        });
        expect(overflowing, `at ${width}px`).toEqual([]);
      }
    });

    test('keeps every word in a table cell on one line on a phone', async ({ page }) => {
      test.skip((await page.locator('article table').count()) === 0, 'No table on this page');
      for (const width of [320, 375]) {
        await resize(page, width);
        const split = await page.evaluate(() => {
          const found: string[] = [];
          for (const cell of document.querySelectorAll('article :is(th, td)')) {
            const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              for (const word of (node.textContent ?? '').matchAll(/[^\s-]+/g)) {
                const range = document.createRange();
                range.setStart(node, word.index);
                range.setEnd(node, word.index + word[0].length);
                const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
                if (lines.size > 1) found.push(word[0]);
              }
            }
          }
          return found;
        });
        expect(split, `at ${width}px`).toEqual([]);
      }
    });

    for (const theme of ['light', 'dark'] as const) {
      test(`has no axe violations in the ${theme} theme`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
      });
    }
  });
}

test.describe('reading aids', () => {
  const path = caseStudyPath(publishedProjects[0]?.id ?? 'atlas');

  test('the table of contents stays in view on wide screens', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop only');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    const toc = page.getByRole('navigation', { name: 'On this page' });
    expect(await toc.evaluate((nav) => getComputedStyle(nav).position)).toBe('sticky');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
    const box = await toc.boundingBox();
    expect(box?.y).toBeGreaterThanOrEqual(0);
    expect(box?.y).toBeLessThan(800);
  });

  test('the table of contents marks the section you jumped to', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop only');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    const toc = page.getByRole('navigation', { name: 'On this page' });
    await toc.getByRole('link', { name: 'Results' }).click();
    await expect(page).toHaveURL(/#results$/);
    await expect(toc.getByRole('link', { name: 'Results' })).toHaveAttribute('aria-current', 'true');
  });

  test('the table of contents lets go of a clicked section once you scroll away', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'Desktop only');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    const toc = page.getByRole('navigation', { name: 'On this page' });
    await toc.getByRole('link', { name: 'Problem' }).click();
    await expect(toc.getByRole('link', { name: 'Problem' })).toHaveAttribute('aria-current', 'true');
    // A scrollbar drag scrolls without any wheel, touch or key event.
    await page.locator('#results').evaluate((heading) => {
      window.scrollTo(0, heading.getBoundingClientRect().top + window.scrollY - 100);
    });
    await expect(toc.getByRole('link', { name: 'Results' })).toHaveAttribute('aria-current', 'true');
  });

  test('the table of contents is a plain list on phones', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Phone only');
    await page.goto(path);
    const toc = page.getByRole('navigation', { name: 'On this page' });
    await expect(toc).toBeVisible();
    expect(await toc.evaluate((nav) => getComputedStyle(nav).position)).toBe('static');
  });

  test('the progress bar follows the scroll and is hidden from screen readers', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    const bar = page.locator('[data-reading-progress]');
    await expect(bar).toHaveAttribute('aria-hidden', 'true');
    const scaleX = (): Promise<number> =>
      bar.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
    expect(await scaleX()).toBeLessThan(0.05);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(scaleX).toBeGreaterThan(0.95);
  });

  test('smooth scrolling runs with motion on and stays off under reduced motion', async ({
    page,
  }) => {
    await page.goto(path);
    await expect(page.locator('html')).toHaveClass(/\blenis\b/);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    await expect(page.locator('html')).not.toHaveClass(/\blenis\b/);
  });

  test('the title morph only runs when motion is allowed', async ({ page }) => {
    await page.goto(path);
    const guarded = await page.evaluate(() =>
      [...document.styleSheets].some((sheet) =>
        [...sheet.cssRules].some(
          (rule) =>
            rule instanceof CSSMediaRule &&
            /prefers-reduced-motion:\s*no-preference/.test(rule.conditionText) &&
            [...rule.cssRules].some((inner) => inner.cssText.startsWith('@view-transition')),
        ),
      ),
    );
    expect(guarded).toBe(true);
  });

  test('the title morphs from a Quick view row that is on screen', async ({ page, isMobile }) => {
    test.skip(isMobile, HEADLESS_TOUCH_SKIPS_MORPHS);
    const project = publishedProjects[0];
    test.skip(!project, 'No published project');
    const morphs = await titleMorphsOf(page, async () => {
      await page.goto('/quick/');
      await page.getByRole('link', { name: `Read the case study: ${project?.title}` }).click();
      await expect(page).toHaveURL(new RegExp(`${caseStudyPath(project?.id ?? '')}$`));
    });
    expect(morphs.map((m) => m.name)).toEqual([`project-title-${project?.id}`]);
    for (const { from, to, viewport } of morphs) {
      expect(from).toBeGreaterThanOrEqual(0);
      expect(from).toBeLessThan(viewport);
      expect(to).toBeGreaterThanOrEqual(0);
      expect(to).toBeLessThan(viewport);
    }
  });

  test('the title never morphs to a row that is off screen', async ({ page, isMobile }) => {
    test.skip(isMobile, HEADLESS_TOUCH_SKIPS_MORPHS);
    // From the top of a case study, home opens with the project rows below the fold.
    const morphs = await titleMorphsOf(page, async () => {
      await page.goto(path);
      await page.locator('a.home').click();
      await expect(page).toHaveURL(/\/$/);
    });
    expect(morphs).toEqual([]);
  });

  test('diagram labels stay at 13 px or larger on a 375 px phone', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    for (const { id } of publishedProjects) {
      await page.goto(caseStudyPath(id));
      const sizes = await page.locator('article figure svg[role="img"]').evaluateAll((svgs) =>
        svgs.flatMap((svg) => {
          const scale = svg.getBoundingClientRect().width / (svg as SVGSVGElement).viewBox.baseVal.width;
          return [...svg.querySelectorAll('text')].map(
            (text) => parseFloat(getComputedStyle(text).fontSize) * scale,
          );
        }),
      );
      expect(Math.min(...sizes, Infinity), id).toBeGreaterThanOrEqual(13);
    }
  });
});

test.describe('MailTrace, a team project', () => {
  const PART = /My part: the FastAPI backend that parses raw \.eml files.*SQLite to PostgreSQL with Alembic.*Nginx/s;

  test('says what my part of it was, on its case study and on its Quick view row', async ({ page }) => {
    await page.goto(caseStudyPath('vertex'));
    await expect(page.locator('header .role')).toHaveText(PART);
    await page.goto('/quick/');
    await expect(page.locator('.role', { hasText: 'FastAPI backend' })).toHaveText(PART);
  });
});
