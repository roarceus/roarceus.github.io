// TEMPORARY (#233): a CI-only probe, deleted before this PR is marked ready. It records, every
// 500 ms for 40 s after a command on `/` at 2560 with motion on, how many transitions are still
// pending, the frames drawn, and the pending elements' opacity, with the 3D scene and with the 2D map.
import { expectHydrated, finishLoading } from '../support/checks';
import { expect, test } from '../support/fixtures';

import type { Page } from '@playwright/test';

async function probe(page: Page, variant: string) {
  test.skip(process.env.PROBE_233 !== '1', 'CI probe for #233 only');
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./');
  await expectHydrated(page);
  await finishLoading(page);
  const skip = page.getByRole('button', { name: 'Skip boot' });
  if (await skip.isVisible()) await skip.click({ timeout: 5000 }).catch(() => undefined);
  await expect(skip).toBeHidden({ timeout: 15_000 });
  const input = page.getByRole('textbox', { name: 'Command' });
  await input.fill('kubectl get nodes');
  await input.press('Enter');
  const samples = await page.evaluate(async () => {
    const out: string[] = [];
    let frames = 0;
    const count = () => {
      frames += 1;
      requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
    const t0 = performance.now();
    for (let i = 0; i <= 80; i += 1) {
      const ending = document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity && a.playState === 'running');
      const pending = ending.filter((a) => a.pending);
      const opacities = pending
        .map((a) => (a.effect instanceof KeyframeEffect ? a.effect.target : null))
        .map((el) => (el instanceof Element ? getComputedStyle(el).opacity : '?'));
      out.push(
        `${String(Math.round(performance.now() - t0))}ms f=${String(frames)} run=${String(ending.length)} pend=${String(pending.length)} op=${opacities.join('/')}`,
      );
      if (ending.length === 0) break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return out;
  });
  const renderer = await page.locator('[data-renderer]').first().getAttribute('data-renderer');
  process.stdout.write(`PROBE ${variant} renderer=${String(renderer)} | ${samples.join(' ; ')}\n`);
}

test.describe('probe 233 3d', () => {
  test('home at 2560 with 3D', async ({ page }) => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'webkit-1280 only');
    await probe(page, '3d');
  });
});

test.describe('probe 233 2d', () => {
  test.use({ webgl: false });
  test('home at 2560 with the 2D map', async ({ page }) => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'webkit-1280 only');
    await probe(page, '2d');
  });
});
