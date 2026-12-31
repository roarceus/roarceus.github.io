import { chip, expectHydrated, finishLoading, unfold } from '../support/checks';
import { expect, test } from '../support/fixtures';
import { landed, LOAD_MS, steadyTime } from '../support/scene';

import type { Locator, Page } from '@playwright/test';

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
    // By keyboard, as `leave` below explains: a click waits for frames that software WebGL can hold up.
    await plainView(page).press('Enter');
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
    // On the blank page: a visit may leave by itself.
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
  });

  /** The plain view works, has nothing left of the scene, and came with its transition. */
  async function expectLeft(page: Page) {
    await expectWorkingPlainView(page);
    const left = await page.evaluate(() => ({
      canvases: document.querySelectorAll('canvas').length,
      hook: window.__scene3d?.moving === undefined && window.__scene3d?.gliding === undefined,
    }));
    expect(left).toEqual({ canvases: 0, hook: true });
    const transition = await revealed(page);
    if (transition !== null) expect(transition).toBe(true);
  }

  test('mid-arrival', async ({ page }) => {
    // The page leaves by itself as the doors open: the flight can be over before a slow runner's next look.
    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (document.documentElement.dataset.arrival !== 'opening') return;
        document.querySelector<HTMLElement>('[data-scene-header] a[href$="plain/"]')?.click();
      }).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-arrival'] });
    });
    const left = page.waitForURL(/\/plain\/$/, { timeout: 20_000 });
    await page.goto('./', { waitUntil: 'commit' });
    await left;
    await expectLeft(page);
  });

  test('mid-glide', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('region', { name: 'Cluster map' })).toHaveAttribute('data-scene3d', 'ready', {
      timeout: LOAD_MS,
    });
    await landed(page);
    // WebKit reports the terminal's data file, cut off mid-load, as a page error (checks.ts).
    await finishLoading(page);
    // The page picks the pod, which glides the camera to it (a node keeps the camera where it is), and leaves by itself
    // the moment the camera is on its way. Checks from here could miss that between two of them (#322). They would also
    // each wait for the frames in front of them: typing the command and three more questions took 20 s of the test's 30
    // on a slow runner at 1920 (#411). So both of these go at once.
    const left = page.waitForURL(/\/plain\/$/);
    await Promise.all([
      // Its frame can take longer than the whole 900 ms glide, which then has no middle to leave in (#339).
      steadyTime(page),
      page.evaluate(() => {
        const link = document.querySelector<HTMLElement>('[data-scene-header] a[href$="plain/"]');
        const pod = document.querySelector<HTMLElement>('[role="toolbar"] [data-object="pod:asktrace"]');
        if (!link || !pod) throw new Error('no link or no pod');
        const start = window.__scene3d?.camera?.().distance;
        const timer = setInterval(() => {
          if (!window.__scene3d?.gliding?.() || window.__scene3d.camera?.().distance === start) return;
          clearInterval(timer);
          link.click();
        }, 10);
        pod.click();
      }),
    ]);
    await left;
    await expectLeft(page);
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
  const input = page.getByRole('combobox', { name: 'Command' });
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

// Stage 5 Task 8 (#208): the panel's view, the phone's details window, and a new terminal result fade in
// (CSS `@starting-style`). Reduced motion lands each at once: the global reduced-motion rule sets every
// transition to 0s.
test.describe('in-page transitions', () => {
  test.use({ webgl: false });

  const details = (page: Page) => page.getByRole('region', { name: 'Details' });
  /** The longest transition duration on an element, in ms, and its opacity. */
  const motionOf = (locator: Locator) =>
    locator.evaluate((element) => {
      const style = getComputedStyle(element);
      const longest = Math.max(
        ...style.transitionDuration.split(',').map((value) => parseFloat(value) * 1000),
      );
      return { longest, opacity: style.opacity };
    });

  async function open(page: Page, reducedMotion: 'no-preference' | 'reduce') {
    await page.emulateMedia({ reducedMotion });
    await page.goto('./');
    await expectHydrated(page);
  }

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`opens the phone's details window (motion: ${reducedMotion})`, async ({ page, isMobile }) => {
      test.skip(!isMobile, 'the details window is the phone layout');
      await open(page, reducedMotion);
      await (await chip(page, 'Experience')).press('Enter');
      // Focus moves in as it opens, before the slide ends.
      await expect(details(page)).toBeFocused({ timeout: 100 });
      const motion = await motionOf(details(page));
      if (reducedMotion === 'reduce') {
        expect(motion.longest).toBe(0);
        expect(motion.opacity).toBe('1');
      } else expect(motion.longest).toBe(200);
      await expect.poll(async () => (await motionOf(details(page))).opacity).toBe('1');

      // Closing is instant, so focus is back on the button at once.
      await details(page).getByRole('button', { name: 'Close' }).press('Enter');
      // Hidden, it leaves the accessibility tree, so read it by its attribute.
      const display = await page
        .locator('[data-details]')
        .evaluate((element) => getComputedStyle(element).display);
      expect(display).toBe('none');
      await expect(await chip(page, 'Experience')).toBeFocused({ timeout: 100 });
    });

    test(`fades in the panel view and the terminal result (motion: ${reducedMotion})`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, 'phones show results in the details window');
      await open(page, reducedMotion);
      await (await chip(page, 'Experience')).click();
      await expect(details(page).getByRole('heading', { name: 'Experience and education' })).toBeVisible();
      // A chip opens only the details: open the terminal to see its result too.
      await unfold(page, 'terminal');
      const view = page.getByTestId('panel-pages').locator(':scope > div');
      const result = page.getByRole('log', { name: 'Terminal output' }).locator(':scope > div > div').last();
      for (const element of [view, result]) {
        const motion = await motionOf(element);
        if (reducedMotion === 'reduce') expect(motion.longest).toBe(0);
        else expect(motion.longest).toBe(150);
        await expect.poll(async () => (await motionOf(element)).opacity).toBe('1');
      }
    });
  }

  // #292: a transition of any length, on every element, made an inherited change reach a link one frame per
  // level late. Until then the link counted as hidden, so it took no focus and the Enter after it was lost.
  test('shows the map and its links at once when the 3D hold ends (motion: reduce)', async ({ page }) => {
    await open(page, 'reduce');
    const link = page.locator('[data-object="node:mastercontrol"]:visible');
    // Found while it shows: the locator can't find it once it's hidden.
    const handle = await link.elementHandle();
    const visibility = () => handle.evaluate((element) => getComputedStyle(element).visibility);
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-hold3d', '');
    });
    await expect.poll(visibility).toBe('hidden');
    const shown = await handle.evaluate((element) => {
      document.documentElement.removeAttribute('data-hold3d');
      const { visibility: now } = getComputedStyle(element);
      (element as SVGAElement).focus();
      return { visibility: now, focused: document.activeElement === element };
    });
    expect(shown).toEqual({ visibility: 'visible', focused: true });
  });
});

// #208 flake: on CI's WebKit, a fade running on `/` while a page transition captured it stalled the
// page, and here it ran WebKit out of GPU memory. The fades are for what changes after load, so the
// server-rendered result and view never animate: their selectors need the islands' hydrated mark.
test.describe('the first paint of /', () => {
  test.use({ javaScriptEnabled: false, webgl: false });

  test('has no fade on the server-rendered result and view', async ({ page, isMobile }) => {
    test.skip(isMobile, 'phones hide the terminal and the panel until a command runs');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./');
    const durations = await page.evaluate(() =>
      ["[role='log'] > div > div", "[data-testid='panel-pages'] > div"].map((selector) => {
        const element = document.querySelector(selector);
        return element && getComputedStyle(element).transitionDuration;
      }),
    );
    expect(durations).toEqual(['0s', '0s']);
  });
});
