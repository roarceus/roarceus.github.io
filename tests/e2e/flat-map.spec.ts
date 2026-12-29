import {
  chip,
  expectHydrated,
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  finishLoading,
} from '../support/checks';
import { expect, test } from '../support/fixtures';

import type { Page } from '@playwright/test';

// The 2D map as a flat harbor (stage-8 Task 11, #313), for browsers without WebGL2 or JavaScript, and in print.
// `game.spec.ts` plays the game on it, and `dashboard.spec.ts` has the page around it.
test.use({ webgl: false });

test.beforeEach(() => {
  test.skip(!test.info().project.name.endsWith('-1280'), 'sets its own sizes in the 1280px projects');
});

const shown = '[data-cluster-map]:visible';
async function open(page: Page, viewport: { width: number; height: number }, command?: string) {
  await page.setViewportSize(viewport);
  await page.goto(command ? `./?run=${encodeURIComponent(command)}` : './');
  await expectHydrated(page);
}
async function type(page: Page, command: string) {
  const input = page.getByLabel('Command', { exact: true });
  await input.fill(command);
  await input.press('Enter');
}
const size = ({ width, height }: { width: number; height: number }) => `${String(width)}x${String(height)}`;

/** The targets as they're drawn: a hidden one, or one that only shows something, has none. */
const targets = (page: Page) =>
  page.locator(shown).evaluate((map) =>
    [...map.querySelectorAll<SVGElement>('a:not(.node) .hit')]
      .filter((el) => el.checkVisibility() && el.closest('.room') === null)
      .map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        const at = document.elementFromPoint(x + width / 2, y + height / 2);
        const link = el.closest<SVGElement>('a');
        return { key: link?.dataset.object ?? '', x, y, width, height, picks: at?.closest('a') === link };
      }),
  );

/** Where the ship lies, from the middle of an island (or the lighthouse), in that island's widths. */
const shipFrom = (page: Page, key: string) =>
  page.locator(shown).evaluate((map, object) => {
    const box = (selector: string) => map.querySelector(selector)?.getBoundingClientRect() ?? new DOMRect();
    const [ship, island] = [box('.hull'), box(`[data-object="${object}"] .platform`)];
    const middle = (r: DOMRect) => [r.x + r.width / 2, r.y + r.height / 2] as const;
    const [[sx, sy], [ix, iy]] = [middle(ship), middle(island)];
    return { x: (sx - ix) / island.width, y: (sy - iy) / island.width };
  }, key);

test.describe('the flat harbor @dashboard', () => {
  // WCAG 2.5.8. Smaller screens draw them smaller, and the island's details list the same projects.
  for (const viewport of [
    { width: 375, height: 812 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 900, height: 700 },
    { width: 1024, height: 700 },
    { width: 1280, height: 800 },
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 },
  ]) {
    test(`gives every pod, part, and flag a target of 24px or more at ${size(viewport)}`, async ({
      page,
    }) => {
      await open(page, viewport);
      const found = await targets(page);
      expect(found.length).toBeGreaterThan(20);
      for (const { key, width, height, picks } of found) {
        expect(Math.min(width, height), key).toBeGreaterThanOrEqual(24);
        expect(picks, `${key} is on top`).toBe(true);
      }
      await expectNoHorizontalOverflow(page);
      await expectNoSeriousA11yViolations(page, { targetSize: true });
    });
  }

  for (const viewport of [
    { width: 320, height: 568 },
    { width: 360, height: 640 },
    { width: 844, height: 390 },
  ]) {
    test(`keeps the smaller targets of ${size(viewport)} apart, with the pods in the details too`, async ({
      page,
    }) => {
      await open(page, viewport);
      for (const { key, picks } of await targets(page)) expect(picks, `${key} is on top`).toBe(true);
      const pods = page.locator(`${shown} [data-object^="pod:"][aria-label$="on mastercontrol"]`);
      const names = await pods.evaluateAll((all) =>
        all.map((el) => (el as SVGElement).dataset.object?.slice('pod:'.length) ?? ''),
      );
      expect(names.length).toBeGreaterThan(0);
      await page.locator(`${shown} [data-object="node:mastercontrol"] .name`).click();
      const details = page.getByRole('region', { name: 'Details' });
      for (const name of names) await expect(details.locator(`a[href*="/${name}/"]`).first()).toBeAttached();
      await expectNoHorizontalOverflow(page);
    });
  }

  for (const [viewport, command] of [
    [{ width: 900, height: 700 }, undefined],
    [{ width: 980, height: 700 }, undefined],
    [{ width: 1024, height: 700 }, undefined],
    [{ width: 1280, height: 800 }, undefined],
    [{ width: 900, height: 700 }, 'kubectl describe node mumbai'],
    [{ width: 1024, height: 700 }, 'kubectl describe node mumbai'],
    [{ width: 1280, height: 800 }, 'kubectl describe node mumbai'],
  ] as const) {
    test(`keeps its names clear of the cards at ${size(viewport)}${command ? ' with details open' : ''}`, async ({
      page,
    }) => {
      await open(page, viewport, command);
      const details = page.getByRole('region', { name: 'Details' });
      if (command) await expect(details).toBeVisible();
      const covered = () =>
        page.locator(shown).evaluate((map) => {
          const cards = [
            ...document.querySelectorAll(
              '[data-details], [data-group], [data-scene-overlay][data-on], [data-scene-header] > *',
            ),
          ]
            .filter((el) => el.checkVisibility())
            .map((el) => el.getBoundingClientRect());
          // The whole dark tag, not only its words: engines measure those differently.
          return [...map.querySelectorAll('.node .box')]
            .filter((el) => el.checkVisibility())
            .filter((el) => {
              const a = el.getBoundingClientRect();
              return (
                a.left < 0 ||
                cards.some(
                  (b) =>
                    b.width > 0 &&
                    a.left < b.right &&
                    b.left < a.right &&
                    a.top < b.bottom &&
                    b.top < a.bottom,
                )
              );
            })
            .map((el) => el.closest<SVGElement>('a')?.dataset.object ?? '');
        });
      await expect.poll(covered).toEqual([]);
    });
  }

  test('moors the ship at what the commands select, and leaves it there with nothing selected (#386)', async ({
    page,
  }) => {
    await open(page, { width: 1280, height: 800 });
    const map = page.locator(shown);
    const home = await shipFrom(page, 'node:control-plane');
    expect(Math.abs(home.x)).toBeLessThan(0.05);
    expect(home.y).toBeGreaterThan(1);
    await expect(map.getByText('you', { exact: true })).toBeVisible();

    await type(page, 'kubectl describe node mastercontrol');
    await expect(map.locator('[data-object="node:mastercontrol"]')).toHaveAttribute('aria-current', 'true');
    // On the side of the lighthouse, right beside it.
    const left = await shipFrom(page, 'node:mastercontrol');
    expect(left.x).toBeGreaterThan(0.6);
    expect(left.x).toBeLessThan(1.1);
    expect(Math.abs(left.y)).toBeLessThan(0.3);
    await expect(map.getByText('you', { exact: true })).toBeHidden();

    await type(page, 'kubectl describe pod asktrace');
    await expect(map.locator('[data-object="pod:asktrace"]')).toHaveAttribute('aria-current', 'true');
    const right = await shipFrom(page, 'node:northeastern');
    expect(right.x).toBeLessThan(-0.6);
    expect(right.x).toBeGreaterThan(-1.1);

    await type(page, 'kubectl cluster-info');
    await expect(map.locator('[aria-current]')).toHaveCount(0);
    expect(await shipFrom(page, 'node:northeastern')).toEqual(right);
    // The lighthouse has no dock of its own: the ship's place is beside it.
    await type(page, 'kubectl describe node control-plane');
    await expect(map.locator('[data-object="node:control-plane"]')).toHaveAttribute('aria-current', 'true');
    // Measured with nothing selected, as at the start: Firefox counts the selection's outline in the size.
    await type(page, 'kubectl cluster-info');
    await expect(map.locator('[aria-current]')).toHaveCount(0);
    const back = await shipFrom(page, 'node:control-plane');
    expect(back.x).toBeCloseTo(home.x, 2);
    expect(back.y).toBeCloseTo(home.y, 2);
  });

  test('fades the ship from one dock to the next, and never slides it over land', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
      // The arrival is the 3D scene's; it doesn't play here, so the first trip is the command's.
      const seen: string[] = [];
      Reflect.set(window, '__trips', seen);
      document.addEventListener('animationstart', (event) => {
        if ((event.target as Element).matches('[data-ship]')) seen.push(event.animationName);
      });
    });
    await open(page, { width: 1280, height: 800 });
    const trips = () => page.evaluate(() => (Reflect.get(window, '__trips') as string[]).length);
    await type(page, 'kubectl describe node mastercontrol');
    await expect.poll(trips).toBe(1);
    await type(page, 'kubectl describe node capgemini');
    await expect.poll(trips).toBe(2);
    // It has two places only: the move itself takes no time.
    const move = await page
      .locator(`${shown} [data-ship]`)
      .evaluate((ship) => [
        getComputedStyle(ship).transitionDuration,
        getComputedStyle(ship).transitionDelay,
      ]);
    expect(move).toEqual(['0s', '0.2s']);
    await expect.poll(async () => (await shipFrom(page, 'node:capgemini')).x).toBeLessThan(1.1);
  });

  test('says how many pods run on an island as they change', async ({ page }) => {
    await open(page, { width: 1280, height: 800 });
    const island = page.locator(`${shown} [data-object="node:northeastern"]`);
    await expect(island).toHaveAccessibleName('node northeastern, Ready, 5 pods');
    await type(page, 'kubectl scale deploy/asktrace --replicas=3');
    await expect(island).toHaveAccessibleName('node northeastern, Ready, 7 pods');
    await expect(island.locator('.count')).toHaveText('Ready, 7 pods');
    // A past one never turns Ready.
    await expect(page.locator(`${shown} [data-object="node:mumbai"] .count`)).toHaveText('cordoned');
  });

  test('gives each waiting replica its whole place on the barge to click', async ({ page }) => {
    await open(page, { width: 1280, height: 800 });
    // Every northeastern project scaled to 4: 12 fit, and 8 wait.
    await page.waitForFunction(() => window.__game !== undefined);
    await page.evaluate(() => {
      const queue = ['huskyhub', 'neu-grade-calculator'].flatMap((slug) =>
        [2, 3, 4].map((n) => `${slug}-r${String(n)}`),
      );
      window.__game?.set({
        replicas: { asktrace: 4, safehaven: 4, 'aws-iaas': 4, huskyhub: 4, 'neu-grade-calculator': 4 },
        waiting: [...queue, 'aws-iaas-r3', 'aws-iaas-r4'],
      });
    });
    const waiting = page.locator(`${shown} [data-phase="pending"]`);
    await expect(waiting).toHaveCount(8);
    const gaps = () =>
      waiting.evaluateAll((all) => {
        const boxes = all.map((el) => el.querySelector('.shape')?.getBoundingClientRect() ?? new DOMRect());
        const [one, beside, under] = [boxes[0], boxes[1], boxes[2]];
        if (!one || !beside || !under) return ['none'];
        const across = [(one.right + beside.left) / 2 - 1, one.y + one.height / 2] as const;
        const down = [one.x + one.width / 2, (one.bottom + under.top) / 2 - 1] as const;
        return [across, down].map(
          ([x, y]) => document.elementFromPoint(x, y)?.closest<SVGElement>('a')?.dataset.phase ?? 'nothing',
        );
      });
    await expect.poll(gaps).toEqual(['pending', 'pending']);
  });

  test("keeps a pod's room its own size while replicas wait on a phone", async ({ page }) => {
    await open(page, { width: 375, height: 812 });
    await (await chip(page, 'Step inside a pod')).press('Enter');
    const map = page.locator(shown);
    await expect(map.locator('.room')).toBeVisible();
    // Open a front island's barge as map-sync does.
    await map.evaluate((el) => el.querySelector('.barge.low')?.setAttribute('data-open', ''));
    expect(await map.evaluate((el) => getComputedStyle(el).scale)).toBe('none');
  });

  test('shows the same harbor on paper', async ({ page }) => {
    await open(page, { width: 1280, height: 800 });
    await page.emulateMedia({ media: 'print' });
    const map = page.locator(shown);
    await expect(map).toHaveCount(1);
    await expect(map.locator('.name').filter({ hasText: 'northeastern' })).toBeVisible();
    // Its names keep their dark tag, so they stay readable on white.
    const [fill, tag] = await map.locator('[data-object="node:northeastern"]').evaluate((node) =>
      ['.name', '.box.full'].map((part) => {
        const el = node.querySelector(part);
        return el ? getComputedStyle(el).fill : '';
      }),
    );
    expect(fill).not.toBe(tag);
  });
});

test.describe('the flat harbor after a lost context @dashboard', () => {
  test.use({ webgl: true });

  test('lies where the visitor was, with the ship at the dock', async ({ page }) => {
    await open(page, { width: 1280, height: 800 }, 'kubectl describe node mastercontrol');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    const stage = page.getByRole('region', { name: 'Cluster map' });
    await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: 30_000 });
    await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-scene3d] canvas');
      canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    });
    await expect(stage).toHaveAttribute('data-renderer', 'svg');
    await expect(page.locator(`${shown} [data-object="node:mastercontrol"]`)).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect((await shipFrom(page, 'node:mastercontrol')).x).toBeGreaterThan(0.6);
  });
});

test.describe('the flat harbor without JavaScript @dashboard', () => {
  test.use({ javaScriptEnabled: false });

  for (const viewport of [
    { width: 320, height: 568 },
    { width: 375, height: 812 },
    { width: 1280, height: 800 },
  ]) {
    test(`is all links, with its names on screen, at ${size(viewport)}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto('./');
      const map = page.locator(shown);
      await expect(map).toHaveCount(1);
      const links = await map.locator('a[data-object]').evaluateAll((all) =>
        all.map((el) => {
          // The plunger's name starts at its raft, and goes on with the words on its bubble (#367).
          const named = el.querySelector('[role="img"]') ?? el;
          return [el.getAttribute('href'), named.getAttribute('aria-label')];
        }),
      );
      expect(links.length).toBeGreaterThan(28);
      for (const [href, name] of links)
        expect([Boolean(href), Boolean(name)], String(name)).toEqual([true, true]);
      const names = await map.locator('.node .name').evaluateAll((all) =>
        all.map((el) => {
          const { left, right, top, bottom } = el.getBoundingClientRect();
          return { name: el.textContent.trim(), left, right, top, bottom };
        }),
      );
      expect(names).toHaveLength(7);
      for (const a of names) {
        expect(a.left, a.name).toBeGreaterThanOrEqual(0);
        expect(a.right, a.name).toBeLessThanOrEqual(viewport.width);
        const over = names.filter(
          (b) => a !== b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom,
        );
        expect(over, `nothing over ${a.name}`).toEqual([]);
      }
      await finishLoading(page);
    });
  }
});
