import { finishLoading } from '../support/checks';
import { expect, test } from '../support/fixtures';

import type { Page } from '@playwright/test';

// Stage 5 Task 7 (#207): page-to-page view transitions, CSS only, with motion on. Leaving `/` while it
// still moves must land on a working page, and same-document `?run=` history steps must never start
// a page transition. Firefox has no cross-document view transitions yet, so there it navigates
// normally and only the `pagereveal` check is skipped.

/**
 * Records, on every page, whether the browser revealed it with a view transition. Reading the event's
 * transition makes its promises observable, so their rejections (a skipped transition) are caught here.
 */
async function watchReveals(page: Page) {
  await page.addInitScript(() => {
    window.addEventListener('pagereveal', (event) => {
      const { viewTransition } = event as Event & { viewTransition: ViewTransition | null };
      Object.assign(window, { __revealedWithTransition: viewTransition != null });
      viewTransition?.ready.catch(() => undefined);
      viewTransition?.finished.catch(() => undefined);
    });
  });
}

/** Whether `/plain/` was revealed with a transition, or null where `pagereveal` doesn't exist. */
const revealed = (page: Page) =>
  page.evaluate(() =>
    'onpagereveal' in window
      ? Boolean((window as { __revealedWithTransition?: boolean }).__revealedWithTransition)
      : null,
  );

/** The plain view loaded, nothing holds focus, and the skip link is first and takes you to the content. */
async function expectWorkingPlainView(page: Page) {
  await expect(page).toHaveURL(/\/plain\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const state = await page.evaluate(() => ({
    active: document.activeElement?.tagName,
    first: document.querySelector('a[href], button, input, select, textarea, summary')?.textContent.trim(),
  }));
  expect(state).toEqual({ active: 'BODY', first: 'Skip to content' });
  // WebKit skips links on Tab by default (a Safari setting), so focus the link, then use the keyboard.
  await page.getByRole('link', { name: 'Skip to content' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
  await expect(page.locator('#main')).toBeInViewport();
}

const plainView = (page: Page) => page.getByRole('link', { name: /Plain( view)?/ });

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`leaves / for the plain view (motion: ${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await watchReveals(page);
    await page.goto('./');
    // WebKit reports the terminal's data file, cut off mid-load, as a page error (checks.ts).
    await finishLoading(page);
    await plainView(page).click();
    await expectWorkingPlainView(page);
    const transition = await revealed(page);
    if (transition !== null) expect(transition).toBe(reducedMotion === 'no-preference');
  });
}

test('comes back to / from the plain view with a transition', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await watchReveals(page);
  await page.goto('./plain/');
  await page.getByRole('link', { name: /Cluster( view)?/ }).click();
  await expect.poll(() => new URL(page.url()).pathname).not.toMatch(/\/plain\/$/);
  await expect(page.getByRole('region', { name: 'Cluster map' })).toBeVisible();
  const transition = await revealed(page);
  if (transition !== null) expect(transition).toBe(true);
  // WebKit reports the terminal's data file, cut off mid-load, as a page error (checks.ts).
  await finishLoading(page);
});

// The scene's test hook (`__scene3d`) exists only in the fixtures build.
test.describe('leaving / while the 3D scene moves @dashboard', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(Boolean(testInfo.project.use.isMobile), 'phones hide the prompt');
    // CI has no GPU.
    await page.addInitScript(() => {
      window.__software3d = true;
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await watchReveals(page);
    await page.goto('./');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    await expect(page.getByRole('region', { name: 'Cluster map' })).toHaveAttribute('data-scene3d', 'ready');
  });

  /** Leaves for the plain view, which works and has nothing left of the scene. */
  async function leave(page: Page) {
    await plainView(page).click();
    await expectWorkingPlainView(page);
    const left = await page.evaluate(() => ({
      canvases: document.querySelectorAll('canvas').length,
      hook: window.__scene3d?.boot === undefined && window.__scene3d?.gliding === undefined,
    }));
    expect(left).toEqual({ canvases: 0, hook: true });
    const transition = await revealed(page);
    if (transition !== null) expect(transition).toBe(true);
  }

  test('mid-boot', async ({ page }) => {
    // The boot takes 4 s of scene time from the first frame.
    await expect
      .poll(() => page.evaluate(() => window.__scene3d?.boot?.() ?? 0), { intervals: [16] })
      .toBeGreaterThan(0);
    const boot = await page.evaluate(() => window.__scene3d?.boot?.() ?? 4);
    test.skip(boot >= 4, 'the boot had finished before the check');
    await leave(page);
  });

  test('mid-glide', async ({ page }) => {
    // WebKit reports the terminal's data file, cut off mid-load, as a page error (checks.ts).
    await finishLoading(page);
    // Describing a pod glides the camera to it (a node keeps the camera where it is).
    const input = page.getByRole('textbox', { name: 'Command' });
    await input.fill('kubectl describe pod asktrace');
    await input.press('Enter');
    await expect
      .poll(() => page.evaluate(() => window.__scene3d?.gliding?.() ?? false), { intervals: [16] })
      .toBe(true);
    await leave(page);
  });
});

test('steps through ?run= history in place, never as a page load', async ({ page }, testInfo) => {
  test.skip(Boolean(testInfo.project.use.isMobile), 'phones hide the prompt');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // Counts document loads in this tab. Under our fixtures, navigation timing entries came back empty.
  await page.addInitScript(() => {
    sessionStorage.setItem('loads', String(Number(sessionStorage.getItem('loads') ?? 0) + 1));
  });
  await page.goto('./');
  await page.evaluate(() => Object.assign(window, { __samePage: true }));
  const details = page.getByRole('region', { name: 'Details' });
  const input = page.getByRole('textbox', { name: 'Command' });
  await input.fill('kubectl describe node mastercontrol');
  await input.press('Enter');
  await expect(details.getByText('describe node/mastercontrol')).toBeVisible();
  await input.fill('kubectl describe pod asktrace');
  await input.press('Enter');
  await expect(details.getByText('describe pod/asktrace')).toBeVisible();

  await page.goBack();
  await expect(details.getByText('describe node/mastercontrol')).toBeVisible();
  await page.goForward();
  await expect(details.getByText('describe pod/asktrace')).toBeVisible();

  const after = await page.evaluate(() => ({
    loads: Number(sessionStorage.getItem('loads')),
    samePage: (window as { __samePage?: boolean }).__samePage,
  }));
  expect(after).toEqual({ loads: 1, samePage: true });
});
