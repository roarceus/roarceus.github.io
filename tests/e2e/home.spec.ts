import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTappable,
  finishLoading,
} from '../support/checks';
import { expect, test } from '../support/fixtures';

// `/` in the production build: the cluster dashboard, on by default from v0.5.0 (ADR 0009). The
// dashboard's behavior is covered in dashboard.spec.ts on CI's `fixtures` build; these checks prove the
// build that ships has it, and none of the test-only pages.
test.describe('home', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./');
  });

  test.afterEach(async ({ page }) => {
    await finishLoading(page);
  });

  test('shows my name, the cluster map, and the plain view link', async ({ page }) => {
    await expect(page).toHaveTitle(/Sohan Patil/);
    // One h1 is displayed: in the top bar from 900px, over the map on phones.
    await expect(
      page.getByRole('heading', { level: 1, name: 'Sohan Patil' }).filter({ visible: true }),
    ).toHaveCount(1);
    // Whether it was built, not whether it is on screen: phones keep it hidden until cluster mode.
    await expect(page.getByRole('region', { name: 'Cluster map', includeHidden: true })).toHaveCount(1);
    const nav = page.getByRole('banner').getByRole('navigation', { name: 'Site' });
    await expectTappable(nav, 'Plain view');
  });

  test('opens the plain view from the top bar', async ({ page }) => {
    // Leaving `/` while the data file loads makes WebKit report a cancelled fetch as a page error.
    await finishLoading(page);
    await page.getByRole('navigation', { name: 'Site' }).getByRole('link', { name: 'Plain view' }).click();
    await expect(page).toHaveURL(/\/plain\/$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Experience', exact: true })).toBeVisible();
  });

  test('loads the self-hosted fonts', async ({ page }) => {
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family);
    });
    expect(loaded).toEqual(expect.arrayContaining(['Inter Variable', 'JetBrains Mono Variable']));
  });

  test('preloads the terminal data file, which the build ships', async ({ page, request }) => {
    const preload = page.locator('link[rel="preload"][as="fetch"]');
    await expect(preload).toHaveCount(1);
    const href = await preload.getAttribute('href');
    expect(href).toMatch(/\/cluster\.\w+\.json$/);
    expect((await request.get(href ?? '')).ok()).toBe(true);
  });

  test('ships none of the test-only fixture pages', async ({ request }) => {
    expect((await request.get('fixtures/code-block/')).status()).toBe(404);
  });

  test('has no horizontal overflow', async ({ page }) => {
    await expectNoHorizontalOverflow(page);
  });

  test('has no serious or critical accessibility violations', async ({ page }) => {
    await expectNoSeriousA11yViolations(page);
  });

  test('ships a strict Content Security Policy', async ({ page }) => {
    const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
  });
});

test.describe('home without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('links the map and the top bar to the plain view', async ({ page }) => {
    await page.goto('./');
    const stage = page.getByRole('region', { name: 'Cluster map' });
    const href = (object: string) => stage.locator(`[data-object="${object}"]:visible`).getAttribute('href');
    expect(await href('pod:asktrace')).toMatch(/\/projects\/asktrace\/$/);
    expect(await href('node:mastercontrol')).toMatch(/\/plain\/#experience$/);
    const nav = page.getByRole('navigation', { name: 'Site' });
    expect(await nav.getByRole('link', { name: 'Plain view', exact: true }).getAttribute('href')).toMatch(
      /\/plain\/$/,
    );
  });
});
