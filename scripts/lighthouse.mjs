/**
 * Local Lighthouse gate (DESIGN.md section 7): performance and accessibility
 * scores for the home page, the Quick view and every case study, on
 * Lighthouse's mobile and desktop settings. Run it with `npm run lighthouse`,
 * which builds first. It stays out of CI because shared runners give noisy
 * performance scores.
 */
import { readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { preview } from 'astro';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4330;
const DEBUGGING_PORT = 9333;
/** What every page scores at least. */
const BUDGET = { performance: 95, accessibility: 95 };
/**
 * Pages held to their own scores (Phase 3 plan): the 3D desk may cost the
 * home page some performance on desktop; the Quick view stays at 100.
 */
const PAGE_BUDGETS = {
  '/': { performance: 85, accessibility: 95 },
  '/quick/': { performance: 100, accessibility: 95 },
};
const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];
const FORM_FACTORS = [
  { name: 'mobile', config: undefined },
  { name: 'desktop', config: desktopConfig },
];

/** Every built case study, so a new project is checked without editing this file. */
async function pagePaths() {
  const projects = await readdir(join(root, 'dist/projects'), { withFileTypes: true });
  const caseStudies = projects.filter((entry) => entry.isDirectory()).map((entry) => `/projects/${entry.name}/`);
  return ['/', '/quick/', ...caseStudies.toSorted()];
}

async function audit(url, formFactor) {
  const result = await lighthouse(
    url,
    { port: DEBUGGING_PORT, onlyCategories: CATEGORIES, logLevel: 'error', output: 'json' },
    formFactor.config,
  );
  if (!result) throw new Error(`Lighthouse returned nothing for ${url}.`);
  const { categories, runtimeError } = result.lhr;
  if (runtimeError) throw new Error(`${url}: ${runtimeError.code} ${runtimeError.message}`);
  return Object.fromEntries(CATEGORIES.map((id) => [id, Math.round((categories[id]?.score ?? 0) * 100)]));
}

function belowBudget(scores, path) {
  return Object.entries(PAGE_BUDGETS[path] ?? BUDGET)
    .filter(([id, minimum]) => scores[id] < minimum)
    .map(([id, minimum]) => `${id} ${scores[id]} < ${minimum}`);
}

const server = await preview({ root, logLevel: 'error', server: { port: PORT } });
const browser = await chromium.launch({
  channel: 'chromium',
  args: [`--remote-debugging-port=${DEBUGGING_PORT}`],
});
const failures = [];
try {
  for (const path of await pagePaths()) {
    for (const formFactor of FORM_FACTORS) {
      const scores = await audit(`http://localhost:${PORT}${path}`, formFactor);
      const misses = belowBudget(scores, path);
      const row = CATEGORIES.map((id) => `${id} ${scores[id]}`).join('  ');
      console.info(`${misses.length ? 'FAIL' : 'ok  '}  ${formFactor.name.padEnd(7)} ${path.padEnd(34)} ${row}`);
      if (misses.length) failures.push(`${formFactor.name} ${path}: ${misses.join(', ')}`);
    }
  }
} finally {
  await browser.close();
  await server.stop();
}

if (failures.length) {
  console.error(`\nBelow budget:\n${failures.join('\n')}`);
  process.exitCode = 1;
}
