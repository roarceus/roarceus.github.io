import {
  expectHydrated,
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  finishLoading,
  explore,
  MIN_TARGET,
  unfold,
} from '../support/checks';
import { expect, test } from '../support/fixtures';
import { FRAMED, landed, LONG_MS, still } from '../support/scene';

import type { Page } from '@playwright/test';

/**
 * The arrival card and the turn of the lighthouse (#362). Everywhere else `fixtures.ts` marks the card as seen. The config
 * reduces motion, so only the tests that ask for it get the way around; the others get its six stops.
 */
test.use({ card: true });

const card = (page: Page) => page.getByRole('region', { name: 'Arrival card' });
const answer = (page: Page, name: string) => card(page).getByRole('button', { name: new RegExp(`^${name}`) });
const html = (page: Page) => page.locator('html');
const skip = (page: Page) => page.getByRole('button', { name: 'Skip', exact: true });
const log = (page: Page) => page.locator('[role="log"][aria-label="Terminal output"]');

async function arrive(page: Page, size?: { width: number; height: number }) {
  if (size) await page.setViewportSize(size);
  await page.goto('./');
  await expectHydrated(page);
  await expect(card(page)).toBeVisible(FRAMED);
}

test.describe('the arrival card @dashboard', () => {
  test('greets a first visit without taking the focus, and never comes back', async ({ page }) => {
    await arrive(page);
    await expect(card(page).getByRole('heading', { level: 2 })).toHaveText('Welcome to my portfolio.');
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    // Its way in is over.
    await expect(card(page)).toHaveCSS('opacity', '1');
    await expectNoSeriousA11yViolations(page, { targetSize: true });
    await expectNoHorizontalOverflow(page);
    await page.keyboard.press('Escape');
    await expect(card(page)).toHaveCount(0);
    await finishLoading(page);
    await page.reload();
    await expectHydrated(page);
    await expect(html(page)).not.toHaveAttribute('data-hold3d', /.*/, FRAMED);
    // Its code isn't even asked for.
    expect(
      await page.evaluate(() =>
        performance.getEntriesByType('resource').some(({ name }) => name.includes('/ArrivalCard.')),
      ),
    ).toBe(false);
    await expect(card(page)).toHaveCount(0);
  });

  test('answers: hiring lists the islands, and the kubectl gets its terminal', async ({ page }) => {
    await arrive(page, { width: 1280, height: 800 });
    await answer(page, 'Hiring').click();
    await expect(card(page)).toHaveCount(0);
    await expect(log(page).getByText('kubectl get nodes', { exact: false }).last()).toBeAttached();
    await page.evaluate(() => {
      localStorage.clear();
    });
    await finishLoading(page);
    // Not a reload: the address has the command by now.
    await arrive(page);
    await answer(page, 'Here for the kubectl').click();
    await expect(page.locator('[data-dock] input')).toBeFocused();
  });

  test('makes room for what opens beside it', async ({ page }) => {
    await arrive(page);
    await explore(page);
    await expect(card(page)).toHaveCount(0);
  });

  test('stays away from a link that runs a command', async ({ page }) => {
    await page.goto('./?run=kubectl+get+nodes');
    await expectHydrated(page);
    await expect(html(page)).not.toHaveAttribute('data-hold3d', /.*/, FRAMED);
    await expect(log(page).getByText('mastercontrol').last()).toBeAttached();
    await expect(card(page)).toHaveCount(0);
  });

  test.describe('on the 2D map', () => {
    test.use({ webgl: false });

    test('only goes away for looking around, since there is no turn', async ({ page }) => {
      await arrive(page);
      await answer(page, 'Looking around').click();
      await expect(card(page)).toHaveCount(0);
      await expect(html(page)).not.toHaveAttribute('data-turn');
    });

    test('lists the pods for the kubectl on a phone, which has no terminal', async ({ page }) => {
      await arrive(page, { width: 390, height: 844 });
      await expectNoSeriousA11yViolations(page, { targetSize: true });
      await answer(page, 'Here for the kubectl').click();
      await expect(card(page)).toHaveCount(0);
      const details = page.locator('[data-details]');
      await expect(details).toBeVisible();
      await expect(details).toContainText('projects');
    });

    for (const [width, height] of [
      [320, 568],
      [360, 740],
      [390, 844],
      [844, 390],
      [568, 320],
      [768, 1024],
      [1024, 700],
      [2560, 1440],
    ] as const) {
      test(`fits ${String(width)}x${String(height)}, clear of the header and the buttons`, async ({
        page,
      }) => {
        await arrive(page, { width, height });
        // It slides in.
        await expect(card(page)).toHaveCSS('translate', /^(none|0px)$/);
        const box = async (locator: ReturnType<typeof card>) => {
          const found = await locator.boundingBox();
          if (!found) throw new Error('not on the page');
          return found;
        };
        const [paper, close, header, dock] = [
          await box(card(page)),
          await box(card(page).getByRole('button', { name: 'Close' })),
          await box(page.locator('[data-scene-header]')),
          await box(page.locator('[data-dock]')),
        ];
        expect(paper.x).toBeGreaterThanOrEqual(0);
        expect(Math.max(paper.x + paper.width, close.x + close.width)).toBeLessThanOrEqual(width);
        expect(Math.min(paper.y, close.y)).toBeGreaterThanOrEqual(header.y + header.height - 1);
        expect(paper.y + paper.height).toBeLessThanOrEqual(dock.y + 1);
        for (const button of await card(page).getByRole('button').all())
          expect((await box(button)).height).toBeGreaterThanOrEqual(MIN_TARGET);
        await expectNoHorizontalOverflow(page);
      });
    }
  });
});

test.describe('the turn of the light @dashboard', () => {
  test.describe.configure({ timeout: LONG_MS });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.__software3d = true;
    });
  });

  /** Skips where there's no WebGL2 (CI's Firefox), and waits for the harbor itself. */
  async function harbor(page: Page) {
    await page.goto('./');
    await expectHydrated(page);
    const drawn = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!drawn, 'no WebGL2 here');
    await landed(page);
    await expect(page.getByRole('region', { name: 'Cluster map' })).toHaveAttribute(
      'data-scene3d',
      'ready',
      FRAMED,
    );
    await expect(card(page)).toBeVisible(FRAMED);
    await still(page);
  }
  const eye = (page: Page) => page.evaluate(() => window.__scene3d?.camera?.().position);
  const turning = (page: Page) => expect(html(page)).toHaveAttribute('data-turn', 'on', FRAMED);
  const home = (page: Page) => expect(html(page)).not.toHaveAttribute('data-turn', /.*/, FRAMED);

  test('passes all six islands, says each, and ends where it started', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await harbor(page);
    const before = await eye(page);
    await page.evaluate(() => {
      const said: string[] = [];
      Object.assign(window, { said });
      new MutationObserver(() => {
        const name = document.querySelector('[data-turn-words][data-on] b')?.textContent;
        if (name && said.at(-1) !== name) said.push(name);
      }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    });
    await answer(page, 'Looking around').click();
    await turning(page);
    await expect(skip(page)).toBeFocused();
    await expect(page.locator('[data-dock]')).toBeHidden();
    await home(page);
    expect(await page.evaluate(() => (window as unknown as { said: string[] }).said)).toEqual([
      'University of Mumbai',
      'Northeastern University',
      'My own projects',
      'Capgemini',
      'MasterControl',
      'The Sparks Foundation',
    ]);
    await expect(page.locator('[data-dock]')).toBeVisible();
    await expect(skip(page)).toHaveCount(0);
    expect(await eye(page)).toEqual(before);
  });

  test('a press on Skip ends it, and never presses the button that comes back under it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await harbor(page);
    await answer(page, 'Looking around').click();
    await turning(page);
    await skip(page).click();
    await home(page);
    await expect(page.locator('[data-dock]')).toBeVisible();
    await expect(page.locator('[data-dock]').getByRole('button', { name: 'Explore' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show buttons' })).toHaveCount(0);
  });

  test('a scroll ends it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await harbor(page);
    await answer(page, 'Looking around').click();
    await turning(page);
    await page.evaluate(() =>
      document.body.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 50 })),
    );
    await home(page);
    await expect(page.locator('[data-dock]')).toBeVisible();
  });

  test('has six still stops with reduced motion, and Esc ends it', async ({ page }) => {
    await harbor(page);
    await answer(page, 'Looking around').click();
    await turning(page);
    const words = page.locator('[data-turn-words][data-on]');
    await expect(words).toContainText('University of Mumbai', FRAMED);
    await expect(words).toContainText('Northeastern University', FRAMED);
    await expectNoSeriousA11yViolations(page, { targetSize: true });
    await page.keyboard.press('Escape');
    await home(page);
    await expect(words).toHaveCount(0);
  });

  test('plays again from the details', async ({ page }) => {
    await harbor(page);
    await page.keyboard.press('Escape');
    await expect(card(page)).toHaveCount(0);
    await unfold(page, 'details');
    await page.getByRole('button', { name: 'Show me around' }).click();
    await turning(page);
    await expect(page.locator('[data-details]')).toBeHidden();
    await page.keyboard.press('Escape');
    await home(page);
  });
});
