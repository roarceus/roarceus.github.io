import { expectHydrated, finishLoading } from '../support/checks';
import { expect, test } from '../support/fixtures';

import type { Page } from '@playwright/test';

// GoatCounter (Stage 6, design §8) sends nothing in the fixtures build or off the production origin,
// and a local build is never on it. A page view and a command (a `?run=` deep link works at every size) must leave
// no request to goatcounter.com in either build.

async function countRequests(page: Page): Promise<string[]> {
  const sent: string[] = [];
  page.on('request', (request) => {
    const { hostname } = new URL(request.url());
    if (hostname === 'goatcounter.com' || hostname.endsWith('.goatcounter.com')) sent.push(request.url());
  });
  await page.goto('?run=get%20pods');
  await expectHydrated(page);
  // A CSS locator: phones hide the terminal and show the command in their window.
  await expect(page.locator('[aria-label="Terminal output"]')).toContainText('get pods');
  await finishLoading(page);
  await page.goto('plain/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  return sent;
}

test.describe('analytics in the production build', () => {
  test('a page view and a command send nothing to GoatCounter', async ({ page }) => {
    expect(await countRequests(page)).toEqual([]);
  });
});

test.describe('analytics in the fixtures build @dashboard', () => {
  test('a page view and a command send nothing to GoatCounter', async ({ page }) => {
    expect(await countRequests(page)).toEqual([]);
  });
});
