import { defineConfig, devices } from '@playwright/test';

const PORT = '4321';
const isCI = Boolean(process.env.CI);

/**
 * Desktop Safari at one pixel per CSS pixel, as the other desktop projects are. Playwright's own is at 2, so
 * the full-window 3D scene had four times the pixels, and CI draws them in software: a frame took 200 to
 * 600 ms (45 to 60 at 1) and held up the whole page (#322). The iPhone and iPad projects keep their density.
 */
const desktopSafari = { ...devices['Desktop Safari'], deviceScaleFactor: 1 };

/**
 * Browser and device matrix (SPEC §10 Tests). Project names start with the engine so CI can run
 * one engine per job: `playwright test --project="webkit-*"`.
 */
export default defineConfig({
  testDir: 'tests',
  testMatch: ['e2e/**/*.spec.ts', 'visual/**/*.spec.ts'],
  outputDir: 'test-results',
  // Does nothing unless WARM_UP names an engine, as CI's dashboard job does.
  globalSetup: './tests/support/warm-up.ts',
  snapshotPathTemplate: '{testDir}/visual/__screenshots__/{projectName}/{testFilePath}/{arg}{ext}',
  fullyParallel: true,
  forbidOnly: isCI,
  // Retries only in CI, reported as flaky (SPEC §10: max 2).
  retries: isCI ? 2 : 0,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}/`,
    // The first try, kept only if it fails, so a flaky test leaves the trace of its failure (#292).
    // No screenshots: they doubled the cost on WebKit's 3D tests (about 20% slower, against 10%).
    trace: { mode: 'retain-on-first-failure', screenshots: false },
    contextOptions: { reducedMotion: 'reduce' },
  },
  expect: {
    toHaveScreenshot: { animations: 'disabled', caret: 'hide' },
  },
  webServer: {
    // Serves the built dist/ (run `pnpm build` first; CI downloads the build artifact).
    command: `pnpm exec astro preview --port ${PORT}`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !isCI,
    timeout: 60_000,
  },
  projects: [
    // Desktop
    { name: 'chromium-1280', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'chromium-1920', use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } } },
    { name: 'firefox-1280', use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 800 } } },
    { name: 'firefox-1920', use: { ...devices['Desktop Firefox'], viewport: { width: 1920, height: 1080 } } },
    { name: 'webkit-1280', use: { ...desktopSafari, viewport: { width: 1280, height: 800 } } },
    { name: 'webkit-1920', use: { ...desktopSafari, viewport: { width: 1920, height: 1080 } } },
    // Mobile and tablet
    { name: 'chromium-pixel-7', use: { ...devices['Pixel 7'] } },
    { name: 'webkit-iphone-se-320', use: { ...devices['iPhone SE'] } },
    { name: 'webkit-iphone-se-375', use: { ...devices['iPhone SE (3rd gen)'] } },
    { name: 'webkit-iphone-15', use: { ...devices['iPhone 15'] } },
    { name: 'webkit-iphone-15-landscape', use: { ...devices['iPhone 15 landscape'] } },
    { name: 'webkit-ipad', use: { ...devices['iPad (gen 11)'] } },
  ],
});
