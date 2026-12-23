/**
 * Local Lighthouse gate (DESIGN.md section 7): performance and accessibility
 * scores for the home page, the Quick view and every case study, on
 * Lighthouse's mobile and desktop settings, and the desk's page on desktop
 * three runs in a row at full speed and on a CPU twice as slow. Run it with
 * `npm run lighthouse`, which builds first. It stays out of CI because shared
 * runners give noisy performance scores.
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
/** What every page scores at least: the Quick view and the case studies stay at 100. */
const BUDGET = { performance: 100, accessibility: 100 };
/**
 * Pages held to their own scores, by form factor. On desktop the 3D desk may cost the home page
 * a little performance; on a phone the home page is the shelf, with no 3D, held to 95 (Phase 7).
 */
const PAGE_BUDGETS = {
  '/': {
    mobile: { performance: 95, accessibility: 100 },
    desktop: { performance: 92, accessibility: 100 },
  },
};
/**
 * The desk's page on desktop is checked several runs in a row, each held to
 * the budget, at full speed and on a CPU twice as slow, where its startup
 * shows (DESIGN.md section 7, Phase 4a plan).
 */
const DESK_PAGE = '/';
const DESK_RUNS = 3;
const SLOW_CPU = 2;
const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];
const FORM_FACTORS = [
  { name: 'mobile', config: undefined },
  { name: 'desktop', config: desktopConfig },
];

/** Lighthouse's desktop settings with the CPU slowed `cpu` times (1 leaves them as they are). */
function slowedDesktop(cpu) {
  const { settings } = desktopConfig;
  return { ...desktopConfig, settings: { ...settings, throttling: { ...settings.throttling, cpuSlowdownMultiplier: cpu } } };
}

/** The audits one page gets: one per form factor, and repeated runs for the desk on desktop. */
function auditsFor(path) {
  return FORM_FACTORS.flatMap((formFactor) => {
    if (path !== DESK_PAGE || formFactor.name !== 'desktop') return [{ ...formFactor, label: formFactor.name }];
    return [1, SLOW_CPU].flatMap((cpu) =>
      Array.from({ length: DESK_RUNS }, (_, run) => ({
        name: formFactor.name,
        config: slowedDesktop(cpu),
        label: `desktop cpu x${cpu} run ${run + 1}`,
      })),
    );
  });
}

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

function belowBudget(scores, path, formFactor) {
  return Object.entries(PAGE_BUDGETS[path]?.[formFactor] ?? BUDGET)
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
    for (const formFactor of auditsFor(path)) {
      const scores = await audit(`http://localhost:${PORT}${path}`, formFactor);
      const misses = belowBudget(scores, path, formFactor.name);
      const row = CATEGORIES.map((id) => `${id} ${scores[id]}`).join('  ');
      console.info(`${misses.length ? 'FAIL' : 'ok  '}  ${formFactor.label.padEnd(24)} ${path.padEnd(34)} ${row}`);
      if (misses.length) failures.push(`${formFactor.label} ${path}: ${misses.join(', ')}`);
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
