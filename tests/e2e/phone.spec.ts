import {
  expectHydrated,
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  MIN_TARGET,
} from '../support/checks';
import { expect, test } from '../support/fixtures';

import type { Locator, Page } from '@playwright/test';

// The phone page (ADR 0008): the map full screen with a row of buttons. Needs
// PUBLIC_ENABLED_FLAGS=clusterDashboard (CI's dashboard job).
test.use({ webgl: false });

const stage = (page: Page) => page.getByRole('region', { name: 'Cluster map' });
const details = (page: Page) => page.getByRole('region', { name: 'Details' });
const buttons = (page: Page) => page.getByRole('navigation', { name: 'Commands' });

async function expectOneScreen(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
    'no page scroll',
  ).toBeLessThanOrEqual(0);
  await expectNoHorizontalOverflow(page);
}

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return box;
}

test.describe('phone page sizes @dashboard', () => {
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [768, 1024],
    [844, 390],
    // 1280x800 at 200% zoom.
    [640, 400],
  ] as const) {
    test(`fits one screen at ${String(width)}x${String(height)}`, async ({ page }) => {
      test.skip(!test.info().project.name.endsWith('-1280'), 'runs in the 1280px project');
      await page.setViewportSize({ width, height });
      await page.goto('./');
      await expectHydrated(page);
      await expect(page.getByRole('heading', { level: 1, name: 'Sohan Patil' })).toBeVisible();
      await expect(details(page)).toBeHidden();
      await expect(page.getByRole('textbox')).toHaveCount(0);
      await expectOneScreen(page);
      for (const link of await buttons(page).getByRole('link').all()) {
        const box = await boxOf(link);
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(MIN_TARGET);
      }
      await expectNoSeriousA11yViolations(page);
    });
  }

  test('covers phones on their side over 900px wide, not short desktop windows', async ({ browser }) => {
    test.skip(test.info().project.name !== 'chromium-1280', 'needs Chromium to emulate a phone');
    for (const [phone, prompts] of [
      [true, 0],
      [false, 1],
    ] as const) {
      const context = await browser.newContext({
        viewport: { width: 932, height: 430 },
        isMobile: phone,
        hasTouch: phone,
      });
      const page = await context.newPage();
      await page.goto('./');
      await expectHydrated(page);
      await expect(page.getByRole('textbox', { name: 'Command' })).toHaveCount(prompts);
      await context.close();
    }
  });
});

test('opens the plain view from a button, the map, and Contact on phones @dashboard', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 900, 'phone page only');
  for (const [link, to] of [
    [buttons(page).getByRole('link', { name: 'Skills', exact: true }), /\/plain\/#skills$/],
    [stage(page).locator('[data-object="pod:asktrace"]:visible'), /\/projects\/asktrace\/$/],
    [page.getByRole('banner').getByRole('link', { name: 'Contact' }), /\/plain\/#contact$/],
  ] as const) {
    await page.goto('./');
    await expectHydrated(page);
    // Leaving while the terminal fetches its data cancels it, which WebKit reports as a page error.
    await page.waitForLoadState('networkidle');
    await link.press('Enter');
    await expect(page).toHaveURL(to);
  }
});

test.describe('phone page without JavaScript @dashboard', () => {
  test.use({ javaScriptEnabled: false });

  test('shows the map, with buttons that open the plain view', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 1280) >= 900, 'phone page only');
    await page.goto('./');
    await expect(stage(page)).toBeVisible();
    await expect(details(page)).toBeHidden();
    await buttons(page).getByRole('link', { name: 'Experience', exact: true }).press('Enter');
    await expect(page).toHaveURL(/\/plain\/#experience$/);
  });
});
