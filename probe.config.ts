import { defineConfig } from '@playwright/test';

import base from './playwright.config';

// Temporary measurement for #322: removed before review.
const deviceScaleFactor = Number(process.env.PROBE_DPR ?? '2');

export default defineConfig({
  ...base,
  testMatch: ['e2e/**/*.spec.ts', 'probe/*.spec.ts'],
  retries: 0,
  reporter: [['list']],
  projects: (base.projects ?? []).map((project) => ({
    ...project,
    use: { ...project.use, deviceScaleFactor },
  })),
});
