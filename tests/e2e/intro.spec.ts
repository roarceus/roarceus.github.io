import { contrastRatio } from '../../src/lib/utils/contrast';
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

/** A test that sets its own size runs once per browser: on every device it would be the same test again. */
const oncePerBrowser = () => {
  test.skip(!test.info().project.name.endsWith('-1280'), 'sets its own size');
};

async function arrive(page: Page, size?: { width: number; height: number }) {
  if (size) {
    oncePerBrowser();
    await page.setViewportSize(size);
  }
  await page.goto('./');
  await expectHydrated(page);
  await expect(card(page)).toBeVisible(FRAMED);
}

test.describe('the arrival card @dashboard', () => {
  test('greets a visit without taking the focus, and only once in a tab', async ({ page }) => {
    // Loads the harbor twice, with an axe run between.
    test.setTimeout(LONG_MS);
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

  test('comes back in a new tab, which is a new visit as it is for the arrival', async ({ page }) => {
    // Two harbors to load, one after the other.
    test.setTimeout(LONG_MS);
    await arrive(page);
    await page.keyboard.press('Escape');
    await expect(card(page)).toHaveCount(0);
    const next = await page.context().newPage();
    await page.close();
    await next.goto('./');
    await expect(card(next)).toBeVisible(FRAMED);
  });

  test('answers: hiring lists the islands, and the kubectl gets its terminal', async ({ page }) => {
    await arrive(page, { width: 1280, height: 800 });
    await answer(page, 'Hiring').click();
    await expect(card(page)).toHaveCount(0);
    await expect(log(page).getByText('kubectl get nodes', { exact: false }).last()).toBeAttached();
    await page.evaluate(() => {
      sessionStorage.clear();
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

  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [844, 390],
  ] as const) {
    test(`slides in and out without a scroll bar at ${String(width)}x${String(height)}`, async ({ page }) => {
      oncePerBrowser();
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.setViewportSize({ width, height });
      // The furthest the page could be scrolled in any frame so far: a scroll bar would push the whole scene aside.
      await page.addInitScript(() => {
        Object.assign(window, { spill: 0, sawCard: false });
        const look = () => {
          const { scrollHeight, clientHeight, scrollWidth, clientWidth } = document.documentElement;
          const w = window as unknown as { spill: number; sawCard: boolean };
          if (document.querySelector('[data-arrival-card]')) {
            w.sawCard = true;
            w.spill = Math.max(w.spill, scrollHeight - clientHeight, scrollWidth - clientWidth);
          }
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      await page.goto('./');
      await landed(page);
      await expect(card(page)).toBeVisible(FRAMED);
      await expect(card(page)).toHaveCSS('translate', /^(none|0px)$/);
      await card(page).getByRole('button', { name: 'Close' }).click();
      await expect(card(page)).toHaveCount(0);
      expect(
        await page.evaluate(() => {
          const { spill, sawCard } = window as unknown as { spill: number; sawCard: boolean };
          return { spill, sawCard };
        }),
      ).toEqual({ spill: 0, sawCard: true });
    });
  }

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
        expect(paper.x + paper.width).toBeLessThanOrEqual(width);
        expect(paper.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
        // On the paper (#404), beside the card's two lines, which never wrap.
        expect(close.x).toBeGreaterThanOrEqual(paper.x);
        expect(close.x + close.width).toBeLessThanOrEqual(paper.x + paper.width);
        expect(close.y).toBeGreaterThanOrEqual(paper.y);
        const lines = [
          await box(card(page).getByText(/^PORT OF/)),
          await box(card(page).getByText('ARRIVAL CARD', { exact: true })),
        ] as const;
        expect(lines[1].y).toBeGreaterThan(lines[0].y);
        for (const line of lines) {
          expect(line.x + line.width).toBeLessThanOrEqual(close.x);
          expect(line.height).toBeLessThan(24);
        }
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
  /** To a thousandth: the home view is worked out again on the way back, and may differ in the last digit. */
  const eye = (page: Page) =>
    page.evaluate(() => window.__scene3d?.camera?.().position.map((n) => Math.round(n * 1000) / 1000));
  const turning = (page: Page) => expect(html(page)).toHaveAttribute('data-turn', 'on', FRAMED);
  const home = (page: Page) => expect(html(page)).not.toHaveAttribute('data-turn', /.*/, FRAMED);

  /** Keeps each name the page says, since a slow runner looks too seldom to see every one of them. */
  const listen = (page: Page) =>
    page.evaluate(() => {
      const said: string[] = [];
      Object.assign(window, { said });
      new MutationObserver(() => {
        const name = document.querySelector('[data-turn-words][data-on] b')?.textContent;
        if (name && said.at(-1) !== name) said.push(name);
      }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    });
  const said = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said);

  for (const [width, height] of [
    [1280, 800],
    [390, 844],
  ] as const)
    test(`the card and its Close cover no name in the harbor at ${String(width)}x${String(height)} (#404)`, async ({
      page,
    }) => {
      oncePerBrowser();
      await page.setViewportSize({ width, height });
      await harbor(page);
      await expect(card(page)).toHaveCSS('translate', /^(none|0px)$/);
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const over = [
                ...document.querySelectorAll('[data-arrival-card], [data-arrival-card] button'),
              ].map((part) => part.getBoundingClientRect());
              const names = [...document.querySelectorAll('[data-label]')].filter((name) =>
                name.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }),
              );
              return {
                shown: names.length > 0,
                covered: names
                  .filter((name) => {
                    const at = name.getBoundingClientRect();
                    return over.some(
                      (box) =>
                        at.left < box.right &&
                        at.right > box.left &&
                        at.top < box.bottom &&
                        at.bottom > box.top,
                    );
                  })
                  .map((name) => name.textContent),
              };
            }),
          FRAMED,
        )
        .toEqual({ shown: true, covered: [] });
    });

  test('passes all six islands, says each, and ends where it started', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await harbor(page);
    const before = await eye(page);
    await listen(page);
    await answer(page, 'Looking around').click();
    await turning(page);
    await expect(skip(page)).toBeFocused();
    await expect(page.locator('[data-dock]')).toBeHidden();
    await home(page);
    expect(await said(page)).toEqual([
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
    await listen(page);
    await answer(page, 'Looking around').click();
    await turning(page);
    const words = page.locator('[data-turn-words][data-on]');
    await expect
      .poll(async () => (await said(page)).slice(0, 2), FRAMED)
      .toEqual(['University of Mumbai', 'Northeastern University']);
    await expectNoSeriousA11yViolations(page, { targetSize: true });
    await page.keyboard.press('Escape');
    await home(page);
    await expect(words).toHaveCount(0);
  });

  for (const [width, height] of [
    [320, 568],
    [375, 812],
  ] as const)
    test(`its words can be read over the brightest thing in the harbor at ${String(width)} (WCAG 1.4.3, #315)`, async ({
      page,
      browserName,
    }) => {
      oncePerBrowser();
      // Playwright's own style for a screenshot breaks the page's CSP there. The shade is the same CSS everywhere.
      test.skip(browserName === 'webkit', 'takes a screenshot');
      await page.setViewportSize({ width, height });
      await harbor(page);
      await answer(page, 'Looking around').click();
      await turning(page);
      const words = page.locator('[data-turn-words][data-on]');
      await expect(words).toBeVisible(FRAMED);
      await expect(words).toHaveCSS('opacity', '1');
      // The raft's paper bubble can drift anywhere under them: here it's all of the picture, without the words.
      await page.evaluate(() => {
        const slot = document.querySelector<HTMLElement>('[data-scene-slot]');
        const canvas = slot?.querySelector('canvas');
        const said = document.querySelector<HTMLElement>('[data-turn-words]');
        if (!slot || !canvas || !said) throw new Error('no turn');
        slot.style.background = 'var(--scene-booth-paper)';
        canvas.style.opacity = '0';
        for (const part of said.children)
          if (part instanceof HTMLElement) part.style.webkitTextFillColor = 'transparent';
      });
      for (const [part, least] of [
        ['b', 3],
        ['span', 4.5],
      ] as const) {
        const line = words.locator(part);
        const shot = await line.screenshot();
        const [behind, own] = await line.evaluate(async (element, png) => {
          const bytes = Uint8Array.from(atob(png), (letter) => letter.charCodeAt(0));
          const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const pen = new OffscreenCanvas(image.width, image.height).getContext('2d');
          if (!pen) throw new Error('no canvas');
          pen.drawImage(image, 0, 0);
          const hex = ([r = 0, g = 0, b = 0]: Uint8ClampedArray) =>
            `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
          // The shade is lightest at the top.
          const top = hex(pen.getImageData(Math.round(image.width / 2), 1, 1, 1).data);
          pen.fillStyle = getComputedStyle(element).color;
          pen.fillRect(0, 0, 1, 1);
          return [top, hex(pen.getImageData(0, 0, 1, 1).data)];
        }, shot.toString('base64'));
        expect(contrastRatio(own, behind), part).toBeGreaterThanOrEqual(least);
      }
    });

  test('plays again from the details', async ({ page }) => {
    await harbor(page);
    await page.keyboard.press('Escape');
    await expect(card(page)).toHaveCount(0);
    await unfold(page, 'details');
    // A key, not a click: on a small screen it's on a later page of the details.
    await page.getByRole('button', { name: 'Show me around' }).press('Enter');
    await turning(page);
    await expect(page.locator('[data-details]')).toBeHidden();
    await page.keyboard.press('Escape');
    await home(page);
  });
});
