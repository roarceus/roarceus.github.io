import { chip, expectNoHorizontalOverflow, expectNoSeriousA11yViolations } from '../support/checks';
import { test } from '../support/fixtures';
import { arrivedBefore, FRAMED, LOAD_MS, LONG_MS, patient as expect, spotOf, still } from '../support/scene';

import type { Page } from '@playwright/test';

// Losing the connection past the bay's last buoys, and the message in the bottle (#341). The countdown takes its ten
// seconds here too; only the way out is skipped (`__scene3d.signal().put`).
const DESK = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const sizes = [
  ['desk', DESK],
  ['phone', PHONE],
] as const;
const ERROR = 'Unable to connect to the server: net/http: TLS handshake timeout';

const helm = (page: Page) => page.locator('[data-helm-button]');
const warning = (page: Page) => page.locator('[data-warning]');
const lost = (page: Page) => page.locator('[data-lost]');
const message = (page: Page) => page.locator('[data-signal] [role="status"]');
const note = (page: Page) => page.getByRole('region', { name: 'You found the bottle!' });
const row = (page: Page) =>
  page.locator('[role="toolbar"][aria-label="Scene objects"] [data-object="bottle"]');
const signal = (page: Page) => page.evaluate(() => window.__scene3d?.signal?.()?.state());
const phase = (page: Page) => page.evaluate(() => window.__scene3d?.signal?.()?.state().phase);
const ship = (page: Page) => page.evaluate(() => [...(window.__scene3d?.ship?.() ?? [])]);
const steering = (page: Page) => page.evaluate(() => window.__scene3d?.steering?.());
/** How far past the last buoys the ship is: less than 0 in the bay. */
const far = async (page: Page) => {
  const [x = 0, , z = 0] = await ship(page);
  return Math.hypot(x, z);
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
  // The bay and what lives in it come one after another.
  await expect
    .poll(() => page.evaluate(() => window.__scene3d?.bay?.()?.animals !== undefined), { timeout: 60_000 })
    .toBe(true);
}

async function takeHelm(page: Page) {
  await helm(page).click();
  await expect(helm(page)).toHaveText('Leave the helm');
  await expect.poll(() => phase(page)).toBe('clear');
}

interface Seen {
  phase: string | undefined;
  alert: string;
  warning: string;
  error: string;
  storm: string;
  helm: string;
  off: string | null;
}
/**
 * What the page shows, one entry for each change, written down in the page: the error is up for 4 s, and a slow page
 * takes that long to answer a few questions.
 */
const watch = (page: Page) =>
  page.evaluate(() => {
    const text = (selector: string) => document.querySelector(selector)?.textContent ?? '';
    const seen: Seen[] = [];
    Object.assign(window, { seen });
    let last = '';
    const look = () => {
      const button = document.querySelector('[data-helm-button]');
      const mist = document.querySelector('[data-signal] > div');
      const now: Seen = {
        phase: window.__scene3d?.signal?.()?.state().phase,
        alert: text('[data-signal] [role="alert"]'),
        warning: text('[data-warning]'),
        error: text('[data-lost]'),
        storm: mist ? getComputedStyle(mist).opacity : '0',
        helm: button?.textContent ?? '',
        off: button?.getAttribute('aria-disabled') ?? null,
      };
      if (JSON.stringify(now) !== last) seen.push(now);
      last = JSON.stringify(now);
      requestAnimationFrame(look);
    };
    look();
  });
/** The scene's time stands still meanwhile: axe takes longer to look at a slow page than the countdown lasts. */
async function stopped(page: Page, check: () => Promise<void>) {
  await page.evaluate(() => {
    const now = performance.now.bind(performance);
    const frame = window.requestAnimationFrame.bind(window);
    const at = performance.now();
    performance.now = () => at;
    window.requestAnimationFrame = (draw) =>
      frame(() => {
        draw(at);
      });
    Object.assign(window, {
      goOn: () => {
        performance.now = now;
        window.requestAnimationFrame = frame;
      },
    });
  });
  await check();
  await page.evaluate(() => {
    (window as unknown as { goOn: () => void }).goOn();
  });
}
const watched = (page: Page) => page.evaluate(() => (window as unknown as { seen: Seen[] }).seen);

/** At the helm, just past the last buoys, with the next ending picked. */
async function loseIt(page: Page, ending: 'beam' | 'ride' = 'beam') {
  await takeHelm(page);
  await page.evaluate((next) => {
    const hook = window.__scene3d?.signal?.();
    hook?.next(next);
    hook?.put(5);
  }, ending);
  await expect(warning(page)).toBeVisible();
}

test.describe('past the last buoys @dashboard', () => {
  test.describe.configure({ timeout: LONG_MS + 60_000 });
  test.beforeEach(() => {
    test.skip(
      !test.info().project.name.endsWith('-1280'),
      'sets its own viewports; runs in the 1280px project',
    );
  });

  for (const [name, viewport] of sizes)
    test(`counts down, and with motion off cuts back to the bay (${name})`, async ({ page }) => {
      await load(page, viewport);
      await loseIt(page);
      await expect(warning(page)).toContainText('Turn back toward the lighthouse');
      const out = await far(page);
      await watch(page);
      await stopped(page, async () => {
        await expect(warning(page)).toBeVisible();
        await expectNoSeriousA11yViolations(page);
        await expectNoHorizontalOverflow(page);
      });

      await expect(message(page)).toHaveText('Reconnected to sohan-cluster');
      await expect(lost(page)).toHaveCount(0);
      expect(await far(page)).toBeLessThan(out - 20);
      // Whoever had the helm has it again.
      await expect(helm(page)).toHaveText('Leave the helm');
      expect(await steering(page)).toBe(true);

      const seen = await watched(page);
      // The warning is said once: its numbers are for the eyes only.
      const said = seen.map(({ alert }) => alert).filter((alert, i, all) => alert !== all[i - 1]);
      expect(said).toEqual([
        'Losing connection to sohan-cluster. Turn back toward the lighthouse.',
        '',
        ERROR,
        '',
      ]);
      const error = seen.filter(({ phase: at }) => at === 'lost');
      expect(error.at(-1)?.error).toContain(ERROR);
      // React may be a frame behind the scene; by the time the error is typed it isn't.
      const typed = error.filter(({ alert }) => alert === ERROR);
      expect(typed.map(({ helm: name, off }) => [name, off])).toEqual(
        typed.map(() => ['Leave the helm', 'true']),
      );
      // No fog for whoever asked for less motion.
      expect(new Set(seen.map(({ storm }) => storm))).toEqual(new Set(['0']));
    });

  test('comes back once the ship sails home, by a command', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await load(page, DESK);
    await loseIt(page);
    await watch(page);
    // From the list of objects: there's no prompt at the helm (#359).
    const mumbai = page.locator('[role="toolbar"][aria-label="Scene objects"] [data-object="node:mumbai"]');
    await mumbai.focus();
    // With half of it gone there's something to see coming back.
    await expect.poll(async () => (await signal(page))?.left).toBeLessThan(6);
    await mumbai.press('Enter');
    await expect(message(page)).toHaveText('Connection to sohan-cluster restored');
    await expect(warning(page)).toHaveCount(0);
    expect(await steering(page)).toBe(false);
    const seen = await watched(page);
    expect(seen.some(({ warning: text }) => text.includes('Signal coming back, keep going'))).toBe(true);
    expect(seen.every(({ phase: at }) => at === 'losing' || at === 'clear')).toBe(true);
  });

  test('the whale carries the ship, whatever is pressed, and gives the helm back', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await load(page, DESK);
    await loseIt(page, 'ride');
    // Further out, or it would come back by itself.
    await page.keyboard.down('w');
    await expect.poll(() => phase(page), FRAMED).toBe('ride');
    await page.keyboard.down('ArrowLeft');
    await page.keyboard.down('Shift');
    // Checked in the page: every frame of the ride, the ship is on the straight line home, and the helm is off.
    const off = await page.evaluate(async () => {
      const scene = window.__scene3d;
      const spots: { x: number; z: number; turn: number }[] = [];
      const button = document.querySelector<HTMLElement>('[data-helm-button]');
      const enabled: string[] = [];
      while (scene?.signal?.()?.state().phase === 'ride') {
        const [x = 0, , z = 0] = scene.ship?.() ?? [];
        spots.push({ x, z, turn: scene.heading?.() ?? 0 });
        button?.click();
        if (scene.signal()?.state().phase === 'ride' && button?.getAttribute('aria-disabled') !== 'true')
          enabled.push(button?.textContent ?? '');
        await new Promise((next) => requestAnimationFrame(next));
      }
      const [first, last] = [spots[0], spots.at(-1)];
      if (!first || !last) throw new Error('no ride');
      const [dx, dz] = [last.x - first.x, last.z - first.z];
      const long = Math.hypot(dx, dz);
      return {
        long,
        aside: Math.max(...spots.map(({ x, z }) => Math.abs((x - first.x) * dz - (z - first.z) * dx) / long)),
        turned: Math.max(...spots.map(({ turn }) => Math.abs(turn - first.turn))),
        enabled,
      };
    });
    expect(off.long).toBeGreaterThan(20);
    expect(off.aside).toBeLessThan(0.5);
    expect(off.turned).toBeLessThan(0.1);
    expect(off.enabled).toEqual([]);
    await expect(message(page)).toHaveText('A whale carried you back. Reconnected to sohan-cluster');
    await expect(helm(page)).toHaveText('Leave the helm');
    // The keys held since before count only once they're pressed again.
    const at = await ship(page);
    await still(page);
    expect(await ship(page)).toEqual(at);
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.up('w');
    await page.keyboard.down('w');
    await expect.poll(async () => (await ship(page)).join() !== at.join()).toBe(true);
  });

  test('Esc skips to the end (phone)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await load(page, PHONE);
    await loseIt(page);
    await expect.poll(() => phase(page), FRAMED).toBe('lost');
    await page.keyboard.press('Escape');
    await expect(message(page)).toHaveText('Reconnected to sohan-cluster');
    expect(await signal(page)).toMatchObject({ phase: 'clear', left: 10 });
    await expect(helm(page)).toHaveText('Leave the helm');
    await page.keyboard.press('Escape');
    await expect(helm(page)).toHaveText('Take the helm');
  });

  for (const [name, viewport] of sizes)
    test(`fades the header and the buttons with the picture, and changes no words (${name}) (#410)`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await load(page, viewport);
      await loseIt(page);
      // From inside the page: the fade takes half a second.
      const seen = await page.evaluate(async () => {
        const parts = ['h1', 'header nav a', '[data-helm-button]', '[data-slot="view"] button'];
        /** How much of it shows, with all that it's in. */
        const shows = (selector: string) => {
          let el = document.querySelector(selector);
          if (!el) throw new Error(`no ${selector}`);
          if (getComputedStyle(el).visibility !== 'visible') return 0;
          let share = 1;
          for (; el; el = el.parentElement) share *= Number(getComputedStyle(el).opacity);
          return share;
        };
        const words = () => document.querySelector('[data-helm-button]')?.textContent ?? '';
        const reached = () =>
          [...document.querySelectorAll<HTMLElement>('header nav a, [data-helm-button]')].filter((el) => {
            const box = el.getBoundingClientRect();
            const at = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
            el.focus();
            return el.contains(at) || document.activeElement === el;
          }).length;
        const all: { phase: string; time: number; shown: number[]; words: string; reached: number }[] = [];
        for (;;) {
          const at = window.__scene3d?.signal?.()?.state();
          if (at?.phase === 'clear') return all;
          if (at && at.phase !== 'losing')
            all.push({
              phase: at.phase,
              time: at.time,
              shown: parts.map(shows),
              words: words(),
              reached: document.documentElement.dataset.connection ? reached() : -1,
            });
          await new Promise((next) => requestAnimationFrame(next));
        }
      });
      expect(new Set(seen.map(({ words }) => words))).toEqual(new Set(['Leave the helm']));
      expect(new Set(seen.map(({ reached }) => reached))).toEqual(new Set([0]));
      // Gone when the dark has closed, and on the way down before that.
      const late = seen.filter(({ phase, time }) => phase !== 'lost' || time > 0.6);
      expect(late.length).toBeGreaterThan(0);
      expect(late.filter(({ shown }) => shown.some((share) => share > 0))).toEqual([]);
      for (const { shown, time } of seen.filter(
        ({ phase, time: at }) => phase === 'lost' && at > 0.3 && at < 0.5,
      ))
        expect(Math.max(...shown), `after ${String(time)} s`).toBeLessThan(0.9);
      await expect(message(page)).toHaveText('The lighthouse found you. Reconnected to sohan-cluster');
      await expect(helm(page)).toHaveText('Leave the helm');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await helm(page).focus();
      await expect(helm(page)).toBeFocused();
    });

  for (const [name, viewport] of sizes)
    test(`leaves only the harbor on the page until the ship is back (${name})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await load(page, viewport);
      await loseIt(page);
      const [title, chips] = [
        page.getByRole('heading', { level: 1 }),
        page.getByRole('navigation', { name: 'Commands' }),
      ];
      await expect(title).toBeVisible();
      await helm(page).focus();
      // From inside the page: each phase is short, and a slow page takes long to answer.
      const { all: seen, stays } = await page.evaluate(async () => {
        const shows = (selector: string) => {
          const el = document.querySelector(selector);
          return el !== null && getComputedStyle(el).visibility === 'visible';
        };
        const all: { phase: string; ui: boolean; harbor: boolean; covered: boolean; focus: string }[] = [];
        const now = () => window.__scene3d?.signal?.()?.state();
        // What doesn't fade in at the end, read as it starts: on a slow page it's over by the next frame.
        const stays = new Promise<string[]>((tell) => {
          const root = document.documentElement;
          new MutationObserver(() => {
            if (root.dataset.connection !== 'back') return;
            const fading = document
              .getAnimations()
              .filter((one) => one instanceof CSSAnimation && one.animationName === 'page-back')
              .map((one) => (one.effect as KeyframeEffect).target);
            const fades = (selector: string) => {
              const el = document.querySelector(selector);
              return el !== null && fading.some((one) => one?.contains(el));
            };
            const parts = ['h1', '[data-helm-button]', 'nav a', '[data-scene-labels]'];
            tell(parts.filter((part) => !fades(part)));
          }).observe(root, { attributeFilter: ['data-connection'] });
        });
        for (;;) {
          const at = now();
          if (at?.phase === 'clear') return { all, stays: await stays };
          const dark = document.querySelector('[data-lost]')?.getBoundingClientRect();
          if (at)
            all.push({
              phase: at.phase === 'lost' && at.time < 1 ? 'closing' : at.phase,
              ui: ['h1', '[data-helm-button]', 'nav a', '[data-dock]'].some(shows),
              harbor: shows('[data-scene3d] canvas'),
              covered: dark?.width === innerWidth && dark.height === innerHeight,
              focus: document.activeElement?.tagName ?? '',
            });
          await new Promise((next) => requestAnimationFrame(next));
        }
      });
      const lostNow = seen.filter(({ phase: at }) => at === 'lost');
      const back = seen.filter(({ phase: at }) => at === 'beam');
      expect(lostNow.length).toBeGreaterThan(0);
      expect(back.length).toBeGreaterThan(0);
      expect([...lostNow, ...back].filter(({ ui, harbor }) => ui || !harbor)).toEqual([]);
      expect(lostNow.some(({ covered }) => covered)).toBe(true);
      expect(new Set(back.map(({ focus }) => focus))).toEqual(new Set(['BODY']));
      expect(stays).toEqual([]);

      await expect(message(page)).toHaveText('The lighthouse found you. Reconnected to sohan-cluster');
      await expect(title).toBeVisible();
      await expect(chips).toBeVisible();
      await expect(lost(page)).toHaveCount(0);
      await expect(helm(page)).toBeFocused();
      expect(await steering(page)).toBe(true);
    });
});

test.describe('the message in the bottle @dashboard', () => {
  test.describe.configure({ timeout: LONG_MS + 60_000 });
  test.beforeEach(() => {
    test.skip(
      !test.info().project.name.endsWith('-1280'),
      'sets its own viewports; runs in the 1280px project',
    );
  });

  for (const [name, viewport] of sizes)
    test(`opens from the object list, and gives the focus back (${name})`, async ({ page }) => {
      await load(page, viewport);
      await row(page).focus();
      await page.keyboard.press('Enter');
      await expect(note(page)).toBeFocused();
      await expect(note(page)).toHaveCSS('outline-style', 'solid');
      await expectNoSeriousA11yViolations(page, { targetSize: true });
      await expectNoHorizontalOverflow(page);
      await page.keyboard.press('Escape');
      await expect(note(page)).toHaveCount(0);
      await expect(row(page)).toBeFocused();
      // Reading it goes nowhere.
      expect(await page.evaluate(() => window.__scene3d?.state?.().selected)).toBeUndefined();
    });

  for (const [width, height] of [
    [320, 568],
    [844, 390],
  ] as const)
    test(`fits a short screen, buttons and all (${String(width)}x${String(height)})`, async ({ page }) => {
      await load(page, { width, height });
      await row(page).focus();
      await page.keyboard.press('Enter');
      await expect(note(page)).toBeFocused();
      for (const name of ['Write back', 'Close'])
        await expect(note(page).getByRole('button', { name })).toBeInViewport({ ratio: 1 });
      // The paper ends over the row of buttons (#359).
      const [paper, buttons] = [await note(page).boundingBox(), await helm(page).boundingBox()];
      if (!paper || !buttons) throw new Error('no box');
      expect(paper.y + paper.height).toBeLessThanOrEqual(buttons.y);
      await page.keyboard.press('Escape');
      await expect(helm(page)).toBeVisible();
      await expect(row(page)).toBeFocused();
    });

  for (const [name, viewport] of sizes)
    test(`leaves the ship beside it while a visitor writes back (${name})`, async ({ page }) => {
      await load(page, viewport);
      await takeHelm(page);
      const near = await page.evaluate(() => {
        const [x = NaN, y = NaN, z = NaN] = window.__scene3d?.bay?.()?.finds.bottle.near ?? [];
        window.__scene3d?.signal?.()?.put([x, y, z]);
        return [x, z] as const;
      });
      const away = () =>
        page.evaluate(([x, z]) => {
          const at = window.__scene3d?.ship?.() ?? [NaN, 0, NaN];
          return Math.hypot(at[0] - x, at[2] - z);
        }, near);
      const form = page.locator('form', { has: page.getByRole('button', { name: 'kubectl apply' }) });
      const writeBack = async () => {
        await note(page).getByRole('button', { name: 'Write back' }).click();
        await expect(form).toBeVisible();
        await still(page);
        expect(await away()).toBeLessThan(10);
      };
      await page.getByRole('button', { name: 'Read the message in the bottle' }).click();
      await writeBack();
      // Still at the helm, to sail on once it's written.
      expect(await steering(page)).toBe(true);
      await page
        .locator('[data-details]')
        .getByRole('button', { name: /^(Hide|Close)$/ })
        .click();
      // The form has its own button in the header (#385).
      await expect(form).toBeHidden();
      await expect(page.getByRole('button', { name: 'Show details' })).toHaveCount(0);
      await helm(page).click();
      await expect(helm(page)).toHaveText('Take the helm');
      await row(page).focus();
      await page.keyboard.press('Enter');
      await writeBack();
      // A list selects nothing either.
      await (await chip(page, 'Experience')).click();
      await expect(form).toHaveCount(0);
      await still(page);
      expect(await away()).toBeLessThan(10);
    });

  for (const [name, viewport] of sizes)
    test(`is read beside it at the helm, by button, key, and click (${name})`, async ({ page }) => {
      await load(page, viewport);
      await takeHelm(page);
      await page.keyboard.press('Shift');
      await expect(page.locator(':focus-visible')).toHaveCount(0);
      await page.evaluate(() => {
        const near = window.__scene3d?.bay?.()?.finds.bottle.near;
        if (near) window.__scene3d?.signal?.()?.put([...near]);
      });
      const read = page.getByRole('button', { name: 'Read the message in the bottle' });
      await expect(read).toBeVisible();
      await read.click();
      await expect(note(page)).toBeVisible();
      await expect(read).toHaveCount(0);
      const closed = async () => {
        await expect(note(page)).toHaveCount(0);
        // A key to steer draws no ring around my name, or anything else.
        await page.keyboard.press('Shift');
        await expect(page.locator(':focus-visible')).toHaveCount(0);
      };
      await note(page).getByRole('button', { name: 'Close' }).click();
      await closed();
      await page.keyboard.press('e');
      await expect(note(page)).toBeVisible();
      await note(page).getByRole('button', { name: 'Close' }).click();
      await closed();
      await page.keyboard.press('e');
      await expect(note(page)).toBeVisible();
      // Esc closes the paper first, not the helm.
      await page.keyboard.press('Escape');
      await closed();
      expect(await steering(page)).toBe(true);
      await helm(page).click();
      await expect(helm(page)).toHaveText('Take the helm');
      const { x, y } = await spotOf(page, 'bottle');
      await page.mouse.click(x, y);
      await expect(note(page)).toBeVisible();
      await note(page).getByRole('button', { name: 'Write back' }).click();
      await expect(note(page)).toHaveCount(0);
      await expect(page.locator('[data-details] form')).toBeVisible();
    });
});
