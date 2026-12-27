import { expectHydrated, expectNoHorizontalOverflow, expectNoSeriousA11yViolations } from '../support/checks';
import { expect, test } from '../support/fixtures';

import type { Locator, Page } from '@playwright/test';

// `kubectl apply -f contact.yaml` on the dashboard (ADR 0005): the contact form opens in place, in the
// details panel. Web3Forms is always mocked: tests must never send real messages (SPEC §10 Tests).
// Runs on the fixtures build (`@dashboard`, CI's dashboard job).
const ENDPOINT = 'https://api.web3forms.com/submit';
const isMobile = (page: Page): boolean => (page.viewportSize()?.width ?? 1280) < 900;

/**
 * What the page showed instead of the form (#197): the terminal's last lines, the details panel, what
 * the prompt held, the arrival, and islands not yet hydrated, so a CI-only failure reads from the log.
 */
const shownInstead = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const log = document.querySelector('[role="log"][aria-label="Terminal output"]');
    const input = document.querySelector<HTMLInputElement>('input[aria-describedby]');
    return [
      `terminal: "${text(log).slice(-240)}"`,
      `details: "${text(document.querySelector('[aria-label="Details"]')).slice(0, 160)}"`,
      `prompt: "${input?.value ?? 'none'}"`,
      `arrival: ${document.documentElement.dataset.arrival ?? 'none'}`,
      `unhydrated islands: ${String(document.querySelectorAll('astro-island[ssr]').length)}`,
    ].join('; ');
  });

async function open(page: Page) {
  await page.goto('./');
  await expectHydrated(page);
  if (isMobile(page)) {
    await page.getByRole('banner').getByRole('link', { name: 'Contact' }).press('Enter');
  } else {
    const input = page.getByRole('combobox', { name: 'Command' });
    await input.fill('kubectl apply -f contact.yaml');
    await input.press('Enter');
  }
  const manifest = page.getByRole('form', { name: 'Contact manifest' });
  try {
    await expect(manifest).toBeVisible();
  } catch (error) {
    throw new Error(`The contact form didn't show. ${await shownInstead(page)}`, { cause: error });
  }
  return manifest;
}

/** What the form printed: in the terminal on the one-screen layout, in the form itself on phones. */
const printed = (page: Page, text: string) =>
  page
    .getByRole('log', { name: 'Terminal output' })
    .or(page.getByRole('form', { name: 'Contact manifest' }).getByRole('status'))
    .getByText(text, { exact: true })
    .filter({ visible: true })
    .first();

/** With the keyboard: focus turns to the button's page, which a click would scroll to behind the pager. */
const apply = (manifest: Locator) => manifest.getByRole('button', { name: 'kubectl apply' }).press('Enter');

test.describe('contact manifest @dashboard', () => {
  test('sends the message from the panel without leaving the page', async ({ page }) => {
    let payload: Record<string, string> = {};
    await page.route(ENDPOINT, async (route) => {
      payload = route.request().postDataJSON() as Record<string, string>;
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' });
    });
    const manifest = await open(page);
    await manifest.getByLabel('name:').fill('Ada Lovelace');
    await manifest.getByLabel('email:').fill('ada@example.com');
    await manifest.getByLabel('message:').fill('Hello there, I would like to chat about a role.');
    await apply(manifest);

    await expect(printed(page, 'contactmessage.v1/sohan created')).toBeVisible();
    await expect(manifest.getByLabel('message:')).toHaveValue('');
    expect(payload).toMatchObject({ name: 'Ada Lovelace', email: 'ada@example.com' });
    expect(new URL(page.url()).pathname).toMatch(/\/$/);
  });

  test('prints one validation error at a time and focuses its field', async ({ page }) => {
    const manifest = await open(page);
    for (const [name, error, value] of [
      ['name:', 'spec.name: required', 'Ada Lovelace'],
      ['email:', 'spec.email: invalid', 'ada@example.com'],
      ['message:', 'spec.message: required', 'Hello there, nice cluster!'],
    ] as const) {
      await apply(manifest);
      await expect(printed(page, `error: validation failed: ${error}`)).toBeVisible();
      await expect(manifest.getByLabel(name)).toBeFocused();
      await expect(manifest.locator('[aria-invalid="true"]')).toHaveCount(1);
      await expect(manifest.getByLabel(name)).toHaveAttribute('aria-invalid', 'true');
      await expectNoHorizontalOverflow(page);
      if (name === 'name:') await expectNoSeriousA11yViolations(page);
      await manifest.getByLabel(name).fill(value);
    }
  });

  test('opens from the top bar Contact button in place', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    await page.getByRole('banner').getByRole('link', { name: 'Contact' }).click();

    await expect(page.getByRole('form', { name: 'Contact manifest' })).toBeVisible();
    expect(new URL(page.url()).pathname).toMatch(/\/$/);
    expect(new URL(page.url()).hash).toBe('');
  });
});

test.describe('contact manifest when the server fails @dashboard', () => {
  // The browser's own report of the mocked 500.
  test.use({ expectedConsoleError: /^Failed to load resource: the server responded with a status of 500/ });

  test('keeps the message when the server fails, and says how to reach me', async ({ page }) => {
    await page.route(ENDPOINT, (route) => route.fulfill({ status: 500, body: '' }));
    const manifest = await open(page);
    await manifest.getByLabel('name:').fill('Ada Lovelace');
    await manifest.getByLabel('email:').fill('ada@example.com');
    await manifest.getByLabel('message:').fill('Hello there, nice cluster!');
    await apply(manifest);

    const error = 'Error from server (InternalError): something went wrong on my end.';
    await expect(printed(page, error)).toBeVisible();
    await expect(manifest.getByLabel('message:')).toHaveValue('Hello there, nice cluster!');
    await expect(page.locator('a[href^="mailto:"]').filter({ visible: true }).first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoSeriousA11yViolations(page);
  });

  // Firefox places the button a fraction of a pixel above its page's start, so pressing it turned back to
  // page 1 and hid what the form printed (#266).
  test('stays on the page of the pressed button, with the error in view, at 320px', async ({ page }) => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'runs in the 1280px project');
    await page.setViewportSize({ width: 320, height: 568 });
    await page.route(ENDPOINT, (route) => route.fulfill({ status: 500, body: '' }));
    const manifest = await open(page);
    await manifest.getByLabel('name:').fill('Ada Lovelace');
    await manifest.getByLabel('email:').fill('ada@example.com');
    await manifest.getByLabel('message:').fill('Hello there, nice cluster!');
    const details = page.getByRole('region', { name: 'Details' });
    // To the last page, where kubectl apply is (two or three pages under the header, #305).
    const count = details.getByText(/^\d+ \/ \d+$/);
    const last = async () => {
      const [at, of] = (await count.textContent())?.split(' / ') ?? [];
      return at === of;
    };
    for (let next = 0; next < 3 && !(await last()); next += 1) {
      await details.getByRole('button', { name: 'Next' }).press('Enter');
    }
    expect(await last()).toBe(true);
    const pressedOn = (await count.textContent())?.split(' / ')[0] ?? '';
    await apply(manifest);
    await expect(
      printed(page, 'Error from server (InternalError): something went wrong on my end.'),
    ).toBeInViewport({ ratio: 1 });
    // Still on that page; what the form printed may add one after it.
    await expect(count).toHaveText(new RegExp(`^${pressedOn} / \\d+$`));
  });

  test('shows a control focused before the panel counts its pages', async ({ page }) => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'runs in the 1280px project');
    await page.setViewportSize({ width: 1024, height: 700 });
    // Focuses the button as the form appears, before the panel measures it.
    await page.addInitScript(() => {
      const observer = new MutationObserver(() => {
        const button = document.querySelector<HTMLElement>(
          'form[aria-label="Contact manifest"] [type=submit]',
        );
        if (!button) return;
        observer.disconnect();
        button.focus();
      });
      observer.observe(document, { childList: true, subtree: true });
    });
    const manifest = await open(page);
    const button = manifest.getByRole('button', { name: 'kubectl apply' });
    await expect(button).toBeFocused();
    await expect(page.getByRole('region', { name: 'Details' }).getByText(/^\d+ \/ \d+$/)).toBeVisible();
    await expect(button).toBeInViewport({ ratio: 1 });
  });

  test('never scrolls the page at 1024x700, in any state', async ({ page }) => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'runs in the 1280px project');
    await page.setViewportSize({ width: 1024, height: 700 });
    await page.route(ENDPOINT, (route) => route.fulfill({ status: 500, body: '' }));
    const manifest = await open(page);
    const expectFits = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(700);
    };
    await expectFits();
    // On one page, or paged: the pager brings the button into the box.
    const button = manifest.getByRole('button', { name: 'kubectl apply' });
    await button.focus();
    await expect(button).toBeInViewport({ ratio: 1 });
    await button.press('Enter');
    await expect(printed(page, 'error: validation failed: spec.name: required')).toBeVisible();
    await expect(manifest.getByLabel('name:')).toBeInViewport({ ratio: 1 });
    await expectFits();
    await manifest.getByLabel('name:').fill('Ada Lovelace');
    await manifest.getByLabel('email:').fill('ada@example.com');
    await manifest.getByLabel('message:').fill('Hello there, nice cluster!');
    await button.press('Enter');
    await expect(printed(page, 'Press kubectl apply again, or email me:')).toBeVisible();
    await expectFits();
  });
});
