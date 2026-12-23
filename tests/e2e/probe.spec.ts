import { expect, test } from '../support/fixtures';
import { landed } from '../support/scene';

import type { Page } from '@playwright/test';

/** Temporary (#312): what makes CI's WebKit tell the page about a changed setting while the clock is paused. */
const pokes: Record<string, (page: Page) => Promise<unknown>> = {
  nothing: () => Promise.resolve(),
  'a fake frame': (page) => page.clock.runFor(16),
  'half a fake second': (page) => page.clock.runFor(500),
  'reading matches': (page) => page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches),
  'a style change': (page) =>
    page.evaluate(() => {
      document.body.style.paddingBottom = '1px';
    }),
  'a forced layout': (page) => page.evaluate(() => document.body.offsetHeight),
  'a mouse move': (page) => page.mouse.move(640, 300),
  'the clock again': (page) => page.clock.resume(),
  'a clock that never paused': () => Promise.resolve(),
  'no arrival, just as old': () => Promise.resolve(),
  'no arrival, new': () => Promise.resolve(),
  'an arrival, 5 s later': () => Promise.resolve(),
};

test('probe @dashboard', async ({ page, browserName }) => {
  test.skip(browserName !== 'webkit');
  test.setTimeout(400_000);
  await page.addInitScript(() => {
    Object.assign(window, { heard: 0 });
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
      (window as Window & { heard?: number }).heard = 1;
    });
  });
  await page.clock.install();
  for (const [name, poke] of Object.entries(pokes)) {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./plain/');
    await page.evaluate(
      (none) => {
        sessionStorage.clear();
        if (none) sessionStorage.setItem(none, '1');
      },
      name.startsWith('no arrival') ? 'arrived' : '',
    );
    await page.goto('./');
    const arrival = await page.locator('html').getAttribute('data-arrival');
    await expect(page.locator('[data-scene3d="ready"]')).toBeAttached({ timeout: 20_000 });
    await landed(page);
    if (name.endsWith('old') || name.endsWith('later'))
      await new Promise((resolve) => setTimeout(resolve, 5000));
    if (name !== 'a clock that never paused')
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    const look = () =>
      page.evaluate(() => ({
        heard: (window as Window & { heard?: number }).heard,
        moving: window.__scene3d?.moving?.(),
        frames: window.__scene3d?.frames?.().drawn,
        // Moves on with the browser's real frames, which the clock doesn't touch.
        timeline: Math.round(Number(document.timeline.currentTime)),
      }));
    const before = await look();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const told = await look();
    await poke(page);
    // Real time, which the paused clock doesn't have.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    process.stdout.write(
      `PROBE ${name}: ${JSON.stringify({ arrival, before, told, after: await look() })}\n`,
    );
    await page.clock.resume();
  }
});
