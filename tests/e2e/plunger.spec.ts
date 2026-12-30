import {
  expectHydrated,
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  finishLoading,
} from '../support/checks';
import { test } from '../support/fixtures';
import { arrivedBefore, inRoom, LOAD_MS, LONG_MS, patient as expect, spotOf, still } from '../support/scene';

import type { Page } from '@playwright/test';

// The plunger that breaks something (#367): in 3D on its raft, which loads after the booth, and on the flat map. Where it
// drifts, and how it and the ship keep apart, is in `drift.test.ts`.
const DESK = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const BREAK = 'chaos start';
const size = ({ width, height }: { width: number; height: number }) => `${String(width)}x${String(height)}`;

const raft = (page: Page) => page.evaluate(() => window.__scene3d?.plunger?.());
const row = (page: Page) =>
  page.locator('[role="toolbar"][aria-label="Scene objects"] [data-object="plunger"]');
const failing = (page: Page) =>
  page.evaluate(
    () =>
      Object.values(window.__game?.state().pods ?? {}).filter(({ phase }) => phase === 'CrashLoopBackOff')
        .length,
  );
/** Presses it from its row, which it has wherever the camera is. */
const press = async (page: Page) => {
  await row(page).focus();
  await page.keyboard.press('Enter');
};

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
  await expect.poll(async () => (await raft(page))?.stretch, { timeout: 60_000 }).toBe('left');
  return stage;
}

test.describe('the plunger in the harbor (#367) @dashboard', () => {
  test.describe.configure({ timeout: LONG_MS });
  test.beforeEach(() => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'sets its own sizes in the 1280px projects');
  });

  for (const viewport of [DESK, PHONE])
    test(`breaks a pod with a click, and another with the next, at ${size(viewport)}`, async ({ page }) => {
      const stage = await load(page, viewport);
      await still(page);
      const taken = (await raft(page))?.covers;
      if (!taken) throw new Error('it is not in the picture');
      expect(taken.width).toBeGreaterThanOrEqual(95);
      // The names on the water keep off it and its bubble.
      const canvas = await stage.locator('canvas').boundingBox();
      if (!canvas) throw new Error('no canvas');
      for (const name of await stage.locator('[data-label]:visible').all()) {
        const box = await name.boundingBox();
        if (!box) continue;
        const [left, top] = [canvas.x + taken.left, canvas.y + taken.top];
        const apart =
          box.x + box.width <= left ||
          left + taken.width <= box.x ||
          box.y + box.height <= top ||
          top + taken.height <= box.y;
        expect(apart, (await name.textContent()) ?? '').toBe(true);
      }
      const { x, y } = await spotOf(page, 'plunger', 2);
      await page.mouse.click(x, y);
      await expect.poll(() => failing(page)).toBe(1);
      // It never heals, and is up again after a moment.
      await expect(row(page)).toHaveText('Break something');
      await expect
        .poll(async () => {
          await press(page);
          return failing(page);
        })
        .toBe(2);
    });

  for (const viewport of [DESK, PHONE])
    test(`has its words first, then breaks the pod in front of you, at ${size(viewport)}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await load(page, viewport);
      await still(page);
      // What a visitor sees, frame by frame: which step it's at, and where the phone's window starts.
      await page.evaluate(() => {
        const seen: { step: string; at: number; top: number | undefined }[] = [];
        Object.assign(window, { __seen: seen });
        const look = () => {
          const text = document.querySelector('main')?.textContent ?? '';
          const broken = Object.values(window.__game?.state().pods ?? {}).some(
            ({ phase }) => phase === 'CrashLoopBackOff',
          );
          const card = document.querySelector('[data-details]:not([hidden])');
          const step = [
            card ? 'open' : 'home',
            broken ? 'broken' : 'well',
            text.includes('is in CrashLoopBackOff') ? 'told' : '',
          ].join(' ');
          const top = card?.getBoundingClientRect().top;
          const last = seen.at(-1);
          if (last?.step !== step || last.top !== top) seen.push({ step, at: performance.now(), top });
          requestAnimationFrame(look);
        };
        look();
      });
      const { x, y } = await spotOf(page, 'plunger', 2);
      const pressed = await page.evaluate(() => performance.now());
      await page.mouse.click(x, y);
      await expect.poll(() => failing(page)).toBe(1);
      await still(page);
      const seen = await page.evaluate(
        () => (window as unknown as { __seen: { step: string; at: number; top?: number }[] }).__seen,
      );
      const first = (step: string) => seen.find((each) => each.step.startsWith(step))?.at ?? Infinity;
      expect(first('open well') - pressed).toBeGreaterThan(1100);
      expect(first('open broken') - first('open well')).toBeGreaterThan(900);
      // It never says so before it broke.
      expect(seen.filter(({ step }) => step.includes('well told'))).toEqual([]);
      expect(seen.at(-1)?.step).toBe('open broken told');
      // It has slid in by then, and stays where it is as Self-heal comes under it.
      const well = seen.findLast(({ step }) => step.startsWith('open well'));
      if (viewport === PHONE) expect(seen.at(-1)?.top).toBeCloseTo(well?.top ?? 0, 0);
    });

  test('leaves the camera with you if you go on to something else meanwhile', async ({ page }) => {
    await load(page, DESK);
    await still(page);
    const { x, y } = await spotOf(page, 'plunger', 2);
    await page.mouse.click(x, y);
    await page
      .locator('[role="toolbar"][aria-label="Scene objects"] [data-object="node:northeastern"]')
      .evaluate((button: HTMLElement) => {
        button.click();
      });
    await expect.poll(() => failing(page)).toBe(1);
    expect(await page.evaluate(() => window.__scene3d?.state?.().selected)).toBe('node:northeastern');
  });

  test('never takes the names from an island you picked, though it lies right there', async ({ page }) => {
    // It starts beside the lighthouse's tank then, one of the random places it can.
    await page.addInitScript(() => {
      Math.random = () => 0.94;
    });
    const stage = await load(page, { width: 375, height: 812 });
    await page
      .locator('[role="toolbar"][aria-label="Scene objects"] [data-object="node:control-plane"]')
      .evaluate((button: HTMLElement) => {
        button.click();
      });
    const etcd = stage.locator('[data-label="component:etcd-control-plane"]');
    await expect(etcd).toBeVisible();
    await still(page);
    await expect(etcd).toBeVisible();
    // It is where the name goes, or this shows nothing.
    const [name, canvas, now] = [
      await etcd.boundingBox(),
      await stage.locator('canvas').boundingBox(),
      await raft(page),
    ];
    if (!name || !canvas || !now?.covers) throw new Error('nothing there');
    const { left, top, width, height } = now.covers;
    expect(name.x).toBeLessThan(canvas.x + left + width);
    expect(name.x + name.width).toBeGreaterThan(canvas.x + left);
    expect(name.y).toBeLessThan(canvas.y + top + height);
    expect(name.y + name.height).toBeGreaterThan(canvas.y + top);
  });

  test('is pressed from the keyboard, and is named for what it does', async ({ page }) => {
    await load(page, DESK);
    await expect(row(page)).toHaveAccessibleName("Break something, the plunger that says Don't press");
    await press(page);
    await expect.poll(() => failing(page)).toBe(1);
    await expect(row(page)).toHaveAccessibleName("Break something, the plunger that says Don't press");
    await expectNoSeriousA11yViolations(page);
  });

  test('says so when every pod is broken already', async ({ page }) => {
    const stage = await load(page, DESK);
    await page.evaluate(() => {
      const slugs = [...document.querySelectorAll<HTMLElement>('[data-object^="pod:"]')].map(
        ({ dataset }) => dataset.object?.slice(4) ?? '',
      );
      window.__game?.set({
        pods: Object.fromEntries(slugs.map((slug) => [slug, { phase: 'CrashLoopBackOff', size: 1 }])),
      });
    });
    const all = await failing(page);
    expect(all).toBeGreaterThan(1);
    await press(page);
    await expect(page.locator('main')).toContainText('chaos: every pod is already failing');
    expect(await failing(page)).toBe(all);
    await expect(stage).toBeVisible();
  });

  test('drifts with motion on, and not with it paused or reduced', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await load(page, DESK);
    const at = async () => {
      const now = await raft(page);
      return now && { x: now.x, z: now.z };
    };
    const from = await at();
    await expect.poll(at).not.toEqual(from);
    const rests = async () => {
      const was = await at();
      // Longer than a slow scene waits between idle frames (`loop.ts`).
      await page.waitForTimeout(2500);
      expect(await at()).toEqual(was);
    };
    await page.getByRole('button', { name: 'Pause motion' }).press('Enter');
    await expect(page.getByRole('button', { name: 'Resume motion' })).toBeVisible();
    await still(page);
    await rests();
    await page.getByRole('button', { name: 'Resume motion' }).press('Enter');
    const paused = await at();
    await expect.poll(at).not.toEqual(paused);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await still(page);
    await rests();
  });

  // Where the raft starts is random, and here it stays there. The first two are where `CKAD` had no room by a pixel (#394).
  for (const [start, viewport] of [
    [0.64, { width: 320, height: 568 }],
    [0.86, { width: 320, height: 568 }],
    [0.05, { width: 320, height: 568 }],
    [0.5, { width: 844, height: 390 }],
  ] as const)
    test(`leaves room for both certificates' names at ${size(viewport)}, from ${String(start)}`, async ({
      page,
    }) => {
      await page.addInitScript((value) => {
        Math.random = () => value;
      }, start);
      const stage = await load(page, viewport);
      await still(page);
      const names = stage.locator('[data-label^="certificate:"]');
      await expect(names).toHaveCount(2);
      for (const name of await names.all()) await expect(name).toBeVisible();
    });

  for (const viewport of [{ width: 320, height: 568 }, PHONE, { width: 844, height: 390 }])
    test(`leaves a button beside Leave inside a pod at ${size(viewport)}`, async ({ page }) => {
      const stage = await load(page, viewport);
      const button = stage.getByRole('button', { name: 'Break something', exact: true });
      await expect(button).toBeHidden();
      await page.evaluate(() => {
        const link = document.createElement('a');
        link.dataset.run = 'exec -it asktrace -- sh';
        document.body.append(link);
        link.click();
        link.remove();
      });
      await inRoom(page, 'asktrace');
      const [box, leave] = [
        await button.boundingBox(),
        await stage.getByRole('button', { name: /^Leave/ }).boundingBox(),
      ];
      if (!box || !leave) throw new Error('no buttons');
      expect(box.height).toBeGreaterThanOrEqual(43.9);
      if (viewport.width < viewport.height) {
        expect(box.x).toBeGreaterThan(leave.x + leave.width);
        expect(box.y).toBeCloseTo(leave.y, 0);
      } else expect(box.y).toBeGreaterThan(leave.y + leave.height);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      await expectNoHorizontalOverflow(page);
      await button.click();
      await expect.poll(() => failing(page)).toBe(1);
      await expect(button).toBeHidden();
    });
});

test.describe('the plunger on the flat map (#367) @dashboard', () => {
  test.use({ webgl: false });
  test.beforeEach(() => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'sets its own sizes in the 1280px projects');
  });

  for (const viewport of [{ width: 320, height: 568 }, PHONE, { width: 844, height: 390 }, DESK])
    test(`breaks a pod, and comes up again, at ${size(viewport)}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto('./');
      await expectHydrated(page);
      const plunger = page.locator('[data-cluster-map]:visible [data-object="plunger"]');
      await expect(plunger).toHaveAttribute('data-run', BREAK);
      await expect(plunger.getByText("Don't press")).toBeVisible();
      await expect(plunger).toHaveAccessibleName("Break something, the plunger that says Don't press");
      const bubble = await plunger.locator('.say').boundingBox();
      expect(bubble?.x).toBeGreaterThanOrEqual(0);
      await plunger.click();
      await expect.poll(() => failing(page)).toBe(1);
      await expect(plunger.getByText('Told you!')).toBeVisible();
      await expect(plunger).toHaveAccessibleName('Break something, the plunger that says Told you!');
      await expectNoSeriousA11yViolations(page);
      await expect(plunger.getByText("Don't press")).toBeVisible();
      // A phone's details window may lie over it by now.
      await plunger.press('Enter');
      await expect.poll(() => failing(page)).toBe(2);
      await expect(plunger).toHaveAttribute('data-run', BREAK);
      await expectNoHorizontalOverflow(page);
      await finishLoading(page);
    });
});
