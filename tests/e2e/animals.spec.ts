import { test } from '../support/fixtures';
import { arrivedBefore, LOAD_MS, LONG_MS, patient as expect } from '../support/scene';

import type { Page } from '@playwright/test';

// The animals in the bay (#340): what only a page shows. Where they go, and that the ship never sails through one, are
// unit tests in src/lib/scene/.
const DESK = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function load(page: Page, viewport: { width: number; height: number }) {
  await page.addInitScript(() => {
    window.__software3d = true;
  });
  await arrivedBefore(page);
  await page.setViewportSize(viewport);
  await page.goto('./');
  const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
  test.skip(!webgl2, 'this browser has no WebGL2 here');
  const stage = page.getByRole('region', { name: 'Cluster map' });
  await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: LOAD_MS });
  // They come after the bay, in a chunk of their own.
  await expect.poll(() => page.evaluate(() => !!window.__scene3d?.bay?.()?.animals)).toBe(true);
}

/** Sends the whale up. It looks at a few spots a call, so it may take some. */
const whaleUp = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() => {
        const whale = window.__scene3d?.bay?.()?.animals?.whale;
        return !!whale && (whale.up() || Array.from({ length: 40 }).some(() => whale.call()));
      }),
    )
    .toBe(true);
/**
 * Swims it on until it's out of the water, a tenth of a second at a time as the scene does, and waits for that to be
 * drawn. A slow runner draws idle motion every second or two, and it takes 35 such frames to get there by itself.
 */
const surfaced = async (page: Page) => {
  const from = await page.evaluate(() => {
    const whale = window.__scene3d?.bay?.()?.animals?.whale;
    const [x = 0, , z = 0] = window.__scene3d?.ship?.() ?? [];
    for (let i = 0; i < 60 && (whale?.spine[0]?.x ?? 99) < 3; i++)
      whale?.step(0.1, { at: [x, 0, z], heading: 0 });
    return window.__scene3d?.frames?.().drawn ?? 0;
  });
  await expect.poll(() => page.evaluate(() => window.__scene3d?.frames?.().drawn ?? 0)).toBeGreaterThan(from);
};
/** Its snout, along its line: past 2, it's out of the water. */
const snout = (page: Page) =>
  page.evaluate(() => {
    const whale = window.__scene3d?.bay?.()?.animals?.whale;
    return whale?.up() ? (whale.spine[0]?.x ?? -99) : -99;
  });

test.describe('the animals in the bay (#340) @dashboard', () => {
  test.describe.configure({ timeout: LONG_MS });

  for (const [size, viewport, most] of [
    ['desk', DESK, { calls: 140, triangles: 85_700 }],
    ['phone', PHONE, { calls: 140, triangles: 85_700 }],
    // More than twice as wide as it's high: ten more things are in view (#315).
    ['phone held sideways', { width: 844, height: 390 }, { calls: 155, triangles: 87_000 }],
  ] as const)
    test(`the whale comes up within the scene's limits, and goes at once when motion pauses (${size})`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await load(page, viewport);
      await whaleUp(page);
      await surfaced(page);
      expect(await snout(page)).toBeGreaterThan(2);
      // With a breeze on top (#371) it's the most the scene ever draws at home.
      await expect.poll(() => page.evaluate(() => !!window.__scene3d?.bay?.()?.air)).toBe(true);
      const drawn = () => page.evaluate(() => window.__scene3d?.frames?.().drawn ?? 0);
      const from = await drawn();
      await page.evaluate(() => window.__scene3d?.bay?.()?.air?.blow());
      await expect.poll(drawn).toBeGreaterThan(from + 1);
      const { calls, triangles } = await page.evaluate(
        () => window.__scene3d?.frames?.() ?? { calls: 999, triangles: 0 },
      );
      expect(calls).toBeLessThanOrEqual(most.calls);
      expect(triangles).toBeGreaterThan(0);
      expect(triangles).toBeLessThanOrEqual(most.triangles);
      await button(page, 'Pause motion').press('Enter');
      await expect.poll(() => snout(page)).toBe(-99);
    });

  test('nothing swims with reduced motion, and the seals lie on their rocks', async ({ page }) => {
    await load(page, DESK);
    const animals = () =>
      page.evaluate(() => {
        const { whale, dolphins, seals, boat } = window.__scene3d?.bay?.()?.animals ?? {};
        return {
          up: whale?.up() ?? true,
          pod: dolphins?.all.some(({ seen }) => seen) ?? true,
          seals: [...new Set(seals?.all.map(({ state }) => state))],
          boat: JSON.stringify(boat?.at()),
        };
      });
    const before = await animals();
    expect(before).toMatchObject({ up: false, pod: false, seals: ['rest'] });
    // Frames are drawn, for a camera that turns, and still nothing of theirs moves.
    const drawn = () => page.evaluate(() => window.__scene3d?.frames?.().drawn ?? 0);
    const from = await drawn();
    await page.getByRole('region', { name: 'Cluster map' }).hover();
    // A drag, since mobile WebKit has no wheel.
    await page.mouse.down();
    await page.mouse.move(500, 380, { steps: 4 });
    await page.mouse.up();
    await expect.poll(drawn).toBeGreaterThan(from);
    expect(await animals()).toEqual(before);
  });

  test('the whale comes up clear of a ship at the helm', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await load(page, DESK);
    await button(page, 'Take the helm').click();
    await expect(button(page, 'Leave the helm')).toBeVisible();
    await whaleUp(page);
    const apart = await page.evaluate(() => {
      const scene = window.__scene3d;
      const [x = 0, , z = 0] = scene?.ship?.() ?? [];
      const solids = scene?.bay?.()?.animals?.whale.solids() ?? [];
      return Math.min(...solids.map((c) => Math.hypot(c.x - x, c.z - z) - c.r));
    });
    expect(apart).toBeGreaterThan(20);
    expect(apart).toBeLessThan(400);
  });
});
