import { expectNoHorizontalOverflow, expectNoSeriousA11yViolations } from '../support/checks';
import { test } from '../support/fixtures';
import {
  arrivedBefore,
  FRAMED,
  inRoom,
  LOAD_MS,
  LONG_MS,
  patient as expect,
  spotOf,
  still,
} from '../support/scene';

import type { Page } from '@playwright/test';

// My booth on `personal` (#344): every way in and out, at the sizes that lay it out differently. It loads after the
// landmarks, and its cards with the first visit. Web3Forms is always mocked: tests never send real messages.
const ENDPOINT = 'https://api.web3forms.com/submit';
const COMMAND = 'kubectl describe svc sohan';
const DESK = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const sizes = [
  ['desk', DESK],
  ['phone', PHONE],
] as const;

const card = (page: Page, name = "Sohan's booth") => page.getByRole('region', { name, exact: true });
const cards = (page: Page) => page.locator('[data-booth]');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const plank = (page: Page, name: string) => cards(page).getByRole('button', { name, exact: true });
const row = (page: Page) =>
  page.locator('[role="toolbar"][aria-label="Scene objects"] [data-object="service:sohan"]');
const selected = (page: Page) => page.evaluate(() => window.__scene3d?.state?.().selected);
const camera = (page: Page) =>
  page.evaluate(() => {
    const view = window.__scene3d?.camera?.();
    if (!view) throw new Error('no camera');
    return view;
  });
/** With motion on, the bay, the landmarks, and the booth come one after another: over 20 frames until it's there. */
const booth = (page: Page, where: 'here' | 'there') =>
  expect.poll(() => page.evaluate(() => window.__scene3d?.booth?.()), { timeout: 60_000 }).toBe(where);

async function load(page: Page, viewport: { width: number; height: number }, path = './') {
  await page.addInitScript(() => {
    window.__software3d = true;
  });
  await arrivedBefore(page);
  await page.setViewportSize(viewport);
  await page.goto(path);
  const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
  test.skip(!webgl2, 'this browser has no WebGL2 here');
  const stage = page.getByRole('region', { name: 'Cluster map' });
  await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: LOAD_MS });
  return stage;
}

/** Runs the booth's row in the object list, which works at every size. */
const choose = (page: Page) =>
  row(page).evaluate((el: HTMLElement) => {
    el.focus();
    el.click();
  });

/** Selects an island from the object list, and waits until the camera and the ship are there. */
async function select(page: Page, island: string) {
  await page
    .locator(`[role="toolbar"][aria-label="Scene objects"] [data-object="node:${island}"]`)
    .evaluate((el: HTMLElement) => {
      el.focus();
      el.click();
    });
  await expect.poll(() => selected(page)).toBe(`node:${island}`);
  await still(page);
}

async function visit(page: Page, viewport: { width: number; height: number } = DESK) {
  const stage = await load(page, viewport);
  await booth(page, 'there');
  await choose(page);
  await expect(card(page)).toBeFocused();
  await booth(page, 'here');
  return stage;
}

const type = async (page: Page, command: string) => {
  const input = page.getByRole('combobox', { name: 'Command' });
  await input.fill(command);
  await input.press('Enter');
};

/** The visit is over, and nothing of it stays. */
async function gone(page: Page) {
  await expect(cards(page)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__scene3d?.booth?.()), FRAMED).not.toBe('here');
}

/** Two files can be called `booth`: the one that draws it has my bubble's words, and the page starts with the other. */
const draws = (code: string) => code.includes('Say hi!');

test.describe('my booth @dashboard', () => {
  // Room for that, and for a visit after it.
  test.describe.configure({ timeout: LONG_MS + 60_000 });
  // Where there's no WebGL a test skips itself while the page loads, with a file still on its way through a route.
  test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));
  test.beforeEach(() => {
    test.skip(
      !test.info().project.name.endsWith('-1280'),
      'sets its own viewports; runs in the 1280px project',
    );
  });

  test.describe('the ways in', () => {
    for (const [name, viewport] of sizes)
      test(`opens from the object list, with the ship at personal (${name})`, async ({ page }) => {
        await load(page, viewport);
        await booth(page, 'there');
        const berth = await page.evaluate(() => window.__scene3d?.ship?.());
        await page.keyboard.press('Tab');
        await row(page).focus();
        await page.keyboard.press('Enter');
        await expect(card(page)).toBeFocused();
        await expect(card(page)).toHaveCSS('outline-style', 'solid');
        await booth(page, 'here');
        expect(await selected(page)).toBe('node:personal');
        expect(await page.evaluate(() => window.__scene3d?.ship?.())).not.toEqual(berth);
        expect((await camera(page)).distance).toBeLessThan(16);
        await expect(page.getByRole('region', { name: 'Details' })).toBeHidden();
        await expectNoHorizontalOverflow(page);
      });

    test('shows where the focus is to the keyboard, and draws no box for the mouse', async ({ page }) => {
      const ring = () =>
        page.evaluate(() => {
          const at = document.activeElement;
          return at ? [at.tagName, getComputedStyle(at).outlineStyle] : [];
        });
      await load(page, DESK);
      await booth(page, 'there');
      await type(page, 'kubectl describe node personal');
      await expect.poll(() => selected(page)).toBe('node:personal');
      await still(page);
      const stall = await spotOf(page, 'service:sohan', 2);
      await page.mouse.click(stall.x, stall.y);
      await expect(card(page)).toBeFocused();
      expect(await ring()).toEqual(['SECTION', 'none']);
      await plank(page, 'Short resume').click();
      await expect(card(page, 'Short resume')).toBeFocused();
      expect(await ring()).toEqual(['SECTION', 'none']);
      await button(page, 'Roll it up').click();
      await expect(plank(page, 'Short resume')).toBeFocused();
      expect(await ring()).toEqual(['BUTTON', 'none']);
      // A key is pressed: from here on the ring shows.
      await page.keyboard.press('Enter');
      await expect(card(page, 'Short resume')).toBeFocused();
      expect(await ring()).toEqual(['SECTION', 'solid']);
      await button(page, 'Roll it up').press('Enter');
      await expect(plank(page, 'Short resume')).toBeFocused();
      expect(await ring()).toEqual(['BUTTON', 'solid']);
    });

    test('opens from a click on the stall, and a click past it does nothing', async ({ page }) => {
      await load(page, DESK);
      await booth(page, 'there');
      await type(page, 'kubectl describe node personal');
      await expect.poll(() => selected(page)).toBe('node:personal');
      await still(page);
      const stall = await spotOf(page, 'service:sohan', 2);
      await page.mouse.click(stall.x, stall.y);
      await expect(card(page)).toBeVisible();
      await booth(page, 'here');
      // The scene's left edge, behind the stall.
      await page.mouse.click(30, 330);
      await expect(card(page)).toBeVisible();
      // What's on the counter opens its card.
      const scroll = await spotOf(page, 'booth:resume', 2);
      await page.mouse.click(scroll.x, scroll.y);
      await expect(card(page, 'Short resume')).toBeFocused();
    });

    // The smallest phone draws a pod under 24px across, as it did before (#354), and its window lists the same ones.
    for (const [width, height, pod] of [
      [390, 844, 24],
      [375, 812, 24],
      [320, 568, 16],
    ] as const)
      test(`is in the picture with personal on an upright phone, and opens from there (${String(width)}x${String(height)})`, async ({
        page,
      }) => {
        await load(page, { width, height });
        await booth(page, 'there');
        await select(page, 'personal');
        // Every spot is in the free part of the scene, and shows the thing itself: nothing covers it.
        const seen = await page.evaluate(() => {
          const pickAt = (x: number, y: number) =>
            document.elementFromPoint(x, y)?.tagName === 'CANVAS'
              ? window.__scene3d?.pick?.(x, y)
              : undefined;
          /** The largest square, up to 24px, that picks only `key`, near where it's drawn. */
          const square = (key: string) => {
            const at = window.__scene3d?.screen?.(key);
            if (!at) return 0;
            for (let side = 24; side > 0; side -= 4)
              for (let dx = -20; dx <= 20; dx += 2)
                for (let dy = -20; dy <= 20; dy += 2) {
                  const [left, top] = [at.x + dx - side / 2, at.y + dy - side / 2];
                  let all = true;
                  for (let x = 0; all && x <= side; x += 4)
                    for (let y = 0; all && y <= side; y += 4) all = pickAt(left + x, top + y) === key;
                  if (all) return side;
                }
            return 0;
          };
          const pods = ['pod:roarceus-github-io', 'pod:meeting-notes-react'];
          const counter = ['postcard', 'resume', 'github', 'linkedin'].map((name) =>
            window.__scene3d?.screen?.(`booth:${name}`),
          );
          return {
            pods: pods.map(square),
            booth: square('service:sohan'),
            counter: counter.map((at) => at && /^(booth|service):/.test(pickAt(at.x, at.y) ?? '')),
          };
        });
        expect(seen).toEqual({ pods: [pod, pod], booth: 24, counter: [true, true, true, true] });
        await expect(page.locator('[data-label="node:personal"]')).toBeInViewport({ ratio: 1 });
        const stall = await spotOf(page, 'service:sohan', 2);
        await page.mouse.click(stall.x, stall.y);
        await expect(card(page)).toBeVisible();
        await booth(page, 'here');
      });

    test('leaves the view of another island on an upright phone', async ({ page }) => {
      await load(page, PHONE);
      await booth(page, 'there');
      await select(page, 'northeastern');
      expect((await camera(page)).distance).toBeCloseTo(62, 0);
    });

    for (const [name, viewport] of [
      ['a phone held sideways', { width: 844, height: 390 }],
      ['an upright tablet', { width: 768, height: 1024 }],
    ] as const)
      test(`leaves the view of personal on ${name}`, async ({ page }) => {
        await load(page, viewport);
        await booth(page, 'there');
        await select(page, 'personal');
        expect((await camera(page)).distance).toBeCloseTo(62, 0);
      });

    test('opens from the typed command, and from a link to it', async ({ page }) => {
      await load(page, DESK);
      await booth(page, 'there');
      await type(page, COMMAND);
      await expect(card(page)).toBeFocused();
      await page.goto(`./?run=${encodeURIComponent(COMMAND)}`);
      await expect(card(page)).toBeFocused(FRAMED);
    });

    test('leaves the keyboard to someone who types while a link still loads it', async ({ page }) => {
      const { promise: waiting, resolve: go } = Promise.withResolvers<undefined>();
      await page.route(/\/booth\.[^/]*\.js$/, async (route) => {
        const response = await route.fetch();
        if (draws(await response.text())) await waiting;
        await route.fulfill({ response });
      });
      await load(page, DESK, `./?run=${encodeURIComponent(COMMAND)}`);
      const input = page.getByRole('combobox', { name: 'Command' });
      await input.fill('kubectl get');
      go(undefined);
      await booth(page, 'there');
      await expect(input).toBeFocused();
      await expect(cards(page)).toHaveCount(0);
    });
  });

  test.describe('without its file', () => {
    test.use({ expectedConsoleError: /^Failed to load resource: net::ERR_FAILED/ });

    test('keeps the harbor, and prints my links', async ({ page }) => {
      await page.route(/\/booth\.[^/]*\.js$/, async (route) => {
        const response = await route.fetch();
        if (draws(await response.text())) await route.abort();
        else await route.fulfill({ response });
      });
      const stage = await load(page, DESK);
      await expect.poll(() => page.evaluate(() => window.__scene3d?.landmarks?.()), FRAMED).toBe(true);
      await type(page, COMMAND);
      await expect(
        page.locator('[role="log"][aria-label="Terminal output"]').getByText('github.com').first(),
      ).toBeAttached();
      await expect.poll(() => selected(page)).toBe('node:personal');
      await expect(row(page)).toHaveCount(0);
      await expect(cards(page)).toHaveCount(0);
      await expect(stage).toHaveAttribute('data-renderer', 'webgl');
    });
  });

  test.describe('the ways out', () => {
    for (const [name, viewport] of sizes)
      test(`Leave the booth stays at personal, with the focus back (${name})`, async ({ page }) => {
        await visit(page, viewport);
        const close = (await camera(page)).distance;
        await plank(page, 'Leave the booth').click();
        await gone(page);
        await still(page);
        expect(await selected(page)).toBe('node:personal');
        const view = await camera(page);
        expect(view.distance).toBeGreaterThan(close + 20);
        expect(view.limits.minDistance).toBe(10);
        await expect(row(page)).toBeFocused();
        // And in again.
        await choose(page);
        await expect(card(page)).toBeFocused();
      });

    test('Esc goes home, from the postcard too, whose words wait for the next visit', async ({ page }) => {
      await visit(page);
      await plank(page, 'Send a postcard').click();
      await cards(page).getByLabel('Message').fill('Half a thought');
      await page.keyboard.press('Escape');
      await gone(page);
      await expect.poll(() => selected(page)).toBeUndefined();
      await choose(page);
      await plank(page, 'Send a postcard').click();
      await expect(cards(page).getByLabel('Message')).toHaveValue('Half a thought');
    });

    test('another command ends it, and shows what it shows', async ({ page }) => {
      await visit(page);
      await type(page, 'kubectl describe pod asktrace');
      await gone(page);
      await expect.poll(() => selected(page)).toBe('pod:asktrace');
      await expect(page.getByRole('region', { name: 'Details' })).toBeVisible();
      await still(page);
      expect((await camera(page)).distance).toBeGreaterThan(16);
    });

    test('clear goes all the way home at once under reduced motion', async ({ page }) => {
      await load(page, DESK);
      await booth(page, 'there');
      // Typing opens the terminal (#359), and going home with it open stands further back.
      await type(page, 'kubectl describe pod asktrace');
      await expect.poll(() => selected(page)).toBe('pod:asktrace');
      await page.keyboard.press('Escape');
      await expect.poll(() => selected(page)).toBeUndefined();
      await still(page);
      const home = (await camera(page)).distance;
      await choose(page);
      // The card takes the focus as it opens, and what's typed until then with it.
      await expect(card(page)).toBeFocused();
      await booth(page, 'here');
      await type(page, 'clear');
      await gone(page);
      await still(page);
      expect((await camera(page)).distance).toBeCloseTo(home, 0);
    });

    test('ends when a pod is stepped into', async ({ page }) => {
      await visit(page);
      await type(page, 'kubectl exec -it asktrace -- sh');
      await gone(page);
      await inRoom(page, 'asktrace');
    });

    test('ends when the helm is taken, whose camera backs out', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await visit(page);
      await still(page);
      await button(page, 'Take the helm').click();
      await expect(button(page, 'Leave the helm')).toBeVisible(FRAMED);
      await gone(page);
      await expect.poll(async () => (await camera(page)).distance, FRAMED).toBeGreaterThan(30);
    });

    test('ends when the phone turns, and the harbor is whole', async ({ page }) => {
      const stage = await visit(page, PHONE);
      await page.setViewportSize({ width: 844, height: 390 });
      await expect(cards(page)).toHaveCount(0);
      await booth(page, 'there');
      // The row that opened it went away with the old scene.
      await expect(page.locator('body')).not.toBeFocused();
      await expect(stage.locator('canvas')).toHaveCount(1);
    });
  });

  test.describe('the cards', () => {
    test('the postcard sends through the contact form, and says so', async ({ page }) => {
      let sent: unknown;
      await page.route(ENDPOINT, async (route) => {
        sent = route.request().postDataJSON();
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' });
      });
      await visit(page);
      await plank(page, 'Send a postcard').click();
      const form = card(page, 'Postcard to Sohan');
      await expect(form).toBeFocused();
      await form.getByLabel('Message').fill('Hello there, nice harbor you have!');
      await form.getByLabel('Your name').fill('Ada Lovelace');
      await form.getByLabel('Your email').fill('ada@example.com');
      await button(page, 'Stamp and send').press('Enter');
      await expect(form.getByRole('status')).toHaveText('Sent! Your postcard is on its way to me.');
      expect(sent).toMatchObject({ name: 'Ada Lovelace', email: 'ada@example.com' });
      await expect(form.getByLabel('Message')).toHaveValue('');
    });

    for (const [name, viewport] of [
      ...sizes,
      ['small phone', { width: 320, height: 568 }],
      ['sideways phone', { width: 844, height: 390 }],
      ['short desk', { width: 1024, height: 700 }],
    ] as const)
      test(`pass axe, fit, and keep clear of the buttons (${name})`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await visit(page, viewport);
        await still(page);
        // In reach at the counter, and then nothing moves while each card is checked: a slow runner drew the sea at 2 s a frame.
        await button(page, 'Pause motion').click();
        await expect(button(page, 'Resume motion')).toBeVisible();
        await expect(card(page)).toBeVisible();
        for (const [open, title] of [
          [undefined, "Sohan's booth"],
          ['Send a postcard', 'Postcard to Sohan'],
          ['Short resume', 'Short resume'],
          ["What I'm up to", "What I'm up to"],
        ] as const) {
          if (open !== undefined) {
            await plank(page, open).press('Enter');
            await expect(card(page, title)).toBeFocused();
          } else await expect(card(page, title)).toBeVisible();
          await expectNoSeriousA11yViolations(page, { targetSize: true });
          await expectNoHorizontalOverflow(page);
          // Its planks too, which hang out of the card where it's too short for them and doesn't scroll.
          const covered = await cards(page).evaluate((mine) => {
            const others = [...document.querySelectorAll('[data-helm] button, [data-group], header a')];
            const clip =
              getComputedStyle(mine).overflowY === 'auto' ? mine.getBoundingClientRect() : undefined;
            return [mine, ...mine.querySelectorAll('a, button')].flatMap((el) => {
              const a = el.getBoundingClientRect();
              const bottom = Math.min(a.bottom, clip?.bottom ?? Infinity);
              return others
                .map((other) => ({ name: other.textContent, b: other.getBoundingClientRect() }))
                .filter(
                  ({ b }) =>
                    b.width > 0 &&
                    a.left < b.right - 1 &&
                    b.left < a.right - 1 &&
                    a.top < b.bottom - 1 &&
                    b.top < bottom - 1,
                )
                .map(({ name: under }) => `${el.textContent.slice(0, 20)} over ${under.slice(0, 20)}`);
            });
          });
          expect(covered, title).toEqual([]);
          if (open !== undefined) {
            await cards(page)
              .getByRole('button', { name: /^(Back|Roll it up|Back to the counter)$/ })
              .press('Enter');
            // Back on the plank it left from.
            await expect(plank(page, open)).toBeFocused();
          }
        }
      });

    test('hands out GitHub, LinkedIn, and the resume in new tabs', async ({ page }) => {
      await visit(page);
      for (const name of [/^GitHub/, /^LinkedIn/])
        await expect(cards(page).getByRole('link', { name })).toHaveAttribute('target', '_blank');
      await plank(page, 'Short resume').click();
      const pdf = cards(page).getByRole('link', { name: /^Full resume/ });
      await expect(pdf).toHaveAttribute('target', '_blank');
      await expect(pdf).toHaveAttribute('href', /\.pdf$/);
    });
  });

  test('glides all the way there, from where the camera was', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await load(page, DESK);
    await booth(page, 'there');
    await still(page);
    const from = (await camera(page)).distance;
    // Read in the page, on the first frame that moves it: slow frames may be few.
    const first = await row(page).evaluate(async (el: HTMLElement) => {
      const away = () => window.__scene3d?.camera?.().distance ?? 0;
      const start = away();
      const clicked = performance.now();
      el.click();
      for (let i = 0; i < 200 && away() === start; i++) await new Promise(requestAnimationFrame);
      return { away: away(), after: performance.now() - clicked };
    });
    // A glide takes 900 ms: a slow browser's first frame of it may come when it's nearly there, or over.
    if (first.after < 300) expect(first.away).toBeGreaterThan(16.1);
    expect(from).toBeGreaterThan(30);
    await booth(page, 'here');
    expect((await camera(page)).distance).toBeLessThan(16);
  });

  test('cuts there under reduced motion, and glides otherwise', async ({ page }) => {
    await visit(page);
    expect(await page.evaluate(() => window.__scene3d?.gliding?.())).toBe(false);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    // Caught in the page: a slow browser's polls can miss a whole glide.
    const glided = await plank(page, 'Leave the booth').evaluate(async (el: HTMLElement) => {
      el.click();
      for (let i = 0; i < 5; i++) {
        if (window.__scene3d?.gliding?.()) return true;
        await new Promise(requestAnimationFrame);
      }
      return false;
    });
    expect(glided).toBe(true);
  });

  test('keeps the whole harbor within its limits from far out', async ({ page }) => {
    await load(page, DESK);
    await booth(page, 'there');
    const triangles = () => page.evaluate(() => window.__scene3d?.frames?.().triangles ?? 0);
    await page.mouse.move(640, 400);
    const home = await triangles();
    for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 600);
    await still(page);
    const { calls, triangles: high } = await page.evaluate(
      () => window.__scene3d?.frames?.() ?? { calls: 0, triangles: 0 },
    );
    expect(home).toBeGreaterThan(0);
    expect(calls).toBeLessThanOrEqual(175);
    expect(high).toBeLessThanOrEqual(98_000);
  });
});
