import { expectHydrated, expectNoHorizontalOverflow } from '../support/checks';
import { expect, test } from '../support/fixtures';

// The privacy page (#263) and the links to it. Axe runs on the page in a11y.spec.ts and its metadata
// and sitemap entry are checked in seo.spec.ts. `/` shows no footer, so the contact form links it there.
const WITH_FOOTER = [
  { name: 'the plain view', path: 'plain/' },
  { name: 'a project', path: 'projects/asktrace/' },
  { name: 'the updates list', path: 'updates/' },
  { name: 'an update', path: 'updates/launched-asktrace/' },
  { name: 'the thank-you page', path: 'contact/thanks/' },
];
const HEADINGS = ['Visits and commands', 'Turning counting off', 'The contact form', 'Badges', 'Hosting'];

test.describe('privacy page', () => {
  for (const { name, path } of WITH_FOOTER) {
    test(`the footer on ${name} opens it`, async ({ page }) => {
      await page.goto(`./${path}`);
      const link = page.getByRole('contentinfo').getByRole('link', { name: 'Privacy', exact: true });
      const box = await link.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44 - 0.01);
      await link.click();
      await expect(page).toHaveURL(/\/privacy\/$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible();
    });
  }

  test('shows every part, with commands and addresses as code', async ({ page }) => {
    await page.goto('./privacy/');
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(HEADINGS);
    await expect(page.locator('main code')).toHaveText([
      'get pods',
      '?count=off',
      '?count=on',
      'kubectl delete badges --all',
    ]);
    await expect(page.locator('main')).not.toContainText('`');
    await expectNoHorizontalOverflow(page);
  });

  test('its last line leads to the contact form', async ({ page }) => {
    await page.goto('./privacy/');
    await page.getByRole('link', { name: 'Send me a message' }).click();
    await expect(page).toHaveURL(/\/plain\/#contact$/);
    await expect(page.getByRole('form', { name: 'Contact form' })).toBeInViewport();
  });

  test('the plain contact form links it', async ({ page }) => {
    await page.goto('./plain/');
    const form = page.getByRole('form', { name: 'Contact form' });
    await expect(form.getByText('Your message goes to Web3Forms, which emails it to me.')).toBeVisible();
    await form.getByRole('link', { name: 'Privacy' }).click();
    await expect(page).toHaveURL(/\/privacy\/$/);
  });

  for (const width of [320, 2560]) {
    test(`has no horizontal scroll at ${String(width)}`, async ({ page }) => {
      test.skip(!test.info().project.name.endsWith('-1280'), 'sets its own viewport; runs at 1280');
      await page.setViewportSize({ width, height: 800 });
      await page.goto('./privacy/');
      await expectNoHorizontalOverflow(page);
    });
  }
});

test.describe('privacy line in the dashboard contact form', () => {
  test('opens the page in a new tab and keeps the draft', async ({ page, context }) => {
    await page.goto('./');
    await expectHydrated(page);
    await page.getByRole('banner').getByRole('link', { name: 'Contact' }).press('Enter');
    const manifest = page.getByRole('form', { name: 'Contact manifest' });
    await manifest.getByLabel('message:').fill('Half a message');
    const opened = context.waitForEvent('page');
    await manifest.getByRole('link', { name: 'Privacy' }).press('Enter');
    const tab = await opened;
    await expect(tab).toHaveURL(/\/privacy\/$/);
    await expect(tab.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible();
    await expect(manifest.getByLabel('message:')).toHaveValue('Half a message');
    await expectNoHorizontalOverflow(page);
  });
});
