import { chip, expectHydrated, explore } from '../support/checks';
import { expect, test } from '../support/fixtures';

import type { Page } from '@playwright/test';

/** Every control and text shows a cursor of ours that says what it does (#338). The harbor's own: scene3d.spec.ts. */

const CONTROLS = 'a[href], button, input, textarea, select, summary, label, [role="button"]';
const TEXT = 'h1, h2, h3, p, dt, dd, td, th, pre, span';

/** The drawing's name, or the browser's cursor, marked as such: both have a `text`. */
const nameOf = (cursor: string) => /\/(\w+)\.[^/]*\.svg/.exec(cursor)?.[1] ?? `browser ${cursor}`;

/** What each visible control and text shows, by what it says. */
async function cursors(page: Page): Promise<{ kind: string; says: string; cursor: string }[]> {
  const found = await page.evaluate(
    ([controls = '', text = '']) =>
      [...document.querySelectorAll(`${controls}, ${text}`)]
        .filter((el) => el.checkVisibility())
        .map((el) => ({
          kind: el.matches(controls) ? 'control' : 'text',
          says: (el.getAttribute('aria-label') ?? el.textContent).trim().replace(/\s+/g, ' ').slice(0, 50),
          cursor: getComputedStyle(el).cursor,
        })),
    [CONTROLS, TEXT],
  );
  return found.map((each) => ({ ...each, cursor: nameOf(each.cursor) }));
}

const isNormal = (cursor: string) => cursor.startsWith('browser ');

/** Each page, and for the harbor's views what says that the view is up. */
const PAGES: readonly [path: string, view?: RegExp][] = [
  ['./'],
  ['./?run=kubectl%20describe%20pod%20asktrace', /^describe pod\/asktrace$/],
  ['./?run=kubectl%20get%20pods', /^get pods/],
  ['./?run=kubectl%20top%20skills', /^top skills$/],
  ['./plain/'],
  ['./projects/asktrace/'],
  ['./updates/'],
  ['./updates/launched-asktrace/'],
  ['./privacy/'],
  ['./contact/thanks/'],
  ['./404.html'],
];

/** A `?run=` runs only once the data is here. */
async function viewUp(page: Page, view: RegExp) {
  await expect(page.getByRole('region', { name: 'Details' }).getByText(view).first()).toBeVisible();
}

/** None of the browser's own, and no plain arrow over words. */
function expectOurs(all: { kind: string; says: string; cursor: string }[]) {
  expect(all.filter(({ cursor }) => isNormal(cursor))).toEqual([]);
  expect(all.filter(({ kind, says, cursor }) => kind === 'text' && says && cursor === 'arrow')).toEqual([]);
}

test.describe('cursors @dashboard', () => {
  for (const [path, view] of PAGES) {
    test(`shows none of the browser's own on ${path}`, async ({ page, isMobile }) => {
      test.skip(isMobile, 'no mouse');
      await page.goto(path);
      if (path === './' || view) await expectHydrated(page);
      if (view) await viewUp(page, view);
      const all = await cursors(page);
      expect(all.filter(({ kind }) => kind === 'control').length).toBeGreaterThan(2);
      expectOurs(all);
      const { background, status } = await page.evaluate(async () => {
        const { cursor } = getComputedStyle(document.body);
        const url = /url\("?([^")]+)/.exec(cursor)?.[1];
        return { background: cursor, status: url === undefined ? 0 : (await fetch(url)).status };
      });
      expect(nameOf(background)).toBe('arrow');
      // Really there, under any base path.
      expect(status).toBe(200);
    });
  }

  test('says what each control of the harbor does', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no mouse');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./?run=kubectl%20describe%20pod%20asktrace');
    await viewUp(page, /^describe pod\/asktrace$/);
    const shown = new Map((await cursors(page)).map(({ says, cursor }) => [says, cursor]));
    expect(Object.fromEntries(shown)).toMatchObject({
      'Plain view': 'hook',
      Resume: 'chart',
      Contact: 'bottle',
      'sohan-cluster': 'astern',
      Hide: 'shut',
      'Step inside': 'doors',
      'delete pod': 'storm',
      'scale to 3': 'steam',
      Demo: 'away',
      'Show terminal': 'open',
      Explore: 'ahead',
      'Hide buttons': 'shut',
    });
    await explore(page);
    const sections = new Map((await cursors(page)).map(({ says, cursor }) => [says, cursor]));
    expect(Object.fromEntries(sections)).toMatchObject({ Explore: 'astern', Projects: 'hook' });
    const command = page.getByRole('combobox', { name: 'Command' });
    expect(nameOf(await command.evaluate((el) => getComputedStyle(el).cursor))).toBe('text');
    await page.getByRole('button', { name: 'Show terminal' }).click();
    const hide = page.getByRole('button', { name: 'Hide terminal' });
    expect(nameOf(await hide.evaluate((el) => getComputedStyle(el).cursor))).toBe('shut');
    // While a pod fails, `Next` has that pod in its place (#361).
    await expect(await chip(page, 'Step inside a pod')).toHaveAttribute('data-cursor', 'doors');
    await command.fill('kubectl chaos start');
    await command.press('Enter');
    await expect(await chip(page, 'Self-heal')).toBeVisible();
    const acts = new Map((await cursors(page)).map(({ says, cursor }) => [says, cursor]));
    expect(Object.fromEntries(acts)).toMatchObject({
      'Look at the broken pod': 'hook',
      'Break something': 'storm',
      'Self-heal': 'ring',
    });
  });

  test('says what each control of the plain view does', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no mouse');
    await page.goto('./plain/');
    const shown = new Map((await cursors(page)).map(({ says, cursor }) => [says, cursor]));
    expect(shown.get('Resume (PDF)')).toBe('chart');
    // A label and a heading have the same words.
    for (const [name, cursor] of [
      ['Email', 'bottle'],
      ['Experience', 'hook'],
    ] as const) {
      const link = page.getByRole('link', { name, exact: true });
      expect(nameOf(await link.evaluate((el) => getComputedStyle(el).cursor))).toBe(cursor);
    }
    expect(shown.get('LinkedIn (opens in a new tab)') ?? shown.get('LinkedIn')).toBe('away');
    expect(shown.get('Send message')).toBe('bottle');
    const more = page.locator('summary').first();
    const cursor = () => more.evaluate((el) => getComputedStyle(el).cursor);
    expect(nameOf(await cursor())).toBe('open');
    await more.click();
    expect(nameOf(await cursor())).toBe('shut');
  });

  test('fits the contact form in the details, and waits with an hourglass', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no mouse');
    const { promise: held, resolve: answer } = Promise.withResolvers<undefined>();
    await page.route('https://api.web3forms.com/submit', async (route) => {
      await held;
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' });
    });
    await page.goto('./');
    await expectHydrated(page);
    await page.getByRole('banner').getByRole('link', { name: 'Contact' }).click();
    const form = page.getByRole('form', { name: 'Contact manifest' });
    await expect(form).toBeVisible();
    expectOurs(await cursors(page));
    const cursorOf = async (name: string) =>
      nameOf(await form.getByRole('button', { name }).evaluate((el) => getComputedStyle(el).cursor));
    expect(await cursorOf('kubectl apply')).toBe('bottle');
    await form.getByLabel('name:').fill('Ada Lovelace');
    await form.getByLabel('email:').fill('ada@example.com');
    await form.getByLabel('message:').fill('Hello there, I would like to chat about a role.');
    // With the keyboard, as in contact-manifest.spec.ts: a click would scroll to it behind the pager.
    await form.getByRole('button', { name: 'kubectl apply' }).press('Enter');
    await expect(form.getByRole('button', { name: 'Applying...' })).toBeVisible();
    expect(await cursorOf('Applying...')).toBe('glass');
    answer(undefined);
    await expect(form.getByRole('button', { name: 'kubectl apply' })).toBeVisible();
    expect(await cursorOf('kubectl apply')).toBe('bottle');
  });

  test('shows the hourglass while a message is on its way', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no mouse');
    const { promise: held, resolve: answer } = Promise.withResolvers<undefined>();
    await page.route('https://api.web3forms.com/submit', async (route) => {
      await held;
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' });
    });
    await page.goto('./plain/#contact');
    const form = page.getByRole('form', { name: 'Contact form' });
    await form.getByLabel('Name').fill('Ada Lovelace');
    await form.getByLabel('Email').fill('ada@example.com');
    await form.getByLabel('Message').fill('Hello there, I would like to chat about a role.');
    const button = form.getByRole('button');
    const cursor = async () => nameOf(await button.evaluate((el) => getComputedStyle(el).cursor));
    await button.click();
    await expect(button).toHaveText('Sending...');
    expect(await cursor()).toBe('glass');
    answer(undefined);
    await expect(button).toHaveText('Send message');
    expect(await cursor()).toBe('bottle');
  });

  test('keeps the normal ones for whoever asks for more contrast', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no mouse');
    await page.emulateMedia({ contrast: 'more' });
    await page.goto('./plain/');
    const all = await cursors(page);
    expect(all.every(({ cursor }) => isNormal(cursor))).toBe(true);
    expect(all.find(({ says }) => says === 'Send message')?.cursor).toBe('browser pointer');
  });

  test('loads none where there is no mouse', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a mouse');
    const asked: string[] = [];
    page.on('request', (request) => {
      if (/\/(arrow|hook|text|away|bottle|chart)\.[^/]*\.svg/.test(request.url())) asked.push(request.url());
    });
    await page.goto('./plain/');
    await page.waitForLoadState('networkidle');
    expect(asked).toEqual([]);
  });
});
