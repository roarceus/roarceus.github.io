import { expectHydrated, expectNoHorizontalOverflow, expectNoSeriousA11yViolations } from '../support/checks';
import { expect, test } from '../support/fixtures';

import type { Browser, Page } from '@playwright/test';

// What the terminal suggests (#361): next steps while the prompt is empty, and a list while you type.

const prompt = (page: Page) => page.getByRole('combobox', { name: 'Command' });
const list = (page: Page) => page.getByRole('listbox', { name: 'Suggestions' });
const options = (page: Page) => list(page).getByRole('option');
const output = (page: Page) => page.getByRole('log', { name: 'Terminal output' });
const picked = (page: Page) => page.getByRole('option', { selected: true });
const next = (page: Page) => page.locator('[data-next]');
/** Which rows show, and the buttons to the others. */
const count = (page: Page) => page.locator('[data-count]');
const paging = (page: Page) => page.getByRole('button', { name: /^(More|Back)$/ });
const SCALED = /deployment.apps\/oct-data-api scaled/;

const SIZES = [
  [900, 700],
  [1280, 800],
  [1920, 1080],
] as const;

async function open(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto('./');
  await expectHydrated(page);
  await page.getByRole('button', { name: 'Show terminal', exact: true }).click();
  await expect(next(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** Where the terminal's box and the harbor are, which the list never moves. */
const places = (page: Page) =>
  page.evaluate(() =>
    ['[data-group][data-fold]', '[data-frame]', '[data-dock]', '[data-renderer]'].map((css) => {
      const box = document.querySelector(css)?.getBoundingClientRect();
      return box && [box.x, box.y, box.width, box.height].map(Math.round);
    }),
  );

/** Every row is whole and inside the box, and none is over another. */
const fits = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-group][data-fold]')?.getBoundingClientRect();
    const rows = [...document.querySelectorAll('[role=option]')].map((row) => row.getBoundingClientRect());
    return rows.every(
      (row, i) =>
        box &&
        row.top >= box.top &&
        row.bottom <= box.bottom &&
        row.right <= box.right &&
        rows.slice(i + 1).every((one) => one.top >= row.bottom - 0.5 || one.left >= row.right - 0.5),
    );
  });

test.describe('suggestions in the terminal @dashboard', () => {
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'each test sets its own viewport, so one desktop project per engine runs them',
  );
  test.use({ webgl: false });

  for (const [width, height] of SIZES) {
    test(`scale a deployment by keyboard at ${String(width)}`, async ({ page }) => {
      await open(page, width, height);
      // Whole and in one row, the narrowest terminal included.
      const steps = next(page).getByRole('link');
      await expect(steps).toHaveText(['Projects', 'Step inside a pod', 'Break something']);
      for (const step of await steps.all())
        expect(await step.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      const before = await places(page);
      await prompt(page).focus();
      await prompt(page).pressSequentially('k sca');
      await expect(options(page).first()).toHaveText('kubectl scaleChange how many copies run');
      await expect(output(page)).toBeHidden();
      await expectNoSeriousA11yViolations(page, { targetSize: true });
      expect(await places(page)).toEqual(before);

      await prompt(page).press('ArrowDown');
      await prompt(page).press('Enter');
      await expect(prompt(page)).toHaveValue('k scale ');
      // My featured projects first, and as many as fit.
      await expect(options(page).first()).toHaveText('deploy/asktrace');
      await expect(count(page)).toHaveText(/^1 to \d+ of \d+$/);
      expect(await fits(page)).toBe(true);
      expect(await places(page)).toEqual(before);
      await expectNoHorizontalOverflow(page);

      await prompt(page).pressSequentially('oct-da');
      await expect(options(page)).toHaveText(['deploy/oct-data-api']);
      await prompt(page).press('ArrowDown');
      await expect(prompt(page)).toHaveAttribute(
        'aria-activedescendant',
        (await picked(page).getAttribute('id')) ?? 'none',
      );
      await expectNoSeriousA11yViolations(page, { targetSize: true });
      await prompt(page).press('Enter');
      await expect(options(page)).toHaveText([1, 2, 3, 4].map((count) => `--replicas=${String(count)}`));
      await prompt(page).press('ArrowDown');
      await prompt(page).press('ArrowDown');
      await prompt(page).press('Enter');
      await expect(prompt(page)).toHaveValue('k scale deploy/oct-data-api --replicas=2 ');
      // Nothing ran yet, and nothing is left to suggest: the output is back.
      await expect(list(page)).toBeHidden();
      await expect(output(page)).toBeVisible();
      await expect(output(page)).not.toContainText('scaled');
      await prompt(page).press('Enter');
      await expect(output(page).getByText(SCALED)).toBeVisible();
      await expect(next(page).getByRole('link')).toHaveText(['Step inside it', 'Run 1 copy', 'Delete it']);
    });

    test(`scale a deployment by mouse at ${String(width)}`, async ({ page }) => {
      await open(page, width, height);
      await prompt(page).click();
      await prompt(page).pressSequentially('copies');
      await options(page).filter({ hasText: 'kubectl scale' }).click();
      await expect(prompt(page)).toBeFocused();
      await prompt(page).pressSequentially('oct-da');
      await options(page).filter({ hasText: 'deploy/oct-data-api' }).click();
      await options(page).filter({ hasText: '--replicas=3' }).click();
      await expect(prompt(page)).toHaveValue('kubectl scale deploy/oct-data-api --replicas=3 ');
      await expect(prompt(page)).toBeFocused();
      await prompt(page).press('Enter');
      await expect(output(page).getByText(SCALED)).toBeVisible();
    });

    test(`scale a deployment by touch at ${String(width)}`, async ({ page, browser, browserName }) => {
      test.skip(browserName === 'firefox', 'Firefox has no touch emulation');
      await withTouch(browser, page, async (tablet) => {
        await open(tablet, width, height);
        const before = await places(tablet);
        await prompt(tablet).tap();
        await prompt(tablet).pressSequentially('k scale ');
        await expect(options(tablet).first()).toHaveText('deploy/asktrace');
        // For a finger, and so are the buttons to the rest.
        for (const row of [...(await options(tablet).all()), ...(await paging(tablet).all())])
          expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(43.99);
        expect(await fits(tablet)).toBe(true);
        expect(await places(tablet)).toEqual(before);
        await expectNoSeriousA11yViolations(tablet, { targetSize: true });
        const first = await options(tablet).allTextContents();
        await paging(tablet).filter({ hasText: 'More' }).tap();
        await expect(options(tablet).first()).not.toHaveText(first[0] ?? '');
        await expect(prompt(tablet)).toBeFocused();
        await paging(tablet).filter({ hasText: 'Back' }).tap();
        await expect(options(tablet)).toHaveText(first);
        await prompt(tablet).pressSequentially('oct-da');
        await options(tablet).filter({ hasText: 'deploy/oct-data-api' }).tap();
        await options(tablet).filter({ hasText: '--replicas=2' }).tap();
        await prompt(tablet).press('Enter');
        await expect(output(tablet).getByText(SCALED)).toBeVisible();
      });
    });
  }

  for (const [width, height] of SIZES) {
    test(`Next goes round the room inside a pod at ${String(width)}`, async ({ page }) => {
      await open(page, width, height);
      await next(page).getByRole('link', { name: 'Step inside a pod' }).click();
      const steps = next(page).getByRole('link');
      const names = ['ConfigMap', 'Read the secret', 'Service', 'Events', 'Container'];
      for (const [i] of names.entries()) {
        await expect(steps).toHaveText([
          names[i] ?? '',
          names[(i + 1) % names.length] ?? '',
          'Break something',
          'Leave',
        ]);
        // Whole, and in one row.
        for (const step of await steps.all())
          expect(await step.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
        const [box, last] = await Promise.all([next(page).boundingBox(), steps.last().boundingBox()]);
        expect((last?.x ?? 0) + (last?.width ?? 0)).toBeLessThanOrEqual((box?.x ?? 0) + (box?.width ?? 0));
        await steps.first().click();
      }
      await expect(steps.first()).toHaveText('ConfigMap');
      await steps.last().click();
      await expect(steps).toHaveText(['Projects', 'Step inside a pod', 'Break something']);
    });
  }

  test('every match can be reached with the arrows', async ({ page }) => {
    await open(page, 1280, 800);
    await prompt(page).fill('k describe pod ');
    const total = Number(await options(page).first().getAttribute('aria-setsize'));
    expect(total).toBeGreaterThan(await options(page).count());
    await expect(page.getByRole('status').filter({ hasText: `${String(total)} suggestions` })).toBeAttached();
    const seen = new Set<string>();
    for (let i = 0; i < total; i++) {
      await prompt(page).press('ArrowDown');
      await expect(picked(page)).toHaveAttribute('aria-posinset', String(i + 1));
      seen.add((await picked(page).textContent()) ?? '');
    }
    expect(seen.size).toBe(total);
    await expect(page.getByText(new RegExp(`^\\d+ to ${String(total)} of ${String(total)}$`))).toBeVisible();
    expect(await fits(page)).toBe(true);
  });

  for (const [width, height] of SIZES)
    test(`every match can be reached with the mouse, and a typo is no dead end, at ${String(width)}`, async ({
      page,
    }) => {
      await open(page, width, height);
      const before = await places(page);
      await prompt(page).click();
      await prompt(page).fill('k get z');
      await expect(page.getByText('Nothing matches "z". After k get you can use:')).toBeVisible();
      await expectNoSeriousA11yViolations(page, { targetSize: true });
      const total = Number(await options(page).first().getAttribute('aria-setsize'));
      const seen = new Set<string>();
      for (;;) {
        expect(await fits(page)).toBe(true);
        expect(await places(page)).toEqual(before);
        for (const text of await options(page).allTextContents()) seen.add(text);
        const shown = await count(page).textContent();
        if (shown?.endsWith(` to ${String(total)} of ${String(total)}`)) break;
        await paging(page).filter({ hasText: 'More' }).click();
        await expect(count(page)).not.toHaveText(shown ?? '');
      }
      expect(seen.size).toBe(total);
      await expect(prompt(page)).toBeFocused();
      await options(page).last().click();
      await expect(prompt(page)).toHaveValue(/^k get .+ $/);
    });

  test('Esc closes the list and only that, and Tab still leaves the prompt', async ({ page }) => {
    await open(page, 1280, 800);
    await prompt(page).fill('k get p');
    await expect(list(page)).toBeVisible();
    await prompt(page).press('Escape');
    await expect(list(page)).toBeHidden();
    await expect(output(page)).toBeVisible();
    await expect(prompt(page)).toHaveValue('k get p');
    // Back from somewhere else, the list is as it was, open or closed.
    await output(page).focus();
    await prompt(page).focus();
    await expect(list(page)).toBeHidden();
    // The first says what there is, the second moves on.
    await prompt(page).press('Tab');
    await expect(list(page)).toBeVisible();
    await prompt(page).press('Tab');
    await expect(prompt(page)).not.toBeFocused();
    await expect(list(page)).toBeHidden();
  });

  for (const [width, height] of SIZES) {
    test(`Next goes round the broken pods, and fixes the one that is open, at ${String(width)}`, async ({
      page,
    }) => {
      await open(page, width, height);
      const phase = { phase: 'CrashLoopBackOff', size: 1 };
      await page.evaluate((pod) => {
        window.__game?.set({ pods: { asktrace: pod, huskyhub: pod, safehaven: pod } } as never);
      }, phase);
      const steps = next(page).getByRole('link');
      await expect(steps).toHaveText(['Self-heal', 'Look at a broken pod', 'Break something']);
      // From one of them it never leads back to the same one.
      await prompt(page).fill('k describe pod huskyhub');
      await prompt(page).press('Enter');
      const title = page.getByRole('region', { name: 'Details' }).getByRole('heading', { level: 2 });
      await expect(title).toHaveText(/huskyhub/i);
      const seen = [await title.textContent()];
      for (let i = 0; i < 3; i++) {
        await expect(steps).toHaveText(['Self-heal', 'Fix it', 'Look at another broken pod']);
        for (const step of await steps.all())
          expect(await step.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
        await steps.last().click();
        await expect(title).not.toHaveText(seen.at(-1) ?? '');
        seen.push(await title.textContent());
      }
      expect(new Set(seen).size).toBe(3);
      expect(seen[3]).toBe(seen[0]);
      await steps.filter({ hasText: 'Fix it' }).click();
      await expect(output(page)).toContainText('deployment.apps/huskyhub restarted');
      // Fixed, it's no longer one of them.
      await expect(steps).toHaveText(['Self-heal', 'Look at a broken pod', 'Break something']);
    });
  }

  test('Esc brings back what the terminal started with', async ({ page }) => {
    await open(page, 1280, 800);
    const steps = next(page).getByRole('link');
    const start = ['Projects', 'Step inside a pod', 'Break something'];
    for (const line of ['kubectl describe pod asktrace', 'kubectl describe node northeastern']) {
      await prompt(page).fill(line);
      await prompt(page).press('Enter');
      await expect(output(page)).toContainText(line);
      await expect(steps).not.toHaveText(start);
      await prompt(page).press('Escape');
      // Older results stay in the page, unseen.
      await expect(output(page)).toContainText('kubectl cluster-info', { useInnerText: true });
      await expect(output(page)).not.toContainText(line, { useInnerText: true });
      await expect(steps).toHaveText(start);
      await expect(prompt(page)).toBeFocused();
    }
    // Only what was typed comes back with Up.
    await prompt(page).press('ArrowUp');
    await expect(prompt(page)).toHaveValue('kubectl describe node northeastern');
  });

  test('Next goes on from the last result, by keyboard', async ({ page }) => {
    await open(page, 1280, 800);
    const step = (name: string) => next(page).getByRole('link', { name, exact: true });
    await step('Projects').press('Enter');
    await expect(output(page).getByRole('table')).toBeVisible();
    await expect(next(page).getByRole('link')).toHaveCount(3);
    // Its button went with the old result, so the prompt has the focus.
    await expect(prompt(page)).toBeFocused();
    await expectNoSeriousA11yViolations(page);
    await step('Break something').press('Enter');
    // The broken pod is open already, so what is left is to heal it or break more.
    await expect(next(page).getByRole('link')).toHaveText(['Self-heal', 'Fix it', 'Break something']);
    await prompt(page).press('Escape');
    await step('Look at the broken pod').press('Enter');
    await expect(next(page).getByRole('link')).toHaveText(['Self-heal', 'Fix it', 'Break something']);
    await step('Self-heal').press('Enter');
    await expect(output(page)).toContainText('deleted');
  });

  test.describe('offline', () => {
    test.use({ expectedConsoleError: /Failed to load resource|\/Suggestions\./ });
    test('works without its chunk, and Tab is never stuck', async ({ page }) => {
      await page.route(/\/Suggestions\.[\w-]+\.js/, (route) => route.abort());
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('./');
      await expectHydrated(page);
      const failed = page.waitForEvent('requestfailed', (request) => request.url().includes('/Suggestions.'));
      await prompt(page).click();
      await failed;
      await prompt(page).fill('kubectl get no');
      await expect(async () => {
        await prompt(page).focus();
        await prompt(page).press('Tab');
        await expect(prompt(page)).not.toBeFocused({ timeout: 500 });
      }).toPass();
      await prompt(page).fill('kubectl version');
      await prompt(page).press('Enter');
      await expect(output(page)).toContainText('Client Version');
    });
  });
});

async function withTouch(browser: Browser, page: Page, run: (tablet: Page) => Promise<void>) {
  const context = await browser.newContext({
    hasTouch: true,
    reducedMotion: 'reduce',
    baseURL: new URL('/', page.url() === 'about:blank' ? 'http://localhost:4321/' : page.url()).href,
  });
  try {
    const tablet = await context.newPage();
    await tablet.addInitScript(() => {
      sessionStorage.setItem('card', '1');
    });
    await run(tablet);
  } finally {
    await context.close();
  }
}
