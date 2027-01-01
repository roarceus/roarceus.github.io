// TEMPORARY (#418): finds what stops the frames in WebKit on CI. Removed before the PR is ready.
import { test } from '../support/fixtures';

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

/** The page with one attribute or tag more, as a fix would have it. */
function changed(html: string) {
  if (CASE === 'blocking')
    return html.replaceAll('<link rel="stylesheet"', '<link rel="stylesheet" blocking="render"');
  if (CASE === 'expect')
    return html.replace(
      '<meta name="viewport"',
      '<link rel="expect" href="#cluster-heading" blocking="render"><meta name="viewport"',
    );
  return html;
}

test('probe', async ({ page }) => {
  let release: () => void = () => undefined;
  const open = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\.js$/, async (route) => {
    await open;
    await route.continue().catch(() => undefined);
  });
  await page.route('http://localhost:4321/', async (route) => {
    const response = await route.fetch();
    const before = await response.text();
    const body = changed(before);
    if (CASE !== 'as-is' && body === before) throw new Error('nothing changed');
    await route.fulfill({ response, body });
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  const paints: number[] = [];
  for (const where of ['first visit', 'second visit', 'third visit', 'fourth visit']) {
    await page.goto('./', { waitUntil: 'commit' });
    await page.waitForFunction(() => document.readyState !== 'loading', undefined, { polling: 50 });
    const { count } = await frames(page, 500);
    if (count === 0) {
      await diagnose(page, where, release);
      throw new Error(`no frames on the ${where}`);
    }
    paints.push(
      await page.evaluate(() => Math.round(performance.getEntriesByType('paint')[0]?.startTime ?? -1)),
    );
    await page.evaluate(() => {
      sessionStorage.clear();
    });
  }
  console.log(`PAINTS ${JSON.stringify(paints)}`);
});
