// TEMPORARY (#418): finds what stops the frames in WebKit on CI. Removed before the PR is ready.
import { execSync } from 'node:child_process';

import { expect, test } from '../support/fixtures';

import type { Page } from '@playwright/test';

const CASE = process.env.SKIP_CASE ?? 'held';
const never = () => new Promise<void>(() => undefined);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__software3d = true;
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
});

/** How many frames come within `ms`, and whether timers still run. */
const frames = (page: Page, ms = 1500) =>
  page.evaluate(
    (limit) =>
      new Promise((resolve) => {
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
            timeline: Math.round(Number(document.timeline.currentTime)),
            visible: document.visibilityState,
            focus: document.hasFocus(),
            ready: document.readyState,
            arrival: document.documentElement.getAttribute('data-arrival'),
          });
        }, limit);
      }),
    ms,
  );

async function diagnose(page: Page, where: string) {
  const log: Record<string, unknown> = { case: CASE, where };
  const step = async (name: string, run: () => Promise<unknown>) => {
    log[name] = await Promise.race([
      run().catch((error: unknown) => String(error).slice(0, 200)),
      new Promise((resolve) => setTimeout(resolve, 6000, 'no answer in 6 s')),
    ]);
  };
  await step('atHang', () => frames(page));
  const threads = execSync(
    `ps -eLo pid,ppid,lwp,stat,pcpu,etimes,wchan:30,comm | grep -iE "webkit|pw_run|minibrowser|compositor|skia|gpu|lavapipe|llvmpipe" | head -150; uptime; free -m`,
  ).toString();
  await step('restyled', async () => {
    await page.evaluate(() => {
      document.body.style.outline = '1px solid red';
    });
    return frames(page);
  });
  await step('moved', async () => {
    await page.mouse.move(300, 300);
    return frames(page);
  });
  await step('shot', async () => {
    await page.screenshot({ timeout: 4000 });
    return frames(page);
  });
  await step('resized', async () => {
    await page.setViewportSize({ width: 1270, height: 790 });
    return frames(page);
  });
  console.log(`HANG ${JSON.stringify(log)}\nTHREADS\n${threads}`);
}

test('probe', async ({ page }) => {
  test.setTimeout(60_000);
  if (CASE.includes('held')) await page.route(/\.js$/, never);
  else await page.route(/\/Scene3D\.[^/]*\.js$/, never);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./', { waitUntil: 'commit' });
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-locks', /\d/);
  try {
    await page.getByRole('button', { name: 'Skip', exact: true }).click({ timeout: 8000 });
  } catch (error) {
    await diagnose(page, 'first visit');
    throw error;
  }
  await expect(html).not.toHaveAttribute('data-arrival');
  await page.evaluate(() => {
    sessionStorage.clear();
  });
  await page.goto('./', { waitUntil: 'commit' });
  await expect(html).toHaveAttribute('data-locks', /\d/);
  const second = (await frames(page, 500)) as { count: number };
  if (second.count === 0) {
    await diagnose(page, 'second visit');
    throw new Error('no frames on the second visit');
  }
});

test('neighbor', async ({ page }) => {
  test.skip(!CASE.includes('beside'), 'only beside a 3D page');
  await page.goto('./');
  await expect(page.locator('[data-scene3d="ready"]')).toBeVisible({ timeout: 20_000 });
});
