import {
  chip,
  expectHydrated,
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  finishLoading,
  MIN_TARGET,
} from '../support/checks';
import { expect, test } from '../support/fixtures';
import { drawnUntil, FRAMED, landed } from '../support/scene';

import type { Page, Request } from '@playwright/test';

/**
 * The arrival (SPEC §9, #312): a first visit starts inside a container while the page loads. A test about the time in
 * there keeps the 3D chunk waiting (`holdScene`), so nothing has to race the doors. Tests elsewhere wait for the end
 * (`landed`) or run with reduced motion, which has no arrival.
 */
const SCENE_CHUNK = /\/Scene3D\.[^/]*\.js$/;
const LANDMARKS_CHUNK = /\/landmarks\.[^/]*\.js$/;
const FLIGHT_CHUNK = /\/flight\.[^/]*\.js$/;
const DATA = '**/cluster.*.json';
const DESK = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

const html = (page: Page) => page.locator('html');
const box = (page: Page) => page.locator('[data-cell]');
const events = (page: Page) => page.getByRole('log', { name: 'Events for pod/visitor' });
const skip = (page: Page) => page.getByRole('button', { name: 'Skip', exact: true });
/** `Plain view`, `Resume`, and `Contact`, on their plate. */
const plate = (page: Page) => page.locator('[data-scene-header] nav[aria-label="Site"] > ul');
const map = (page: Page) => page.locator('[data-cluster-map]:visible');
const ready = (page: Page) =>
  expect(page.getByRole('region', { name: 'Cluster map' })).toHaveAttribute('data-scene3d', 'ready', {
    timeout: 15_000,
  });
/** The terminal's own lines, folded or not. */
const terminal = (page: Page) => page.locator('[role="log"][aria-label="Terminal output"]');
const closing = (page: Page) =>
  terminal(page).getByText('Try Explore below, or double-click a pod to step inside it', { exact: true });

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
  // On a narrow phone the message wraps, but never the event's name.
  const name = row.locator('span').nth(1);
  const lines = await name.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
  });
  expect(lines).toBe(1);
}

/** The header's buttons are there, all three. */
async function expectPlate(page: Page) {
  for (const name of ['Plain view', 'Resume', 'Contact']) {
    await expect(plate(page).getByRole('link', { name })).toBeVisible();
  }
}

/** The same place, within a pixel or a unit: rounded numbers would differ where one is at a half. */
function expectSame(at: number[], other: number[]) {
  expect(at.length).toBeGreaterThan(0);
  expect(Math.max(...at.map((n, i) => Math.abs(n - (other[i] ?? Infinity))))).toBeLessThan(1);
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

/**
 * As `finishLoading`, for a page whose 3D chunk is held, which that would wait for too. The page has to have read its
 * data: with the response only finished, CI's WebKit still reported it cut off, as a page error (#340).
 */
async function dataRead(page: Page): Promise<() => Promise<void>> {
  const under = new Set<Request>();
  page.on('request', (request) => {
    if (/\/cluster\.[^/]*\.json$/.test(request.url())) under.add(request);
  });
  page.on('requestfinished', (request) => under.delete(request));
  page.on('requestfailed', (request) => under.delete(request));
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const response = await real(...args);
      if (response.url.includes('/cluster.'))
        void response
          .clone()
          .text()
          .then(() => Object.assign(window, { dataRead: true }));
      return response;
    };
  });
  return async () => {
    await expect.poll(() => page.evaluate(() => 'dataRead' in window)).toBe(true);
    await expect.poll(() => under.size).toBe(0);
  };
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
    await expect(page.getByRole('banner').getByRole('link', { name: 'Contact', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show terminal', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause motion' })).toBeVisible();
    await expect(page.locator('[data-dock]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.__scene3d?.gliding?.())).toBe(false);
    const pod = await page.evaluate(() => window.__scene3d?.screen?.('pod:aws-iaas'));
    if (!pod) throw new Error('aws-iaas is not in the scene');
    await page.mouse.click(pod.x, pod.y);
    await expect.poll(() => page.evaluate(() => window.__scene3d?.state?.().selected)).toBe('pod:aws-iaas');
  });

  for (const viewport of [DESK, PHONE]) {
    test(`opens the doors on a harbor that is whole, at ${String(viewport.width)} (#388)`, async ({
      page,
    }) => {
      await needsWebgl(page);
      await page.addInitScript(() => {
        // A busy runner takes over the second that the doors wait at most.
        const real = window.setTimeout.bind(window);
        window.setTimeout = ((run: () => void, ms?: number) =>
          real(run, ms === 1000 ? 60_000 : ms)) as typeof window.setTimeout;
        new MutationObserver(() => {
          if (document.documentElement.dataset.arrival !== 'opening' || 'whole' in window) return;
          const scene = window.__scene3d;
          // None of them says so before all of it shows.
          const whole = [scene?.bay?.() !== undefined, scene?.landmarks?.(), scene?.booth?.() !== undefined];
          Object.assign(window, { whole });
        }).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-arrival'] });
      });
      await visit(page, { viewport });
      await landed(page);
      expect(await page.evaluate(() => (window as Window & { whole?: unknown }).whole)).toEqual([
        true,
        true,
        true,
      ]);
    });
  }

  test('opens the doors anyway when a part of the harbor is late, which comes in then (#388)', async ({
    page,
  }) => {
    await needsWebgl(page);
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(LANDMARKS_CHUNK, async (route) => {
      await released;
      await route.continue().catch(() => undefined);
    });
    await visit(page);
    await landed(page);
    await expect(closing(page)).toBeAttached();
    expect(await page.evaluate(() => window.__scene3d?.landmarks?.())).toBe(false);
    release();
    await expect
      .poll(() => page.evaluate(() => window.__scene3d?.landmarks?.()), { timeout: 30_000 })
      .toBe(true);
  });

  for (const viewport of [DESK, PHONE]) {
    test(`ends on the view a repeat visit gets, at ${String(viewport.width)}`, async ({ page }) => {
      await needsWebgl(page);
      const view = () =>
        page.evaluate(() => {
          const spot = window.__scene3d?.screen?.('node:kubernetes');
          const lamp = window.__scene3d?.screen?.('component:kube-apiserver');
          return [spot?.x, spot?.y, lamp?.x, lamp?.y].map((at) => at ?? -1);
        });
      await visit(page, { viewport });
      await ready(page);
      await landed(page);
      const flown = await view();
      await finishLoading(page);
      await page.reload();
      await ready(page);
      expectSame(await view(), flown);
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
    const read = await dataRead(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./');
    await expect(html(page)).toHaveAttribute('data-arrival', 'loading');
    await read();
    await page.reload();
    await expect(html(page)).not.toHaveAttribute('data-arrival');
    await expect(box(page)).toBeHidden();
  });

  test('ends at once when motion is turned off on the way', async ({ page }) => {
    await needsWebgl(page);
    await holdScene(page);
    await visit(page);
    await expect(events(page)).toContainText('Pulling');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // The 3D code still hasn't come: nothing waits for it.
    await expect(html(page)).not.toHaveAttribute('data-arrival');
    await expect(box(page)).toBeHidden();
  });

  test('Skip never waits for the flight, only for the harbor', async ({ page }) => {
    await needsWebgl(page);
    await page.route(FLIGHT_CHUNK, () => undefined);
    await visit(page);
    await expect(events(page)).toContainText('Pulled', { timeout: 15_000 });
    await skip(page).click();
    await ready(page);
  });

  /** Runs `act` in the page a few frames into the flight: it can be over before a slow runner's next look. */
  const midFlight = (page: Page, act: 'esc' | 'certs' | 'inside') =>
    page.addInitScript((what) => {
      const phase = () => document.documentElement.getAttribute('data-arrival') ?? 'over';
      const seen = { before: '', after: '', nearest: Infinity };
      Object.assign(window, { seen });
      const go = () => {
        seen.before = phase();
        const chips = document.querySelector('[data-dock]') ?? document;
        const chip = (name: string) =>
          [...chips.querySelectorAll<HTMLElement>('a, button')].find((el) => el.textContent.trim() === name);
        if (what === 'esc')
          document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        else chip(what === 'certs' ? 'Certifications' : 'Step inside a pod')?.click();
        // How near the camera came before the room took it.
        const watch = () => {
          const scene = window.__scene3d;
          if (scene?.room?.() !== undefined) return;
          // Mid-flight it's near the ship, which says nothing.
          if (phase() === 'over')
            seen.nearest = Math.min(seen.nearest, scene?.camera?.().distance ?? Infinity);
          requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
        seen.after = phase();
      };
      const observer = new MutationObserver(() => {
        if (document.documentElement.dataset.arrival !== 'opening') return;
        observer.disconnect();
        const from = performance.now();
        const wait = () => {
          // Past the doors, on the way over the bow.
          if (performance.now() - from > 1200) go();
          else requestAnimationFrame(wait);
        };
        requestAnimationFrame(wait);
      });
      observer.observe(document, { attributes: true, subtree: true, attributeFilter: ['data-arrival'] });
    }, act);
  const seenIn = (page: Page) =>
    page.evaluate(
      () => (window as Window & { seen?: { before: string; after: string; nearest: number } }).seen,
    );

  test('Esc in the middle of the flight lands at once', async ({ page }) => {
    await needsWebgl(page);
    await midFlight(page, 'esc');
    await visit(page);
    await expect.poll(async () => (await seenIn(page))?.before, { timeout: 20_000 }).toBe('opening');
    expect((await seenIn(page))?.after).toBe('over');
    await expect(closing(page)).toBeAttached();
    await expect(map(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Pause motion' })).toBeVisible();
  });

  test('a button tapped on a phone mid-flight shows what it shows from home', async ({ page }) => {
    await needsWebgl(page);
    await midFlight(page, 'certs');
    const view = async () => {
      await expect.poll(() => page.evaluate(() => window.__scene3d?.state?.().selected)).toMatch(/^cert/);
      await drawnUntil(page, 'coming to rest', { ms: 10_000, frames: 150 });
      const at = await page.evaluate(() => window.__scene3d?.camera?.().position);
      return at ?? [];
    };
    await visit(page, { viewport: PHONE });
    await expect.poll(async () => (await seenIn(page))?.before, { timeout: 20_000 }).toBe('opening');
    await landed(page);
    const flown = await view();
    await finishLoading(page);
    await page.goto('./');
    await ready(page);
    await (await chip(page, 'Certifications')).press('Enter');
    expectSame(await view(), flown);
  });

  test('Step inside mid-flight glides to the pod first', async ({ page }) => {
    await needsWebgl(page);
    await midFlight(page, 'inside');
    await visit(page, { viewport: PHONE });
    await expect.poll(async () => (await seenIn(page))?.before, { timeout: 20_000 }).toBe('opening');
    await landed(page);
    await expect.poll(() => page.evaluate(() => window.__scene3d?.room?.()), FRAMED).toBeDefined();
    // From home, over 100 away on a phone, in close to the pod.
    expect((await seenIn(page))?.nearest).toBeLessThan(40);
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
    test(`shows my name, the events, and Skip, without the header's buttons, at ${size}`, async ({
      page,
    }) => {
      await needsWebgl(page);
      await holdScene(page);
      await visit(page, { viewport });
      await expect(events(page)).toContainText('Pulling image "harbor"');
      await expect(box(page)).toBeVisible();
      await expect(map(page)).toHaveCount(0);
      // The whole plate waits for the harbor, not only its links: an empty one looks broken (#359).
      await expect(plate(page)).toHaveCount(1);
      await expect(plate(page)).toBeHidden();
      for (const control of [page.getByRole('heading', { level: 1 }), skip(page)]) {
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

  test('never breaks the name of an event on a narrow phone', async ({ page }) => {
    // The first event stays: it has the longest name and a message that wraps.
    await page.route(/\.js$/, () => new Promise<void>(() => undefined));
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./', { waitUntil: 'commit' });
    await expect(events(page).getByRole('listitem')).toContainText('Scheduled');
    await expectClearOfSkip(page);
  });

  for (const viewport of [{ width: 320, height: 568 }, PHONE, { width: 812, height: 375 }, DESK]) {
    test(`stands still while the rest of the page comes in, at ${String(viewport.width)}`, async ({
      page,
    }) => {
      // The browser may paint before the command buttons under the harbor have arrived.
      await needsWebgl(page);
      await holdScene(page);
      await visit(page, { viewport });
      const place = () => events(page).evaluate((el) => el.getBoundingClientRect().bottom);
      const dock = page.locator('[data-dock]');
      const whole = await place();
      await dock.evaluate((el) => {
        el.toggleAttribute('hidden', true);
      });
      await expect(dock).toBeHidden();
      expect(Math.abs((await place()) - whole)).toBeLessThan(1);
    });
  }

  test('Skip and Esc work before any island has run', async ({ page }) => {
    const never = () => new Promise<void>(() => undefined);
    await page.route(/\.js$/, never);
    await page.setViewportSize(DESK);
    await page.goto('./', { waitUntil: 'commit' });
    await expect(html(page)).toHaveAttribute('data-locks', '1');
    await expect(plate(page)).toBeHidden();
    await skip(page).click();
    await expect(html(page)).not.toHaveAttribute('data-arrival');
    await expectPlate(page);
    await page.evaluate(() => {
      sessionStorage.clear();
    });
    await page.goto('./', { waitUntil: 'commit' });
    await expect(html(page)).toHaveAttribute('data-locks', '1');
    await page.keyboard.press('Escape');
    await expect(html(page)).not.toHaveAttribute('data-arrival');
  });

  // WebKit paints nothing and runs no frames until a page has enough text or has loaded, unless the page says what to
  // wait for (BaseLayout's `rel="expect"`, #418). The whole HTML at once brings that up in 1 of 6 loads or more, not 1 of 200,
  // but only if nothing asks for the layout first: so no locators before the frames.
  test('the page is drawn before any script has come, every time', async ({ page }) => {
    await page.route(/\.js$/, () => new Promise<void>(() => undefined));
    await page.route(
      ({ pathname }) => pathname === '/',
      async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: await response.text() });
      },
    );
    await page.setViewportSize(DESK);
    for (let load = 1; load <= 12; load++) {
      await page.goto('./', { waitUntil: 'commit' });
      await page.waitForFunction(() => document.readyState !== 'loading', undefined, { polling: 50 });
      const drawn = await page.evaluate(
        () =>
          new Promise<boolean>((resolve) => {
            requestAnimationFrame(() => {
              resolve(true);
            });
            setTimeout(resolve, 3000, false);
          }),
      );
      expect(drawn, `load ${String(load)} got a frame within 3 s`).toBe(true);
      await page.evaluate(() => {
        sessionStorage.clear();
      });
    }
  });

  test('Skip brings the header buttons, and Plain view leaves for the plain view', async ({ page }) => {
    await needsWebgl(page);
    await holdScene(page);
    const read = await dataRead(page);
    await visit(page);
    await read();
    await expect(plate(page)).toBeHidden();
    await skip(page).click();
    await expectPlate(page);
    await plate(page).getByRole('link', { name: 'Plain view' }).press('Enter');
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
    await expectPlate(page);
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
