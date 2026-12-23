import {
  expectHydrated,
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  finishLoading,
  MIN_TARGET,
} from '../support/checks';
import { expect, test } from '../support/fixtures';
import { landed } from '../support/scene';

import type { Page } from '@playwright/test';

/**
 * The arrival (SPEC §9, #312): a first visit starts inside a container while the page loads. A test about the time in
 * there keeps the 3D chunk waiting (`holdScene`), so nothing has to race the doors. Tests elsewhere wait for the end
 * (`landed`) or run with reduced motion, which has no arrival.
 */
const SCENE_CHUNK = /\/Scene3D\.[^/]*\.js$/;
const FLIGHT_CHUNK = /\/flight\.[^/]*\.js$/;
const DATA = '**/cluster.*.json';
const DESK = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

const html = (page: Page) => page.locator('html');
const box = (page: Page) => page.locator('[data-cell]');
const events = (page: Page) => page.getByRole('log', { name: 'Events for pod/visitor' });
const skip = (page: Page) => page.getByRole('button', { name: 'Skip', exact: true });
const map = (page: Page) => page.locator('[data-cluster-map]:visible');
const ready = (page: Page) =>
  expect(page.getByRole('region', { name: 'Cluster map' })).toHaveAttribute('data-scene3d', 'ready', {
    timeout: 15_000,
  });
/** The terminal's own lines, folded or not. */
const terminal = (page: Page) => page.locator('[role="log"][aria-label="Terminal output"]');
const closing = (page: Page) =>
  terminal(page).getByText('Try a chip below, or double-click a pod to step inside it', { exact: true });

/** The latest event is all there: beside Skip, never under it, and inside its card. */
async function expectClearOfSkip(page: Page) {
  const row = events(page).getByRole('listitem').last();
  const { right, top, bottom } = await row.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect();
  });
  const [card, button] = [await events(page).boundingBox(), await skip(page).boundingBox()];
  if (!card || !button) throw new Error('no overlay');
  expect(right).toBeLessThanOrEqual(button.x);
  expect(top).toBeGreaterThanOrEqual(card.y);
  expect(bottom).toBeLessThanOrEqual(card.y + card.height);
}

/** Keeps the 3D chunk from answering until the returned function lets it through. */
async function holdScene(page: Page): Promise<() => void> {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  await page.route(SCENE_CHUNK, async (route) => {
    await opened;
    // The page may be gone by then.
    await route.continue().catch(() => undefined);
  });
  return open;
}

async function visit(page: Page, { viewport = DESK, path = './' } = {}) {
  await page.setViewportSize(viewport);
  await page.goto(path);
}

test.beforeEach(async ({ page }) => {
  test.skip(
    !test.info().project.name.endsWith('-1280'),
    'sets its own viewports; runs in the 1280px project',
  );
  await page.addInitScript(() => {
    window.__software3d = true;
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
});

/** Skips a test that needs the scene, where there's no WebGL2 (CI's Firefox). Before the visit: nothing races it. */
async function needsWebgl(page: Page) {
  const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
  test.skip(!webgl2, 'this browser has no WebGL2 here');
}

test.describe('the arrival @dashboard', () => {
  test('opens a lock for each step that loads, then the doors, and lands on the harbor', async ({ page }) => {
    await needsWebgl(page);
    // Every change of the phase and the locks, from the first script on.
    await page.addInitScript(() => {
      const steps: string[] = [];
      Object.assign(window, { steps });
      const note = () => {
        const { arrival = 'over', locks = '0' } = document.documentElement.dataset;
        const step = arrival === 'loading' ? locks : arrival;
        if (steps.at(-1) !== step) steps.push(step);
      };
      new MutationObserver(note).observe(document, {
        attributes: true,
        subtree: true,
        attributeFilter: ['data-arrival', 'data-locks'],
      });
    });
    const open = await holdScene(page);
    await visit(page);
    await expect(box(page)).toBeVisible();
    await expect(events(page)).toContainText('Scheduled assigned to sohan-cluster');
    await expect(events(page)).toContainText('Pulling image "harbor"');
    await expect(events(page)).not.toContainText('Pulled');
    await expect(html(page)).toHaveAttribute('data-locks', '1');
    open();
    await landed(page);
    const steps = await page.evaluate(() => (window as Window & { steps?: string[] }).steps);
    expect(steps?.filter((step) => step !== '0')).toEqual(['1', '2', '3', '4', 'opening', 'over']);
    await expect(box(page)).toBeHidden();
    await expect(events(page)).toBeHidden();
    await expect(closing(page)).toBeAttached();
    // Everything is back, and the harbor takes a click.
    await expect(page.getByRole('button', { name: 'Show details', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show terminal', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause motion' })).toBeVisible();
    await expect(page.locator('[data-dock]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.__scene3d?.gliding?.())).toBe(false);
    const pod = await page.evaluate(() => window.__scene3d?.screen?.('pod:asktrace'));
    if (!pod) throw new Error('asktrace is not in the scene');
    await page.mouse.click(pod.x, pod.y);
    await expect.poll(() => page.evaluate(() => window.__scene3d?.state?.().selected)).toBe('pod:asktrace');
  });

  for (const viewport of [DESK, PHONE]) {
    test(`ends on the view a repeat visit gets, at ${String(viewport.width)}`, async ({ page }) => {
      await needsWebgl(page);
      const view = () =>
        page.evaluate(() => {
          const spot = window.__scene3d?.screen?.('node:kubernetes');
          const lamp = window.__scene3d?.screen?.('component:kube-apiserver');
          return [spot?.x, spot?.y, lamp?.x, lamp?.y].map((at) => Math.round(at ?? -1));
        });
      await visit(page, { viewport });
      await ready(page);
      await landed(page);
      const flown = await view();
      await finishLoading(page);
      await page.reload();
      await ready(page);
      expect(await view()).toEqual(flown);
    });
  }

  test('comes once a session, and never with ?run= or reduced motion', async ({ page }) => {
    await needsWebgl(page);
    await visit(page, { path: './?run=kubectl+get+pods' });
    await expect(html(page)).not.toHaveAttribute('data-arrival');
    await expect(terminal(page).getByText('$ kubectl get pods', { exact: true })).toBeAttached();
    await finishLoading(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    await expect(html(page)).not.toHaveAttribute('data-arrival');
    await finishLoading(page);
    // Neither used it up.
    await holdScene(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./');
    await expect(html(page)).toHaveAttribute('data-arrival', 'loading');
    await page.reload();
    await expect(html(page)).not.toHaveAttribute('data-arrival');
    await expect(box(page)).toBeHidden();
  });

  test('ends at once when motion is turned off on the way', async ({ page }) => {
    await needsWebgl(page);
    const open = await holdScene(page);
    await visit(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    open();
    await ready(page);
    await landed(page);
    await expect(box(page)).toBeHidden();
  });

  test('a command ends it, and its output shows instead of the closing lines', async ({ page }) => {
    await holdScene(page);
    await visit(page);
    // The prompt is out of sight, but anything that runs a command counts.
    await expectHydrated(page);
    await page.locator('[data-dock] a[href*="#experience"]').first().dispatchEvent('click');
    await landed(page);
    await expect(
      terminal(page)
        .getByText(/^\$ kubectl/)
        .last(),
    ).toBeAttached();
    await expect(closing(page)).toHaveCount(0);
  });
});

test.describe('in the container @dashboard', () => {
  for (const viewport of [
    { width: 320, height: 568 },
    PHONE,
    { width: 812, height: 375 },
    { width: 768, height: 1024 },
    { width: 1024, height: 700 },
    DESK,
    { width: 2560, height: 1440 },
  ]) {
    const size = `${String(viewport.width)}x${String(viewport.height)}`;
    test(`shows my name, Plain view, Resume, the events, and Skip at ${size}`, async ({ page }) => {
      await holdScene(page);
      await visit(page, { viewport });
      await expect(events(page)).toContainText('Pulling image "harbor"');
      await expect(box(page)).toBeVisible();
      await expect(map(page)).toHaveCount(0);
      const header = page.locator('[data-scene-header]');
      const controls = [
        page.getByRole('heading', { level: 1 }),
        header.getByRole('link', { name: 'Plain view' }),
        header.getByRole('link', { name: 'Resume' }),
        skip(page),
      ];
      for (const control of controls) {
        await expect(control).toBeVisible();
        // Nothing lies over it, and it's all in the window.
        const free = await control.evaluate((el) => {
          const { x, y, width, height, right, bottom } = el.getBoundingClientRect();
          const top = document.elementFromPoint(x + width / 2, y + height / 2);
          return x >= 0 && right <= innerWidth && bottom <= innerHeight && el.contains(top);
        });
        expect(free, String(control)).toBe(true);
      }
      const target = await skip(page).boundingBox();
      expect(target?.width).toBeGreaterThanOrEqual(MIN_TARGET);
      expect(target?.height).toBeGreaterThanOrEqual(MIN_TARGET);
      await expectClearOfSkip(page);
      // Each event is one line, unbroken; a phone shows the latest one only.
      const rows = events(page).getByRole('listitem').filter({ visible: true });
      await expect(rows).toHaveCount(viewport.width < 900 ? 1 : 2);
      for (const row of await rows.all()) expect((await row.boundingBox())?.height).toBeLessThan(24);
      // The picture covers the stage from edge to edge.
      await expectNoHorizontalOverflow(page);
      await expectNoSeriousA11yViolations(page, { targetSize: true });
    });
  }

  test('Skip from the keyboard shows the harbor, with focus on my name', async ({ page }) => {
    await needsWebgl(page);
    const open = await holdScene(page);
    await visit(page);
    await skip(page).press('Enter');
    await expect(html(page)).not.toHaveAttribute('data-arrival');
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    open();
    await ready(page);
    await expect(html(page)).not.toHaveAttribute('data-arrival');
  });

  test('Skip and Esc work before any island has run', async ({ page }) => {
    const never = () => new Promise<void>(() => undefined);
    await page.route(/\.js$/, never);
    await page.setViewportSize(DESK);
    await page.goto('./', { waitUntil: 'commit' });
    await expect(html(page)).toHaveAttribute('data-locks', '1');
    await skip(page).click();
    await expect(html(page)).not.toHaveAttribute('data-arrival');
    await page.evaluate(() => {
      sessionStorage.clear();
    });
    await page.goto('./', { waitUntil: 'commit' });
    await expect(html(page)).toHaveAttribute('data-locks', '1');
    await page.keyboard.press('Escape');
    await expect(html(page)).not.toHaveAttribute('data-arrival');
  });

  test('Esc in the middle of the flight lands at once', async ({ page }) => {
    await needsWebgl(page);
    // From inside the page: the flight can be over before a slow runner's next look.
    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (document.documentElement.dataset.arrival !== 'opening') return;
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        Object.assign(window, { cut: document.documentElement.getAttribute('data-arrival') ?? 'over' });
      }).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-arrival'] });
    });
    await visit(page);
    await expect.poll(() => page.evaluate(() => (window as Window & { cut?: string }).cut)).toBe('over');
    await expect(closing(page)).toBeAttached();
    await expect(map(page)).toHaveCount(0);
  });

  test('leaves for the plain view', async ({ page }) => {
    await holdScene(page);
    await visit(page);
    await page.locator('[data-scene-header]').getByRole('link', { name: 'Plain view' }).press('Enter');
    await expect(page).toHaveURL(/\/plain\/$/);
  });
});

test.describe('when the harbor fails to come @dashboard', () => {
  test.use({
    expectedConsoleError:
      /Failed to load resource|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|status of 500|preload/i,
  });

  /** The map, and nothing of the arrival or its closing lines. */
  async function expectMap(page: Page) {
    await expect(html(page)).not.toHaveAttribute('data-arrival', { timeout: 10_000 });
    await expect(map(page)).toHaveCount(1);
    await expect(box(page)).toBeHidden();
    await expect(skip(page)).toBeHidden();
    await expect(page.locator('[data-dock]')).toBeVisible();
    await expect(closing(page)).toHaveCount(0);
  }

  test('shows the map when the 3D chunk fails', async ({ page }) => {
    await needsWebgl(page);
    await page.route(SCENE_CHUNK, (route) => route.abort());
    await visit(page);
    await expectMap(page);
    await expect(page.locator('[data-scene-notice]')).toBeVisible();
  });

  test('shows the harbor without the flight when only the chunk of the flight fails', async ({ page }) => {
    await needsWebgl(page);
    await page.route(FLIGHT_CHUNK, (route) => route.abort());
    await visit(page);
    await ready(page);
    await landed(page);
    await expect(map(page)).toHaveCount(0);
  });

  test('shows the map when the data file fails', async ({ page }) => {
    await page.route(DATA, (route) => route.fulfill({ status: 500, body: '' }));
    await visit(page);
    await expectMap(page);
  });

  test('says after 6 seconds that it still loads, and shows the map after 15', async ({ page }) => {
    // Paused from the start, so only runFor moves time.
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
    await page.route(SCENE_CHUNK, () => undefined);
    await needsWebgl(page);
    // The narrowest phone, where that line is the longest one.
    await visit(page, { viewport: { width: 320, height: 568 } });
    await expect
      .poll(async () => {
        await page.clock.runFor(50);
        return events(page).innerText();
      })
      .toContain('Pulling');
    await page.clock.runFor(6000);
    await expect(events(page)).toContainText('still pulling image "harbor"');
    await expectClearOfSkip(page);
    await expect(map(page)).toHaveCount(0);
    await page.clock.runFor(9000);
    await expect(html(page)).not.toHaveAttribute('data-arrival');
    await expect(map(page)).toHaveCount(1);
  });

  test.describe('without a graphics context', () => {
    test.use({ webgl: false });

    test('shows the map', async ({ page }) => {
      await visit(page);
      await expectMap(page);
    });
  });

  test('never shows without JavaScript', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: DESK });
    const page = await context.newPage();
    await page.goto('./');
    await expect(map(page)).toHaveCount(1);
    await expect(box(page)).toBeHidden();
    await expect(skip(page)).toBeHidden();
    await context.close();
  });
});
