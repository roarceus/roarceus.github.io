import { test } from '../support/fixtures';
import { allHere, arrivedBefore, LOAD_MS, LONG_MS, patient as expect } from '../support/scene';

import type { Page } from '@playwright/test';

// The clouds and the breeze (#371): what only a page shows. Where the clouds are and when a breeze comes are unit tests in
// src/lib/scene/. The scene's limits with a breeze and the whale up are in animals.spec.ts.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const frames = (page: Page) => page.evaluate(() => window.__scene3d?.frames?.().drawn ?? 0);
/** Where the clouds are, and how much of a breeze is over. */
const air = (page: Page) =>
  page.evaluate(() => {
    const plan = window.__scene3d?.bay?.()?.air;
    return { clouds: plan?.clouds() ?? [], breeze: plan?.share() };
  });

async function load(page: Page) {
  await page.addInitScript(() => {
    window.__software3d = true;
  });
  await arrivedBefore(page);
  await page.goto('./');
  const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
  test.skip(!webgl2, 'this browser has no WebGL2 here');
  const stage = page.getByRole('region', { name: 'Cluster map' });
  await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: LOAD_MS });
  await allHere(page);
  expect((await air(page)).clouds.length).toBeGreaterThan(10);
}
/** Turns the camera, so that frames are drawn with motion off too. */
async function turn(page: Page) {
  const from = await frames(page);
  await page.getByRole('region', { name: 'Cluster map' }).hover();
  await page.mouse.down();
  await page.mouse.move(120, 380, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => frames(page)).toBeGreaterThan(from);
}

test.describe('the clouds and the breeze (#371) @dashboard', () => {
  test.describe.configure({ timeout: LONG_MS });

  test('with reduced motion the clouds are there and hold still, and no breeze comes', async ({ page }) => {
    await load(page);
    const before = await air(page);
    await page.evaluate(() => window.__scene3d?.bay?.()?.air?.blow());
    await turn(page);
    expect(await air(page)).toEqual({ clouds: before.clouds, breeze: undefined });
  });

  test('the clouds drift and a breeze crosses, until motion pauses', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await load(page);
    const before = await air(page);
    await expect.poll(async () => (await air(page)).clouds[0]).not.toBe(before.clouds[0]);
    await page.evaluate(() => window.__scene3d?.bay?.()?.air?.blow());
    await expect.poll(async () => (await air(page)).breeze ?? 0).toBeGreaterThan(0);
    await button(page, 'Pause motion').press('Enter');
    await expect.poll(async () => (await air(page)).breeze).toBeUndefined();
    const paused = await air(page);
    await turn(page);
    expect(await air(page)).toEqual(paused);
  });
});
