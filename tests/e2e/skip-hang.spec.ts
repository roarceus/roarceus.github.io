// TEMPORARY (#418): is a page with frames but no first-contentful-paint entry really drawn? Removed before the PR is ready.
import { test } from '../support/fixtures';

import type { Page } from '@playwright/test';

test('probe', async ({ page }) => {
  await page.route(/\.js$/, () => new Promise<void>(() => undefined));
  await page.route('http://localhost:4321/', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: await response.text() });
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  for (let load = 1; load <= 8; load++) {
    await page.goto('./', { waitUntil: 'commit' });
    await page.waitForFunction(() => document.readyState !== 'loading', undefined, { polling: 50 });
    const state = await page.evaluate(
      () =>
        new Promise<{ frames: number; paint: number; seen: number[] }>((resolve) => {
          let frames = 0;
          let seen: number[] = [];
          // Called by a frame, after its layout: the sizes of my name and the Skip button in it.
          const observer = new IntersectionObserver((entries) => {
            seen = entries.map(({ intersectionRect }) => Math.round(intersectionRect.width));
          });
          for (const el of document.querySelectorAll('h1, [data-arrival-skip]')) observer.observe(el);
          const on = () => {
            frames += 1;
            requestAnimationFrame(on);
          };
          requestAnimationFrame(on);
          setTimeout(() => {
            resolve({ frames, paint: performance.getEntriesByType('paint').length, seen });
          }, 500);
        }),
    );
    // A blank picture of this size is a few kilobytes as a PNG.
    if (state.paint === 0 || load === 1) {
      const bytes = state.frames === 0 ? -1 : await probeBytes(page);
      console.log(`LOOK ${JSON.stringify({ ...state, bytes })}`);
    }
    await page.evaluate(() => {
      sessionStorage.clear();
    });
  }
});

async function probeBytes(page: Page) {
  await page.evaluate(() => document.fonts.status);
  const shot = await Promise.race([
    page.screenshot({ timeout: 5000 }).catch(() => undefined),
    new Promise<undefined>((resolve) => setTimeout(resolve, 6000)),
  ]);
  return shot?.length ?? -2;
}
