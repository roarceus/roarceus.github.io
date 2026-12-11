import {
  expectHydrated,
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  finishLoading,
} from '../support/checks';
import { expect, test } from '../support/fixtures';

import type { Page } from '@playwright/test';

/**
 * Stage 6 game state (#241): the fixtures build turns on `chaosMode` and puts the game on
 * `window.__game`, so these set a pod's state straight away (the game commands come with Tasks 2 to 5)
 * and read it on the health pill and the 2D map. Phases are read from the DOM, never from pixels.
 */

type GameState = NonNullable<Window['__game']> extends { set: (state: infer S) => void } ? S : never;

/** Waits for the hook (it comes with the island) and sets the game's state. */
async function setGame(page: Page, state: GameState): Promise<void> {
  await page.waitForFunction(() => window.__game !== undefined);
  await page.evaluate((next) => {
    window.__game?.set(next);
  }, state);
}

const crash = (slug: string): GameState => ({ pods: { [slug]: { phase: 'CrashLoopBackOff', size: 1 } } });
const pill = (page: Page) => page.getByRole('banner').locator('[data-health-pill]');

test.describe('game state @dashboard', () => {
  // The 2D map holds the state in its DOM; the scene's look is unit tested (adapter.test.ts).
  test.use({ webgl: false });
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'each test sets its own viewport, so one desktop project per engine runs them',
  );

  test('turns the health pill to 1 pod failing and back, at the same width', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    await expect(pill(page)).toHaveText('All pods healthy');
    await expect(pill(page)).toHaveAttribute('data-health', 'ok');
    // A cold first load can measure the fallback font, about 10px wider (seen once locally).
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const before = await pill(page).boundingBox();

    await setGame(page, crash('asktrace'));
    await expect(pill(page)).toHaveText('1 pod failing');
    await expect(pill(page)).toHaveAttribute('data-health', 'bad');
    const after = await pill(page).boundingBox();
    // The pill's width is set by its longest text, so nothing in the top bar moves.
    expect(after?.width).toBeCloseTo(before?.width ?? 0, 0);
    expect(after?.x).toBeCloseTo(before?.x ?? 0, 0);
    await expectNoSeriousA11yViolations(page);

    await setGame(page, {});
    await expect(pill(page)).toHaveText('All pods healthy');
    await expect(pill(page)).toHaveAttribute('data-health', 'ok');
  });

  test("shows a pod's phase and its clones on the 2D map at 320", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./');
    await expectHydrated(page);
    const pod = (slug: string) => page.locator(`[data-cluster-map] [data-object="pod:${slug}"]:visible`);
    await expect(pod('asktrace')).toHaveAttribute('data-phase', 'completed');

    await setGame(page, { ...crash('asktrace'), replicas: { asktrace: 2 } });
    await expect(pod('asktrace')).toHaveAttribute('data-phase', 'crashloopbackoff');
    // Color is never the only sign: the link's name says the phase.
    await expect(pod('asktrace')).toHaveAttribute('aria-label', /, CrashLoopBackOff,/);
    await expect(pod('asktrace-r2')).toHaveCount(1);
    await expect(pod('asktrace-r2')).toHaveAttribute('data-run', 'kubectl describe pod asktrace-r2');
    // The pill stays hidden on phones, as it always has.
    await expect(pill(page)).toBeHidden();
    await expectNoHorizontalOverflow(page);
    await expectNoSeriousA11yViolations(page);

    await setGame(page, {});
    await expect(pod('asktrace')).toHaveAttribute('data-phase', 'completed');
    await expect(pod('asktrace-r2')).toHaveCount(0);
  });

  test('starts clean after leaving / and coming back', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    await setGame(page, crash('asktrace'));
    await expect(pill(page)).toHaveText('1 pod failing');
    await finishLoading(page);

    const nav = page.getByRole('banner').getByRole('navigation', { name: 'Site' });
    await nav.getByRole('link', { name: 'Plain view', exact: true }).click();
    await expect(page).toHaveURL(/\/plain\/$/);
    await expect(pill(page)).toHaveText('All pods healthy');
    await nav.getByRole('link', { name: 'Cluster view', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expectHydrated(page);

    await expect(pill(page)).toHaveText('All pods healthy');
    await expect(pill(page)).toHaveAttribute('data-health', 'ok');
    await page.waitForFunction(() => window.__game !== undefined);
    expect(await page.evaluate(() => window.__game?.state())).toEqual({ pods: {}, replicas: {} });
  });
});

test('has no game hook in production', async ({ page }) => {
  test.skip(!test.info().project.name.endsWith('-1280'), 'one desktop project per engine');
  await page.goto('./');
  await expectHydrated(page);
  await finishLoading(page);
  expect(await page.evaluate(() => typeof window.__game)).toBe('undefined');
  // Without `chaosMode` the pill is fixed text and the game chips are hidden.
  await expect(pill(page)).toHaveText('All pods healthy');
  await expect(
    page.getByRole('navigation', { name: 'Commands' }).getByRole('link', { name: /^Self-heal/ }),
  ).toHaveCount(0);
});
