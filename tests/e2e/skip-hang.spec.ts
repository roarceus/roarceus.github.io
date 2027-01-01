// TEMPORARY (#418): finds what stops the frames in WebKit on CI. Removed before the PR is ready.
import { expect, test } from '../support/fixtures';

import type { Page } from '@playwright/test';

const CASE = process.env.SKIP_CASE ?? 'held';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__software3d = true;
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
});

/** How many frames come within `ms`, and whether timers still run. */
const frames = (page: Page, ms = 700) =>
  page.evaluate(
    (limit) =>
      new Promise<{ count: number }>((resolve) => {
        let count = 0;
        let ticks = 0;
        const tick = setInterval(() => (ticks += 1), 50);
        const on = () => {
          count += 1;
          requestAnimationFrame(on);
        };
        requestAnimationFrame(on);
        setTimeout(() => {
          clearInterval(tick);
          resolve({
            count,
            ticks,
            at: Math.round(performance.now()),
            ready: document.readyState,
            arrival: document.documentElement.getAttribute('data-arrival'),
            fonts: [...document.fonts]
              .filter((f) => f.status !== 'unloaded')
              .map((f) => `${f.family} ${f.status}`),
            paint: performance
              .getEntriesByType('paint')
              .map((e) => `${e.name} ${String(Math.round(e.startTime))}`),
            resources: performance.getEntriesByType('resource').length,
          } as { count: number });
        }, limit);
      }),
    ms,
  );

async function diagnose(page: Page, where: string, release: () => void) {
  const log: Record<string, unknown> = { case: CASE, where };
  const step = async (name: string, run: () => Promise<unknown>) => {
    log[name] = await Promise.race([
      run().catch((error: unknown) => String(error).slice(0, 200)),
      new Promise((resolve) => setTimeout(resolve, 4000, 'no answer in 4 s')),
    ]);
  };
  await step('atHang', () => frames(page));
  await step('layout', async () => {
    await page.evaluate(() => {
      document.body.style.paddingTop = '1px';
      return document.body.offsetHeight;
    });
    return frames(page);
  });
  await step('text', async () => {
    await page.evaluate(() => {
      const p = document.createElement('p');
      p.textContent = 'some more words '.repeat(60);
      document.body.append(p);
      return p.offsetHeight;
    });
    return frames(page);
  });
  await step('released', async () => {
    release();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return frames(page);
  });
  console.log(`HANG ${JSON.stringify(log)}`);
}

/** Nothing of ours: text, and one script that never comes. */
const MINIMAL = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>t</title></head><body><p>${'plain words '.repeat(60)}</p><script>import('/assets/never.js')</script></body></html>`;

test('probe', async ({ page }) => {
  let release: () => void = () => undefined;
  const open = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\.js$/, async (route) => {
    await open;
    await route.continue().catch(() => undefined);
  });
  if (CASE === 'minimal')
    await page.route('http://localhost:4321/', (route) =>
      route.fulfill({ contentType: 'text/html', body: MINIMAL }),
    );
  if (CASE === 'no-arrival') await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const where of ['first visit', 'second visit', 'third visit']) {
    await page.goto('./', { waitUntil: 'commit' });
    await expect.poll(() => page.evaluate(() => document.readyState)).toBe('interactive');
    if (CASE === 'asked') await expect(page.locator('h1')).toBeVisible();
    const { count } = await frames(page);
    if (count === 0) {
      await diagnose(page, where, release);
      throw new Error(`no frames on the ${where}`);
    }
    await page.evaluate(() => {
      sessionStorage.clear();
    });
  }
});
