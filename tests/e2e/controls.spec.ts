import {
  chip,
  expectHydrated,
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  explore,
  MIN_TARGET,
} from '../support/checks';
import { expect, test } from '../support/fixtures';
import { LOAD_MS } from '../support/scene';

import type { Locator, Page } from '@playwright/test';

// The harbor's three small groups of buttons (#359): the prompt at the left, Explore and the helm in the middle, and the
// view's own at the right. The 2D map has no helm, pause, or sound, so what's about those is in `scene3d.spec.ts`.

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const prompt = (page: Page) => page.getByRole('combobox', { name: 'Command' });
const output = (page: Page) => page.getByRole('log', { name: 'Terminal output' });
const bar = (page: Page) => page.getByRole('navigation', { name: 'Commands' });

async function open(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto('./');
  await expectHydrated(page);
  await page.evaluate(() => document.fonts.ready);
}

/** The groups on the page, left to right, without a phone's inner ones. */
const groups = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-group]')]
      .filter((el) => !el.parentElement?.closest('[data-group]')?.getBoundingClientRect().width)
      .map((el) => el.getBoundingClientRect())
      .filter(({ width }) => width > 0)
      .map(({ left, right, top, bottom }) => ({ left, right, top, bottom }))
      .sort((a, b) => a.left - b.left),
  );

/** Clicks each button and link that shows, then presses Esc, and says which ones left a focus ring on the page (#381). */
async function ringsAfterEsc(page: Page): Promise<string[]> {
  // A link to another page stays here, with the click's focus on it.
  await page.evaluate(() => {
    addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('a')) event.preventDefault();
    });
  });
  const rings: string[] = [];
  const press = async (target: Locator, name: string) => {
    await target.click();
    await page.keyboard.press('Escape');
    // Closing something may move the focus a moment later. My name takes it with no ring (`top-bar.spec.ts`).
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 50))));
    const ring = await page.evaluate(() => document.querySelector(':focus-visible:not(h1)')?.textContent);
    if (ring !== undefined) rings.push(`${name}: ${ring}`);
  };
  for (const name of ['Plain view', 'Resume', 'Contact'])
    await press(page.getByRole('banner').getByRole('link', { name }), name);
  await press(button(page, 'Explore'), 'Explore');
  for (const name of [
    'About',
    'Experience',
    'Projects',
    'Skills',
    'Certifications',
    'Achievements',
    'Updates',
  ]) {
    await explore(page);
    await press(bar(page).getByRole('link', { name, exact: true }), name);
  }
  // The details' own links, one of which its click took away (its focus went on to my name).
  await explore(page);
  await bar(page).getByRole('link', { name: 'Skills', exact: true }).click();
  const details = page.getByRole('region', { name: 'Details' });
  await details.getByRole('link', { name: /^TypeScript/ }).click();
  await press(details.getByRole('link', { name: 'Back to Skills' }), 'Back to Skills');
  // On the desk: the terminal's arrow both ways, and hiding the buttons and bringing them back.
  if (await button(page, 'Hide buttons').isVisible()) {
    for (const name of ['Show terminal', 'Hide terminal', 'Hide buttons', 'Show buttons'])
      await press(button(page, name), name);
  }
  // What shows only while a pod fails. On phones it's in Explore.
  for (const name of ['Break something', 'Self-heal']) {
    await page.evaluate(() =>
      window.__game?.set({ pods: { asktrace: { phase: 'CrashLoopBackOff', size: 1 } } }),
    );
    await press(await chip(page, name), name);
  }
  return rings;
}

test.describe('the buttons over the harbor @dashboard', () => {
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'each test sets its own viewport, so one desktop project per engine runs them',
  );

  test.describe('on the 2D map', () => {
    test.use({ webgl: false });

    for (const [width, height] of [
      [375, 812],
      [1280, 800],
    ] as const)
      test(`draw no ring for Esc after a click, only for the keyboard, at ${String(width)} (#381)`, async ({
        page,
      }) => {
        await open(page, width, height);
        expect(await ringsAfterEsc(page)).toEqual([]);
        await button(page, 'Explore').click();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Escape');
        await expect(page.locator(':focus-visible')).toHaveCount(1);
      });

    test('come back with no ring after a click on Hide, and not for the contact form (#385)', async ({
      page,
    }) => {
      await open(page, 1280, 800);
      const details = page.getByRole('region', { name: 'Details' });
      const hide = details.getByRole('button', { name: 'Hide', exact: true });
      const show = button(page, 'Show details');
      const ring = page.locator(':focus-visible:not(h1)');
      await explore(page);
      await bar(page).getByRole('link', { name: 'Skills', exact: true }).click();
      for (const [clicked, next] of [
        [hide, show],
        [show, hide],
        [hide, show],
      ] as const) {
        await clicked.click();
        await expect(next).toBeVisible();
        await page.keyboard.press('ArrowUp');
        await expect(ring).toHaveCount(0);
      }
      const contact = page.getByRole('banner').getByRole('link', { name: 'Contact', exact: true });
      const message = details.locator('textarea').first();
      await contact.click();
      await message.fill('Hello there');
      await hide.click();
      await expect(details).toBeHidden();
      await expect(show).toHaveCount(0);
      await page.keyboard.press('ArrowUp');
      await expect(ring).toHaveCount(0);
      // What isn't sent yet is still there.
      await contact.click();
      await expect(message).toHaveValue('Hello there');
    });

    for (const [width, height] of [
      [900, 700],
      [1024, 700],
      [1280, 800],
      [1920, 1080],
      [2560, 1440],
    ] as const)
      test(`are in one line, apart, and small at ${String(width)}`, async ({ page }) => {
        await open(page, width, height);
        const check = async (state: string) => {
          const all = await groups(page);
          expect(all, state).toHaveLength(3);
          expect(new Set(all.map(({ bottom }) => Math.round(bottom))).size, `${state}: one line`).toBe(1);
          for (const [i, one] of all.entries()) {
            expect(one.left, state).toBeGreaterThanOrEqual(0);
            expect(one.right, state).toBeLessThanOrEqual(width);
            const next = all[i + 1];
            // 12px between them, less the edge drawn around each.
            if (next) expect(next.left - one.right, `${state}: apart`).toBeGreaterThanOrEqual(11);
          }
          await expectNoHorizontalOverflow(page);
          return all;
        };
        const rest = await check('at rest');
        const share = rest.reduce((sum, { left, right }) => sum + right - left, 0) / width;
        if (width >= 1280) expect(share).toBeLessThanOrEqual(0.5);
        const [, middle] = rest;
        expect(Math.abs(((middle?.left ?? 0) + (middle?.right ?? 0)) / 2 - width / 2)).toBeLessThan(2);
        // Big enough to press, with bigger words where there's room for them.
        const sizes = (css: string) =>
          page
            .locator(css)
            .filter({ visible: true })
            .evaluateAll((all) =>
              all.map((one) => [
                Math.round(one.getBoundingClientRect().height),
                getComputedStyle(one).fontSize,
              ]),
            );
        const words = width >= 1440 ? '15px' : width >= 1280 ? '14px' : '13px';
        const bottom = await sizes('[data-dock] [data-group] :is(button, a)');
        expect(bottom.length).toBeGreaterThan(2);
        for (const size of bottom) expect(size).toEqual([44, words]);
        expect(await sizes('[data-scene-header] nav[aria-label="Site"] a')).toEqual(
          Array(3).fill([40, '14px']),
        );
        await explore(page);
        await check('Explore open');
        await expectNoSeriousA11yViolations(page, { targetSize: true });
      });

    test('opens one thing at a time, and gives the focus back', async ({ page }) => {
      await open(page, 1280, 800);
      await button(page, 'Explore').press('Enter');
      await expect(bar(page).getByRole('link', { name: 'About', exact: true })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(button(page, 'Explore')).toBeFocused();
      await expect(button(page, 'Explore')).toHaveAttribute('aria-expanded', 'false');

      await prompt(page).focus();
      await expect(output(page)).toBeHidden();
      // The first letter opens the terminal, with what it can go on with in the output's place (#361).
      await prompt(page).pressSequentially('k');
      await expect(page.getByRole('listbox', { name: 'Suggestions' })).toBeVisible();
      await expectNoSeriousA11yViolations(page, { targetSize: true });
      await explore(page);
      await expect(output(page)).toBeHidden();
      // What was typed is still there, and so is its list.
      await prompt(page).click();
      await expect(page.getByRole('listbox', { name: 'Suggestions' })).toBeVisible();
      await prompt(page).fill('');
      await expect(output(page)).toBeVisible();
      await expect(button(page, 'Explore')).toHaveAttribute('aria-expanded', 'false');
    });

    test('keeps a section marked while its view shows', async ({ page }) => {
      await open(page, 1280, 800);
      await (await chip(page, 'Projects')).press('Enter');
      const projects = bar(page).getByRole('link', { name: 'Projects', exact: true });
      await expect(projects).toHaveAttribute('aria-current', 'true');
      // The first closes the sections, the second leaves the list.
      await page.keyboard.press('Escape');
      await expect(button(page, 'Explore')).toHaveAttribute('aria-expanded', 'false');
      await page.keyboard.press('Escape');
      await explore(page);
      await expect(projects).not.toHaveAttribute('aria-current');
    });

    test('hides the buttons, and shows them for a new answer', async ({ page }) => {
      await open(page, 1280, 800);
      await prompt(page).click();
      await button(page, 'Hide buttons').press('Enter');
      await expect(button(page, 'Show buttons')).toBeFocused();
      await expect(prompt(page)).toBeHidden();
      await expect(output(page)).toBeHidden();
      await expect(bar(page)).toBeHidden();
      await expectNoSeriousA11yViolations(page, { targetSize: true });
      // As it was before.
      await page.keyboard.press('Enter');
      await expect(button(page, 'Hide buttons')).toBeFocused();
      await expect(output(page)).toBeVisible();
    });

    test('breaks pods until none is left, then heals them', async ({ page }) => {
      await open(page, 1280, 800);
      await (await chip(page, 'Break something')).click();
      const heal = bar(page).getByRole('link', { name: 'Self-heal', exact: true });
      const again = bar(page).getByRole('link', { name: 'Break something', exact: true });
      await expect(heal).toBeVisible();
      await expectNoSeriousA11yViolations(page, { targetSize: true });
      await expect(async () => {
        if (await again.isVisible()) await again.press('Enter', { timeout: 500 });
        await expect(again).toHaveCount(0, { timeout: 200 });
      }).toPass({ timeout: 20_000, intervals: [0] });
      // The focus went with it, on to what's left.
      await expect(button(page, 'Explore')).toBeFocused();
      await expect(output(page).getByText('chaos: every pod is already failing')).toHaveCount(0);
      await heal.press('Enter');
      await expect(heal).toHaveCount(0);
      await expect(page.locator('[data-cluster-map] [data-phase="crashloopbackoff"]:visible')).toHaveCount(0);
    });

    // One size change per page: CI's WebKit can miss a second.
    for (const [what, before] of [
      ['the buttons hidden', async (page: Page) => button(page, 'Hide buttons').press('Enter')],
      ['the terminal open', async (page: Page) => prompt(page).click()],
      ['the sections open', async (page: Page) => explore(page)],
    ] as const)
      test(`leaves nothing hidden when the window turns into a phone with ${what}`, async ({ page }) => {
        await open(page, 1280, 800);
        await before(page);
        await page.setViewportSize({ width: 390, height: 844 });
        // A phone has no Show buttons, and no terminal to close.
        await expect(button(page, 'Explore')).toBeVisible();
        await expect(output(page)).toBeHidden();
        await expectNoHorizontalOverflow(page);
      });

    for (const [width, height] of [
      [900, 700],
      [1280, 800],
      [1920, 1080],
    ] as const)
      test(`fits a table in the terminal without breaking a word at ${String(width)}`, async ({ page }) => {
        await open(page, width, height);
        for (const command of ['kubectl get experience', 'kubectl get pods -n projects']) {
          await prompt(page).fill(command);
          await prompt(page).press('Enter');
          const table = output(page).getByRole('table', { name: command });
          await expect(table).toBeVisible();
          const tall = await table.evaluate((el) =>
            [...el.querySelectorAll('td:not(:last-child)')]
              .map((cell) => {
                const range = document.createRange();
                range.selectNodeContents(cell);
                return {
                  text: cell.textContent,
                  lines: new Set([...range.getClientRects()].map(({ y }) => Math.round(y / 8))).size,
                };
              })
              .filter(({ lines }) => lines > 1),
          );
          expect(tall, command).toEqual([]);
        }
        const box = await page.locator('[data-group][data-fold]').boundingBox();
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
        await expectNoHorizontalOverflow(page);
      });

    // A larger default size moves the breakpoints too, which are in rem: a narrower window gets the phone's page then.
    test('wraps, and overlaps nothing, with twice the text size', async ({ page }) => {
      await open(page, 1280, 800);
      // As a script: the page's rules for styles refuse a new style element.
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await expect(async () => {
        const all = [
          ...(await groups(page)),
          ...(await page
            .locator('[data-scene-header] h1, [data-scene-header] nav')
            .evaluateAll((els) =>
              els
                .map((el) => el.getBoundingClientRect())
                .map(({ left, right, top, bottom }) => ({ left, right, top, bottom })),
            )),
        ];
        for (const [i, one] of all.entries()) {
          expect(one.left).toBeGreaterThanOrEqual(-1);
          expect(one.right).toBeLessThanOrEqual(1281);
          for (const other of all.slice(i + 1))
            expect(
              one.right <= other.left + 1 ||
                other.right <= one.left + 1 ||
                one.bottom <= other.top + 1 ||
                other.bottom <= one.top + 1,
            ).toBe(true);
        }
      }).toPass({ timeout: 5000 });
      await expectNoHorizontalOverflow(page);
    });

    for (const [from, to] of [
      [
        [1180, 820],
        [820, 1180],
      ],
      [
        [820, 1180],
        [1180, 820],
      ],
    ] as const)
      test(`has either my role or the crumbs when a tablet turns from ${from.join('x')}`, async ({
        page,
      }) => {
        await open(page, from[0], from[1]);
        await (await chip(page, 'About')).press('Enter');
        const node = page.locator('[data-object="node:northeastern"]:visible').first();
        await node.press('Enter');
        const role = page.locator('[data-top-role]');
        const crumbs = page.locator('[data-crumbs]');
        const check = async (desk: boolean) => {
          await expect(crumbs).toBeVisible({ visible: desk });
          await expect(role).toBeVisible({ visible: !desk });
        };
        await check(from[0] > 900);
        await page.setViewportSize({ width: to[0], height: to[1] });
        await check(to[0] > 900);
      });

    test('keeps the longest crumbs clear of the health pill and the buttons at 900', async ({ page }) => {
      await open(page, 900, 700);
      await (await chip(page, 'Break something')).click();
      const slug = await page
        .locator('[data-object^="pod:"]:visible')
        .evaluateAll((els) =>
          els
            .map((el) => (el.getAttribute('data-object') ?? '').slice(4))
            .reduce((a, b) => (b.length > a.length ? b : a)),
        );
      await prompt(page).fill(`kubectl describe pod ${slug}`);
      await prompt(page).press('Enter');
      const parts = page.locator(
        '[data-crumbs], [data-health-pill], [data-scene-header] nav[aria-label="Site"]',
      );
      await expect(page.locator('[data-crumbs]')).toBeVisible();
      await expect(page.locator('[data-health-pill]')).toBeVisible();
      const boxes = await parts.evaluateAll((els) =>
        els
          .map((el) => el.getBoundingClientRect())
          .map(({ left, right, top, bottom }) => ({ left, right, top, bottom })),
      );
      expect(boxes).toHaveLength(3);
      for (const [i, one] of boxes.entries())
        for (const other of boxes.slice(i + 1))
          expect(
            one.right <= other.left ||
              other.right <= one.left ||
              one.bottom <= other.top ||
              other.bottom <= one.top,
          ).toBe(true);
    });

    test('shows the color key only while it explains something', async ({ page }) => {
      await open(page, 1280, 800);
      const key = page.getByRole('list', { name: 'Legend' });
      await expect(key).toBeHidden();
      await page.locator('[data-object="pod:asktrace"]:visible').click();
      await expect(key).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(key).toBeHidden();
    });

    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [844, 390],
    ] as const)
      test(`are one plate on a phone at ${String(width)}`, async ({ page }) => {
        await open(page, width, height);
        const plate = page.locator('[data-plate]');
        await expect(button(page, 'Hide buttons')).toBeHidden();
        await (await chip(page, 'Updates')).press('Enter');
        // The line slides, so the marked one shows.
        const updates = bar(page).getByRole('link', { name: 'Updates', exact: true });
        await expect(updates).toHaveAttribute('aria-current', 'true');
        const [inside, around] = [await updates.boundingBox(), await plate.boundingBox()];
        if (!inside || !around) throw new Error('no plate');
        expect(inside.x).toBeGreaterThanOrEqual(around.x);
        expect(inside.x + inside.width).toBeLessThanOrEqual(around.x + around.width + 1);
        expect(inside.height).toBeGreaterThanOrEqual(MIN_TARGET);
        await expectNoHorizontalOverflow(page);
        await page.keyboard.press('Escape');

        const header = await page.locator('[data-scene-header]').boundingBox();
        expect(header?.height).toBeLessThanOrEqual(width > height ? 70 : 110);
        await (await chip(page, 'Break something')).press('Enter');
        // On a plate of its own, over the other. The window with the answer leaves it free.
        await expect(page.getByRole('region', { name: 'Details' })).toBeVisible();
        const heal = bar(page).getByRole('link', { name: 'Self-heal', exact: true });
        await expect(heal).toBeVisible();
        const own = await heal.boundingBox();
        if (!own) throw new Error('no Self-heal');
        expect(own.height).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(own.y + own.height).toBeLessThan(around.y);
        expect(own.x + own.width).toBeLessThanOrEqual(width);
        await expectNoHorizontalOverflow(page);
        await expectNoSeriousA11yViolations(page, { targetSize: true });
        await heal.click({ timeout: 5000 });
        await expect(heal).toHaveCount(0);
      });
  });

  test('slides a line under a button on hover, without a slide for less motion', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'no mouse');
    await open(page, 1280, 800);
    // The harbor adds its buttons to the row once it shows, and `Explore` moves out from under the pointer (#383).
    if (await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null))
      await expect(button(page, 'Take the helm')).toBeVisible({ timeout: LOAD_MS });
    const resume = page.getByRole('banner').getByRole('link', { name: 'Resume', exact: true });
    const line = (target: typeof resume) =>
      target.evaluate((el) => {
        const { scale, transitionDuration } = getComputedStyle(el, '::before');
        return { scale, still: transitionDuration.split(',').every((each) => parseFloat(each) === 0) };
      });
    for (const target of [resume, button(page, 'Explore')]) {
      expect((await line(target)).scale).toMatch(/^0 1$/);
      await target.hover();
      expect(await line(target)).toEqual({
        scale: expect.stringMatching(/^1( 1)?$/) as unknown,
        still: true,
      });
    }
  });

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });
    for (const [width, height] of [
      [1280, 800],
      [390, 844],
    ] as const)
      test(`are ten links to pages at ${String(width)}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.goto('./');
        const links = bar(page).getByRole('link').filter({ visible: true });
        await expect(links).toHaveCount(10);
        for (const link of await links.all())
          expect(await link.getAttribute('href')).toMatch(/\/(plain|updates|projects)\//);
        await expectNoHorizontalOverflow(page);
      });
  });
});
