/**
 * The site's fonts as the pages load them (src/lib/fonts.ts): every character
 * a page draws is one the cut fonts carry, a phone's first visit loads the
 * three small files its pages set and no more, the heavier JetBrains Mono
 * comes only where a page sets it, and a page preloads only fonts its first
 * screen draws.
 */
import { expect, test, type Page } from '@playwright/test';
import { FONT_CUTS, FONT_TEXT } from '../../src/lib/fonts';
import { caseStudyPath, publishedProjects } from './projects';

const PAGES = ['/', '/quick/', '/resume/', '/404.html', ...publishedProjects.map(({ id }) => caseStudyPath(id))];
const ON_PHONES = "A phone's first visit";
/** A served font file, as Vite names it: the cut's file name with a hash before its extension. */
const SERVED = /\/_astro\/([\w-]+)\.[\w-]+\.woff2$/;

/** Every character the page draws: its text, its placeholders and what its styles add before and after. */
function drawnCharacters(page: Page): Promise<string> {
  return page.evaluate(() => {
    const seen = new Set<string>();
    const add = (text: string) => {
      for (const character of text.replace(/\s/g, ' ')) seen.add(character);
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.parentElement?.closest('script, style, noscript, template')) add(node.textContent ?? '');
    }
    for (const element of document.body.querySelectorAll('*')) {
      for (const pseudo of ['::before', '::after', '::marker']) {
        const content = getComputedStyle(element, pseudo).content;
        // Only quoted strings are drawn as text: none, normal, counters and images are not.
        for (const [, quoted] of content.matchAll(/"((?:[^"\\]|\\.)*)"/g)) add(quoted ?? '');
      }
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) add(element.placeholder);
    }
    return [...seen].join('');
  });
}

/** The cut fonts a visit loads, by file, as the page asked for them. */
function servedFonts(page: Page): string[] {
  const files: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() !== 'font') return;
    const served = SERVED.exec(new URL(request.url()).pathname)?.[1];
    files.push(served ? `${served}.woff2` : new URL(request.url()).pathname);
  });
  return files;
}

/** The cut that draws a family at a weight. */
function cutFor(family: string, weight: number): string | undefined {
  return FONT_CUTS.find((cut) => cut.family === family && weight >= cut.weight[0] && weight <= cut.weight[1])?.file;
}

test('draws every character from the cut fonts, on every page', async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const missing = [...(await drawnCharacters(page))].filter((character) => !FONT_TEXT.includes(character));
    expect(missing, `characters on ${path} that the fonts lack`).toEqual([]);
  }
});

test.describe("on a phone's first visit", () => {
  test.skip(({ isMobile }) => !isMobile, ON_PHONES);

  for (const path of ['/', '/quick/']) {
    test(`loads Manrope, Fraunces and the regular JetBrains Mono on ${path}, and nothing more`, async ({ page }) => {
      const loaded = servedFonts(page);
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(loaded.toSorted()).toEqual(['fraunces.woff2', 'jetbrains-mono-400.woff2', 'manrope.woff2']);
    });
  }
});

test('loads the heavier JetBrains Mono on a case study, whose tables and diagrams set it', async ({ page }) => {
  const loaded = servedFonts(page);
  await page.goto(caseStudyPath('atlas'));
  await page.waitForLoadState('networkidle');
  expect(loaded).toContain('jetbrains-mono-500-700.woff2');
});

test('preloads only fonts that its first screen draws, on every page', async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const { preloaded, firstScreen } = await page.evaluate(() => {
      const preloads = [...document.querySelectorAll<HTMLLinkElement>('link[rel="preload"][as="font"]')];
      const drawn: { family: string; weight: number }[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const element = node.parentElement;
        if (!element || !node.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const onFirstScreen = [...range.getClientRects()].some(
          (rect) => rect.width > 0 && rect.bottom > 0 && rect.top < innerHeight,
        );
        if (!onFirstScreen) continue;
        const style = getComputedStyle(element);
        drawn.push({ family: style.fontFamily.split(',')[0]?.replace(/["']/g, '').trim() ?? '', weight: Number(style.fontWeight) });
      }
      return { preloaded: preloads.map((link) => new URL(link.href).pathname), firstScreen: drawn };
    });
    const drawnCuts = new Set(firstScreen.map(({ family, weight }) => cutFor(family, weight)));
    for (const href of preloaded) {
      const file = `${SERVED.exec(href)?.[1] ?? href}.woff2`;
      expect(drawnCuts.has(file), `${file}, preloaded on ${path}`).toBe(true);
    }
  }
});
