import { expect, test } from '../support/fixtures';

// Temporary (#292): fails once, then passes on retry. Removed before merge.
test('flaky on purpose', async ({ page }, info) => {
  test.skip(!info.project.name.endsWith('-1280'), 'one project per engine');
  await page.goto('./plain/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(info.retry).toBe(1);
});
