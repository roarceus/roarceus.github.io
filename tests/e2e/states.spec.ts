import { expectHydrated, expectNoHorizontalOverflow, expectNoSeriousA11yViolations } from '../support/checks';
import { expect, test } from '../support/fixtures';

import type { Page } from '@playwright/test';

// Loading and error states on `/` (stage-5 design §3, Task 5, #205). Runs on the production build, which
// has the dashboard. Each test sets its own size, so one desktop project per engine is enough.
test.beforeEach(() => {
  test.skip(!test.info().project.name.endsWith('-1280'), 'runs in the 1280px project');
});

const DATA = '**/cluster.*.json';
const LOAD_ERROR = 'Unable to connect to the server: failed to load cluster data';
const buttons = (page: Page) => page.getByRole('navigation', { name: 'Commands' });
/** The polite region the load error shows in; the terminal's own live region is another status. */
const errorRow = (page: Page) => page.locator('[data-load-error]');
const map = (page: Page) => page.locator('[data-cluster-map]:visible');

test.describe('when the data file fails to load', () => {
  // The browser logs the failed response (and the unused preload) itself.
  test.use({ expectedConsoleError: /Failed to load resource|status of 500|preload/i });

  test.describe('on a phone', () => {
    test.use({ webgl: false });

    test('shows the error and Retry in the button row, and Retry recovers', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.route(DATA, (route) => route.fulfill({ status: 500, body: '' }));
      await page.goto('./');
      await expectHydrated(page);
      const row = errorRow(page);
      await expect(row).toHaveAttribute('role', 'status');
      await expect(row.getByText(LOAD_ERROR, { exact: true })).toBeVisible();
      await expect(buttons(page)).toBeHidden();
      await expectNoHorizontalOverflow(page);
      expect(
        await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
        'no page scroll',
      ).toBeLessThanOrEqual(0);
      await expectNoSeriousA11yViolations(page);

      await page.unroute(DATA);
      await row.getByRole('button', { name: 'Retry' }).click();
      await expect(row.getByText(LOAD_ERROR)).toBeHidden();
      await expect(buttons(page)).toBeVisible();
      await buttons(page).getByRole('link', { name: 'Experience', exact: true }).press('Enter');
      await expect(
        page
          .getByRole('region', { name: 'Details' })
          .getByRole('heading', { name: 'Experience and education' }),
      ).toBeVisible();
    });
  });

  test.describe('on a desk-size screen', () => {
    test('shows the error, lets the 2D map show at once, and Retry recovers', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.route(DATA, (route) => route.fulfill({ status: 500, body: '' }));
      await page.goto('./');
      await expectHydrated(page);
      const row = errorRow(page);
      await expect(row.getByText(LOAD_ERROR, { exact: true })).toBeVisible();
      // 3D can't draw without the data, so the hold on the map ends now, not after its 6 s.
      await expect(map(page)).toHaveCount(1, { timeout: 3000 });
      await expect(buttons(page)).toBeVisible();

      await page.unroute(DATA);
      // From the keyboard, focus moves on to the prompt (a mouse click doesn't focus a button in Safari).
      const retry = row.getByRole('button', { name: 'Retry' });
      await retry.focus();
      await retry.press('Enter');
      await expect(row.getByText(LOAD_ERROR)).toBeHidden();
      const input = page.getByLabel('Command', { exact: true });
      await expect(input).toBeFocused();
      await input.fill('kubectl get nodes');
      await input.press('Enter');
      await expect(
        page.getByRole('log', { name: 'Terminal output' }).getByRole('table', { name: 'kubectl get nodes' }),
      ).toBeVisible();
    });
  });
});

test.describe('when the 3D view fails to load', () => {
  test.use({
    expectedConsoleError:
      /Failed to load resource|net::ERR_FAILED|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i,
  });

  test('keeps the 2D map and says why', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.route('**/Scene3D.*.js', (route) => route.abort());
    await page.goto('./');
    // Without WebGL2 the chunk never loads, so it can't fail (CI's headless Firefox has none).
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    const notice = page.locator('[data-scene-notice]');
    await expect(notice).toContainText('Showing the 2D map. The 3D view failed to load.');
    await expect(notice.getByRole('button', { name: 'Try 3D again' })).toBeVisible();
    await expect(map(page)).toHaveCount(1);
    await expect(page.getByRole('region', { name: 'Cluster map' })).toHaveAttribute('data-renderer', 'svg');
  });
});
