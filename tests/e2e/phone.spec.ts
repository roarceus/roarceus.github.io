import {
  chip,
  expectHydrated,
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  explore,
  MIN_TARGET,
} from '../support/checks';
import { expect, test } from '../support/fixtures';

import type { Locator, Page } from '@playwright/test';

// The phone page (ADR 0008): the map full screen with a row of buttons, and details in a window. Runs on
// the fixtures build (`@dashboard`, CI's dashboard job).
test.use({ webgl: false });

const stage = (page: Page) => page.getByRole('region', { name: 'Cluster map' });
const details = (page: Page) => page.getByRole('region', { name: 'Details' });
const buttons = (page: Page) => page.getByRole('navigation', { name: 'Commands' });
const object = (page: Page, key: string) => stage(page).locator(`[data-object="${key}"]:visible`);
const run = (page: Page) => new URL(page.url()).searchParams.get('run');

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
      await expect(page.getByRole('combobox')).toHaveCount(0);
      await expectOneScreen(page);
      await expectNoSeriousA11yViolations(page);
      await explore(page);
      for (const link of await buttons(page).getByRole('link').all()) {
        const box = await boxOf(link);
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(MIN_TARGET);
      }
      await expectOneScreen(page);
      await expectNoSeriousA11yViolations(page);

      await (await chip(page, 'Experience')).press('Enter');
      await expect(details(page).getByRole('heading', { name: 'Experience and education' })).toBeVisible();
      const map = await boxOf(stage(page));
      const panel = await boxOf(details(page));
      const row = await boxOf(buttons(page));
      expect(panel.y + panel.height, 'the buttons stay clear').toBeLessThanOrEqual(row.y);
      // Over the lower half, or the right half on a phone on its side.
      if (width > height) expect(panel.x).toBeGreaterThanOrEqual(width / 2 - 16);
      else expect(panel.y).toBeGreaterThan(map.y + (row.y - map.y) * 0.25);
      await expectOneScreen(page);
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
      await expect(page.getByRole('combobox', { name: 'Command' })).toHaveCount(prompts);
      await context.close();
    }
  });
});

test.describe('phone details window @dashboard', () => {
  test.beforeEach(({ page }) => {
    test.skip((page.viewportSize()?.width ?? 1280) >= 900, 'phone page only');
  });

  test('opens on a tap on the map and closes with its button', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    await object(page, 'pod:asktrace').click();
    await expect(details(page).getByText('describe pod/asktrace')).toBeVisible();
    await expect(details(page)).toBeFocused();
    expect(run(page)).toBe('kubectl describe pod asktrace');
    await expectOneScreen(page);

    await details(page).getByRole('button', { name: 'Close' }).click();
    await expect(details(page)).toBeHidden();
    // It's still selected, so its link stays, and another tap opens it again.
    expect(run(page)).toBe('kubectl describe pod asktrace');
    await expect(object(page, 'pod:asktrace')).toHaveAttribute('data-selected', '');
    // By its tap area: WebKit counts the highlight in a selected pod's box, whose middle is then beside the pod.
    await object(page, 'pod:asktrace').locator('.hit').first().click();
    await expect(details(page).getByText('describe pod/asktrace')).toBeVisible();
  });

  test('closes with Esc, and focus goes back to the button that opened it', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    const about = await chip(page, 'About');
    await about.press('Enter');
    await expect(details(page)).toBeFocused();
    await expect(details(page).getByRole('heading', { name: 'Sohan Patil', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(details(page)).toBeHidden();
    await expect(about).toBeFocused();
  });

  // Tabbing back from the window reaches the map under it; Esc shows what has focus (WCAG 2.4.11, #264).
  test('closes with Esc from the map under it, and focus stays there', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    await (await chip(page, 'About')).press('Enter');
    await expect(details(page)).toBeFocused();
    const node = object(page, 'node:capgemini');
    await node.focus();
    await page.keyboard.press('Escape');
    await expect(details(page)).toBeHidden();
    await expect(node).toBeFocused();
  });

  test('opens from a ?run= link', async ({ page }) => {
    await page.goto('./?run=kubectl+get+nodes');
    await expect(details(page).getByRole('heading', { name: 'Experience and education' })).toBeVisible();
  });

  test('closes with the browser Back button', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    await object(page, 'node:mastercontrol').press('Enter');
    await expect(details(page).getByText('describe node/mastercontrol')).toBeVisible();
    await page.goBack();
    await expect(details(page)).toBeHidden();
  });

  test('goes back from a skill to the page of the list it was on (#380)', async ({ page }) => {
    await page.goto('./?run=kubectl+top+skills');
    const heading = (name: string) => details(page).getByRole('heading', { name, exact: true });
    const counter = details(page).getByText(/^\d+ \/ \d+$/);
    await expect(heading('Skills')).toBeVisible();
    await details(page).getByRole('button', { name: 'Next' }).click();
    await expect(counter).toHaveText(/^2 \//);
    // The first skill of this page: which one that is depends on the screen.
    const pages = await boxOf(details(page).getByTestId('panel-pages'));
    for (const link of await details(page).getByRole('link').all()) {
      if ((await boxOf(link)).y < pages.y) continue;
      await link.click();
      break;
    }
    await expect(heading('Skills')).toBeHidden();

    // Drawn 36px tall, but 44px to a finger: this is under the text.
    const back = details(page).getByRole('link', { name: 'Back to Skills' });
    await expectNoHorizontalOverflow(page);
    const box = await boxOf(back);
    await back.click({ position: { x: box.width / 2, y: MIN_TARGET - 1 }, force: true });
    await expect(heading('Skills')).toBeVisible();
    await expect(counter).toHaveText(/^2 \//);
  });

  test('keeps a skill lit after closing, with a button that clears it', async ({ page }) => {
    await page.goto('./?run=kubectl+get+pods+-l+skill%3Dkafka');
    await expect(details(page).getByText('get pods -l skill=kafka', { exact: true })).toBeVisible();
    await details(page).getByRole('button', { name: 'Close' }).click();
    const clear = stage(page).getByRole('button', { name: 'Clear skill=kafka' });
    await expect(object(page, 'pod:safehaven')).toHaveAttribute('data-dimmed', '');
    await clear.click();
    await expect(clear).toBeHidden();
    await expect(object(page, 'pod:safehaven')).not.toHaveAttribute('data-dimmed');
  });
});

test.describe('phone pod interior @dashboard', () => {
  test.beforeEach(({ page }) => {
    test.skip((page.viewportSize()?.width ?? 1280) >= 900, 'phone page only');
  });

  test('steps inside from the details, and leaves with the Leave button (#107)', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    await object(page, 'pod:asktrace').click();
    await expect(details(page).getByText('describe pod/asktrace', { exact: true })).toBeVisible();
    // By keyboard: the details page to a focused control, where clicks past page 1 are unreliable.
    await details(page).getByRole('link', { name: 'Step inside' }).press('Enter');
    await expect(details(page).getByText(/^describe pod\/asktrace\s+container main$/)).toBeVisible();
    await details(page).getByRole('link', { name: 'Events', exact: true }).press('Enter');
    await expect(details(page).getByRole('heading', { level: 2, name: 'Events' })).toBeVisible();
    await details(page).getByRole('button', { name: 'Close' }).click();
    // The map shows the pod's room (#190), whose tiles open the same views.
    const room = stage(page).getByRole('group', { name: 'Inside pod/asktrace' });
    const secret = room.getByRole('link', { name: 'Secret asktrace-story', exact: true });
    await expect(room).toBeVisible();
    await expect(object(page, 'pod:asktrace')).toHaveCount(0);
    for (const target of await room.locator('.hit').all()) {
      const tile = await boxOf(target);
      expect(Math.min(tile.width, tile.height)).toBeGreaterThanOrEqual(MIN_TARGET);
    }
    await secret.press('Enter');
    await expect(details(page).getByRole('heading', { level: 2, name: 'Secret: the story' })).toBeVisible();
    await details(page).getByRole('button', { name: 'Close' }).click();
    const leave = stage(page).getByRole('button', { name: 'Leave pod/asktrace' });
    await expect(leave).toBeVisible();
    expect((await boxOf(leave)).height).toBeGreaterThanOrEqual(MIN_TARGET);
    await expectOneScreen(page);
    await leave.click();
    await expect(leave).toBeHidden();
    await expect(room).toBeHidden();
    await expect(details(page).getByText('describe pod/asktrace', { exact: true })).toBeVisible();
  });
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
