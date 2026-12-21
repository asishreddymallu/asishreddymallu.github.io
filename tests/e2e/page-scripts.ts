/**
 * The JavaScript a page runs, for the desk's budget and fallback tests.
 */
import type { Page } from '@playwright/test';

/** Only three.js's renderer carries this, so a page that ran it loaded 3D code. */
const THREE_MARKER = 'isWebGLRenderer';

/**
 * Every script a page ran, external and inline. External scripts are keyed by
 * path and inline ones by their text, so a script both pages share has the
 * same key on each.
 */
export async function scriptsOf(
  page: Page,
  path: string,
  settled: (page: Page) => Promise<void>,
): Promise<Map<string, Buffer>> {
  const scripts = new Map<string, Buffer>();
  const bodies: Promise<void>[] = [];
  page.on('response', (response) => {
    if (!response.headers()['content-type']?.includes('javascript')) return;
    const key = new URL(response.url()).pathname;
    bodies.push(response.body().then((body) => void scripts.set(key, body)));
  });
  await page.goto(path);
  await settled(page);
  await Promise.all(bodies);
  const inline = await page
    .locator('script:not([src])')
    .evaluateAll((elements) =>
      elements
        .filter((element) => ['', 'module', 'text/javascript'].includes(element.getAttribute('type') ?? ''))
        .map((element) => element.textContent ?? ''),
    );
  for (const text of inline) scripts.set(`inline:${text}`, Buffer.from(text));
  return scripts;
}

/** The scripts among `scripts` that carry three.js. */
export function threeScripts(scripts: Map<string, Buffer>): string[] {
  return [...scripts].filter(([, body]) => body.includes(THREE_MARKER)).map(([key]) => key);
}

export const networkIdle = (page: Page) => page.waitForLoadState('networkidle');
