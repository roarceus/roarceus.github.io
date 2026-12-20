import { chromium, firefox, webkit } from '@playwright/test';

import type { FullConfig } from '@playwright/test';

const engines = { chromium, firefox, webkit };

/**
 * Draws the 3D scene once before the first test (#307). Once on CI, two WebKit tests opened the runner's first 3D
 * page together and it took 8 s, past their 5 s; alone, the first page takes 1.2 to 2.1 s. Compiling the shaders
 * may be why, but that's a guess. CI's dashboard job turns it on with `WARM_UP`.
 */
export default async function warmUp({ projects: [project] }: FullConfig) {
  const name = process.env.WARM_UP;
  if (name !== 'chromium' && name !== 'firefox' && name !== 'webkit') return;
  const browser = await engines[name].launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      window.__software3d = true;
    });
    const start = Date.now();
    await page.goto(project?.use.baseURL ?? '');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    // No 3D here: nothing to warm up.
    if (!webgl2) return;
    await page.locator('[data-scene3d="ready"]').waitFor({ timeout: 60_000 });
    console.log(`Warm-up: ${name} drew its first 3D scene in ${String(Date.now() - start)} ms.`);
  } finally {
    await browser.close();
  }
}
