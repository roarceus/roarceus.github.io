import { expectNoHorizontalOverflow, expectNoSeriousA11yViolations } from '../support/checks';
import { expect, test } from '../support/fixtures';

import type { Page } from '@playwright/test';

// Stage 4 Task 13 (#109): axe on the 3D scene and the 2D map at the four desk sizes, in each state
// that changes what is on screen: home, a pod's details, the keyboard object list (3D), the pod's
// room, and the notice when the 2D map stands in for 3D; then 200% zoom. Phone sizes run in
// phone.spec.ts and scene3d.spec.ts.
const SIZES = [
  { width: 1024, height: 700 },
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
];

const stageOf = (page: Page) => page.getByRole('region', { name: 'Cluster map' });

async function run(page: Page, command: string) {
  const input = page.getByRole('textbox', { name: 'Command' });
  await input.fill(command);
  await input.press('Enter');
  await expect(
    page.getByRole('log', { name: 'Terminal output' }).getByText(`$ ${command}`, { exact: true }),
  ).toHaveCount(1);
}

/** Opens a pod's details, then steps into its room, checking each with axe. */
async function podAndRoom(page: Page, inside: () => Promise<unknown>) {
  await run(page, 'kubectl describe pod asktrace');
  await expect(
    page.getByRole('region', { name: 'Details' }).getByText('describe pod/asktrace'),
  ).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await run(page, 'kubectl exec -it asktrace -- sh');
  await expect.poll(inside).toBe(true);
  await expectNoSeriousA11yViolations(page);
}

test.describe('accessibility of the 3D scene @dashboard', () => {
  test.beforeEach(() => {
    test.skip(
      !test.info().project.name.endsWith('-1280'),
      'sets its own viewports; runs in the 1280px project',
    );
  });

  for (const viewport of SIZES) {
    const size = `${String(viewport.width)}x${String(viewport.height)}`;

    test(`3D scene at ${size}`, async ({ page }) => {
      await page.addInitScript(() => {
        window.__software3d = true;
      });
      await page.setViewportSize(viewport);
      await page.goto('./');
      const webgl2 = await page.evaluate(
        () => document.createElement('canvas').getContext('webgl2') !== null,
      );
      test.skip(!webgl2, 'this browser has no WebGL2 here');
      const stage = stageOf(page);
      await expect(stage).toHaveAttribute('data-scene3d', 'ready');
      await expect(stage).toHaveAttribute('data-renderer', 'webgl');
      await expectNoHorizontalOverflow(page);
      await expectNoSeriousA11yViolations(page);

      // The keyboard object list shows as a strip when it takes focus.
      await stage.getByRole('toolbar', { name: 'Scene objects' }).getByRole('button').first().focus();
      await expectNoSeriousA11yViolations(page);

      await podAndRoom(
        page,
        async () => (await page.evaluate(() => window.__scene3d?.room?.())) === 'asktrace',
      );

      // A lost context: the 2D map stands in with a notice and Try 3D again.
      await page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>('[data-scene3d] canvas');
        canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
      });
      await expect(stage).toHaveAttribute('data-renderer', 'svg');
      await expect(stage.getByRole('button', { name: 'Try 3D again' })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    });
  }

  // 1280x800 at 200% zoom is the phone page (SPEC §5, under 900px): the scene full screen, no page
  // scroll, details in a window. phone.spec.ts checks the 2D map there; this is the 3D scene.
  test('3D scene at 200% zoom (640x400)', async ({ page }) => {
    await page.addInitScript(() => {
      window.__software3d = true;
    });
    await page.setViewportSize({ width: 640, height: 400 });
    await page.goto('./?run=kubectl%20describe%20pod%20asktrace');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    const stage = stageOf(page);
    await expect(stage).toHaveAttribute('data-renderer', 'webgl');
    await expect(
      page.getByRole('region', { name: 'Details' }).getByText('describe pod/asktrace'),
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(400);
    await expectNoHorizontalOverflow(page);
    await expectNoSeriousA11yViolations(page);
  });
});

// Without WebGL every canvas context is refused, so the 2D map is the whole view.
test.describe('accessibility of the 2D map at desk sizes @dashboard', () => {
  test.use({ webgl: false });
  test.beforeEach(() => {
    test.skip(
      !test.info().project.name.endsWith('-1280'),
      'sets its own viewports; runs in the 1280px project',
    );
  });

  for (const viewport of SIZES) {
    const size = `${String(viewport.width)}x${String(viewport.height)}`;

    test(`2D map at ${size}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto('./');
      const stage = stageOf(page);
      const map = stage.locator('[data-cluster-map]:visible');
      await expect(map).toHaveCount(1);
      await expect(stage).toHaveAttribute('data-renderer', 'svg');
      await expect(stage.locator('canvas')).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
      await expectNoSeriousA11yViolations(page);

      await podAndRoom(page, () =>
        page.evaluate(() => document.querySelector('[data-cluster-map][data-inside]') !== null),
      );
    });
  }
});
