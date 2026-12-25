import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { parse } from 'yaml';
import { codeforcesDetail, codeforcesTitle } from '../../src/lib/live-numbers';
import { CODEFORCES } from './live-numbers';
import { caseStudyPath, draftProjects as drafts, publishedProjects as published } from './projects';

// ---- Content the page must show, read straight from the source files ----

const root = process.cwd();
const qa = parse(readFileSync(join(root, 'src/data/qa.yaml'), 'utf8')) as { question: string }[];

const SECTIONS = ['About', 'Projects', 'Skills', 'Achievements', 'Experience', 'Q&A', 'Contact'];
const EMAIL = 'mallu.asishreddy@gmail.com';
const HERO_SENTENCE =
  'Asish Reddy Mallu builds software, solves problems and competes on Codeforces.';

/**
 * Runs axe on the page at rest. Reduced motion stops the hero phrases and
 * name rise mid-fade, where partial opacity would give false contrast
 * failures; at rest every colour pair is the same as with motion on.
 */
async function axeViolations(page: Page): Promise<string[]> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
}

test.describe('/quick', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/quick/');
  });

  test('shows every section from the object map, in order', async ({ page }) => {
    const headings = await page.getByRole('heading', { level: 2 }).allTextContents();
    expect(headings.map((h) => h.trim())).toEqual(SECTIONS);
  });

  test('shows every Q&A question', async ({ page }) => {
    for (const { question } of qa) {
      await expect(page.getByRole('heading', { name: question })).toBeVisible();
    }
  });

  test('lists every published project and hides drafts', async ({ page }) => {
    const list = page.getByRole('region', { name: 'Projects' });
    for (const { title } of published) {
      await expect(list.getByRole('heading', { name: title, level: 3 })).toBeVisible();
    }
    // Drafts may still be mentioned elsewhere (e.g. a hackathon), never as a project.
    for (const { title } of drafts) {
      await expect(list.getByRole('heading', { name: title })).toHaveCount(0);
    }
  });

  test('gives each project row its summary, one headline number and a case-study link', async ({
    page,
  }) => {
    const list = page.getByRole('region', { name: 'Projects' });
    for (const { id, title, summary, headline } of published) {
      const row = list.getByRole('article', { name: title });
      await expect(row.getByText(summary)).toBeVisible();
      await expect(row.getByText(headline ?? '', { exact: true })).toBeVisible();
      const link = row.getByRole('link', { name: `Read the case study: ${title}`, exact: true });
      await expect(link).toHaveAttribute('href', caseStudyPath(id));
    }
    await expect(list.locator('details')).toHaveCount(0);
  });

  test('opens a case study from its row', async ({ page }) => {
    const first = published[0];
    test.skip(!first, 'No published projects');
    await page
      .getByRole('link', { name: `Read the case study: ${first?.title}`, exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`${caseStudyPath(first?.id ?? '')}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(first?.title ?? '');
  });

  test('shows the achievements from DESIGN.md, the Codeforces one from the committed live numbers', async ({ page }) => {
    const section = page.getByRole('region', { name: 'Achievements' });
    const codeforces = [codeforcesTitle(CODEFORCES), codeforcesDetail(CODEFORCES).join('')];
    for (const text of ['All India Rank 673', 'All India Rank 1233', ...codeforces, 'Handball Nationals']) {
      await expect(section.getByText(text)).toBeVisible();
    }
  });

  test('hides the rotating hero words from screen readers behind one sentence', async ({
    page,
  }) => {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Asish Reddy Mallu');
    await expect(page.locator('[data-hero-rotator]')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.getByText(HERO_SENTENCE)).toHaveCount(1);
  });

  test('links a résumé PDF that exists', async ({ page, request }) => {
    const href = await page.getByRole('link', { name: /Résumé/ }).first().getAttribute('href');
    expect(href).toBeTruthy();
    const response = await request.get(href ?? '');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/pdf');
  });

  test('keeps the résumé at its old path for links shared before the move', async ({
    request,
  }) => {
    const response = await request.get('/images/asish_resume.pdf');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/pdf');
  });

  test('has the real contact links and no Instagram', async ({ page }) => {
    const contact = page.getByRole('region', { name: 'Contact' });
    await expect(contact.locator(`a[href="mailto:${EMAIL}"]`)).toHaveCount(1);
    await expect(contact.locator('a[href="https://www.linkedin.com/in/asishreddymallu/"]')).toHaveCount(1);
    await expect(contact.locator('a[href="https://github.com/asishreddymallu"]')).toHaveCount(1);
    await expect(contact.locator('a[href="https://codeforces.com/profile/Asish_Uchiha"]')).toHaveCount(1);
    await expect(page.locator('a[href*="instagram"]')).toHaveCount(0);
  });

  test('copies the email and confirms it in words', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Clipboard permissions are Chromium-only here');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Copy email' }).click();
    await expect(page.getByRole('status')).toHaveText('Email copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(EMAIL);
  });

  test('says in words, beside the alert icon, when the email cannot be copied', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: () => Promise.reject(new Error('Copying was refused')) },
      });
    });
    await page.goto('/quick/');
    await page.getByRole('button', { name: 'Copy email' }).click();
    const status = page.getByRole('status');
    await expect(status).toHaveText('Could not copy. Select the address above instead.');
    await expect(status.locator('svg')).toBeVisible();
    await expect(status.locator('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  test('has no axe violations in the light theme', async ({ page }) => {
    await page.evaluate(() => (document.documentElement.dataset['theme'] = 'light'));
    expect(await axeViolations(page)).toEqual([]);
  });

  test('has no axe violations in the dark theme', async ({ page }) => {
    await page.evaluate(() => (document.documentElement.dataset['theme'] = 'dark'));
    expect(await axeViolations(page)).toEqual([]);
  });

  test('starts keyboard navigation with a working skip link', async ({ page, isMobile }) => {
    test.skip(isMobile, 'No hardware keyboard on the phone project');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
  });

  test('switches theme and remembers it after a reload', async ({ page }) => {
    const html = page.locator('html');
    const before = await html.getAttribute('data-theme');
    await page.getByRole('button', { name: /Lights/ }).click();
    const after = before === 'dark' ? 'light' : 'dark';
    await expect(html).toHaveAttribute('data-theme', after);
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', after);
  });

  test('never scrolls sideways', async ({ page }) => {
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `at ${width}px`).toBeLessThanOrEqual(0);
    }
  });

  test('keeps all text at 13 px or larger', async ({ page }) => {
    const tooSmall = await page.evaluate(() => {
      const found: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('body *')) {
        const hasText = [...el.childNodes].some(
          (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
        );
        if (!hasText || el.closest('.visually-hidden')) continue;
        if (parseFloat(getComputedStyle(el).fontSize) < 13) found.push(el.outerHTML.slice(0, 80));
      }
      return found;
    });
    expect(tooSmall).toEqual([]);
  });

  test('has no em dashes in the copy', async ({ page }) => {
    expect(await page.locator('body').innerText()).not.toMatch(/[\u2014\u2015]/);
  });
});

test.describe('theme on first paint', () => {
  test('applies a saved dark theme before the page renders', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
    await page.goto('/quick/', { waitUntil: 'commit' });
    await page.waitForSelector('body');
    expect(await page.evaluate(() => document.documentElement.dataset['theme'])).toBe('dark');
  });

  test('follows the system setting when nothing is saved', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/quick/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('stops the hero rotation on the first phrase', async ({ page }) => {
    await page.goto('/quick/');
    const words = page.locator('[data-hero-rotator] > span');
    await expect(words.first()).toBeVisible();
    const animations = await words.evaluateAll((els) =>
      els.map((el) => getComputedStyle(el).animationName),
    );
    expect(animations.every((name) => name === 'none')).toBe(true);
    for (const word of await words.all().then((all) => all.slice(1))) {
      await expect(word).toBeHidden();
    }
  });
});
