import { readdirSync } from 'node:fs';

import {
  chip,
  expectHydrated,
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  finishLoading,
} from '../support/checks';
import { test } from '../support/fixtures';
import { landed, LOAD_MS, LONG_MS, patient as expect } from '../support/scene';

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
  const input = page.getByRole('combobox', { name: 'Command' });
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
  // At 2560 wide a slow runner draws a frame in 2 s and more, and each key press and each check waits for one.
  test.describe.configure({ timeout: LONG_MS });
  test.beforeEach(() => {
    test.skip(
      !test.info().project.name.endsWith('-1280'),
      'sets its own viewports; runs in the 1280px project',
    );
  });

  /** Opens the 3D scene at this size. */
  const open3D = async (page: Page, viewport: (typeof SIZES)[number]) => {
    await page.addInitScript(() => {
      window.__software3d = true;
    });
    await page.setViewportSize(viewport);
    await page.goto('./');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    const stage = stageOf(page);
    await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: LOAD_MS });
    await expect(stage).toHaveAttribute('data-renderer', 'webgl');
    return stage;
  };

  for (const viewport of SIZES) {
    const size = `${String(viewport.width)}x${String(viewport.height)}`;

    // Two tests: axe takes seconds a state at the largest size, and in one they took most of a test's 30 s.
    test(`3D scene at ${size}`, async ({ page }) => {
      const stage = await open3D(page, viewport);
      await expectNoHorizontalOverflow(page);
      await expectNoSeriousA11yViolations(page);

      // The keyboard object list shows as a strip when it takes focus.
      await stage.getByRole('toolbar', { name: 'Scene objects' }).getByRole('button').first().focus();
      await expectNoSeriousA11yViolations(page);
    });

    test(`a pod, its room, and a lost 3D scene at ${size}`, async ({ page }) => {
      const stage = await open3D(page, viewport);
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

// Stage 5 sign-off (#211): axe on every page at 320, 375, 768, 1024, 1280, 2560 and 200% zoom, with
// motion off and on. The config reduces motion for every test, so each test checks the page as it
// loads, then turns motion on and reloads. A reload runs no page transition, so on `/` the motion-on
// pass skips the arrival and, where the prompt shows, runs a command so the terminal and panel fade, then
// checks once the fades have ended. On `/` this checks whichever renderer the browser gets; 3D and 2D
// at each size run above and in phone.spec.ts.
const PAGE_SIZES = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 768, height: 1024 },
  { width: 1024, height: 700 },
  { width: 1280, height: 800 },
  { width: 2560, height: 1440 },
  // 1280x800 at 200% zoom.
  { width: 640, height: 400 },
];

const NOT_FOUND = /^Failed to load resource: the server responded with a status of 404/;

const PAGES = [
  { name: 'home', path: '' },
  { name: 'plain view', path: 'plain/' },
  { name: 'updates', path: 'updates/' },
  { name: 'a project', path: 'projects/deployment-gating-bot/' },
  { name: 'an update', path: 'updates/launched-asktrace/' },
  { name: 'contact thanks', path: 'contact/thanks/' },
  { name: 'privacy', path: 'privacy/' },
  { name: 'not found', path: 'no/such/page/' },
];

/**
 * How long `settle()` waits. On CI's WebKit, the 3D scene drawn in software at 2560 holds the page so
 * long that new transitions wait 17 to 30 s to start (#233; at once with the 2D map). They do end, so
 * the wait covers that twice over instead of checking contrast mid-fade.
 */
const SETTLE_MS = 60_000;

/** Waits out every animation that ends (fades, reveals); endless ones (a cursor blink) don't count. */
async function settle(page: Page) {
  // Names what still runs when the wait ends, and how many frames the page drew meanwhile, so a
  // CI-only failure can be diagnosed from the log alone (#233).
  const { running, drawn } = await page.evaluate(async (wait) => {
    const ending = document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity);
    const done = Promise.all(ending.map((animation) => animation.finished.catch(() => undefined)));
    const late = new Promise<void>((resolve) => {
      setTimeout(resolve, wait);
    });
    let frames = 0;
    const count = () => {
      frames += 1;
      requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
    const from = document.timeline.currentTime;
    await Promise.race([done, late]);
    const renderer = document.querySelector('[data-renderer]')?.getAttribute('data-renderer');
    return {
      running: ending
        .filter((animation) => animation.playState !== 'finished' && animation.playState !== 'idle')
        .map((animation) => {
          const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
          const name =
            animation instanceof CSSAnimation ? animation.animationName : animation.constructor.name;
          return `${name} on <${target?.tagName.toLowerCase() ?? '?'} class="${(target?.getAttribute('class') ?? '').slice(0, 60)}"> ${animation.playState} at ${String(animation.currentTime)}, start ${String(animation.startTime)}, pending ${String(animation.pending)}`;
        }),
      drawn: `${String(ending.length)} animations, ${String(frames)} frames, timeline ${String(from)} to ${String(document.timeline.currentTime)}, hidden ${String(document.hidden)}, renderer ${String(renderer)}`,
    };
  }, SETTLE_MS);
  expect(running, `animations still running when settle() gave up (${drawn})`).toEqual([]);
}

/**
 * Motion on `/`: the arrival is a different picture each moment (it has its own axe checks, arrival.spec.ts), so Esc
 * ends it; then a command (where the prompt shows) makes the terminal result and the panel view fade in.
 */
async function motionOnHome(page: Page) {
  await page.keyboard.press('Escape');
  await landed(page);
  const input = page.getByRole('combobox', { name: 'Command' });
  if (await input.isVisible()) await run(page, 'kubectl get nodes');
}

async function load(page: Page, path: string, motion: boolean) {
  // Proof that the pass ran with the motion setting it names.
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: no-preference)').matches)).toBe(
    motion,
  );
  if (path === '') await expectHydrated(page);
  await finishLoading(page);
  // With motion on, `/` settles after motionOnHome() ends the arrival, whose
  // frames take long on CI's software rendering (WebKit at 2560).
  if (!(motion && path === '')) await settle(page);
}

test.describe('accessibility of every page', () => {
  test.beforeEach(() => {
    test.skip(
      !test.info().project.name.endsWith('-1280'),
      'sets its own viewports; runs in the 1280px project',
    );
  });

  for (const { name, path } of PAGES) {
    test.describe(name, () => {
      if (path.startsWith('no/')) test.use({ expectedConsoleError: NOT_FOUND });

      for (const viewport of PAGE_SIZES) {
        const size = `${String(viewport.width)}x${String(viewport.height)}`;

        test(`${name} at ${size}, motion off and on`, async ({ page }) => {
          // CI's WebKit draws `/` slowly in software at the larger sizes (the arrival, then a command),
          // and the motion-on pass may wait out SETTLE_MS (#233).
          if (path === '') test.setTimeout(240_000);
          await page.setViewportSize(viewport);
          await page.goto(`./${path}`);
          await load(page, path, false);
          await expectNoHorizontalOverflow(page);
          await expectNoSeriousA11yViolations(page);

          await page.emulateMedia({ reducedMotion: 'no-preference' });
          await page.reload();
          await load(page, path, true);
          if (path === '') {
            await motionOnHome(page);
            await settle(page);
          }
          await expectNoHorizontalOverflow(page);
          await expectNoSeriousA11yViolations(page);
        });
      }
    });
  }

  // Every project and update page the build has, read from the build so a new one is never missed.
  for (const kind of ['projects', 'updates'] as const) {
    test(`every ${kind.slice(0, -1)} page at 1280x800, motion on`, async ({ page }) => {
      const slugs = readdirSync(`dist/${kind}`, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);
      expect(slugs.length).toBeGreaterThan(0);
      test.setTimeout(slugs.length * 15_000);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      for (const slug of slugs) {
        await test.step(slug, async () => {
          await page.goto(`./${kind}/${slug}/`);
          await load(page, `${kind}/${slug}/`, true);
          await expectNoHorizontalOverflow(page);
          await expectNoSeriousA11yViolations(page);
        });
      }
    });
  }
});

// The accessibility audit (#264, docs/audits/accessibility.md): each list and describe view by its `?run=`
// link, at phone sizes, 200% zoom, and the desk. Axe leaves target size (WCAG 2.5.8) off by default.
// It's on here where links have a window of their own; at desk sizes they sit in lines of terminal text,
// which set their height (the rule's inline exception).
const VIEWS = [
  'kubectl get ns',
  'kubectl describe ns projects',
  'kubectl get deploy',
  'kubectl describe deploy asktrace',
  'kubectl get all',
  'kubectl get secrets',
  'kubectl get badges',
  'kubectl get certificates',
  'kubectl describe pod asktrace',
  'kubectl logs updates',
];
const VIEW_SIZES = [
  { width: 320, height: 568 },
  { width: 640, height: 400 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];

test.describe('accessibility of the command views', () => {
  test.use({ webgl: false });
  test.beforeEach(() => {
    test.skip(
      !test.info().project.name.endsWith('-1280'),
      'sets its own viewports; runs in the 1280px project',
    );
  });

  for (const viewport of VIEW_SIZES) {
    test(`command views at ${String(viewport.width)}x${String(viewport.height)}`, async ({ page }) => {
      test.setTimeout(VIEWS.length * 15_000);
      await page.setViewportSize(viewport);
      for (const view of VIEWS) {
        await test.step(view, async () => {
          await page.goto(`./?run=${encodeURIComponent(view)}`);
          await load(page, '', false);
          await expect(output(page)).toContainText(`$ ${view}`);
          await expectNoHorizontalOverflow(page);
          await expectNoSeriousA11yViolations(page, { targetSize: viewport.width < 900 });
        });
      }
    });
  }

  test("the details window's buttons stay whole with wider text (WCAG 1.4.12)", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./?run=kubectl%20describe%20pod%20asktrace');
    await load(page, '', false);
    // The rule's own spacing, set from the page as a visitor's extension would.
    await page.evaluate(() => {
      for (const element of document.querySelectorAll<HTMLElement>('body *')) {
        element.style.setProperty('line-height', '1.5', 'important');
        element.style.setProperty('letter-spacing', '0.12em', 'important');
        element.style.setProperty('word-spacing', '0.16em', 'important');
      }
    });
    const details = page.getByRole('region', { name: 'Details' });
    for (const name of ['Previous', 'Next', 'Close']) {
      const box = await details.getByRole('button', { name }).boundingBox();
      expect(box?.height, name).toBeLessThan(40);
      expect((box?.x ?? 0) + (box?.width ?? 999), name).toBeLessThanOrEqual(320);
    }
    await expectNoHorizontalOverflow(page);
  });

  // 1280 wide at 400% zoom is 320 wide and short, so it counts as landscape (WCAG 1.4.10).
  for (const height of [200, 256]) {
    test(`the details window keeps its width at 400% zoom (320x${String(height)})`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height });
      await page.goto('./?run=kubectl%20describe%20pod%20asktrace');
      await load(page, '', false);
      const details = page.getByRole('region', { name: 'Details' });
      await expect(details).toBeVisible();
      expect((await details.boundingBox())?.width).toBeGreaterThan(290);
      const next = details.getByRole('button', { name: 'Next' });
      expect((await next.boundingBox())?.height).toBeLessThan(40);
      await expectNoHorizontalOverflow(page);
      await expectNoSeriousA11yViolations(page, { targetSize: true });
    });
  }
});

// Stage 6 sign-off (#231): axe on `/` while a game sequence plays and once it ends, motion off and on,
// at 320, 768, and 1280. Break something crashes a pod and Self-heal heals it (#256), at every size.
// With motion off the heal ends at once, so that pass checks the end only. The 2D map draws here:
// software 3D on CI's WebKit can hold new fades for longer than Terminating lasts (#233), and axe reads
// the DOM (terminal, panel, pill, map), not the canvas. Phones show the lines in their window, so they
// are read from the terminal's DOM with a CSS locator. This is the production build, with no `__game`
// to seed the pick, so the crashed pod is read from the chaos line.
const GAME_SIZES = [
  { width: 320, height: 568 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];
const HEALED = 'the controller recreated it: self-healing';
const output = (page: Page) => page.locator('[aria-label="Terminal output"]');
const phase = (page: Page, slug: string) =>
  page.locator(`[data-cluster-map] [data-object="pod:${slug}"]:visible`);

/** Clicks Break something and returns the pod it crashed, once its map pod shows it. */
async function breakOne(page: Page): Promise<string> {
  await (await chip(page, 'Break something')).click();
  await expect(output(page)).toContainText('is in CrashLoopBackOff');
  const text = (await output(page).textContent()) ?? '';
  const slug = /chaos: (\S+) is in CrashLoopBackOff/.exec(text)?.[1] ?? '';
  await expect(phase(page, slug)).toHaveAttribute('data-phase', 'crashloopbackoff');
  return slug;
}

test.describe('accessibility of the game on home', () => {
  test.use({ webgl: false });
  test.beforeEach(() => {
    test.skip(
      !test.info().project.name.endsWith('-1280'),
      'sets its own viewports; runs in the 1280px project',
    );
  });

  for (const viewport of GAME_SIZES) {
    const size = `${String(viewport.width)}x${String(viewport.height)}`;

    test(`home mid-sequence and after at ${size}, motion off and on`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize(viewport);
      await page.goto('./');
      await load(page, '', false);
      let slug = await breakOne(page);
      await (await chip(page, 'Self-heal')).click();
      await expect(output(page)).toContainText(HEALED);
      await expect(phase(page, slug)).toHaveAttribute('data-phase', 'running');
      await settle(page);
      await expectNoHorizontalOverflow(page);
      await expectNoSeriousA11yViolations(page);

      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.reload();
      await load(page, '', true);
      await motionOnHome(page);
      await settle(page);
      slug = await breakOne(page);
      await settle(page);
      await (await chip(page, 'Self-heal')).click();
      await expect(output(page)).toContainText(`pod "${slug}" deleted`);
      await expect(phase(page, slug)).toHaveAttribute('data-phase', 'terminating');
      // Mid-heal: Terminating lasts its four packets, about 3.4 s; the fades end well before.
      await settle(page);
      await expect(output(page)).not.toContainText(HEALED);
      await expectNoSeriousA11yViolations(page);

      await expect(output(page)).toContainText(HEALED, { timeout: 15_000 });
      await expect(phase(page, slug)).toHaveAttribute('data-phase', 'running');
      await settle(page);
      await expectNoHorizontalOverflow(page);
      await expectNoSeriousA11yViolations(page);
    });
  }
});

// Stage 8's audit (#315): what it found on the finished harbor. All on the 2D map, which draws at any size without WebGL.
test.describe('what the audit of the harbor found', () => {
  test.use({ webgl: false });
  test.beforeEach(() => {
    test.skip(
      !test.info().project.name.endsWith('-1280'),
      'sets its own viewports; runs in the 1280px project',
    );
  });

  for (const [width, height] of [
    [1280, 800],
    [375, 812],
  ] as const)
    test(`the buttons at the bottom show the whole ring at ${String(width)} (WCAG 2.4.7)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto('./');
      await load(page, '', false);
      const button = page.locator('[data-explore]');
      await button.focus();
      // A key first: a ring shows for the keyboard only.
      await page.keyboard.press('Shift+Tab');
      await button.focus();
      await expect(button).toHaveCSS('outline-style', 'solid');
      // The plate cuts off what sticks out, so the ring has to lie inside.
      await expect(button).toHaveCSS('outline-offset', '-2px');
      // The header's plate cuts nothing off, and a light ring inside the orange `Contact` couldn't be seen.
      const contact = page.locator('[data-scene-header]').getByRole('link', { name: 'Contact' });
      await contact.focus();
      await expect(contact).toHaveCSS('outline-style', 'solid');
      await expect(contact).toHaveCSS('outline-offset', '2px');
    });

  test('the flat plunger has a ring that shows on the water (WCAG 2.4.7)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await load(page, '', false);
    const plunger = page.locator('a.plunger:visible');
    await page.keyboard.press('Shift');
    await plunger.focus();
    const [ring, light] = await plunger.evaluate((link) => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--accent-soft)';
      document.body.append(probe);
      const colors = [
        getComputedStyle(link.querySelector('.hit') ?? link).stroke,
        getComputedStyle(probe).color,
      ];
      probe.remove();
      return colors;
    });
    expect(ring).toBe(light);
  });

  test('a pod that a skill filter dims shows its name and its ring in full (WCAG 1.4.3, 2.4.7)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`./?run=${encodeURIComponent('kubectl get pods -l skill=python')}`);
    await load(page, '', false);
    const pod = page.locator('a[data-dimmed][data-object="pod:huskyhub"]:visible');
    await page.keyboard.press('Shift');
    await pod.focus();
    /** What is left of an element's own color, with all that it's in. */
    const shows = (selector: string) =>
      pod
        .locator(selector)
        .first()
        .evaluate((element) => {
          let opacity = 1;
          for (let up: Element | null = element; up; up = up.parentElement)
            opacity *= Number(getComputedStyle(up).opacity);
          return opacity;
        });
    await expect(pod.locator('.tip')).toBeVisible();
    expect(await shows('.tip')).toBe(1);
    expect(await shows('.hit')).toBe(1);
    // The dimming is the filter's message, so the pod itself keeps it.
    expect(await shows('.shape')).toBe(0.25);
    // One that stands on another, or waits, has its ring on itself.
    await pod.evaluate((link) => {
      link.setAttribute('data-top', '');
    });
    expect(await shows('.shape')).toBe(1);
  });
});

test.describe('the arrival card at 400% zoom (#315)', () => {
  test.use({ webgl: false, card: true });
  test.beforeEach(() => {
    test.skip(
      !test.info().project.name.endsWith('-1280'),
      'sets its own viewports; runs in the 1280px project',
    );
  });

  for (const height of [200, 256])
    test(`every button can be seen and pressed at 320x${String(height)} (WCAG 1.4.10, 2.4.11)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height });
      await page.goto('./');
      await load(page, '', false);
      const card = page.getByRole('region', { name: 'Arrival card' });
      await expect(card).toBeVisible();
      await expect(card).toHaveCSS('translate', /^(none|0px)$/);
      for (const name of ['Close', /^Hiring/, /^Looking around/, /^Here for the kubectl/]) {
        const button = card.getByRole('button', { name });
        await button.focus();
        // Firefox doesn't scroll on to a button that's partly in view, which the rule allows. All of it has to be in reach.
        await expect(button).toBeInViewport();
        await button.scrollIntoViewIfNeeded();
        // The card lies tilted, and WebKit scrolls to where a button would be without that: 3px off at the edge.
        await expect(button).toBeInViewport({ ratio: 0.9 });
        // Nothing lies over it.
        expect(
          await button.evaluate((el) => {
            const { x, y, width, height: tall } = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(x + width / 2, y + tall / 2));
          }),
          String(name),
        ).toBe(true);
      }
      await expectNoHorizontalOverflow(page);
      await expectNoSeriousA11yViolations(page, { targetSize: true });
    });
});
