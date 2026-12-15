import { defineConfig, devices } from '@playwright/test';

/**
 * Post-deploy smoke tests against a live URL (SPEC §10 Tests): a PR preview or production.
 * SMOKE_BASE_URL must end with "/" (e.g. https://sohanpatil.dev/pr-preview/pr-12/).
 */
// Validated in tests/smoke/smoke.spec.ts (tools like knip load this file without the variable).
const baseURL = process.env.SMOKE_BASE_URL;

/** Opts the run out of GoatCounter, as `?count=off` does (`OPT_OUT_KEY`, production-counts.test.ts). */
const storageState = {
  cookies: [],
  origins: baseURL
    ? [{ origin: new URL(baseURL).origin, localStorage: [{ name: 'roarceus.count.off', value: '1' }] }]
    : [],
};

export default defineConfig({
  testDir: 'tests/smoke',
  outputDir: 'test-results/smoke',
  forbidOnly: Boolean(process.env.CI),
  retries: 1,
  // GitHub Pages can take a few minutes to publish a push; the first test waits for it.
  timeout: 12 * 60_000,
  workers: 1,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  use: { baseURL, storageState, contextOptions: { reducedMotion: 'reduce' } },
  projects: [
    { name: 'smoke-desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'smoke-mobile', use: { ...devices['Pixel 7'] } },
  ],
});
