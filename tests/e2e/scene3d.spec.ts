import { expectNoHorizontalOverflow } from '../support/checks';
import { expect, test } from '../support/fixtures';

import type { Page } from '@playwright/test';

// The lazy 3D scene (stage-4 Task 6, ADR 0006): its chunk loads only with the `cluster3d` flag, on a
// screen at least 1024x700, with WebGL2. Everyone else keeps the 2D map and never downloads it.
const SCENE_CHUNK = /\/Scene3D\.[^/]*\.js$/;

function sceneRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (SCENE_CHUNK.test(new URL(request.url()).pathname)) urls.push(request.url());
  });
  return urls;
}

test.describe('3D scene in production', () => {
  test('never loads the 3D chunk', async ({ page }) => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'runs in the 1280px project');
    const requested = sceneRequests(page);
    for (const path of ['./', 'plain/']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
    }
    expect(requested).toEqual([]);
  });
});

test.describe('3D scene loader @dashboard', () => {
  test.beforeEach(() => {
    test.skip(
      !test.info().project.name.endsWith('-1280'),
      'sets its own viewports; runs in the 1280px project',
    );
  });

  test('never loads the 3D chunk on phones, tablets, short windows, or the plain view', async ({ page }) => {
    const requested = sceneRequests(page);
    for (const [path, viewport] of [
      ['./', { width: 375, height: 812 }],
      ['./', { width: 800, height: 1024 }],
      ['./', { width: 1280, height: 650 }],
      ['plain/', { width: 1280, height: 800 }],
    ] as const) {
      await page.setViewportSize(viewport);
      await page.goto(path);
      await page.waitForLoadState('networkidle');
    }
    expect(requested).toEqual([]);
  });

  test('loads the scene at 1024x700 with WebGL2 and swaps it in for the 2D map', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 700 });
    const requested = sceneRequests(page);
    await page.goto('./');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    const stage = page.getByRole('region', { name: 'Cluster map' });
    await expect(stage).toHaveAttribute('data-scene3d', 'ready');
    expect(requested).toHaveLength(1);
    await expect(stage.locator('[data-scene3d] canvas')).toHaveAttribute('aria-hidden', 'true');
    // The scene drew the cluster, so the map fades out and leaves the tab order (Task 7).
    await expect(stage).toHaveAttribute('data-renderer', 'webgl');
    await expect(stage.locator('[data-cluster-map]')).toBeHidden();
    await expectNoHorizontalOverflow(page);
    expect(await page.evaluate(() => document.scrollingElement?.scrollHeight ?? 0)).toBeLessThanOrEqual(700);
  });

  test('hands back to the 2D map when the WebGL context is lost', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    const stage = page.getByRole('region', { name: 'Cluster map' });
    await expect(stage).toHaveAttribute('data-scene3d', 'ready');
    await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-scene3d] canvas');
      canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    });
    await expect(stage.locator('[data-scene3d]')).toHaveCount(0);
    await expect(stage).toHaveAttribute('data-renderer', 'svg');
    await expect(stage.locator('[data-cluster-map]')).toBeVisible();
  });

  test('frees its GPU memory every time it unmounts, and leaves one canvas', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    const stage = page.getByRole('region', { name: 'Cluster map' });
    await expect(stage).toHaveAttribute('data-scene3d', 'ready');
    for (let i = 0; i < 5; i++) {
      await page.evaluate(() => {
        window.__scene3d?.stop();
      });
      await expect(stage.locator('[data-scene3d]')).toHaveCount(0);
      await expect(stage.locator('[data-cluster-map]')).toBeVisible();
      await page.evaluate(() => {
        window.__scene3d?.start();
      });
      await expect(stage).toHaveAttribute('data-scene3d', 'ready');
    }
    await expect(stage.locator('canvas')).toHaveCount(1);
    const memory = await page.evaluate(() => window.__scene3d?.memory ?? []);
    expect(memory).toHaveLength(5);
    // three.js keeps one lookup texture for standard materials (DFG_LUT, a module-level singleton it
    // owns and the renderer frees), so one texture outlives our cleanup; everything else is ours.
    const THREE_LUT = 1;
    for (const { baseline, drawn, freed } of memory) {
      expect(drawn.geometries).toBeGreaterThan(baseline.geometries);
      expect(freed.geometries).toBe(baseline.geometries);
      expect(freed.textures).toBe(baseline.textures + THREE_LUT);
    }
    // And nothing grows from one mount to the next.
    expect(new Set(memory.map(({ drawn }) => JSON.stringify(drawn))).size).toBe(1);
  });

  test.describe('when the chunk fails to load', () => {
    test.use({
      expectedConsoleError:
        /Failed to load resource|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/,
    });

    test('keeps the 2D map', async ({ page }) => {
      await page.setViewportSize({ width: 1024, height: 700 });
      let aborted = false;
      await page.route(SCENE_CHUNK, async (route) => {
        aborted = true;
        await route.abort();
      });
      await page.goto('./');
      const webgl2 = await page.evaluate(
        () => document.createElement('canvas').getContext('webgl2') !== null,
      );
      test.skip(!webgl2, 'this browser has no WebGL2 here');
      await expect.poll(() => aborted).toBe(true);
      await page.waitForLoadState('networkidle');
      const stage = page.getByRole('region', { name: 'Cluster map' });
      await expect(stage.locator('[data-scene3d]')).toHaveCount(0);
      await expect(stage).not.toHaveAttribute('data-scene3d');
      await expect(stage.locator('[data-cluster-map]')).toBeVisible();
    });
  });
});
