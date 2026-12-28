import { expectNoHorizontalOverflow, expectNoSeriousA11yViolations } from '../support/checks';
import { test } from '../support/fixtures';
import { arrivedBefore, FRAMED, LOAD_MS, LONG_MS, patient as expect } from '../support/scene';

import type { Page } from '@playwright/test';

// The harbor's sound (#350): off until a visitor asks for it, loaded only then, and gone with its button. What plays when
// is tested in `lib/scene/sound.test.ts`; nothing here can hear.
const CHUNK = /\/sound\.[^/]*\.js$/;
const DESK = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

const button = (page: Page) => page.getByRole('button', { name: 'Sound', exact: true });
const sound = (page: Page) => page.evaluate(() => window.__scene3d?.sound?.());
const playing = async (page: Page) => (await sound(page))?.playing ?? [];

/** Opens the harbor. Skips where the browser has no Web Audio (Playwright's WebKit on Windows): there's no button there. */
async function load(page: Page, viewport = DESK, needsAudio = true) {
  await page.addInitScript(() => {
    window.__software3d = true;
  });
  await arrivedBefore(page);
  const asked: string[] = [];
  page.on('request', (request) => {
    if (CHUNK.test(request.url())) asked.push(request.url());
  });
  await page.setViewportSize(viewport);
  await page.goto('./');
  const has = await page.evaluate(() => ({
    webgl2: document.createElement('canvas').getContext('webgl2') !== null,
    audio: typeof AudioContext !== 'undefined',
  }));
  test.skip(!has.webgl2, 'this browser has no WebGL2 here');
  test.skip(needsAudio && !has.audio, 'this browser has no Web Audio here');
  await expect(page.getByRole('region', { name: 'Cluster map' })).toHaveAttribute('data-scene3d', 'ready', {
    timeout: LOAD_MS,
  });
  return asked;
}

test.describe('sound @dashboard', () => {
  test.describe.configure({ timeout: LONG_MS });
  test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));
  test.beforeEach(() => {
    test.skip(
      !test.info().project.name.endsWith('-1280'),
      'sets its own viewports; runs in the 1280px project',
    );
  });

  for (const [name, viewport] of [
    ['desk', DESK],
    ['phone', PHONE],
  ] as const)
    test(`is off until its button is pressed, which loads and starts it (${name})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const asked = await load(page, viewport);
      await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
      // Another button starts nothing.
      await page.getByRole('button', { name: 'Pause motion' }).click();
      expect(asked).toEqual([]);
      expect(await sound(page)).toEqual({ playing: [] });

      await button(page).click();
      await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => playing(page)).toEqual(expect.arrayContaining(['sea', 'wind', 'music']));
      expect(asked).toHaveLength(1);
      // Motion is paused: that stops what moves, not what's heard.
      expect((await sound(page))?.audio).toBe('running');
      await expectNoSeriousA11yViolations(page);

      await button(page).click();
      await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
      expect(await playing(page)).toEqual([]);
    });

  test('is heard under reduced motion, where nothing is drawn by itself', async ({ page }) => {
    await load(page);
    await button(page).click();
    await expect.poll(() => playing(page)).toEqual(expect.arrayContaining(['sea', 'wind', 'music']));
  });

  test('is remembered, and starts with the first key on the next visit', async ({ page }) => {
    await load(page);
    await button(page).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => playing(page)).toContain('sea');
    await expect(button(page)).toBeFocused();
    await page.reload();
    await expect(button(page)).toHaveAttribute('aria-pressed', 'true', { timeout: LOAD_MS });
    expect(await sound(page)).toEqual({ playing: [] });
    await page.keyboard.press('Tab');
    await expect.poll(() => playing(page)).toContain('sea');
  });

  test('is quiet in a hidden tab, and comes back with it', async ({ page }) => {
    await load(page);
    await button(page).click();
    await expect.poll(() => playing(page)).toContain('sea');
    const hide = (hidden: boolean) =>
      page.evaluate((to) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => to });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
    await hide(true);
    await expect.poll(async () => (await sound(page))?.audio).toBe('suspended');
    await hide(false);
    await expect.poll(async () => (await sound(page))?.audio).toBe('running');
  });

  test('booms far off as the plunger breaks a pod (#367)', async ({ page }) => {
    await load(page);
    await button(page).click();
    await expect.poll(() => playing(page)).toContain('sea');
    expect(await playing(page)).not.toContain('crash');
    const plunger = page.locator('[role="toolbar"][aria-label="Scene objects"] [data-object="plunger"]');
    await expect(plunger).toBeAttached({ timeout: 60_000 });
    await plunger.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => playing(page), { intervals: [100] }).toContain('crash');
  });

  test('sounds the engine only while someone steers', async ({ page }) => {
    await load(page);
    await button(page).click();
    await page.getByRole('button', { name: 'Take the helm' }).click();
    await expect.poll(() => playing(page)).toContain('engine');
    await page.keyboard.press('Escape');
    await expect.poll(() => playing(page)).not.toContain('engine');
  });

  for (const width of [320, 768, 2560])
    test(`has its button beside Pause motion at ${String(width)}px`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await load(page, { width, height: 900 });
      const ours = await button(page).boundingBox();
      const pause = await page.getByRole('button', { name: 'Pause motion' }).boundingBox();
      if (!ours || !pause) throw new Error('no buttons');
      expect(ours.x).toBeGreaterThanOrEqual(0);
      expect(ours.x + ours.width).toBeLessThanOrEqual(width);
      expect(Math.abs(ours.y - pause.y)).toBeLessThan(2);
      await expectNoHorizontalOverflow(page);
    });

  test('has no button in a browser without Web Audio', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'AudioContext', { value: undefined });
    });
    await load(page, DESK, false);
    await expect(page.getByRole('button', { name: 'Take the helm' })).toBeVisible();
    await expect(button(page)).toHaveCount(0);
  });

  test.describe('when its code fails to load', () => {
    test.use({
      expectedConsoleError:
        /Failed to load resource|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/,
    });

    test('says so, and is off again', async ({ page }) => {
      await page.route(CHUNK, (route) => route.abort());
      await load(page);
      await button(page).click();
      await expect(page.getByText("Sound isn't available right now")).toBeVisible();
      await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
      await expectNoHorizontalOverflow(page);
    });

    test('says so at my booth on a phone too, over my card', async ({ page }) => {
      await page.route(CHUNK, (route) => route.abort());
      await load(page, PHONE);
      await expect.poll(() => page.evaluate(() => window.__scene3d?.booth?.()), FRAMED).toBe('there');
      await page
        .locator('[role="toolbar"][aria-label="Scene objects"] [data-object="service:sohan"]')
        .evaluate((row: HTMLElement) => {
          row.click();
        });
      await expect(page.getByRole('region', { name: "Sohan's booth", exact: true })).toBeVisible();
      await button(page).click();
      const said = page.getByText("Sound isn't available right now");
      await expect(said).toBeVisible();
      const [text, ours] = [await said.boundingBox(), await button(page).boundingBox()];
      if (!text || !ours) throw new Error('no message');
      expect(text.y + text.height).toBeLessThanOrEqual(ours.y);
      expect(text.x + text.width).toBeLessThanOrEqual(PHONE.width);
      const onTop = await said.evaluate((el: HTMLElement) => {
        el.style.pointerEvents = 'auto';
        const { left, top, width, height } = el.getBoundingClientRect();
        return document.elementFromPoint(left + width / 2, top + height / 2) === el;
      });
      expect(onTop).toBe(true);
    });
  });
});
