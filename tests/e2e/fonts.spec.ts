import { expect, test } from '../support/fixtures';

// Text must stay put when the web fonts replace the fallback fonts (#286). Lighthouse only catches this
// when the fonts happen to load after the first paint, so this test holds them back until then.
const PAGES = ['privacy/', 'plain/', 'projects/asktrace/', 'updates/launched-asktrace/'];
// 412 is the phone Lighthouse uses.
const WIDTHS = [320, 412, 768, 1280];

interface Seen {
  __seen: { painted: boolean; shifts: number[] };
}

test.describe('font swap', () => {
  for (const path of PAGES) {
    for (const width of WIDTHS) {
      test(`/${path} stays put at ${String(width)}`, async ({ page }) => {
        test.skip(test.info().project.name !== 'chromium-1280', 'only Chromium reports layout shifts');
        await page.setViewportSize({ width, height: 823 });
        const { promise: painted, resolve: release } = Promise.withResolvers<undefined>();
        let held = 0;
        await page.route('**/*.woff2', async (route) => {
          held += 1;
          await painted;
          await route.continue();
        });
        // An observer, because the fixtures' fixed clock also fakes performance.getEntries (always empty).
        await page.addInitScript(() => {
          const seen = { painted: false, shifts: [] as number[] };
          Object.assign(window, { __seen: seen });
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (entry.entryType === 'layout-shift') {
                seen.shifts.push((entry as unknown as { value: number }).value);
              } else if (entry.name === 'first-contentful-paint') seen.painted = true;
            }
          }).observe({ entryTypes: ['paint', 'layout-shift'] });
        });

        await page.goto(`./${path}`, { waitUntil: 'domcontentloaded' });
        await expect.poll(() => page.evaluate(() => (window as unknown as Seen).__seen.painted)).toBe(true);
        await expect.poll(() => held).toBeGreaterThan(0);
        release(undefined);

        const shift = await page.evaluate(async () => {
          await document.fonts.ready;
          if (!document.fonts.check('16px "Inter Variable"')) throw new Error('Inter never loaded');
          // Two frames: one to lay out with the new font, one to report the shift.
          for (let frame = 0; frame < 2; frame += 1) {
            await new Promise((resolve) => requestAnimationFrame(resolve));
          }
          await new Promise((resolve) => setTimeout(resolve, 100));
          return (window as unknown as Seen).__seen.shifts.reduce((sum, value) => sum + value, 0);
        });
        // The same limit as Lighthouse's cumulative-layout-shift budget.
        expect(shift).toBeLessThanOrEqual(0.1);
      });
    }
  }

  test('the text column keeps its width', async ({ page }) => {
    const { promise: measured, resolve: release } = Promise.withResolvers<undefined>();
    await page.route('**/*.woff2', async (route) => {
      await measured;
      await route.continue();
    });
    await page.goto('./privacy/', { waitUntil: 'domcontentloaded' });
    const column = page.locator('main p.prose').first();
    const fallback = await column.boundingBox();
    release(undefined);
    await expect
      .poll(() => page.evaluate(() => document.fonts.check('16px "Inter Variable"')), { timeout: 10_000 })
      .toBe(true);
    const ours = await column.boundingBox();
    expect(fallback?.width).toBeGreaterThan(0);
    expect(ours?.width).toBe(fallback?.width);
  });
});
