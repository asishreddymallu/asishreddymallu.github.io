import { defineConfig, devices } from '@playwright/test';

const PORT = 4321;
const isCI = Boolean(process.env['CI']);
/** Timing budgets on a throttled CPU: they run alone, after the rest, so no other test shares the CPU. */
const SLOW_CPU = /desk-slow-cpu\.spec\.ts/;
/** What a phone does in Safari's engine too: the shelf, its sheet and tilt, switching modes, and the first screen's fit. */
const ON_WEBKIT = /(desk-(shelf|sheet|tilt|mode)|phone-fit)\.spec\.ts/;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: SLOW_CPU },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testIgnore: SLOW_CPU },
    { name: 'iphone', use: { ...devices['iPhone 13'] }, testMatch: ON_WEBKIT },
    {
      name: 'slow-cpu',
      use: { ...devices['Desktop Chrome'] },
      testMatch: SLOW_CPU,
      dependencies: ['desktop', 'phone'],
      workers: 1,
    },
  ],
  // Test the production build, not the dev server. `--ignore-lock` keeps
  // Astro 7 from detaching the preview server when it detects an AI agent,
  // so Playwright owns the process and never reuses a stale build.
  webServer: {
    command: `npx astro build && npx astro preview --port ${PORT} --ignore-lock`,
    url: `http://localhost:${PORT}/quick/`,
    reuseExistingServer: !isCI,
    timeout: 120_000,
  },
});
