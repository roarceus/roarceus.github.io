import {
  chip,
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  finishLoading,
  MIN_TARGET,
  unfold,
} from '../support/checks';
import { expect, test } from '../support/fixtures';
import {
  allHere,
  arrivedBefore,
  FRAMED,
  inRoom,
  inTheBay,
  landed,
  LOAD_MS,
  LONG_MS,
  patient,
  screenOf,
  spotOf,
  still,
  steadyTime,
} from '../support/scene';

import type { Page } from '@playwright/test';

// The lazy 3D scene (stage-4 Task 6, ADR 0006): its chunk loads only with WebGL2, at every window
// size (ADR 0008). Everyone else keeps the 2D map and never downloads it.
const SCENE_CHUNK = /\/Scene3D\.[^/]*\.js$/;
/** The last part of the harbor to load. */
const PLUNGER_CHUNK = /\/plunger\.[^/]*\.js$/;

function sceneRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (SCENE_CHUNK.test(new URL(request.url()).pathname)) urls.push(request.url());
  });
  return urls;
}

// The production build (ADR 0009): the 3D chunk loads on `/` and never on the plain view.
test.describe('3D scene in production', () => {
  test('loads the 3D chunk on / only', async ({ page }) => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'runs in the 1280px project');
    // CI has no GPU.
    await page.addInitScript(() => {
      window.__software3d = true;
    });
    const requested = sceneRequests(page);
    await page.goto('plain/');
    await page.waitForLoadState('networkidle');
    expect(requested).toEqual([]);
    await page.goto('./');
    // Without WebGL2 the 2D map stays and the chunk never loads (CI's headless Firefox has none).
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    await expect.poll(() => requested.length).toBeGreaterThan(0);
    await finishLoading(page);
  });
});

test.describe('3D scene loader @dashboard', () => {
  test.beforeEach(async ({ page }) => {
    // CI has no GPU, and phones without one keep the 2D map.
    await page.addInitScript(() => {
      window.__software3d = true;
    });
    test.skip(
      !test.info().project.name.endsWith('-1280'),
      'sets its own viewports; runs in the 1280px project',
    );
  });

  test('never loads the 3D chunk in the plain view', async ({ page }) => {
    const requested = sceneRequests(page);
    await page.goto('plain/');
    await page.waitForLoadState('networkidle');
    expect(requested).toEqual([]);
  });

  for (const viewport of [
    { width: 900, height: 700 },
    { width: 1024, height: 600 },
    { width: 1785, height: 675 },
  ]) {
    test(`shows 3D in a ${String(viewport.width)}x${String(viewport.height)} window`, async ({ page }) => {
      const stage = await drawn(page, viewport);
      await expect(stage).toHaveAttribute('data-renderer', 'webgl');
    });
  }

  test('draws only a few new shader programs a frame while the harbor loads (#411)', async ({ page }) => {
    test.setTimeout(LONG_MS);
    // Software graphics, as on CI, make a program when it's first drawn with: the bay's eleven in one frame took about 4 s.
    await page.addInitScript(() => {
      const fresh: number[] = [];
      Object.assign(window, { fresh });
      const drawn = new Set<WebGLProgram>();
      let program: WebGLProgram | null = null;
      let count = 0;
      const gl = WebGL2RenderingContext.prototype;
      const before = (name: keyof WebGL2RenderingContext, look: (first: WebGLProgram | null) => void) => {
        const call = Reflect.get(gl, name) as (...args: unknown[]) => void;
        Reflect.set(gl, name, function (this: WebGL2RenderingContext, ...args: unknown[]) {
          look(args[0] as never);
          call.apply(this, args);
        });
      };
      before('useProgram', (next) => {
        program = next;
      });
      const draws = () => {
        if (!program || drawn.has(program)) return;
        drawn.add(program);
        count++;
      };
      for (const name of [
        'drawElements',
        'drawArrays',
        'drawElementsInstanced',
        'drawArraysInstanced',
      ] as const)
        before(name, draws);
      const frame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (draw) =>
        frame((now) => {
          count = 0;
          draw(now);
          if (count > 0) fresh.push(count);
        });
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await drawn(page);
    const parallel = await page.evaluate(
      () =>
        !!document.createElement('canvas').getContext('webgl2')?.getExtension('KHR_parallel_shader_compile'),
    );
    test.skip(parallel, 'this browser makes shaders beside the page');
    await allHere(page);
    const fresh = await page.evaluate(() => (window as unknown as { fresh: number[] }).fresh);
    expect(fresh.length).toBeGreaterThan(0);
    // Four of what joins, and one that the harbor itself may need just then.
    expect(Math.max(...fresh)).toBeLessThanOrEqual(5);
  });

  test('loads the scene at 1024x700 with WebGL2 and swaps it in for the 2D map', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 700 });
    const requested = sceneRequests(page);
    await page.goto('./');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    const stage = page.getByRole('region', { name: 'Cluster map' });
    await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: LOAD_MS });
    expect(requested).toHaveLength(1);
    await expect(stage.locator('[data-scene3d] canvas')).toHaveAttribute('aria-hidden', 'true');
    // The scene drew the cluster, so the map fades out and leaves the tab order (Task 7).
    await expect(stage).toHaveAttribute('data-renderer', 'webgl');
    await expect(stage.locator('[data-cluster-map="wide"]')).toBeHidden();
    await expectNoHorizontalOverflow(page);
    expect(await page.evaluate(() => document.scrollingElement?.scrollHeight ?? 0)).toBeLessThanOrEqual(700);
  });

  /**
   * Loses (or restores) the scene's WebGL context, as a GPU reset would. A lost context hands out no
   * extensions, so the restore uses the one kept from the loss.
   */
  async function context(page: Page, action: 'loseContext' | 'restoreContext') {
    await page.evaluate((method) => {
      const kept = window as Window & { __loseContext?: WEBGL_lose_context | null | undefined };
      if (method === 'loseContext') {
        const canvas = document.querySelector<HTMLCanvasElement>('[data-scene3d] canvas');
        kept.__loseContext = canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context');
      }
      kept.__loseContext?.[method]();
    }, action);
  }

  async function run(page: Page, command: string) {
    const input = page.getByRole('combobox', { name: 'Command' });
    await input.fill(command);
    await input.press('Enter');
  }

  /** Runs commands in one visit to the page: each call waits for the frames before it, 11 s a command on a slow runner (#411). */
  const runAtOnce = (page: Page, ...commands: string[]) =>
    page.getByRole('combobox', { name: 'Command' }).evaluate(async (input, lines) => {
      // React's own setter would keep it from seeing the change.
      const value = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
      const rendered = () => new Promise((resolve) => setTimeout(resolve));
      for (const line of lines) {
        value?.set?.call(input, line);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await rendered();
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        await rendered();
      }
    }, commands);

  /** Runs an object's command from the keyboard's list, which is there at the helm too, where the prompt isn't (#359). */
  async function fromList(page: Page, key: string) {
    const row = page.locator(`[role="toolbar"][aria-label="Scene objects"] [data-object="${key}"]`);
    await row.focus();
    await row.press('Enter');
  }

  const sceneState = (page: Page) => page.evaluate(() => window.__scene3d?.state?.());

  test('shows the map and a notice when the context is lost, and the scene again on restore', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    const stage = page.getByRole('region', { name: 'Cluster map' });
    await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: LOAD_MS });
    await context(page, 'loseContext');
    await expect(stage).toHaveAttribute('data-renderer', 'svg');
    await expect(stage.locator('[data-cluster-map="wide"]')).toBeVisible();
    const notice = stage.locator('[data-scene-notice]');
    await expect(notice).toContainText('The 3D view lost its graphics context.');
    await expect(notice.getByRole('button', { name: 'Try 3D again' })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'lost its graphics context' })).toHaveCount(1);
    await context(page, 'restoreContext');
    await expect(stage).toHaveAttribute('data-renderer', 'webgl');
    await expect(notice).toBeHidden();
    await expect(page.getByRole('status').filter({ hasText: '3D view restored.' })).toHaveCount(1);
    await expect(stage.locator('canvas')).toHaveCount(1);
  });

  test('brings the scene back with Try 3D again after a context that never returns', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    const stage = page.getByRole('region', { name: 'Cluster map' });
    await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: LOAD_MS });
    await context(page, 'loseContext');
    // Chrome and Edge draw a canvas without its context white, and WebKit its last picture: the map lies over it (#315).
    await expect(stage).toHaveAttribute('data-renderer', 'svg');
    await expect(stage.locator('canvas')).toBeHidden();
    const retry = stage.getByRole('button', { name: 'Try 3D again' });
    await retry.focus();
    await page.keyboard.press('Enter');
    await expect(stage).toHaveAttribute('data-renderer', 'webgl');
    await expect(stage.locator('[data-scene-notice]')).toBeHidden();
    await expect(stage.locator('canvas')).toHaveCount(1);
  });

  /** Loads the dashboard at 1280x800 with the low-fps check set so any frame rate is low. */
  async function slowScene(page: Page, reducedMotion: 'reduce' | 'no-preference') {
    // The config reduces motion for every test; the check needs motion to measure.
    await page.emulateMedia({ reducedMotion });
    // Under 1000 fps for 200 ms of motion: every machine, as soon as something moves after the arrival.
    await page.addInitScript(() => {
      window.__fpsWatch = { below: 1000, forMs: 200 };
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    const stage = page.getByRole('region', { name: 'Cluster map' });
    await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: LOAD_MS });
    await landed(page);
    return stage;
  }

  test('falls back to the map with a notice when the frame rate stays low, until Try 3D again', async ({
    page,
  }) => {
    const stage = await slowScene(page, 'no-preference');
    // The sea moves: motion to measure. (No command here: its own announcement would replace the notice's.)
    // Frames over half a second late count as a covered window's, so nothing is judged while a busy runner still draws the
    // last parts of the harbor for the first time: with 6 s of those it took 7.4 s.
    await patient(stage).toHaveAttribute('data-renderer', 'svg');
    await expect(stage.locator('[data-cluster-map="wide"]')).toBeVisible();
    const notice = stage.locator('[data-scene-notice]');
    await expect(notice).toContainText('The 3D view was running too slowly.');
    await expect(page.getByRole('status').filter({ hasText: 'running too slowly' })).toHaveCount(1);
    // Unmounted: a slow scene stops drawing.
    await expect(stage.locator('canvas')).toHaveCount(0);
    // A fresh scene reads the limits again: turn the check off so the next motion doesn't fall back.
    await page.evaluate(() => Reflect.deleteProperty(window, '__fpsWatch'));
    await notice.getByRole('button', { name: 'Try 3D again' }).click();
    await expect(stage).toHaveAttribute('data-renderer', 'webgl');
    await expect(notice).toBeHidden();
    await expect(stage.locator('canvas')).toHaveCount(1);
  });

  test('judges the frame rate only once the last part of the harbor is there', async ({ page }) => {
    // The page notes when the harbor showed and when the flat map took over: a slow computer needs longer than the 10 s
    // that the check waits at most just to get to the question, and may be judged by then.
    await page.addInitScript(() => {
      const times: { ready?: number; flat?: number } = {};
      Object.assign(window, { times });
      new MutationObserver(() => {
        if (document.querySelector('[data-scene3d="ready"]')) times.ready ??= performance.now();
        if (times.ready !== undefined && document.querySelector('[data-renderer="svg"]'))
          times.flat ??= performance.now();
      }).observe(document, {
        subtree: true,
        attributes: true,
        attributeFilter: ['data-scene3d', 'data-renderer'],
      });
    });
    let send: () => void = () => undefined;
    const sent = new Promise<void>((resolve) => {
      send = resolve;
    });
    await page.route(PLUNGER_CHUNK, async (route) => {
      await sent;
      await route.continue().catch(() => undefined);
    });
    const stage = await slowScene(page, 'no-preference');
    // Loading is slow on a good computer too: WebKit went to the flat map for it (#315). Give it time to be wrong.
    await page.waitForTimeout(2500);
    const asked = await page.evaluate(() => performance.now());
    send();
    await patient(stage).toHaveAttribute('data-renderer', 'svg');
    const { ready = NaN, flat = NaN } = await page.evaluate(
      () => (window as unknown as { times: { ready?: number; flat?: number } }).times,
    );
    // Not before the last part came, or before those 10 s were about over.
    expect(flat).toBeGreaterThan(Math.min(asked, ready + 9000));
  });

  test('draws sharp again once the harbor is there, after loading made it slow', async ({ page }) => {
    test.setTimeout(LONG_MS);
    // The scene goes back to sharp once: for its last part, or after 10 s without it. A slow runner drew fewer pixels only
    // after those, with nothing left to bring the sharp picture back (#422), so here only the last part can.
    await page.addInitScript(() => {
      const timer = window.setTimeout.bind(window);
      window.setTimeout = ((run: TimerHandler, ms?: number, ...args: unknown[]) =>
        ms === 10_000 ? 0 : timer(run, ms, ...args)) as typeof window.setTimeout;
    });
    // Every frame takes 80 ms at least, as on a busy computer. The page notes each width itself: on CI the scene is sharp
    // again, and drops again, between two questions of the test (#390).
    await page.addInitScript(() => {
      const frame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (draw) =>
        frame((now) => {
          const until = performance.now() + 80;
          while (performance.now() < until);
          draw(now);
        });
      const widths: number[] = [];
      Object.assign(window, { widths });
      new MutationObserver(([change]) => {
        const canvas = change?.target;
        if (canvas instanceof HTMLCanvasElement && canvas.matches('[data-renderer] canvas'))
          widths.push(canvas.width);
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ['width'] });
    });
    let send: () => void = () => undefined;
    const sent = new Promise<void>((resolve) => {
      send = resolve;
    });
    await page.route(PLUNGER_CHUNK, async (route) => {
      await sent;
      await route.continue().catch(() => undefined);
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await arrivedBefore(page);
    await drawn(page);
    /** The widths since it first drew fewer pixels. */
    const since = () =>
      page.evaluate(() => {
        const { widths } = window as unknown as { widths: number[] };
        const full = widths.indexOf(1280);
        const drop = widths.findIndex((width, n) => n > full && width < 1280);
        return full < 0 || drop < 0 ? [] : widths.slice(drop);
      });
    await patient.poll(since).not.toEqual([]);
    send();
    await patient.poll(since).toContain(1280);
  });

  test('judges the frame rate anyway when the last part never comes', async ({ page }) => {
    await page.route(PLUNGER_CHUNK, () => undefined);
    const stage = await slowScene(page, 'no-preference');
    await patient(stage).toHaveAttribute('data-renderer', 'svg');
  });

  test('never counts reduced motion as a low frame rate', async ({ page }) => {
    test.setTimeout(LONG_MS);
    const stage = await slowScene(page, 'reduce');
    await run(page, 'kubectl describe pod asktrace');
    // A slow runner took over 5 s to run it and answer (#421).
    await patient.poll(async () => (await sceneState(page))?.selected).toBe('pod:asktrace');
    // Under reduced motion the describe cuts instead of gliding, so nothing moves and nothing is judged
    // (countsFrame's unit tests cover the rule itself). Give it time to be wrong.
    await allHere(page);
    await page.waitForTimeout(1500);
    await expect(stage).toHaveAttribute('data-renderer', 'webgl');
    await expect(stage.locator('[data-scene-notice]')).toBeHidden();
  });

  test('lights the same objects as the 2D map', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    const stage = page.getByRole('region', { name: 'Cluster map' });
    await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: LOAD_MS });
    // Nothing selected at first (the about panel, #143), as on the map.
    await expect(stage.locator('[data-cluster-map="wide"] [data-object][data-selected]')).toHaveCount(0);
    expect((await sceneState(page))?.selected).toBeUndefined();
    await run(page, 'kubectl describe pod asktrace');
    await expect.poll(async () => (await sceneState(page))?.selected).toBe('pod:asktrace');
    await run(page, 'kubectl get pods -l skill=kafka -n projects');
    const mapDimmed = async () =>
      (
        await stage
          .locator('[data-cluster-map="wide"] [data-object^="pod:"][data-dimmed]')
          .evaluateAll((els) =>
            els.map((el) => (el as HTMLElement).dataset.object?.slice('pod:'.length) ?? ''),
          )
      ).sort();
    await expect.poll(async () => (await sceneState(page))?.dimmed.length ?? 0).toBeGreaterThan(0);
    expect((await sceneState(page))?.dimmed).toEqual(await mapDimmed());
    expect((await sceneState(page))?.dimmed).not.toContain('asktrace');
  });

  const details = (page: Page) => page.getByRole('region', { name: 'Details' });
  /** Presses the details' `Step inside` as a finger or a mouse does, after turning to its page. */
  const pressStepInside = async (page: Page) => {
    const link = details(page).getByRole('link', { name: 'Step inside', exact: true });
    /** Its middle, once it's the thing a finger would touch there: Playwright alone would scroll to a later page. */
    const spot = () =>
      link.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        return element.contains(document.elementFromPoint(x, y)) ? { x, y } : undefined;
      });
    const next = details(page).getByRole('button', { name: 'Next', exact: true });
    await expect(async () => {
      if (await spot()) return;
      await next.click({ timeout: 1000 });
      expect(await spot()).toBeDefined();
    }).toPass(FRAMED);
    const at = await spot();
    if (!at) throw new Error('Step inside is not on the page');
    await page.mouse.click(at.x, at.y);
  };
  /** Waits until the pod shows in the part of the scene the details window leaves free. */
  const expectClear = (page: Page, key: string) =>
    expect(async () => {
      const pod = await screenOf(page, key);
      const scene = await page.locator('[data-scene3d] canvas').boundingBox();
      const cover = await details(page).boundingBox();
      if (!scene || !cover) throw new Error('no box');
      expect(pod.x).toBeGreaterThan(scene.x);
      expect(pod.y).toBeGreaterThan(scene.y);
      expect(pod.x < cover.x || pod.y < cover.y, 'clear of the window').toBe(true);
    }).toPass();

  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [768, 1024],
    [844, 390],
  ] as const) {
    test(`keeps a tapped pod clear of its details at ${String(width)}x${String(height)}`, async ({
      page,
    }) => {
      const stage = await drawn(page, { width, height });
      await expect(stage.locator('[data-cluster-map]:visible')).toHaveCount(0);
      await expectNoSeriousA11yViolations(page);
      const pod = await upClose(page, 'pod:asktrace', 'northeastern');
      await page.mouse.click(pod.x, pod.y);
      await expect(details(page).getByText('describe pod/asktrace')).toBeVisible();
      await expectClear(page, 'pod:asktrace');
      await expectNoHorizontalOverflow(page);
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(height);
      await expectNoSeriousA11yViolations(page);
      await still(page);
      const [camera, open] = [await cameraOf(page), await screenOf(page, 'pod:asktrace')];
      const canvas = await page.locator('[data-scene3d] canvas').boundingBox();
      const cover = await details(page).boundingBox();
      const buttons = await page.locator('[data-dock]').boundingBox();
      if (!canvas || !cover || !buttons) throw new Error('no box');
      await details(page).getByRole('button', { name: 'Close' }).click();
      await expect(details(page)).toBeHidden();
      await still(page);
      // Still selected and seen from the same place: the picture only slides by half of what the window covered.
      expect((await sceneState(page))?.selected).toBe('pod:asktrace');
      expect((await cameraOf(page)).position).toEqual(camera.position);
      const closed = await screenOf(page, 'pod:asktrace');
      // The camera keeps at least 120 px free, however little the window leaves.
      const slide = (size: number, covered: number) => (size - Math.max(120, size - covered)) / 2;
      const beside = width > height;
      const across = beside ? slide(canvas.width, canvas.x + canvas.width - cover.x) : 0;
      // The row of buttons stays, over the scene's bottom (#359).
      const row = slide(canvas.height, canvas.y + canvas.height - buttons.y);
      const down = beside ? 0 : slide(canvas.height, canvas.y + canvas.height - cover.y) - row;
      expect(Math.abs(closed.x - open.x - across)).toBeLessThan(2);
      expect(Math.abs(closed.y - open.y - down)).toBeLessThan(2);
    });
  }

  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [375, 812],
    [812, 375],
  ] as const) {
    test(`keeps a selected name clear of the buttons at ${String(width)}x${String(height)}`, async ({
      page,
    }) => {
      await drawn(page, { width, height });
      /** The buttons over the name, read in one go once the frame after the last change is drawn. */
      const covering = (key: string) =>
        page.evaluate(async (name) => {
          for (let frame = 0; frame < 2; frame += 1)
            await new Promise((done) => {
              requestAnimationFrame(done);
            });
          const label = document.querySelector(`[data-label="${name}"]`);
          if (!label || getComputedStyle(label).visibility === 'hidden') return ['no name'];
          const at = label.getBoundingClientRect();
          return [
            ...document.querySelectorAll('[data-helm] button, [data-group], [data-scene-overlay][data-on]'),
          ]
            .filter((button) => {
              const box = button.getBoundingClientRect();
              return (
                box.width > 1 &&
                at.left < box.right &&
                box.left < at.right &&
                at.top < box.bottom &&
                box.top < at.bottom
              );
            })
            .map((button) => button.textContent.trim());
        }, key);
      for (const key of ['node:northeastern', 'node:mastercontrol', 'pod:asktrace']) {
        await page
          .locator(`[role="toolbar"][aria-label="Scene objects"] [data-object="${key}"]`)
          .evaluate((row: HTMLElement) => {
            row.click();
          });
        await expect(details(page)).toBeVisible();
        await still(page);
        await expect.poll(() => covering(key), { message: `${key}, details open` }).toEqual([]);
        await details(page).getByRole('button', { name: 'Close' }).click();
        await expect(details(page)).toBeHidden();
        await still(page);
        await expect.poll(() => covering(key), { message: `${key}, details closed` }).toEqual([]);
      }
    });
  }

  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [844, 390],
  ] as const) {
    test(`steps inside from the details alone, without typing, at ${String(width)}x${String(height)} (#409)`, async ({
      page,
    }) => {
      const stage = await drawn(page, { width, height });
      await page
        .locator('[role="toolbar"][aria-label="Scene objects"] [data-object="pod:asktrace"]')
        .evaluate((row: HTMLElement) => {
          row.click();
        });
      await expect(details(page)).toBeVisible();
      await still(page);
      await expect(stage.getByRole('button', { name: /^Step inside/ })).toHaveCount(0);
      await pressStepInside(page);
      await inRoom(page, 'asktrace');
    });
  }

  test('tours the islands on a phone: closing the details keeps the ship and the view there', async ({
    page,
  }) => {
    await drawn(page, { width: 375, height: 812 });
    const ship = async () => (await shipOf(page)) ?? [];
    const berth = await ship();
    const ports = [berth];
    for (const island of ['mastercontrol', 'northeastern']) {
      await page
        .locator(`[role="toolbar"][aria-label="Scene objects"] [data-object="node:${island}"]`)
        .evaluate((row: HTMLElement) => {
          row.click();
        });
      await expect(details(page).getByText(`describe node/${island}`, { exact: true })).toBeVisible();
      await still(page);
      const [port, view] = [await ship(), await cameraOf(page)];
      for (const before of ports) expect(port).not.toEqual(before);
      ports.push(port);
      await details(page).getByRole('button', { name: 'Close' }).click();
      await expect(details(page)).toBeHidden();
      await still(page);
      expect((await sceneState(page))?.selected).toBe(`node:${island}`);
      expect(await ship()).toEqual(port);
      expect((await cameraOf(page)).position).toEqual(view.position);
    }
    // `About` takes the camera home, as a second Esc does with a keyboard. The ship stays (#386).
    await (await chip(page, 'About')).click();
    await expect(details(page)).toBeVisible();
    await still(page);
    expect((await sceneState(page))?.selected).toBeUndefined();
    expect(await ship()).toEqual(ports.at(-1));
  });

  test('shows 3D on a phone on its side that is over 900px wide', async ({ browser }) => {
    test.skip(test.info().project.name !== 'chromium-1280', 'needs Chromium to emulate a phone');
    const context = await browser.newContext({
      viewport: { width: 932, height: 430 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__software3d = true;
    });
    await page.goto('./');
    await expect(page.getByRole('region', { name: 'Cluster map' })).toHaveAttribute('data-scene3d', 'ready', {
      timeout: LOAD_MS,
    });
    const pod = await upClose(page, 'pod:asktrace', 'northeastern');
    await page.touchscreen.tap(pod.x, pod.y);
    await expect(details(page).getByText('describe pod/asktrace')).toBeVisible();
    await expectClear(page, 'pod:asktrace');
    await context.close();
  });

  test('keeps the 2D map on a phone with software graphics', async ({ browser }) => {
    test.skip(
      test.info().project.name !== 'chromium-1280',
      'needs Chromium, which names its software renderer',
    );
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
    const page = await context.newPage();
    const requested = sceneRequests(page);
    await page.goto('./');
    await finishLoading(page);
    await page.evaluate(() => new Promise((done) => requestIdleCallback(done)));
    const software = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const debug = gl?.getExtension('WEBGL_debug_renderer_info');
      return debug ? /swiftshader/i.test(String(gl?.getParameter(debug.UNMASKED_RENDERER_WEBGL))) : false;
    });
    test.skip(!software, 'this machine draws with a GPU');
    expect(requested).toEqual([]);
    await expect(page.locator('[data-cluster-map="upright"]')).toBeVisible();
    await context.close();
  });

  test('rearranges when the phone turns, keeping the selection clear of its details', async ({ page }) => {
    const stage = await drawn(page, { width: 390, height: 844 });
    /** Whether an island's middle is in the picture at home: upright it looks past the tower at the newest one (#343). */
    const inView = async (name: string) => {
      const { x } = await screenOf(page, `node:${name}`);
      return x > 0 && x < (page.viewportSize()?.width ?? 0);
    };
    expect(await inView('northeastern')).toBe(true);
    expect(await inView('mastercontrol')).toBe(false);
    const pod = await upClose(page, 'pod:asktrace', 'northeastern');
    await page.mouse.click(pod.x, pod.y);
    await expectClear(page, 'pod:asktrace');
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(async () => (await sceneState(page))?.selected).toBe('pod:asktrace');
    await expectClear(page, 'pod:asktrace');
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(async () => (await sceneState(page))?.selected).toBe('pod:asktrace');
    await expect(stage).toHaveAttribute('data-renderer', 'webgl');
    await expect(stage.locator('canvas')).toHaveCount(1);
    await escapeHome(page);
    await still(page);
    expect(await inView('northeastern')).toBe(true);
    expect(await inView('mastercontrol')).toBe(true);
  });

  // Chromium can stop giving idle time when the window changes while the page loads: about 1 load in 100 then
  // waited 6 s or more for its islands or 3D, until something else repainted (#309).
  test('shows 3D on a phone whose browser never reports an idle moment', async ({ page }) => {
    await page.addInitScript(() => {
      window.requestIdleCallback = (go, options) =>
        options?.timeout === undefined
          ? 0
          : window.setTimeout(() => {
              go({ didTimeout: true, timeRemaining: () => 0 });
            }, options.timeout);
    });
    await drawn(page, { width: 375, height: 812 });
  });

  // The browser can take seconds to give a WebGL context while something else keeps the graphics busy, and the page
  // stands still meanwhile: on CI the command line came 5.5 s late (#400).
  test('shows the command line before it asks for WebGL', async ({ page }) => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'sets its own size');
    await page.addInitScript(() => {
      type GetContext = (this: HTMLCanvasElement, ...args: unknown[]) => unknown;
      const proto = HTMLCanvasElement.prototype;
      const getContext = Reflect.get(proto, 'getContext') as GetContext;
      Reflect.set(proto, 'getContext', function (this: HTMLCanvasElement, ...args: unknown[]) {
        if (args[0] === 'webgl2' && !('promptFirst' in window))
          Object.assign(window, { promptFirst: document.querySelector('[data-dock] input') !== null });
        return getContext.apply(this, args);
      });
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await page.waitForFunction(() => 'promptFirst' in window);
    expect(await page.evaluate(() => Reflect.get(window, 'promptFirst') as unknown)).toBe(true);
  });

  // #189: a desk load that turns into a phone before 3D has drawn ends on 3D alone.
  for (const at of [0, 300, 800]) {
    test(`keeps 3D when the window becomes a phone ${String(at)} ms into the load`, async ({ page }) => {
      // Checked on the blank page first: CI's Firefox has no WebGL2, and its resize during the commit
      // once hung for the whole test timeout (#221) in a test it would skip anyway.
      const webgl2 = await page.evaluate(
        () => document.createElement('canvas').getContext('webgl2') !== null,
      );
      test.skip(!webgl2, 'this browser has no WebGL2 here');
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('./', { waitUntil: 'commit' });
      await page.waitForTimeout(at);
      await page.setViewportSize({ width: 375, height: 812 });
      const stage = page.getByRole('region', { name: 'Cluster map' });
      await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: LOAD_MS });
      // Past the screen watch's 250 ms debounce and a rebuilt scene's first draw.
      await page.waitForTimeout(1500);
      await expect(stage).toHaveAttribute('data-renderer', 'webgl');
      await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: LOAD_MS });
      await expect(stage.locator('[data-scene3d] canvas')).toHaveCount(1);
      await expect(page.locator('[data-cluster-map]:visible')).toHaveCount(0);
      await expect(stage.locator('[data-scene-notice]')).toBeHidden();
    });
  }

  test('keeps the picture where it is when Skills opens over a chosen pod', async ({ page }) => {
    await drawn(page, { width: 390, height: 844 });
    const pod = await screenOf(page, 'pod:asktrace');
    await page.mouse.click(pod.x, pod.y);
    await expectClear(page, 'pod:asktrace');
    await (await chip(page, 'Skills')).click();
    await expect.poll(async () => (await sceneState(page))?.selected).toBeUndefined();
    await expectClear(page, 'pod:asktrace');
  });

  test('opens a ?run= link on a phone with its pod clear of the details', async ({ page }) => {
    await drawn(page, { width: 390, height: 844 }, './?run=kubectl+describe+pod+asktrace');
    await expect(details(page)).toBeVisible();
    await expectClear(page, 'pod:asktrace');
  });

  test('offers 3D again on a phone after a lost context', async ({ page }) => {
    const stage = await drawn(page, { width: 375, height: 667 });
    await context(page, 'loseContext');
    await expect(stage.locator('[data-cluster-map="upright"]')).toBeVisible();
    const retry = stage.getByRole('button', { name: 'Try 3D again' });
    expect((await retry.boundingBox())?.height).toBeGreaterThanOrEqual(MIN_TARGET);
    await expectNoHorizontalOverflow(page);
    await retry.click();
    await expect(stage).toHaveAttribute('data-renderer', 'webgl');
  });

  test('frees its GPU memory every time it unmounts, and leaves one canvas', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    const stage = page.getByRole('region', { name: 'Cluster map' });
    await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: LOAD_MS });
    for (let i = 0; i < 5; i++) {
      await page.evaluate(() => {
        window.__scene3d?.stop();
      });
      await expect(stage.locator('[data-scene3d]')).toHaveCount(0);
      await expect(stage.locator('[data-cluster-map="wide"]')).toBeVisible();
      await page.evaluate(() => {
        window.__scene3d?.start();
      });
      await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: LOAD_MS });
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

  /**
   * Pauses the installed clock just ahead of the page's time. A slow runner can pass that time before the
   * pause lands ("Cannot fast-forward to the past"), so each try reads the time again.
   */
  async function pauseSoon(page: Page, ms: number) {
    await expect(async () => {
      await page.clock.pauseAt(await page.evaluate((ahead) => Date.now() + ahead, ms));
    }).toPass({ intervals: [0] });
  }

  /**
   * Opens the dashboard at `viewport` and waits for the scene, after the arrival where there is one; skips where WebGL2
   * isn't available.
   */
  async function drawn(page: Page, viewport = { width: 1280, height: 800 }, path = './') {
    await page.setViewportSize(viewport);
    await page.goto(path);
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    const stage = page.getByRole('region', { name: 'Cluster map' });
    await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: LOAD_MS });
    await landed(page);
    return stage;
  }

  /**
   * Where a pod shows, from its island: at home the islands are far off, and one container can stand in front of another
   * (#343). Goes there by a tap on the island, and closes the details as a visitor on a phone would.
   */
  const upClose = async (page: Page, key: string, island: string) => {
    const from = await spotOf(page, `node:${island}`, 2);
    await page.mouse.click(from.x, from.y);
    await expect.poll(async () => (await sceneState(page))?.selected).toBe(`node:${island}`);
    const close = details(page).getByRole('button', { name: 'Close' });
    if (await close.isVisible()) await close.click();
    await still(page);
    return spotOf(page, key, 2);
  };
  const cameraOf = async (page: Page) => {
    const camera = await page.evaluate(() => window.__scene3d?.camera?.());
    if (!camera) throw new Error('no camera');
    return camera;
  };
  /**
   * The share of the scene's height the header and the row of buttons leave free: a close view stands back by it, so
   * its object fits between them (#304, #305). The open terminal over the row doesn't count (#359).
   */
  const freeShare = (page: Page) =>
    page.evaluate(() => {
      const scene = document.querySelector('[data-scene3d] canvas')?.getBoundingClientRect();
      const row = document
        .querySelector('[data-group]:not([data-plate]):has([data-slot="view"])')
        ?.getBoundingClientRect();
      const header = document.querySelector('[data-scene-header]')?.getBoundingClientRect();
      const top = Math.max(scene?.top ?? 0, header?.bottom ?? 0);
      return scene && row ? (row.top - top) / scene.height : 1;
    });
  /** Bare ground at the scene's left edge, clear of the cards and of every object. */
  const bareGround = async (page: Page) => {
    const box = await page.locator('[data-scene3d] canvas').boundingBox();
    if (!box) throw new Error('no canvas');
    return { x: box.x + 12, y: box.y + box.height / 2 };
  };
  /**
   * The free spot farthest from every object right now: mid-glide the scene moves, so a fixed spot can have a
   * pod pass under it.
   */
  const emptySpot = async (page: Page) => {
    const box = await page.locator('[data-scene3d] canvas').boundingBox();
    if (!box) throw new Error('no canvas');
    const keys = await page
      // The plunger (#367) may still be loading, and drifts.
      .locator('[data-cluster-map="wide"] [data-object]:not([data-object="plunger"])')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-object') ?? ''));
    const points = await Promise.all(keys.map((key) => screenOf(page, key)));
    const spots = [{ x: box.x + 12, y: box.y + box.height / 2, room: -1 }];
    for (let i = 1; i < 10; i++)
      for (let j = 1; j < 10; j++) {
        const x = box.x + (box.width * i) / 20;
        const y = box.y + (box.height * j) / 16;
        const room = Math.min(...points.map((p) => Math.hypot(p.x - x, p.y - y)));
        spots.push({ x, y, room });
      }
    spots.sort((a, b) => b.room - a.room);
    // The booth and the bottle aren't on the map.
    return page.evaluate((all) => {
      const free = all.find(
        ({ x, y }) =>
          window.__scene3d?.pick?.(x, y) === undefined &&
          document.elementFromPoint(x, y) === document.querySelector('[data-scene3d] canvas'),
      );
      if (!free) throw new Error('no empty spot');
      return free;
    }, spots);
  };
  /** The home view with the terminal open and the details folded, as Esc leaves it after a typed command. */
  const homeAboveTerminal = async (page: Page) => {
    const start = (await cameraOf(page)).distance;
    await unfold(page, 'terminal');
    // The terminal changes nothing about the view, and neither does going home with it open (#359).
    await page.keyboard.press('Escape');
    await arrived(page);
    expect((await cameraOf(page)).distance).toBeCloseTo(start, 3);
    return cameraOf(page);
  };
  /** The home view's distance with both cards open, as a typed command leaves them. */
  const homeBesideCards = async (page: Page) => {
    const start = (await cameraOf(page)).distance;
    await run(page, 'kubectl cluster-info');
    await expect(page.locator('[data-details]')).toBeVisible();
    await arrived(page);
    // Further back only where the details leave the lighthouse island too little width (#359).
    const { distance } = await cameraOf(page);
    expect(distance).toBeGreaterThanOrEqual(start - 0.001);
    return distance;
  };
  /** Checked often, for longer than two heartbeats take (one every 6.5 s), or every check could land on one. */
  const OFTEN = { intervals: [50], timeout: 15_000 };
  /** Goes home by keyboard at any size: on a phone the first Esc closes the details, which keeps the selection. */
  const escapeHome = async (page: Page) => {
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  };
  /** Waits for the camera to arrive, whatever else moves. */
  const arrived = (page: Page) =>
    expect.poll(() => page.evaluate(() => window.__scene3d?.gliding?.() ?? false), FRAMED).toBe(false);
  /** The terminal log's echo of `command` (in the DOM at every width, folded or not; desk shows only the latest). */
  const echo = (page: Page, command: string) =>
    page.locator('[role="log"][aria-label="Terminal output"]').getByText(`$ ${command}`, { exact: true });

  for (const reducedMotion of ['reduce', 'no-preference'] as const) {
    test(`takes clicks from the map the moment it takes over (motion: ${reducedMotion})`, async ({
      page,
    }) => {
      test.setTimeout(LONG_MS);
      await page.emulateMedia({ reducedMotion });
      // What a click on a pod would hit, from the swap on (with motion, from the arrival's end) and for the next frames.
      await page.addInitScript(() => {
        const hits: (string | undefined)[] = [];
        Object.assign(window, { hitsAfterSwap: hits });
        const sample = () => {
          const swapped =
            document.querySelector('[data-renderer="webgl"]') !== null &&
            !document.documentElement.hasAttribute('data-arrival');
          const pod = swapped ? window.__scene3d?.screen?.('pod:asktrace') : undefined;
          if (!pod || hits.length >= 10) return;
          const hit = document.elementFromPoint(pod.x, pod.y);
          hits.push(hit?.closest('[data-cluster-map]') ? 'map' : hit?.tagName);
          requestAnimationFrame(sample);
        };
        new MutationObserver(sample).observe(document, {
          attributes: true,
          attributeFilter: ['data-renderer', 'data-arrival'],
          subtree: true,
        });
      });
      await drawn(page);
      const hits = () =>
        page.evaluate(() => (window as Window & { hitsAfterSwap?: string[] }).hitsAfterSwap ?? []);
      await expect.poll(async () => (await hits()).length, FRAMED).toBe(10);
      expect(new Set(await hits())).toEqual(new Set(['CANVAS']));
    });
  }

  test('runs the describe of a clicked pod, and nothing on a drag', async ({ page }) => {
    await drawn(page);
    const command = 'kubectl describe pod asktrace';
    await expect(echo(page, command)).toHaveCount(0);
    const pod = await spotOf(page, 'pod:asktrace', 1);
    await page.mouse.move(pod.x, pod.y);
    await page.mouse.down();
    await page.mouse.move(pod.x + 120, pod.y + 10, { steps: 8 });
    await page.mouse.up();
    // The drag orbited the camera and ran nothing.
    await expect(echo(page, command)).toHaveCount(0);
    expect((await sceneState(page))?.selected).not.toBe('pod:asktrace');
    await page.keyboard.press('Escape');
    await arrived(page);
    const home = await spotOf(page, 'pod:asktrace', 1);
    await page.mouse.click(home.x, home.y);
    await expect(echo(page, command)).toHaveCount(1);
    await expect.poll(async () => (await sceneState(page))?.selected).toBe('pod:asktrace');
    // A click brings the camera to the pod, as the typed command does.
    const near = 39 / (await freeShare(page));
    await expect.poll(async () => (await cameraOf(page)).distance).toBeCloseTo(near, 1);
  });

  test('still refits the home view after a click on nothing', async ({ page }) => {
    await drawn(page);
    const home = await homeBesideCards(page);
    const ground = await bareGround(page);
    await page.mouse.click(ground.x, ground.y);
    // Beside the details a portrait window is too narrow for the whole lighthouse island, so it's seen from further back.
    await page.setViewportSize({ width: 1024, height: 1366 });
    await expect.poll(async () => (await cameraOf(page)).distance).toBeGreaterThan(home + 2);
  });

  test('finishes a glide that a click on nothing interrupts', async ({ page }) => {
    test.setTimeout(LONG_MS);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await drawn(page);
    await run(page, 'kubectl describe node mastercontrol');
    await expect.poll(async () => (await sceneState(page))?.selected, OFTEN).toBe('node:mastercontrol');
    const ground = await emptySpot(page);
    await page.mouse.click(ground.x, ground.y);
    await arrived(page);
    expect((await sceneState(page))?.selected, 'the click hit nothing').toBe('node:mastercontrol');
    // A glide ends 62 away from a node (further with less room); stopped partway, it is somewhere else.
    expect((await cameraOf(page)).distance).toBeCloseTo(62 / (await freeShare(page)), 0);
  });

  test('shows a clicked control plane component in the details', async ({ page }) => {
    await drawn(page);
    // Its middle can be behind the CKAD flag, which picks within 12 pixels over it (#309).
    const etcd = await spotOf(page, 'component:etcd-control-plane');
    await page.mouse.click(etcd.x, etcd.y);
    const details = page.getByRole('region', { name: 'Details' });
    await expect(
      details.getByText('describe pod/etcd-control-plane -n kube-system', { exact: true }),
    ).toBeVisible();
    await expect(details.getByRole('heading', { name: 'etcd', exact: true })).toBeVisible();
  });

  test('goes back to the about panel on Esc; a click on nothing does nothing', async ({ page }) => {
    const stage = await drawn(page);
    const details = page.getByRole('region', { name: 'Details' });
    const about = details.getByText('cluster-info', { exact: true });
    await run(page, 'kubectl describe pod asktrace');
    await expect.poll(async () => (await sceneState(page))?.selected).toBe('pod:asktrace');
    await arrived(page);
    const ground = await emptySpot(page);
    const close = await cameraOf(page);
    await page.mouse.click(ground.x, ground.y);
    await expect(details.getByText('describe pod/asktrace', { exact: true })).toBeVisible();
    expect((await sceneState(page))?.selected).toBe('pod:asktrace');
    expect((await cameraOf(page)).position).toEqual(close.position);
    await page.keyboard.press('Escape');
    await expect(details).toBeHidden();
    await unfold(page, 'details');
    await expect(about).toBeVisible();
    await expect.poll(async () => (await sceneState(page))?.selected).toBeUndefined();
    await expect(stage.locator('[data-cluster-map="wide"] [data-object][data-selected]')).toHaveCount(0);
  });

  test('reaches every object from the keyboard list and runs its command with Enter', async ({ page }) => {
    // A slow runner took 28 s for the whole list.
    test.setTimeout(LONG_MS);
    const stage = await drawn(page);
    const toolbar = stage.getByRole('toolbar', { name: 'Scene objects' });
    const buttons = toolbar.getByRole('button');
    // The last two come with the booth (#344) and the bay's bottle (#341). The map has neither.
    const extra = ['service:sohan', 'bottle'];
    const afterPods = ['plunger', ...extra];
    await expect(toolbar.locator('[data-object="service:sohan"]')).toHaveCount(1, FRAMED);
    await expect(buttons.last()).toHaveAttribute('data-object', 'bottle', FRAMED);
    // After the booth comes the plunger (#367), which the map has too.
    await expect(toolbar.locator('[data-object="plunger"]')).toHaveCount(1, FRAMED);
    // Hidden from sight until it has focus, one Tab stop, and one button per object on the map.
    expect((await toolbar.boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
    const keysOf = (els: Element[]) => els.map((el) => el.getAttribute('data-object'));
    const mapObjects = await stage.locator('[data-cluster-map="wide"] [data-object]').evaluateAll(keysOf);
    const firstKey = mapObjects[0];
    expect(await buttons.evaluateAll(keysOf)).toEqual([...mapObjects, ...extra]);
    await buttons.first().focus();
    await expect(buttons.first()).toBeFocused();
    expect((await toolbar.boundingBox())?.width ?? 0).toBeGreaterThan(100);
    await expect.poll(async () => (await sceneState(page))?.focused).toBe(firstKey);
    // A pointer passing over the scene doesn't take the outline from the keyboard.
    // On the left, where the details never open over it.
    const pod = await spotOf(page, 'pod:deployment-gating-bot', 1);
    await page.mouse.move(pod.x, pod.y + 1);
    await page.mouse.move(pod.x, pod.y);
    expect((await sceneState(page))?.focused).toBe(firstKey);
    // Walk the whole list with the arrow keys; each step lights its object.
    const count = await buttons.count();
    // Held down, as a visitor would: a press that waits for its own frame took a slow runner past 30 s for the list.
    await Promise.all(Array.from({ length: count - 1 }, () => page.keyboard.down('ArrowRight')));
    await page.keyboard.up('ArrowRight');
    await expect(buttons.last()).toBeFocused();
    for (const _key of afterPods) await page.keyboard.press('ArrowLeft');
    const lastPod = buttons.nth(count - 1 - afterPods.length);
    await expect(lastPod).toBeFocused();
    const last = await lastPod.getAttribute('data-object');
    const slug = last?.startsWith('pod:') ? last.slice('pod:'.length) : undefined;
    expect(slug).toBeDefined();
    await expect.poll(async () => (await sceneState(page))?.focused).toBe(`pod:${String(slug)}`);
    await page.keyboard.press('Enter');
    await expect(echo(page, `kubectl describe pod ${String(slug)}`)).toHaveCount(1);
    await expect.poll(async () => (await sceneState(page))?.selected).toBe(`pod:${String(slug)}`);
    // Tab leaves the list in one press.
    await lastPod.focus();
    await page.keyboard.press('Tab');
    await expect(toolbar.locator(':focus')).toHaveCount(0);
    // The keyboard let go, so the outline goes back to the pod the pointer still rests on.
    await expect.poll(async () => (await sceneState(page))?.focused).toBe('pod:deployment-gating-bot');
  });

  test('keeps the camera above the ground and near the cluster, and Esc resets it', async ({ page }) => {
    const stage = await drawn(page);
    const home = await cameraOf(page);
    const box = await stage.locator('[data-scene3d] canvas').boundingBox();
    if (!box) throw new Error('no canvas');
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // Tilt toward the horizon as far as a drag can (dragging up lowers the camera), then zoom far out.
    await page.mouse.move(middle.x, middle.y + 100);
    await page.mouse.down();
    await page.mouse.move(middle.x, middle.y - 300, { steps: 10 });
    await page.mouse.up();
    await page.mouse.move(middle.x, middle.y);
    for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 400);
    await expect.poll(async () => (await cameraOf(page)).distance).toBeGreaterThan(home.distance);
    const moved = await cameraOf(page);
    expect(moved.polar).toBeLessThanOrEqual(moved.limits.maxPolarAngle + 1e-6);
    expect(moved.polar).toBeGreaterThan(home.polar);
    expect(moved.position[1]).toBeGreaterThan(0);
    expect(moved.distance).toBeLessThanOrEqual(moved.limits.maxDistance + 1e-6);
    // A right-drag doesn't pan (the concept's).
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(middle.x + 600, middle.y + 400, { steps: 10 });
    await page.mouse.up({ button: 'right' });
    expect((await cameraOf(page)).target).toEqual(home.target);
    await page.keyboard.press('Escape');
    await arrived(page);
    const back = await cameraOf(page);
    expect(back.distance).toBeCloseTo(home.distance, 3);
    expect(back.polar).toBeCloseTo(home.polar, 3);
    expect(back.target).toEqual(home.target);
  });

  // The cluster centers in what the cards leave free (#304, ADR 0014).
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 700 },
  ]) {
    test(`keeps the lighthouse island clear of the open cards at ${String(viewport.width)}x${String(viewport.height)}`, async ({
      page,
    }) => {
      const stage = await drawn(page, viewport);
      // Opening the details alone slides the cluster toward the middle of what is left.
      const before = await screenOf(page, 'component:etcd-control-plane');
      const { distance } = await cameraOf(page);
      await unfold(page, 'details');
      await expect
        .poll(async () => (await screenOf(page, 'component:etcd-control-plane')).x)
        .toBeLessThan(before.x - 100);
      expect((await cameraOf(page)).distance, 'a slide, not a zoom').toBeCloseTo(distance, 3);
      // A command home works the view out again: all on the lighthouse island is left of the details, over the buttons.
      // The open terminal lies over the island's shore (#359), and at 1024x700 over some of its parts too.
      // The other islands are around it, some behind the camera (#343).
      await homeBesideCards(page);
      const box = await stage.boundingBox();
      const card = await details(page).boundingBox();
      const terminal = await page.locator('[data-dock]').boundingBox();
      const row = await page
        .locator('[data-group]')
        .filter({ has: page.getByRole('button', { name: 'Hide buttons' }) })
        .last()
        .boundingBox();
      if (!box || !card || !terminal || !row) throw new Error('no box');
      const keys = await stage
        .locator('[data-cluster-map="wide"] [data-object]')
        .evaluateAll((els) =>
          els
            .map((el) => el.getAttribute('data-object') ?? '')
            .filter((key) => /^(component|certificate):|^node:control-plane$/.test(key)),
        );
      expect(keys.length).toBeGreaterThan(5);
      const points = await Promise.all(keys.map((key) => screenOf(page, key)));
      for (const [i, { x, y }] of points.entries()) {
        expect(x, `${String(keys[i])} in from the left`).toBeGreaterThan(box.x);
        expect(x, `${String(keys[i])} left of the details`).toBeLessThan(card.x);
        expect(y, `${String(keys[i])} under the top bar`).toBeGreaterThan(box.y);
        const key = String(keys[i]);
        expect(y, `${key} over the buttons`).toBeLessThan(row.y);
        if (viewport.width >= 1280 && key !== 'node:control-plane')
          expect(y, `${key} over the terminal`).toBeLessThan(terminal.y);
      }
    });
  }

  /** Starts counting the frames on which the motion clock runs. */
  const countMotion = (page: Page) =>
    page.evaluate(() => {
      const counted = window as Window & { __movingFrames?: number };
      counted.__movingFrames = 0;
      const tick = () => {
        if (window.__scene3d?.moving?.()) counted.__movingFrames = (counted.__movingFrames ?? 0) + 1;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  const movingFrames = (page: Page) =>
    page.evaluate(() => (window as Window & { __movingFrames?: number }).__movingFrames ?? 0);

  test('glides the camera to a selected pod and back home', async ({ page }) => {
    test.setTimeout(LONG_MS);
    // The config emulates reduced motion everywhere; this test needs the motion.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await drawn(page);
    const home = await homeAboveTerminal(page);
    // Or a slow runner draws a whole glide in five frames.
    await steadyTime(page);
    await countMotion(page);
    await run(page, 'kubectl describe pod asktrace');
    await expect.poll(async () => (await sceneState(page))?.selected).toBe('pod:asktrace');
    await arrived(page);
    // All in one call: at a frame a second, one call for each left the way home no time (stage-8 10f).
    const there = await page.evaluate(() => {
      const box = (selector: string) =>
        document.querySelector(selector)?.getBoundingClientRect().toJSON() as DOMRect;
      return {
        moving: (window as Window & { __movingFrames?: number }).__movingFrames ?? 0,
        close: window.__scene3d?.camera?.(),
        pod: window.__scene3d?.screen?.('pod:asktrace'),
        scene: box('[data-scene3d] canvas'),
        details: box('[data-details]'),
        dock: box('[data-group]:not([data-plate]):has([data-slot="view"])'),
        header: box('[data-scene-header]'),
      };
    });
    const { close, pod, scene, dock } = there;
    if (!close || !pod) throw new Error('no camera or pod');
    expect(there.moving).toBeGreaterThan(5);
    const top = Math.max(scene.top, there.header.bottom);
    // Looking at the pod, from the front of its island and a little higher than home, over what stands in front (#343).
    expect(close.distance).toBeCloseTo(39 / ((dock.top - top) / scene.height), 1);
    expect(close.polar).toBeLessThan(home.polar - 0.05);
    expect(close.polar).toBeGreaterThan(1);
    // In the middle of what the cards leave free: left of the details, between the header and the buttons.
    expect(Math.abs(pod.x - (scene.left + there.details.left) / 2)).toBeLessThan(scene.width * 0.05);
    expect(Math.abs(pod.y - (top + dock.top) / 2)).toBeLessThan(scene.height * 0.05);
    await page.keyboard.press('Escape');
    await arrived(page);
    const back = await cameraOf(page);
    expect(back.distance).toBeCloseTo(home.distance, 3);
    expect(back.target).toEqual(home.target);
  });

  test('holds still when the terminal opens and closes (#359)', async ({ page }) => {
    await drawn(page);
    const spot = () => screenOf(page, 'component:etcd-control-plane');
    const toggle = async (name: string) => {
      await page.getByRole('button', { name, exact: true }).click();
      await arrived(page);
    };
    const before = await spot();
    const camera = await cameraOf(page);
    await toggle('Show terminal');
    await expect(page.getByRole('log', { name: 'Terminal output' })).toBeVisible();
    // Reduced motion slides it at once, two frames after the terminal's box at the latest.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)))),
    );
    expect(await spot(), 'with the terminal open').toEqual(before);
    await toggle('Hide terminal');
    expect(await spot(), 'with it closed again').toEqual(before);
    expect(await cameraOf(page)).toEqual(camera);
  });

  test('keeps the glide when the window resizes the scene', async ({ page }) => {
    test.setTimeout(LONG_MS);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const stage = await drawn(page, { width: 1024, height: 700 });
    const canvas = stage.locator('[data-scene3d] canvas');
    await homeBesideCards(page);
    const height = async () => (await canvas.boundingBox())?.height ?? 0;
    const before = await height();
    // Resized mid-glide: the glide still lands on the pod.
    await run(page, 'kubectl describe pod asktrace');
    await expect.poll(async () => (await sceneState(page))?.selected, OFTEN).toBe('pod:asktrace');
    /** As close to the pod as the room between the cards allowed when it was chosen: a resize keeps a chosen view. */
    const near = 39 / (await freeShare(page));
    const onPod = () => expect.poll(async () => (await cameraOf(page)).distance).toBeCloseTo(near, 0);
    await page.setViewportSize({ width: 1100, height: 760 });
    await expect.poll(height).not.toBe(before);
    await onPod();
    await arrived(page);
    // And the view stays on the pod while the box changes size again.
    await page.setViewportSize({ width: 1024, height: 700 });
    await expect.poll(height).toBe(before);
    await arrived(page);
    await onPod();
  });

  test('cuts the camera straight to the selection under reduced motion', async ({ page }) => {
    // The config's default, said here so the test reads on its own.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await drawn(page);
    const home = await homeAboveTerminal(page);
    await countMotion(page);
    await run(page, 'kubectl describe pod asktrace');
    const near = 39 / (await freeShare(page));
    await expect.poll(async () => (await cameraOf(page)).distance).toBeCloseTo(near, 1);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await cameraOf(page)).distance).toBeCloseTo(home.distance, 3);
    expect(await movingFrames(page)).toBe(0);
  });

  const packetsOf = async (page: Page) => {
    const count = await page.evaluate(() => window.__scene3d?.packets?.());
    if (!count) throw new Error('no packets hook');
    return count;
  };

  test('sends packets for what reaches the cluster, pulses, beats, idles, and frees it all', async ({
    page,
  }) => {
    test.setTimeout(LONG_MS);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const stage = await drawn(page);
    // The page's seeded first result sends nothing.
    expect(await packetsOf(page)).toMatchObject({ sent: 0, flying: 0 });
    await runAtOnce(page, 'kubectl get nodes');
    await expect.poll(async () => (await packetsOf(page)).sent).toBe(1);
    await runAtOnce(page, 'kubectl describe pod asktrace');
    await expect.poll(async () => (await packetsOf(page)).sent).toBe(2);
    // Neither a typo nor what kubectl answers by itself reaches the cluster.
    await runAtOnce(page, 'kubeclt get nodes', 'kubectl frobnicate', 'help', 'clear');
    await expect(echo(page, 'kubectl get nodes')).toHaveCount(0);
    expect((await packetsOf(page)).sent).toBe(2);
    // The describe's reply lands, the pod pulses, and then nothing but the sea and the heartbeats moves.
    await expect.poll(async () => (await packetsOf(page)).flying, { timeout: 4000 }).toBe(0);
    await expect.poll(async () => (await packetsOf(page)).pulses).toBe(0);
    await still(page);
    // One kubelet beats every 6.5 s, which is idle motion too: at most 0.1 s of it a frame, so a slow runner takes longer.
    const beats = () => expect.poll(async () => (await packetsOf(page)).heartbeats, { ...OFTEN, ...FRAMED });
    await beats().toBeGreaterThan(0);
    await beats().toBe(0);
    await still(page);
    // The shared dot geometry goes with the scene.
    await page.evaluate(() => {
      window.__scene3d?.stop();
    });
    await expect(stage.locator('[data-scene3d]')).toHaveCount(0);
    const [mount] = await page.evaluate(() => window.__scene3d?.memory ?? []);
    expect(mount?.freed.geometries).toBe(mount?.baseline.geometries);
  });

  test('logs reads the updates through the control plane kubelet', async ({ page }) => {
    // The bay, the command, and the pulses' fade wait for frames, and took CI's slow runner all of 30 s (#414).
    test.setTimeout(LONG_MS);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await drawn(page);
    await inTheBay(page);
    // Noted in the page at each of its frames: on a slow runner a packet came and went between two looks from here.
    await page.evaluate(() => {
      const most = { flying: 0, pulses: 0 };
      Object.assign(window, { most });
      const look = () => {
        const { flying = 0, pulses = 0 } = window.__scene3d?.packets?.() ?? {};
        most.flying = Math.max(most.flying, flying);
        most.pulses = Math.max(most.pulses, pulses);
        requestAnimationFrame(look);
      };
      look();
    });
    const most = () =>
      page.evaluate(() => (window as unknown as { most: { flying: number; pulses: number } }).most);
    await run(page, 'kubectl logs updates');
    await expect.poll(async () => (await most()).flying, FRAMED).toBe(1);
    // Each update's node (or the control plane) pulses once the reply lands.
    await expect.poll(async () => (await most()).pulses, FRAMED).toBeGreaterThan(0);
    await expect.poll(async () => (await packetsOf(page)).flying, FRAMED).toBe(0);
    await expect.poll(async () => (await packetsOf(page)).pulses, FRAMED).toBe(0);
  });

  test('sends a packet when the contact form is submitted, not when it opens', async ({ page }) => {
    test.setTimeout(LONG_MS);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    // Always mocked: tests must never send real messages.
    await page.route('https://api.web3forms.com/submit', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }),
    );
    await drawn(page);
    await run(page, 'kubectl apply -f contact.yaml');
    const form = page.getByRole('form', { name: 'Contact manifest' });
    const button = form.getByRole('button', { name: 'kubectl apply' });
    await expect(button).toBeVisible();
    expect((await packetsOf(page)).sent).toBe(0);
    // Refused: the packet turns back at the apiserver.
    await button.press('Enter');
    await expect(form.getByLabel('name:')).toBeFocused();
    await expect.poll(async () => (await packetsOf(page)).sent, FRAMED).toBe(1);
    await form.getByLabel('name:').fill('Ada Lovelace');
    await form.getByLabel('email:').fill('ada@example.com');
    await form.getByLabel('message:').fill('Hello there, nice cluster!');
    await button.press('Enter');
    await expect.poll(async () => (await packetsOf(page)).sent, FRAMED).toBe(2);
  });

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 320, height: 568 },
  ]) {
    test(`pauses and resumes motion from the keyboard at ${String(viewport.width)} (WCAG 2.2.2, #264)`, async ({
      page,
    }) => {
      // Two beats and the quiet between them take 20 s on any computer.
      test.setTimeout(LONG_MS);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await drawn(page, viewport);
      const pause = page.getByRole('button', { name: 'Pause motion' });
      const resume = page.getByRole('button', { name: 'Resume motion' });
      await expect(pause).toBeVisible({ timeout: 15_000 });
      await expect.poll(async () => (await packetsOf(page)).heartbeats, OFTEN).toBeGreaterThan(0);
      await pause.press('Enter');
      await expect(resume).toBeFocused();
      // Nothing beats for longer than the time between two beats (6.5 s).
      const beats: number[] = [];
      for (let i = 0; i < 75; i++) {
        beats.push((await packetsOf(page)).heartbeats);
        await page.waitForTimeout(100);
      }
      expect(Math.max(...beats)).toBe(0);
      expect(await page.evaluate(() => window.__scene3d?.moving?.())).toBe(false);
      await expectNoHorizontalOverflow(page);
      await expectNoSeriousA11yViolations(page, { targetSize: viewport.width < 900 });
      await resume.press('Enter');
      await expect(pause).toBeFocused();
      await expect.poll(async () => (await packetsOf(page)).heartbeats, OFTEN).toBeGreaterThan(0);
    });
  }

  test('names the island behind the lighthouse on the smallest phone, off the lamp (#359)', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const stage = await drawn(page, { width: 320, height: 568 });
    await arrived(page);
    for (const key of ['control-plane', 'northeastern'])
      await expect(stage.locator(`[data-label="node:${key}"]`)).toBeVisible();
    await expect(stage.locator('[data-label="you"]')).toBeVisible();
  });

  test('keeps the sea moving at rest, until Pause motion or reduced motion stops it (#307)', async ({
    page,
  }) => {
    test.setTimeout(LONG_MS);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await drawn(page);
    const frames = async () => {
      const count = await page.evaluate(() => window.__scene3d?.frames?.());
      if (!count) throw new Error('no frames hook');
      return count;
    };
    /** True when nothing is drawn for longer than a slow scene waits between idle frames, 2 s at most (`loop.ts`). */
    const resting = async () => {
      const before = (await frames()).drawn;
      await page.waitForTimeout(2500);
      return (await frames()).drawn === before;
    };
    const pause = page.getByRole('button', { name: 'Pause motion' });
    await expect(pause).toBeVisible({ timeout: 15_000 });
    // What loads last draws its shadows too, and those frames cost more than the idle ones the budget is for.
    await allHere(page);
    await still(page);
    // Nothing but idle motion now, and it draws.
    const { drawn: before } = await frames();
    await expect.poll(async () => (await frames()).drawn, { timeout: 15_000 }).toBeGreaterThan(before + 5);
    const { calls, triangles } = await frames();
    // The scene's budget (ADR 0014), raised for the animals (#340) and the plunger (#367).
    expect(calls).toBeLessThanOrEqual(140);
    expect(triangles).toBeLessThanOrEqual(85_700);
    await pause.press('Enter');
    await expect.poll(resting, { timeout: 15_000 }).toBe(true);
    await page.getByRole('button', { name: 'Resume motion' }).press('Enter');
    // Counted from here on: a slow scene draws about once a second, and short looks can miss every frame.
    const { drawn: resumed } = await frames();
    await expect.poll(async () => (await frames()).drawn, { timeout: 15_000 }).toBeGreaterThan(resumed + 2);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(resting, { timeout: 15_000 }).toBe(true);
  });

  test('offers no Pause motion button when the system already reduces motion', async ({ page }) => {
    await drawn(page);
    await expect(page.getByRole('button', { name: 'Take the helm' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause motion' })).toHaveCount(0);
  });

  test('keeps Pause motion clear of the open details window on phones (WCAG 2.4.11)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await drawn(page, { width: 320, height: 568 }, './?run=kubectl%20describe%20pod%20asktrace');
    const pause = page.getByRole('button', { name: 'Pause motion' });
    const details = page.getByRole('region', { name: 'Details' });
    await expect(details).toBeVisible();
    await expect(pause).toBeVisible();
    const [box, over] = [await pause.boundingBox(), await details.boundingBox()];
    if (!box || !over) throw new Error('no box');
    // The window ends over the row of buttons (#359).
    expect(over.y + over.height).toBeLessThanOrEqual(box.y);
    expect(box.height).toBeGreaterThanOrEqual(MIN_TARGET);
  });

  test('drops the packets in flight when reduced motion turns on', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await arrivedBefore(page);
    await page.clock.install();
    await drawn(page);
    // Both packets fly together for only about a second, so time stops: they can't land by themselves.
    await pauseSoon(page, 1000);
    await run(page, 'kubectl describe pod asktrace');
    await run(page, 'kubectl describe node mastercontrol');
    await expect.poll(async () => (await packetsOf(page)).flying).toBe(2);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => packetsOf(page)).toMatchObject({ sent: 2, flying: 0, heartbeats: 0, pulses: 0 });
    await page.clock.resume();
    await still(page);
  });

  test('sends no packets or heartbeats under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await drawn(page);
    await countMotion(page);
    await run(page, 'kubectl get nodes');
    await run(page, 'kubectl describe pod asktrace');
    await expect(echo(page, 'kubectl describe pod asktrace')).toHaveCount(1);
    // Past a heartbeat.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 7500)));
    expect(await packetsOf(page)).toMatchObject({ sent: 0, flying: 0, heartbeats: 0, pulses: 0 });
    expect(await movingFrames(page)).toBe(0);
  });

  test('shows the selected pod floating label with its phase', async ({ page }) => {
    const stage = await drawn(page);
    await run(page, 'kubectl describe pod asktrace');
    const tag = stage.locator('[data-label="pod:asktrace"]');
    await expect(tag).toHaveAttribute('data-look', 'selected');
    await expect(tag).toBeVisible();
    await expect(tag).toHaveText(/^pod\/asktrace (Running|Completed)$/);
    await expect(tag.locator('[data-label-pointer]')).toBeVisible();
  });

  test('lights the pods a skill filter matches', async ({ page }) => {
    const stage = await drawn(page);
    await run(page, 'kubectl get pods -l skill=kafka -n projects');
    await expect.poll(async () => (await sceneState(page))?.lit.length ?? 0).toBeGreaterThan(0);
    const state = await sceneState(page);
    const mapLit = (
      await stage
        .locator('[data-cluster-map="wide"] [data-object^="pod:"]:not([data-dimmed])')
        .evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.object?.slice('pod:'.length) ?? ''))
    ).sort();
    expect(state?.lit).toEqual(mapLit);
    expect(state?.lit).toContain('asktrace');
    await run(page, 'clear');
    await expect.poll(async () => (await sceneState(page))?.lit).toEqual([]);
  });

  interface Box {
    x: number;
    y: number;
    width: number;
    height: number;
  }
  const overlap = (a: Box, b: Box) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  /** The shown labels' keys and boxes, and the boxes they must stay inside and off. */
  async function labelBoxes(page: Page) {
    return page.evaluate(() => {
      const box = (el: Element) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return { x, y, width, height };
      };
      const stage = document.querySelector('[data-scene3d]');
      const canvas = stage?.querySelector('canvas');
      if (!stage || !canvas) throw new Error('no scene');
      return {
        canvas: box(canvas),
        labels: [...stage.querySelectorAll('[data-label]:not([data-hidden])')].map((el) => ({
          key: el.getAttribute('data-label') ?? '',
          ...box(el),
        })),
        overlays: [
          ...document.querySelectorAll(
            '[data-scene-overlay]:not(ul), [data-scene-overlay][data-on], [data-group]',
          ),
        ].map(box),
      };
    });
  }

  function expectDecluttered(
    { canvas, labels, overlays }: Awaited<ReturnType<typeof labelBoxes>>,
    selected?: string,
  ) {
    for (const label of labels) {
      expect(label.x, label.key).toBeGreaterThanOrEqual(canvas.x);
      expect(label.y, label.key).toBeGreaterThanOrEqual(canvas.y);
      expect(label.x + label.width, label.key).toBeLessThanOrEqual(canvas.x + canvas.width);
      expect(label.y + label.height, label.key).toBeLessThanOrEqual(canvas.y + canvas.height);
      for (const other of labels) {
        if (other !== label) expect(overlap(label, other), `${label.key} / ${other.key}`).toBe(false);
      }
    }
    // The selection may sit over an overlay (it's never dropped); every other label stays off them.
    for (const label of labels.filter((l) => l.key !== selected)) {
      for (const area of overlays) expect(overlap(label, area), label.key).toBe(false);
    }
  }

  test('labels the nodes, the selection, and the hover without overlap at 1024x700', async ({ page }) => {
    const stage = await drawn(page, { width: 1024, height: 700 });
    const nodes = await stage
      .locator('[data-cluster-map="wide"] [data-object^="node:"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-object')));
    // At home every node in view has its name (two are behind us, #343), and pod tags wait for a hover, focus, or selection.
    await expect
      .poll(async () => (await labelBoxes(page)).labels.map((l) => l.key))
      .toEqual(expect.arrayContaining(nodes.filter((key) => !/:(capgemini|personal)$/.test(key ?? ''))));
    expect((await labelBoxes(page)).labels.some((l) => l.key.startsWith('pod:'))).toBe(false);
    await expect(async () => {
      expectDecluttered(await labelBoxes(page));
    }).toPass();
    // Select a pod, then hover another on its island: the control plane can be off screen from there.
    const pod = await spotOf(page, 'pod:asktrace', 1);
    await page.mouse.click(pod.x, pod.y);
    await expect.poll(async () => (await sceneState(page))?.selected).toBe('pod:asktrace');
    // The camera cuts to the pod, then the picture slides as the details open: hover where it is now, each try.
    await expect(async () => {
      const other = await spotOf(page, 'pod:huskyhub', 2);
      await page.mouse.move(other.x, other.y);
      expect((await sceneState(page))?.focused).toBe('pod:huskyhub');
    }).toPass({ timeout: 10_000 });
    // The frame after the hover places the tag.
    await expect
      .poll(async () => (await labelBoxes(page)).labels.map((l) => l.key))
      .toEqual(expect.arrayContaining(['pod:asktrace', 'pod:huskyhub']));
    await expect(stage.locator('[data-label="pod:asktrace"]')).toHaveAttribute('data-look', 'selected');
    // An overlay that changes size moves the labels a frame later.
    await expect(async () => {
      expectDecluttered(await labelBoxes(page), 'pod:asktrace');
    }).toPass();
    // Focus in the keyboard list shows that object's tag too, at home, where the lighthouse is in view.
    await escapeHome(page);
    await arrived(page);
    const toolbar = stage.getByRole('toolbar', { name: 'Scene objects' });
    await toolbar.locator('[data-object="component:kube-scheduler-control-plane"]').focus();
    const tag = stage.locator('[data-label="component:kube-scheduler-control-plane"]');
    await expect(tag).toBeVisible();
    await expect(tag).toHaveAttribute('data-look', 'focused');
    // An overlay that changes size moves the labels a frame later.
    await expect(async () => {
      expectDecluttered(await labelBoxes(page));
    }).toPass();
  });

  test('brings a dragged camera home from the About chip, with nothing selected', async ({ page }) => {
    test.setTimeout(LONG_MS);
    const stage = await drawn(page);
    const about = await chip(page, 'About');
    // The first press opens the details: the lighthouse still fits beside them, so only the picture slides (#343).
    const TOWER = 'component:kube-apiserver-control-plane';
    const before = await screenOf(page, TOWER);
    await about.click();
    await expect.poll(async () => (await screenOf(page, TOWER)).x).toBeLessThan(before.x - 50);
    await still(page);
    const home = await cameraOf(page);
    const box = await stage.locator('[data-scene3d] canvas').boundingBox();
    if (!box) throw new Error('no canvas');
    await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2);
    for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -400);
    await expect.poll(async () => (await cameraOf(page)).distance).toBeLessThan(home.distance);
    await about.click();
    await expect.poll(async () => (await cameraOf(page)).distance).toBeCloseTo(home.distance, 3);
  });

  test('still comes home after an Esc pressed in the middle of a drag', async ({ page }) => {
    const stage = await drawn(page);
    const home = await cameraOf(page);
    const box = await stage.locator('[data-scene3d] canvas').boundingBox();
    if (!box) throw new Error('no canvas');
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 60, { steps: 4 });
    await page.keyboard.press('Escape');
    await page.mouse.move(x, y - 120, { steps: 4 });
    await page.mouse.up();
    expect((await cameraOf(page)).polar).not.toBeCloseTo(home.polar, 2);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await cameraOf(page)).polar).toBeCloseTo(home.polar, 3);
  });

  test('opens the object list under the header, where nothing covers it (#305)', async ({ page }) => {
    const stage = await drawn(page);
    const header = await page.getByRole('banner').boundingBox();
    const toolbar = stage.getByRole('toolbar', { name: 'Scene objects' });
    await toolbar.getByRole('button').first().focus();
    const list = await toolbar.boundingBox();
    if (!header || !list) throw new Error('no box');
    expect(list.y).toBeGreaterThanOrEqual(header.y + header.height);
    const shown = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('[role="toolbar"]') !== null,
      { x: list.x + 8, y: list.y + 8 },
    );
    expect(shown).toBe(true);
  });

  test('hides the list and the labels while the 2D map stands in', async ({ page }) => {
    const stage = await drawn(page);
    await expect(stage.locator('[data-label]:not([data-hidden])').first()).toBeVisible();
    await context(page, 'loseContext');
    await expect(stage).toHaveAttribute('data-renderer', 'svg');
    await expect(stage.getByRole('toolbar', { name: 'Scene objects' })).toHaveCount(0);
    await expect(page.getByRole('banner').getByRole('heading', { level: 1 })).toBeVisible();
    await expect(stage.locator('[data-scene-labels]')).toHaveCount(0);
  });

  test.describe('the lighthouse island (#309)', () => {
    /** The control plane's parts, the certificates, and the awards, as the object list has them. */
    const smallKeys = (page: Page) =>
      page
        .getByRole('toolbar', { name: 'Scene objects' })
        .locator('[data-object]')
        .evaluateAll((els) =>
          els
            .map((el) => el.getAttribute('data-object') ?? '')
            .filter((key) => /^(component|certificate|achievement):/.test(key)),
        );
    /** What selecting it selects: an award selects the island it's on. */
    const selects = (key: string) => (key.startsWith('achievement:') ? expect.stringMatching(/^node:/) : key);
    const selectedOf = async (page: Page) => (await sceneState(page))?.selected;

    test('picks every part, certificate, and award where it is drawn at 1280x800', async ({ page }) => {
      await drawn(page);
      const keys = await smallKeys(page);
      expect(keys.filter((key) => key.startsWith('component:'))).toHaveLength(4);
      expect(keys.some((key) => key.startsWith('certificate:'))).toBe(true);
      expect(keys.some((key) => key.startsWith('achievement:'))).toBe(true);
      // The harbor loads first, then a glide home and a search for each key: on CI's software renderer about 2 s each.
      test.setTimeout(LONG_MS + keys.length * 5_000);
      await allHere(page);
      /** Home, with nothing selected, as Esc leaves it. */
      const home = async () => {
        await page.keyboard.press('Escape');
        await expect.poll(() => selectedOf(page)).toBeUndefined();
        await arrived(page);
      };
      const toolbar = page.getByRole('toolbar', { name: 'Scene objects' });
      const choose = (key: string) =>
        toolbar.locator(`[data-object="${key}"]`).evaluate((row: HTMLElement) => {
          row.click();
        });
      for (const key of keys) {
        await home();
        // An award is on its own island, which can be behind the camera at home (#343): look at it from there.
        if (key.startsWith('achievement:')) {
          await choose(key);
          await expect.poll(() => selectedOf(page)).toMatch(/^node:/);
          const island = (await selectedOf(page)) ?? '';
          await home();
          await choose(island);
          await expect.poll(() => selectedOf(page)).toBe(island);
          await still(page);
          expect((await sceneState(page))?.award).toBeUndefined();
        }
        const at = await spotOf(page, key);
        await page.mouse.click(at.x, at.y);
        await expect.poll(() => selectedOf(page), { message: key }).toEqual(selects(key));
        // An award selects its island, and its flag turns orange with it, as a certificate's does.
        if (key.startsWith('achievement:')) expect((await sceneState(page))?.award).toBe(key);
      }
      // The island's ground is the control plane node, as the concept has it. At home the parts' and flags' reach
      // covers all but its rim; its name in the water selects it too.
      await home();
      const ground = await spotOf(page, 'node:control-plane', 2);
      await page.mouse.click(ground.x, ground.y);
      await expect.poll(() => selectedOf(page)).toBe('node:control-plane');
    });

    test("keeps the apiserver's name over the roof in the header's empty middle", async ({ page }) => {
      test.setTimeout(LONG_MS);
      const stage = await drawn(page);
      await allHere(page);
      const box = await stage.locator('[data-scene3d] canvas').boundingBox();
      if (!box) throw new Error('no canvas');
      const start = (await cameraOf(page)).distance;
      const label = page.locator('[data-scene-labels] [data-label]').filter({ hasText: /^apiserver$/ });
      const header = page.locator('[data-scene-header]');
      // A little closer, so the roof brings the name up beside my intro, where the header is empty.
      await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.45);
      for (let i = 0; i < 9; i++) await page.mouse.wheel(0, -120);
      await expect.poll(async () => (await cameraOf(page)).distance).toBeLessThan(start);
      await arrived(page);
      // A part has its name only while it's pointed at, focused, or selected (#343).
      await expect(label).toBeHidden();
      const tower = await spotOf(page, 'component:kube-apiserver-control-plane');
      await page.mouse.move(tower.x, tower.y);
      await patient(label).toBeVisible();
      // On its first spot, not down the tower, and off everything the header shows.
      await expect(label).not.toHaveAttribute('data-moved');
      const at = await label.boundingBox();
      if (!at) throw new Error('no label');
      const { bottom, covered } = await header.evaluate((el, name) => {
        const shown = [...el.children].map((child) => child.getBoundingClientRect());
        return {
          bottom: el.getBoundingClientRect().bottom,
          covered: shown.filter(
            (rect) =>
              rect.height > 0 &&
              rect.left < name.x + name.width &&
              name.x < rect.right &&
              rect.top < name.y + name.height &&
              name.y < rect.bottom,
          ).length,
        };
      }, at);
      expect(at.y).toBeLessThan(bottom);
      expect(covered).toBe(0);
      // Over the header's fade, which would dim it: neither takes the pointer, so both do for the check.
      const topmost = await label.evaluate((el, name) => {
        const fade = document.querySelector<HTMLElement>('[data-header-fade]');
        if (!fade) return 'no fade';
        fade.style.pointerEvents = 'auto';
        (el as HTMLElement).style.pointerEvents = 'auto';
        const found = document.elementFromPoint(name.x + name.width / 2, name.y + name.height / 2);
        return found === el ? 'label' : found === fade ? 'fade' : found?.tagName;
      }, at);
      expect(topmost).toBe('label');
    });

    test('glides to the lighthouse island on a tap at 375x812, where every part and flag picks', async ({
      page,
    }) => {
      const stage = await drawn(page, { width: 375, height: 812 });
      const keys = (await smallKeys(page)).filter((key) => !key.startsWith('achievement:'));
      // Two glides and two searches for each key.
      test.setTimeout(30_000 + keys.length * 8_000);
      const etcd = stage.locator('[data-label="component:etcd-control-plane"]');
      // No room for the part names at home.
      await expect(etcd).toBeHidden();
      const home = (await cameraOf(page)).distance;
      for (const key of keys) {
        await escapeHome(page);
        await expect.poll(() => selectedOf(page)).toBeUndefined();
        await arrived(page);
        const ground = await spotOf(page, 'node:control-plane', 12);
        await page.mouse.click(ground.x, ground.y);
        await expect.poll(() => selectedOf(page)).toBe('node:control-plane');
        await arrived(page);
        expect((await cameraOf(page)).distance).toBeLessThan(home * 0.75);
        await expect(etcd).toBeVisible();
        // Its target sizes up close are measured in `targets.test.ts`.
        const at = await spotOf(page, key);
        await page.mouse.click(at.x, at.y);
        await expect.poll(() => selectedOf(page), { message: key }).toBe(key);
      }
    });

    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 375, height: 812 },
    ]) {
      test(`reaches every part, certificate, and award from the object list at ${String(viewport.width)}`, async ({
        page,
      }) => {
        // A slow runner takes over three seconds for each.
        test.setTimeout(LONG_MS);
        const stage = await drawn(page, viewport);
        const toolbar = stage.getByRole('toolbar', { name: 'Scene objects' });
        for (const key of await smallKeys(page)) {
          const button = toolbar.locator(`[data-object="${key}"]`);
          await button.focus();
          await button.press('Enter');
          await expect.poll(() => selectedOf(page), { message: key }).toEqual(selects(key));
        }
      });
    }
  });

  /** Where the ship lies at home: the same at every size since the islands are around the lighthouse (#343). */
  const BERTH = [12.64, 0, -34.31];
  const shipOf = (page: Page) => page.evaluate(() => window.__scene3d?.ship?.());

  test.describe("the visitor's ship (#310)", () => {
    test.describe.configure({ timeout: LONG_MS });
    const you = (page: Page) => page.locator('[data-label="you"]');
    /** Runs an object's command from the object list, which works at every size and comes a moment after the scene. */
    const choose = (page: Page, key: string) =>
      page
        .locator(`[role="toolbar"][aria-label="Scene objects"] [data-object="${key}"]`)
        .evaluate((row: HTMLElement) => {
          row.click();
        });
    /**
     * Chooses `key` and waits until the ship is well on its way there. All in one call: on a busy computer the ship had
     * already landed when a second one came to look where it left from.
     */
    const chooseAndSail = async (page: Page, key: string) => {
      const moving = await page.evaluate(
        (k) =>
          new Promise<boolean | undefined>((resolve) => {
            const shipAt = () => window.__scene3d?.ship?.() ?? [NaN, 0, NaN];
            const from = shipAt();
            document
              .querySelector<HTMLElement>(`[role="toolbar"][aria-label="Scene objects"] [data-object="${k}"]`)
              ?.click();
            const look = () => {
              const [x, , z] = shipAt();
              if (Math.hypot(x - from[0], z - from[2]) > 4) resolve(window.__scene3d?.moving?.());
              else requestAnimationFrame(look);
            };
            look();
          }),
        key,
      );
      expect(moving).toBe(true);
    };
    /** Where the ship lies for `key`, once it's there. */
    const dockOf = async (page: Page, key: string) => {
      await choose(page, key);
      await expect.poll(async () => (await sceneState(page))?.selected).toBe(key);
      await still(page);
      return shipOf(page);
    };

    test('sails to the selected island, turns for a new one on the way, and stays there on Esc (#386)', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await drawn(page);
      // What still loads makes frames slower: on CI one question to the page took over 4 s then (#411).
      await allHere(page);
      await still(page);
      expect(await shipOf(page)).toEqual(BERTH);
      await expect(you(page)).toBeVisible();
      const mastercontrol = await dockOf(page, 'node:mastercontrol');
      expect(mastercontrol).not.toEqual(BERTH);
      await expect(you(page)).toBeHidden();
      await chooseAndSail(page, 'pod:asktrace');
      // Its pod's island is the other way: it turns around from where it is.
      expect(await dockOf(page, 'node:mastercontrol')).toEqual(mastercontrol);
      // On the way: it goes on to that dock, while the camera goes home.
      await chooseAndSail(page, 'node:northeastern');
      await page.keyboard.press('Escape');
      await expect.poll(async () => (await sceneState(page))?.selected).toBeUndefined();
      await still(page);
      const stays = await shipOf(page);
      expect(stays).not.toEqual(BERTH);
      expect(stays).not.toEqual(mastercontrol);
      await expect(you(page)).toBeVisible();
      // At the dock, too, and when a replica comes.
      expect(await dockOf(page, 'node:northeastern')).toEqual(stays);
      await page.keyboard.press('Escape');
      await expect.poll(async () => (await sceneState(page))?.selected).toBeUndefined();
      await run(page, 'kubectl scale deploy asktrace --replicas=2');
      await page.keyboard.press('Escape');
      await still(page);
      expect(await shipOf(page)).toEqual(stays);
      expect(await dockOf(page, 'node:control-plane')).toEqual(BERTH);
    });

    test('is there at once under reduced motion, and lands when motion is paused on the way', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await drawn(page);
      await countMotion(page);
      const dock = await dockOf(page, 'node:northeastern');
      expect(dock).not.toEqual(BERTH);
      expect(await movingFrames(page)).toBe(0);
      expect(await dockOf(page, 'node:control-plane')).toEqual(BERTH);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      // Shown once the page knows that motion is on again: before that the ship is there at once.
      const pause = page.getByRole('button', { name: 'Pause motion' });
      await expect(pause).toBeVisible();
      await chooseAndSail(page, 'node:northeastern');
      await pause.click();
      await expect.poll(() => shipOf(page)).toEqual(dock);
      await still(page);
    });

    test('hides its name while a skill filter is on', async ({ page }) => {
      await drawn(page);
      await expect(you(page)).toBeVisible();
      await run(page, 'kubectl get pods -l skill=kafka -n projects');
      await expect(you(page)).toBeHidden();
      await run(page, 'clear');
      await expect(you(page)).toBeVisible();
    });

    test('waits at the island of the pod we are inside, and stays there when we leave (#386)', async ({
      page,
    }) => {
      await drawn(page);
      const dock = await dockOf(page, 'node:northeastern');
      await run(page, 'kubectl exec -it asktrace -- sh');
      await inRoom(page, 'asktrace');
      // A list clears the selection, and we're still inside.
      await run(page, 'kubectl get nodes');
      await expect(echo(page, 'kubectl get nodes')).toHaveCount(1);
      expect(await shipOf(page)).toEqual(dock);
      await page.getByRole('banner').getByRole('link', { name: 'Contact' }).click();
      await expect.poll(() => page.evaluate(() => window.__scene3d?.room?.())).toBeUndefined();
      await still(page);
      expect(await shipOf(page)).toEqual(dock);
    });

    for (const { name, from, to } of [
      {
        name: 'a phone turns',
        from: { width: 375, height: 812 },
        to: { width: 812, height: 375 },
      },
      {
        name: 'a window narrows to a phone',
        from: { width: 1280, height: 800 },
        to: { width: 600, height: 900 },
      },
    ] as const) {
      test(`is at the right dock when ${name} while it sails`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        const stage = await drawn(page, from);
        await still(page);
        await chooseAndSail(page, 'node:mumbai');
        await page.setViewportSize(to);
        // The scene is built again: the ship ends at the same dock as when the island is chosen again there.
        await expect.poll(async () => (await sceneState(page))?.selected).toBe('node:mumbai');
        await still(page);
        const landed = await shipOf(page);
        expect(await dockOf(page, 'node:control-plane')).toEqual(BERTH);
        expect(await dockOf(page, 'node:mumbai')).toEqual(landed);
        await expect(stage.locator('canvas')).toHaveCount(1);
      });
    }

    test('keeps sailing when the window only gets smaller', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await drawn(page);
      const dock = await dockOf(page, 'node:northeastern');
      expect(await dockOf(page, 'node:control-plane')).toEqual(BERTH);
      await chooseAndSail(page, 'node:northeastern');
      await page.setViewportSize({ width: 1024, height: 700 });
      await expect.poll(() => shipOf(page), { timeout: 10_000 }).toEqual(dock);
      await still(page);
    });
  });

  test.describe('harbor cursors (#333)', () => {
    /** The drawing that shows, or the normal cursor. */
    const cursorOf = (page: Page, of = page.locator('[data-scene3d] canvas')) =>
      of.evaluate((element) => {
        const { cursor } = getComputedStyle(element);
        return /\/(\w+)\.[^/]*\.svg/.exec(cursor)?.[1] ?? cursor;
      });
    /** Open water, at least 40px from anything a click picks or a button. */
    const waterOf = async (page: Page) => {
      const found = await page.evaluate(() => {
        const free = (x: number, y: number) =>
          document.elementFromPoint(x, y)?.tagName === 'CANVAS' && !window.__scene3d?.pick?.(x, y);
        for (let y = innerHeight - 60; y > 150; y -= 20)
          for (let x = 60; x < innerWidth - 60; x += 20)
            if ([-40, 0, 40].every((by) => free(x + by, y) && free(x, y + by))) return { x, y };
        return undefined;
      });
      if (!found) throw new Error('no open water in view');
      return found;
    };
    const shipSpot = async (page: Page) => {
      const found = await page.evaluate(() => {
        for (let y = 150; y < innerHeight; y += 10)
          for (let x = 30; x < innerWidth; x += 10)
            if (
              document.elementFromPoint(x, y)?.tagName === 'CANVAS' &&
              window.__scene3d?.pick?.(x, y) === 'ship'
            )
              return { x, y };
        return undefined;
      });
      if (!found) throw new Error('no ship in view');
      return found;
    };

    test('shows the arrow, the hook, the cap, and the rope, each from its own file', async ({ page }) => {
      /** The drawing is really there, under any base path. */
      const drawing = async () => {
        const status = await page.locator('[data-scene3d] canvas').evaluate(async (canvas) => {
          const url = /url\("?([^")]+)/.exec(getComputedStyle(canvas).cursor)?.[1];
          return url === undefined ? 0 : (await fetch(url)).status;
        });
        expect(status).toBe(200);
      };
      test.setTimeout(LONG_MS);
      await drawn(page);
      await allHere(page);
      await still(page);
      const water = await waterOf(page);
      await page.mouse.move(water.x, water.y);
      await patient.poll(() => cursorOf(page)).toBe('arrow');
      await drawing();
      const island = await spotOf(page, 'node:northeastern');
      await page.mouse.move(island.x, island.y);
      await patient.poll(() => cursorOf(page)).toBe('hook');
      await drawing();
      const ship = await shipSpot(page);
      await page.mouse.move(ship.x, ship.y);
      await patient.poll(() => cursorOf(page)).toBe('cap');
      await drawing();
      await page.mouse.move(water.x, water.y);
      await page.mouse.down();
      await page.mouse.move(water.x + 30, water.y, { steps: 3 });
      await patient.poll(() => cursorOf(page)).toBe('rope');
      await drawing();
      await page.mouse.up();
      await patient.poll(() => cursorOf(page)).not.toBe('rope');
      // The buttons over the harbor say what they do (#338).
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      expect(await cursorOf(page, button('Take the helm'))).toBe('cap');
      await button('Take the helm').click();
      expect(await cursorOf(page, button('Leave the helm'))).toBe('anchor');
      expect(await cursorOf(page, page.getByRole('button', { name: 'Boost' }))).toBe('steam');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      expect(await cursorOf(page, button('Pause motion'))).toBe('anchor');
      await button('Pause motion').click();
      expect(await cursorOf(page, button('Resume motion'))).toBe('steam');
    });

    test('shows the spyglass while looking around at the helm', async ({ page }) => {
      await drawn(page);
      await page.getByRole('button', { name: 'Take the helm' }).click();
      await expect(page.getByRole('button', { name: 'Leave the helm' })).toBeVisible(FRAMED);
      await still(page);
      const water = await waterOf(page);
      await page.mouse.move(water.x, water.y);
      await page.mouse.down({ button: 'right' });
      await page.mouse.move(water.x + 30, water.y, { steps: 3 });
      await expect.poll(() => cursorOf(page)).toBe('spyglass');
      await page.mouse.up({ button: 'right' });
      await expect.poll(() => cursorOf(page)).not.toBe('spyglass');
    });

    test('keeps the harbor cursors inside a container, and the normal ones for more contrast', async ({
      page,
    }) => {
      test.setTimeout(LONG_MS);
      await page.emulateMedia({ contrast: 'more' });
      await drawn(page);
      await allHere(page);
      await still(page);
      const water = await waterOf(page);
      await page.mouse.move(water.x, water.y);
      await patient.poll(() => cursorOf(page)).toBe('grab');
      const island = await spotOf(page, 'node:northeastern');
      await page.mouse.move(island.x, island.y);
      await patient.poll(() => cursorOf(page)).toBe('pointer');
      await page.emulateMedia({ contrast: 'no-preference' });
      await patient.poll(() => cursorOf(page)).toBe('hook');
      await run(page, 'kubectl exec -it asktrace -- sh');
      await inRoom(page, 'asktrace');
      await still(page);
      const safe = await screenOf(page, 'room:secret');
      await page.mouse.move(safe.x, safe.y);
      await patient.poll(() => cursorOf(page)).toBe('hook');
      // The floor between the app box and the barrel picks nothing.
      const box = await screenOf(page, 'room:container');
      const barrel = await screenOf(page, 'room:events');
      await page.mouse.move((box.x + barrel.x) / 2, barrel.y);
      await patient.poll(() => cursorOf(page)).toBe('arrow');
      await page.emulateMedia({ contrast: 'more' });
      await patient.poll(() => cursorOf(page)).toBe('grab');
    });
  });

  test.describe('at the helm (#329)', () => {
    test.describe.configure({ timeout: LONG_MS });
    const at = async (page: Page) => {
      const [x, , z] = (await shipOf(page)) ?? [NaN, 0, NaN];
      return { x, z };
    };
    const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
    const steering = (page: Page) => page.evaluate(() => window.__scene3d?.steering?.());
    const takeHelm = async (page: Page) => {
      await button(page, 'Take the helm').click();
      // The searchlight changes every shader: software drawing compiles 40 of them on the page's own thread.
      await expect(button(page, 'Leave the helm')).toBeVisible(FRAMED);
    };
    /** Holds a key until `done`, however few frames the browser draws. */
    const holdKey = async (page: Page, key: string, done: () => Promise<unknown>) => {
      await page.keyboard.down(key);
      try {
        await done();
      } finally {
        await page.keyboard.up(key);
      }
    };
    // The ship and the camera move by the frame, so each wait for them has `FRAMED`: at 2560x1440 a slow runner took 16 s to the dock.
    const pastX = (page: Page, x: number) =>
      expect.poll(async () => (await at(page)).x, { intervals: [50], ...FRAMED }).toBeLessThan(x);
    /**
     * Lets go of the key on the frame northeastern's dock is in reach, in the page: on a busy computer the ship had
     * sailed on past it by the time a second call came to do it. It goes by the button and not by how far the ship is:
     * at three frames a second one frame takes it many units further, and then it coasts.
     */
    const letGoAtNortheastern = (page: Page) =>
      page.evaluate(() => {
        const look = () => {
          if (document.querySelector('[data-mooring]')?.textContent.includes('northeastern'))
            window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
          else requestAnimationFrame(look);
        };
        look();
      });
    const inReach = (page: Page) => expect(button(page, 'Dock at northeastern')).toBeVisible(FRAMED);
    /** Sails ahead with a real key, from the berth to where northeastern's dock is in reach. */
    const steerToNortheastern = async (page: Page) => {
      // It coasts 10 units after the key, and a slow frame adds up to 9: it sailed right through the dock's reach.
      await steadyTime(page);
      await letGoAtNortheastern(page);
      await holdKey(page, 'w', () => inReach(page));
      await still(page);
      await patient(button(page, 'Dock at northeastern')).toBeVisible();
    };
    /**
     * Lets go of the next press once it has the ship sailing, or in reach of the dock at `until`, in the page and on that
     * frame, and hands over the cursor it had. By the time a call from here came to do it, a busy computer had sailed the ship out of every dock's reach,
     * or to where no island is in view.
     */
    const letGoOnceSailing = (page: Page, until?: string) =>
      page.evaluateHandle(
        (island) => ({
          cursor: new Promise<string>((resolve) => {
            document.addEventListener(
              'pointerdown',
              (down) => {
                const { target } = down;
                const shipAt = () => window.__scene3d?.ship?.() ?? [NaN, 0, NaN];
                const from = shipAt();
                const look = () => {
                  const [x, , z] = shipAt();
                  const there =
                    island === undefined
                      ? Math.hypot(x - from[0], z - from[2]) >= 1
                      : document.querySelector('[data-mooring]')?.textContent.includes(island);
                  if (!(target instanceof Element) || !there) {
                    requestAnimationFrame(look);
                    return;
                  }
                  const { cursor } = getComputedStyle(target);
                  // A release where it was pressed, as a click's is.
                  const { pointerId, pointerType, isPrimary, clientX, clientY } = down;
                  target.dispatchEvent(
                    new PointerEvent('pointerup', {
                      pointerId,
                      pointerType,
                      isPrimary,
                      clientX,
                      clientY,
                      bubbles: true,
                    }),
                  );
                  resolve(cursor);
                };
                look();
              },
              { once: true, capture: true },
            );
          }),
        }),
        until,
      );
    /** How far the view is turned from straight along the bow. */
    const offBow = async (page: Page) => {
      const heading = await page.evaluate(() => window.__scene3d?.heading?.() ?? NaN);
      const { position, target } = await cameraOf(page);
      const [x, z] = [(position[0] ?? 0) - (target[0] ?? 0), (position[2] ?? 0) - (target[2] ?? 0)];
      const off = Math.atan2(z, -x) - heading;
      return Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
    };
    /**
     * An island a click picks, wherever the ship ended up: which ones are in view goes by how far it sailed, and that
     * by how fast the computer draws.
     */
    const anyIsland = async (page: Page) => {
      const found = await page.evaluate(() => {
        const pick = (x: number, y: number) =>
          document.elementFromPoint(x, y)?.tagName === 'CANVAS' ? window.__scene3d?.pick?.(x, y) : undefined;
        for (let y = 150; y < innerHeight; y += 30)
          for (let x = 30; x < innerWidth; x += 30) {
            const key = pick(x, y);
            if (!key?.startsWith('node:') || key === 'node:control-plane') continue;
            if ([-6, 6].every((by) => pick(x + by, y) === key && pick(x, y + by) === key))
              return { x, y, name: key.slice(5) };
          }
        return undefined;
      });
      if (!found) throw new Error('no island in view');
      return found;
    };
    const docked = async (page: Page, island: string) => {
      await expect
        // The trip there takes about 25 frames, however long each is.
        .poll(async () => (await sceneState(page))?.selected, FRAMED)
        .toBe(`node:${island}`);
      await expect(page.locator('[data-details]')).toBeVisible();
      await expect(echo(page, `kubectl describe node ${island}`)).toHaveCount(1);
      await expect(button(page, 'Leave the helm')).toHaveCount(0);
      expect(await steering(page)).toBe(false);
    };

    /** How far the camera is from where it was at home. */
    const fromHome = async (page: Page, home: Awaited<ReturnType<typeof cameraOf>>) => {
      const { position } = await cameraOf(page);
      return Math.hypot(...position.map((value, axis) => value - (home.position[axis] ?? NaN)));
    };

    test('steers and docks by keyboard, and Esc only leaves the helm', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await drawn(page);
      await still(page);
      const home = await cameraOf(page);
      // Patient, as in `takeHelm`: the shaders hold up the page.
      await button(page, 'Take the helm').focus();
      await page.keyboard.press('Enter');
      await patient(button(page, 'Leave the helm')).toBeFocused();
      await steerToNortheastern(page);
      const left = await at(page);
      await page.keyboard.press('Escape');
      await patient(button(page, 'Take the helm')).toBeFocused();
      // The ship stays where it was left, and so does the camera.
      await still(page);
      expect(await at(page)).toEqual(left);
      // As far as it is behind the ship at most, and not back at home.
      expect((await cameraOf(page)).distance).toBeLessThan(62.5);
      expect(await fromHome(page, home)).toBeGreaterThan(5);

      await page.keyboard.press('Enter');
      await patient(button(page, 'Dock at northeastern')).toBeVisible();
      await patient(page.getByRole('status').filter({ hasText: 'northeastern is in reach' })).toHaveCount(1);
      await page.keyboard.press('e');
      await docked(page, 'northeastern');
      const dock = await at(page);
      expect(dock).not.toEqual(left);
      // The camera goes home without it (#386).
      await still(page);
      await page.keyboard.press('Escape');
      await expect.poll(async () => (await sceneState(page))?.selected).toBeUndefined();
      await still(page);
      expect(await at(page)).toEqual(dock);
      expect(await fromHome(page, home)).toBeLessThan(5);
      // And from the dock it sails off by hand.
      await takeHelm(page);
      const off = async () => {
        const { x, z } = await at(page);
        return Math.hypot(x - dock.x, z - dock.z);
      };
      await holdKey(page, 'w', () => expect.poll(off, FRAMED).toBeGreaterThan(5));
    });

    test('coasts to rest after Esc, and the camera goes along (#387)', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await drawn(page);
      await takeHelm(page);
      await still(page);
      // In the page: every frame from Esc on, with the key still down as a visitor has it.
      const steps = await page.evaluate(
        () =>
          new Promise<{ ship: number; view: number }[]>((resolve) => {
            const key = (type: 'keydown' | 'keyup', name: string, code: string) =>
              document.body.dispatchEvent(
                new KeyboardEvent(type, { key: name, code, bubbles: true, cancelable: true }),
              );
            const read = () => ({
              ship: window.__scene3d?.ship?.() ?? [NaN, 0, NaN],
              view: window.__scene3d?.camera?.().position ?? [NaN, 0, NaN],
            });
            const first = read();
            const seen: { ship: number; view: number }[] = [];
            let [before, left] = [first, false];
            const far = (a: readonly number[], b: readonly number[]) =>
              Math.hypot((a[0] ?? NaN) - (b[0] ?? NaN), (a[2] ?? NaN) - (b[2] ?? NaN));
            const look = () => {
              const now = read();
              if (left) seen.push({ ship: far(now.ship, before.ship), view: far(now.view, before.view) });
              else if (far(now.ship, first.ship) > 8) {
                key('keydown', 'Escape', 'Escape');
                left = true;
              }
              before = now;
              if (left && !window.__scene3d?.moving?.()) {
                key('keyup', 'w', 'KeyW');
                resolve(seen);
              } else requestAnimationFrame(look);
            };
            key('keydown', 'w', 'KeyW');
            look();
          }),
      );
      await patient(button(page, 'Take the helm')).toBeVisible();
      const all = (of: 'ship' | 'view') => steps.reduce((sum, step) => sum + step[of], 0);
      expect(all('ship')).toBeGreaterThan(1);
      expect(all('view')).toBeCloseTo(all('ship'), 1);
      expect((await sceneState(page))?.selected).toBeUndefined();
    });

    test('leaves the ship where it is when Esc comes twice before it has docked (#386)', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await drawn(page);
      await still(page);
      const home = await cameraOf(page);
      await button(page, 'Take the helm').focus();
      await page.keyboard.press('Enter');
      await patient(button(page, 'Leave the helm')).toBeFocused();
      await steerToNortheastern(page);
      // In one go, so that it can't have docked in between.
      await page.evaluate(() => {
        for (const key of ['e', 'Escape', 'Escape'])
          document.body.dispatchEvent(
            new KeyboardEvent('keydown', {
              key,
              code: key === 'e' ? 'KeyE' : key,
              bubbles: true,
              cancelable: true,
            }),
          );
      });
      await patient(button(page, 'Take the helm')).toBeVisible();
      await still(page);
      expect((await sceneState(page))?.selected).toBeUndefined();
      expect(await fromHome(page, home)).toBeLessThan(5);
      expect(await shipOf(page)).not.toEqual(BERTH);
    });

    test('steers with a held mouse, which picks nothing, and a click still selects', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await drawn(page);
      await takeHelm(page);
      await still(page);
      const cursor = () =>
        page.locator('[data-scene3d] canvas').evaluate((canvas) => getComputedStyle(canvas).cursor);
      // On an island, which a click would select, and which is to the left.
      const spot = await spotOf(page, 'node:northeastern');
      await page.mouse.move(spot.x, spot.y);
      const start = await at(page);
      const held = await letGoOnceSailing(page);
      await page.mouse.down();
      // The searchlight shows the spot instead.
      expect(await held.evaluate((hold) => hold.cursor)).toBe('none');
      await page.mouse.up();
      // Left, where the mouse is.
      await pastX(page, start.x);
      await expect.poll(cursor).not.toBe('none');
      await still(page);
      expect((await sceneState(page))?.selected).toBeUndefined();
      expect(await steering(page)).toBe(true);
      // Behind the ship, however it has turned.
      expect(await offBow(page)).toBeLessThan(0.05);
      const after = await cameraOf(page);
      await page.mouse.wheel(0, 400);
      await expect.poll(async () => (await cameraOf(page)).distance).toBeGreaterThan(after.distance + 1);
      await still(page);
      const island = await anyIsland(page);
      await page.mouse.click(island.x, island.y);
      await docked(page, island.name);
    });

    test('looks along the bow from any view, and around with the right button', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await drawn(page);
      await still(page);
      const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
      const [x, y] = [width / 2, height / 2];
      const drag = async (button: 'left' | 'right', by: number) => {
        await page.mouse.move(x, y);
        await page.mouse.down({ button });
        // In one move: each step waits for a frame.
        await page.mouse.move(x + by, y);
      };
      // The scene seen from the side.
      await drag('left', 250);
      await page.mouse.up();
      // Not until nothing moves: a drag dies out over a hundred frames, which take CI's slow WebKit over 10 s.
      const view = () => expect.poll(() => offBow(page), { intervals: [50], ...FRAMED });
      await view().toBeGreaterThan(0.5);
      // By keyboard, which waits for fewer frames than a click.
      await button(page, 'Take the helm').press('Enter');
      await expect(button(page, 'Leave the helm')).toBeVisible(FRAMED);
      await view().toBeLessThan(0.05);
      await drag('right', 250);
      await view().toBeGreaterThan(0.5);
      expect(await steering(page)).toBe(true);
      await page.mouse.up({ button: 'right' });
      await view().toBeLessThan(0.05);
      expect((await sceneState(page))?.selected).toBeUndefined();
    });

    for (const by of ['Shift', 'its button'])
      test(`boosts with ${by}, which sails on ahead by itself`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await drawn(page);
        const boost = button(page, 'Boost');
        await expect(boost).toHaveCount(0);
        await takeHelm(page);
        const lit = page.locator('[data-boosting]');
        // Read before the boost: on a busy computer the ship is at the shore ahead by the next call.
        const from = await at(page);
        const heading = await page.evaluate(() => window.__scene3d?.heading?.() ?? NaN);
        const sailsAhead = async () => {
          await expect(lit).toHaveCount(1);
          await expect
            .poll(
              async () => {
                const { x, z } = await at(page);
                return (x - from.x) * Math.cos(heading) - (z - from.z) * Math.sin(heading);
              },
              { intervals: [50], ...FRAMED },
            )
            .toBeGreaterThan(2);
        };
        if (by === 'Shift') await holdKey(page, 'Shift', sailsAhead);
        else {
          await boost.hover();
          await page.mouse.down();
          await sailsAhead();
          await page.mouse.up();
        }
        await expect(lit).toHaveCount(0);
        expect(await steering(page)).toBe(true);
        expect((await sceneState(page))?.selected).toBeUndefined();
        await page.keyboard.press('Escape');
        await expect(boost).toHaveCount(0);
      });

    for (const by of ['Shift', 'its button'])
      test(`looks around with the right button while ${by} boosts`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await drawn(page);
        await takeHelm(page);
        const view = () => expect.poll(() => offBow(page), { intervals: [50], ...FRAMED });
        await view().toBeLessThan(0.05);
        // It sails on ahead all the while: on a slow runner it would be out of the bay before the end (#341).
        await steadyTime(page);
        const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
        const box = by === 'Shift' ? undefined : await button(page, 'Boost').boundingBox();
        const [x, y] = box ? [box.x + box.width / 2, box.y + box.height / 2] : [width / 2, height / 2];
        await page.mouse.move(x, y);
        if (by === 'Shift') await page.keyboard.down('Shift');
        else await page.mouse.down();
        await expect(page.locator('[data-boosting]')).toHaveCount(1);
        await page.mouse.down({ button: 'right' });
        // A third of a turn from there. Across the page from the button is nearly a whole one, back behind the ship.
        await page.mouse.move(x - 250, y, { steps: 5 });
        await view().toBeGreaterThan(0.5);
        await expect(page.locator('[data-boosting]')).toHaveCount(1);
        await page.mouse.up({ button: 'right' });
        await view().toBeLessThan(0.05);
        if (by === 'Shift') await page.keyboard.up('Shift');
        else await page.mouse.up();
        await expect(page.locator('[data-boosting]')).toHaveCount(0);
        expect(await steering(page)).toBe(true);
      });

    test('drops the selection and folds the details when the helm is taken again', async ({ page }) => {
      await drawn(page);
      await takeHelm(page);
      await steerToNortheastern(page);
      await button(page, 'Dock at northeastern').click();
      await docked(page, 'northeastern');
      const there = await at(page);
      await takeHelm(page);
      await expect.poll(async () => (await sceneState(page))?.selected).toBeUndefined();
      await expect(page.locator('[data-details]')).toBeHidden();
      await still(page);
      expect(await steering(page)).toBe(true);
      expect(await at(page)).toEqual(there);
    });

    test('shows Dock over its pier', async ({ page }) => {
      await drawn(page);
      await takeHelm(page);
      await steerToNortheastern(page);
      const prompt = await page.locator('[data-mooring]').boundingBox();
      const pier = await page.evaluate(() => window.__scene3d?.mooring?.());
      if (!prompt || !pier) throw new Error('no prompt');
      expect(Math.abs(prompt.x + prompt.width / 2 - pier.x)).toBeLessThan(2);
      expect(Math.abs(prompt.y + prompt.height - pier.y)).toBeLessThan(2);
    });

    test('takes the helm with a click on the ship', async ({ page }) => {
      await drawn(page);
      const spot = await spotOf(page, 'ship');
      await page.mouse.click(spot.x, spot.y);
      await expect(button(page, 'Leave the helm')).toBeVisible(FRAMED);
    });

    test('steers and docks with a finger on a phone', async ({ browser, browserName }) => {
      test.skip(browserName !== 'chromium', 'only Chromium can hold a finger down in Playwright');
      const context = await browser.newContext({
        viewport: { width: 375, height: 812 },
        hasTouch: true,
        isMobile: true,
        reducedMotion: 'no-preference',
      });
      try {
        const page = await context.newPage();
        await page.addInitScript(() => {
          window.__software3d = true;
        });
        await drawn(page, { width: 375, height: 812 });
        await button(page, 'Take the helm').tap();
        await expect(button(page, 'Leave the helm')).toBeVisible(FRAMED);
        const cdp = await context.newCDPSession(page);
        const start = await at(page);
        await steadyTime(page);
        const held = await letGoOnceSailing(page, 'northeastern');
        // Ahead of the ship, where northeastern's pier is.
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 187, y: 300 }] });
        await held.evaluate(({ cursor }) => cursor);
        // Ahead, where the finger is.
        await pastX(page, start.x);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await still(page);
        expect((await sceneState(page))?.selected).toBeUndefined();
        const dock = button(page, 'Dock at northeastern');
        await expect(dock).toBeVisible();
        // A finger has no E key.
        await expect(dock.getByText('E', { exact: true })).toBeHidden();
        await dock.tap();
        await docked(page, 'northeastern');
      } finally {
        await context.close();
      }
    });

    test('leaves the keys to a field while it has focus, until the scene is clicked', async ({ page }) => {
      await drawn(page);
      await takeHelm(page);
      await still(page);
      const start = await at(page);
      // The prompt leaves at the helm (#359), but the contact form opens there.
      await page.getByRole('banner').getByRole('link', { name: 'Contact', exact: true }).click();
      const prompt = details(page).getByRole('textbox').first();
      await prompt.click();
      await page.keyboard.type('wasde');
      await page.keyboard.press('ArrowLeft');
      await expect(prompt).toHaveValue('wasde');
      await still(page);
      expect(await at(page)).toEqual(start);
      const { x, y } = await emptySpot(page);
      await page.mouse.click(x, y);
      await expect(prompt).not.toBeFocused();
      await holdKey(page, 'ArrowLeft', () => pastX(page, start.x - 3));
      await expect(prompt).toHaveValue('wasde');
    });

    test('sails with no wake and no glide under reduced motion, and docks at once', async ({ page }) => {
      await drawn(page);
      await takeHelm(page);
      // Straight there: the camera is on the ship by the next frame.
      await expect
        .poll(async () => ((await cameraOf(page)).target[0] ?? NaN) - (await at(page)).x)
        .toBeCloseTo(0, 1);
      await steerToNortheastern(page);
      const { target } = await cameraOf(page);
      expect(target[0]).toBeCloseTo((await at(page)).x, 1);
      await button(page, 'Dock at northeastern').click();
      await docked(page, 'northeastern');
    });

    test('keeps the helm for a list, and sends requests from where the ship is', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      // There's no prompt at the helm (#359), so Back runs the list again.
      await drawn(page, undefined, './?run=kubectl%20get%20pods%20-n%20projects');
      // The lighthouse's dock is where the ship starts, with open water ahead.
      await run(page, 'kubectl describe node control-plane');
      await expect(page).toHaveURL(/describe\+node/);
      await page.keyboard.press('Escape');
      await expect.poll(async () => (await sceneState(page))?.selected).toBeUndefined();
      await still(page);
      await takeHelm(page);
      await holdKey(page, 'a', () => pastX(page, -2));
      await still(page);
      const left = await at(page);
      const sent = await page.evaluate(() => window.__scene3d?.packets?.().sent ?? 0);
      await page.goBack();
      await expect
        .poll(() => page.evaluate(() => window.__scene3d?.packets?.().sent ?? 0))
        .toBeGreaterThan(sent);
      expect(await steering(page)).toBe(true);
      expect(await at(page)).toEqual(left);
      await fromList(page, 'node:mastercontrol');
      await docked(page, 'mastercontrol');
    });

    for (const { name, from, to, stays } of [
      {
        name: 'a phone turns',
        from: { width: 375, height: 812 },
        to: { width: 812, height: 375 },
        stays: false,
      },
      {
        name: 'the window only gets smaller',
        from: { width: 1280, height: 800 },
        to: { width: 1024, height: 700 },
        stays: true,
      },
    ] as const) {
      test(`leaves nothing stuck when ${name} with a key down`, async ({ page }) => {
        await drawn(page, from);
        await takeHelm(page);
        await page.keyboard.down('a');
        await pastX(page, 2);
        await page.setViewportSize(to);
        await patient(button(page, stays ? 'Leave the helm' : 'Take the helm')).toBeVisible();
        await page.keyboard.up('a');
        await still(page);
        if (!stays) expect(await shipOf(page)).toEqual(BERTH);
        // And it can still be steered.
        if (!stays) await takeHelm(page);
        const { x, z } = await at(page);
        const sailed = async () => {
          const now = await at(page);
          return Math.hypot(now.x - x, now.z - z);
        };
        await holdKey(page, 'd', () => expect.poll(sailed, FRAMED).toBeGreaterThan(3));
      });
    }

    test('offers no helm inside a pod or on the flat map', async ({ page }) => {
      const stage = await drawn(page);
      await takeHelm(page);
      await fromList(page, 'pod:asktrace');
      await details(page).getByRole('link', { name: 'Step inside', exact: true }).click();
      await inRoom(page, 'asktrace');
      await expect(page.getByRole('button', { name: /the helm$/ })).toHaveCount(0);
      expect(await steering(page)).toBe(false);
      await run(page, 'exit');
      await patient(button(page, 'Take the helm')).toBeVisible();
      await page.evaluate(() => {
        window.__scene3d?.stop();
      });
      await expect(stage.locator('[data-cluster-map="wide"]')).toBeVisible();
      await expect(page.getByRole('button', { name: /the helm$/ })).toHaveCount(0);
    });

    /** What `Dock` touches, with its pier put all over the picture and a little past it. */
    const dockTouches = (page: Page) =>
      page.evaluate(() => {
        const moorAt = window.__scene3d?.moorAt;
        const dock = document.querySelector('[data-mooring] button');
        if (!moorAt || !dock) throw new Error('no Dock');
        const others = [
          ...document.querySelectorAll(
            '[data-helm] button, [data-scene-overlay][data-on], [data-show-details]:not([hidden]), [data-details], [data-group]',
          ),
        ]
          .map((element) => ({
            name: element.getAttribute('aria-label') ?? element.textContent.slice(0, 40),
            box: element.getBoundingClientRect(),
          }))
          .filter(({ box }) => box.width > 0);
        const touches = new Map<string, string>();
        const [across, down] = [80, 40];
        for (let i = -2; i <= across + 2; i++)
          for (let j = -2; j <= down + 2; j++) {
            const [x, y] = [(i / across) * innerWidth, (j / down) * innerHeight];
            moorAt(x, y);
            const { left, top, right, bottom } = dock.getBoundingClientRect();
            const spot = `${[left, top, right, bottom].map(Math.round).join(' ')} for a pier at ${[x, y].map(Math.round).join(' ')}`;
            if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight)
              touches.set('the edge', spot);
            for (const { name, box } of others)
              if (left < box.right && box.left < right && top < box.bottom && box.top < bottom)
                touches.set(name, spot);
          }
        return [...touches].map(([name, spot]) => `${name}: ${spot}`);
      });

    for (const viewport of [
      { width: 320, height: 568 },
      { width: 812, height: 375 },
      { width: 900, height: 700 },
      { width: 2560, height: 1440 },
    ]) {
      test(`fits its buttons at ${String(viewport.width)}x${String(viewport.height)}`, async ({ page }) => {
        // Loads and sails with less motion: at 2560x1440 the arrival and the ship's coast took a slow runner a minute.
        // Even so, with frames as slow as on CI it came to 84 s here.
        if (viewport.width > 1920) test.setTimeout(120_000);
        await drawn(page, viewport);
        await allHere(page);
        await takeHelm(page);
        await still(page);
        // With Dock, over a pier.
        await steerToNortheastern(page);
        // With motion on, so Pause motion is there too.
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await patient(button(page, 'Pause motion')).toBeVisible();
        const boxes = await page.evaluate(() => {
          const area = (element: Element) => {
            const { left, top, right, bottom } = element.getBoundingClientRect();
            const grow = Math.max(0, (44 - (bottom - top)) / 2);
            const name = element.getAttribute('aria-label') ?? element.textContent;
            return { name, left, top: top - grow, right, bottom: bottom + grow };
          };
          const scene = document.querySelector('[data-scene3d] canvas')?.getBoundingClientRect();
          return {
            buttons: [
              ...document.querySelectorAll('[data-helm] button, [data-mooring] button, [data-dock] button'),
            ]
              .filter((element) => element.getBoundingClientRect().width > 0)
              .map(area),
            others: [
              ...document.querySelectorAll(
                '[data-scene-overlay][data-on], [data-show-details]:not([hidden])',
              ),
            ]
              .filter((element) => element.getBoundingClientRect().width > 0)
              .map(area),
            scene: scene && { left: scene.left, right: scene.right, bottom: scene.bottom },
            // Without it, as in Playwright's WebKit on Windows, there's no Sound button (#350).
            audio: typeof AudioContext !== 'undefined',
          };
        });
        // `Dock`, `Boost`, `Leave the helm`, pause, and sound, and on the desk `Hide buttons`.
        const desk = viewport.width >= 900;
        expect(boxes.buttons).toHaveLength((boxes.audio ? 5 : 4) + (desk ? 1 : 0));
        for (const [i, one] of boxes.buttons.entries()) {
          // A mouse has the icons' 36px, a finger 44.
          expect(one.right - one.left, one.name).toBeGreaterThanOrEqual(desk ? 36 : MIN_TARGET);
          expect(one.left, one.name).toBeGreaterThanOrEqual(boxes.scene?.left ?? 0);
          expect(one.right, one.name).toBeLessThanOrEqual(boxes.scene?.right ?? 0);
          for (const other of [...boxes.buttons.slice(i + 1), ...boxes.others]) {
            // Firefox puts two that touch 0.00002 px over each other.
            const [right, bottom] = [other.right - 0.01, other.bottom - 0.01];
            const apart =
              one.right - 0.01 <= other.left ||
              right <= one.left ||
              one.bottom - 0.01 <= other.top ||
              bottom <= one.top;
            expect(apart, `${one.name} and ${other.name}`).toBe(true);
          }
        }
        await expectNoHorizontalOverflow(page);
        await expectNoSeriousA11yViolations(page);
        // Wherever the pier is (#357), as the ship never stops at quite the same place.
        expect(await dockTouches(page), 'folded').toEqual([]);
        // On phones the open details cover all of these buttons.
        if (viewport.width < 900) return;
        // The contact form opens the details and leaves the helm to the visitor.
        await page.getByRole('banner').getByRole('link', { name: 'Contact', exact: true }).click();
        await expect(details(page)).toBeVisible();
        await expect(button(page, 'Dock at northeastern')).toBeVisible();
        // The scene reads the cards' new size a frame or more after they open.
        await expect.poll(() => dockTouches(page), { ...FRAMED, message: 'open' }).toEqual([]);
      });
    }
  });

  test('rounds the end of the buttons without the clip, which a browser can skip (#362)', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await drawn(page);
    const helm = page.getByRole('button', { name: 'Take the helm', exact: true });
    const corners = (px: string) => expect(helm).toHaveCSS('border-radius', px);
    await corners('0px 10px 10px 0px');
    // Self-heal and Break something stand after it now.
    await run(page, 'kubectl chaos start');
    await expect(page.locator('[data-heal]')).toBeVisible();
    await corners('0px');
  });

  test.describe('the pod room (#191)', () => {
    test.describe.configure({ timeout: LONG_MS });
    /** Which pod we're inside. Wait for it with `patient`: a step out takes a few frames, over 5 s on a slow runner (#411). */
    const roomOf = (page: Page) => page.evaluate(() => window.__scene3d?.room?.());

    test('steps out to the whole island when the pod it shows crashes (#362)', async ({ page }) => {
      await drawn(page);
      await run(page, 'kubectl exec -it asktrace -- sh');
      await inRoom(page, 'asktrace');
      await run(page, 'kubectl chaos start');
      await patient.poll(() => roomOf(page)).toBeUndefined();
      await expect.poll(async () => (await sceneState(page))?.smoking).toEqual(['pod:asktrace']);
      await arrived(page);
      expect((await sceneState(page))?.selected).toBe('pod:asktrace');
      expect((await cameraOf(page)).distance).toBeGreaterThanOrEqual(55);
    });

    const labels = (page: Page) => page.locator('[data-scene-labels] [data-label]:not([data-hidden])');
    /**
     * How far from its target the room's view stands: 0, 6.6, 11.56, back by the free height, then by half a unit at a
     * time until the room's corner (5.6, 0, 3.4) fits left of the details (`roomViews`).
     */
    const wideRoom = async (page: Page) => {
      const [up, back] = [3.9, 12.56];
      const whole = Math.hypot(up, back);
      const { width, aspect } = await page.evaluate(() => {
        const scene = document.querySelector('[data-scene3d] canvas')?.getBoundingClientRect();
        const card = document.querySelector('[data-details]')?.getBoundingClientRect();
        if (!scene) throw new Error('no scene');
        return {
          width: card?.width ? (card.left - scene.left) / scene.width : 1,
          aspect: scene.width / scene.height,
        };
      });
      let distance = whole / (await freeShare(page));
      const nearer = (back * 4.4 - up * 2.7) / whole;
      const half = Math.tan((21 * Math.PI) / 180) * aspect;
      while (5.6 / ((distance - nearer) * half) > 0.95 * width) distance += 0.5;
      return distance;
    };
    const roomPosition = async (page: Page) => {
      const by = (await wideRoom(page)) / Math.hypot(3.9, 12.56);
      return [0, 2.7 + 3.9 * by, 12.56 * by - 1].map((n) => Math.round(n * 10) / 10);
    };
    const ROOM = {
      'room:container': 'kubectl describe pod asktrace',
      'room:configmap': 'kubectl get configmap asktrace-config -o yaml',
      'room:secret': 'kubectl get secret asktrace-story -o yaml',
      'room:service': 'kubectl describe svc asktrace',
      'room:events': 'kubectl get events --for pod/asktrace',
    };

    test('steps inside from the details, runs what each object runs, and leaves to the pod', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const stage = await drawn(page);
      await run(page, 'kubectl describe pod asktrace');
      await pressStepInside(page);
      await expect(echo(page, 'kubectl exec -it asktrace -- sh')).toHaveCount(1);
      await inRoom(page, 'asktrace');
      await arrived(page);
      const camera = await cameraOf(page);
      expect(camera.position.map((n) => Math.round(n * 10) / 10)).toEqual(await roomPosition(page));
      expect(camera.target.map((n) => Math.round(n * 10) / 10)).toEqual([0, 2.7, -1]);
      // Every object labelled, and the keyboard list is the room's.
      await expect(labels(page)).toHaveText(
        [
          'container: main',
          'ConfigMap asktrace-config',
          'Secret asktrace-story',
          'Service asktrace',
          'Events',
        ],
        { useInnerText: true },
      );
      await expect(stage.getByRole('toolbar', { name: 'Scene objects' }).getByRole('button')).toHaveText([
        'container/main',
        'configmap/asktrace-config',
        'secret/asktrace-story',
        'svc/asktrace',
        'events',
      ]);
      for (const [key, command] of Object.entries(ROOM)) {
        // The container's describe ran once already, to select the pod.
        const before = await echo(page, command).count();
        const at = await screenOf(page, key);
        await page.mouse.click(at.x, at.y);
        await expect(echo(page, command)).toHaveCount(before + 1);
        expect(await roomOf(page)).toBe('asktrace');
      }
      await page.keyboard.press('Escape');
      await patient.poll(() => roomOf(page)).toBeUndefined();
      await expect.poll(async () => (await sceneState(page))?.selected).toBe('pod:asktrace');
      await arrived(page);
      expect((await cameraOf(page)).distance).toBeCloseTo(39 / (await freeShare(page)), 1);
      await expect(labels(page).filter({ hasText: 'northeastern' })).toHaveCount(1);
    });

    // The room's view refits to the box, one resize per page: on CI, WebKit has taken a second resize (back
    // from a tall box) without laying the page out again, so no resize reached the page (tests/e2e/CLAUDE.md).
    /** Polls the camera's distance; a failure says which resizes and refits the page saw. */
    const roomDistance = (page: Page) => {
      const poll = expect.poll(async () => (await cameraOf(page)).distance);
      const explain = async (error: unknown) => {
        const fits = await page.evaluate(() => window.__scene3d?.fits);
        throw new Error(`The room's view did not refit; the page saw: ${JSON.stringify(fits)}`, {
          cause: error,
        });
      };
      return {
        above: (least: number) => poll.toBeGreaterThan(least).catch(explain),
        near: (distance: number) => poll.toBeCloseTo(distance, 1).catch(explain),
      };
    };
    const crumb = (page: Page, name: string) =>
      page.getByRole('navigation', { name: 'Where you are' }).getByRole('button', { name });
    const enterRoom = async (page: Page) => {
      await run(page, 'kubectl exec -it asktrace -- sh');
      await inRoom(page, 'asktrace');
      await arrived(page);
    };

    test.describe('when its chunk is gone, as after a deploy (#346)', () => {
      test.use({
        expectedConsoleError:
          /Failed to load resource|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/,
      });
      /** Answers the room's chunk as a deploy that removed it does, this many times, and counts the page's loads. */
      const without = async (page: Page, times: number) => {
        const seen = { missing: 0, loads: 0 };
        page.on('load', () => (seen.loads += 1));
        await page.route(/\/room\.[^/]*\.js$/, async (route) => {
          if (seen.missing >= times) return route.continue();
          seen.missing += 1;
          return route.fulfill({ status: 404, body: 'gone' });
        });
        return seen;
      };

      test('reloads the page, and steps inside the pod', async ({ page }) => {
        const seen = await without(page, 1);
        await drawn(page);
        await run(page, 'kubectl exec -it asktrace -- sh');
        await expect.poll(() => seen.loads, FRAMED).toBe(2);
        await inRoom(page, 'asktrace');
        await expect(crumb(page, 'exit')).toBeVisible();
      });

      test('leaves the pod when a reload does not help, and reloads only once', async ({ page }) => {
        const seen = await without(page, Infinity);
        await drawn(page);
        await run(page, 'kubectl exec -it asktrace -- sh');
        await expect.poll(() => seen.missing, FRAMED).toBe(2);
        await expect(crumb(page, 'exit')).toHaveCount(0);
        await arrived(page);
        // As far from the pod as when it's selected, not up against it.
        expect((await cameraOf(page)).distance).toBeGreaterThan(15);
        expect(seen.loads).toBe(2);
      });
    });

    test("backs the room's view out along the same line when the box is too narrow for the floor", async ({
      page,
    }) => {
      await drawn(page);
      await enterRoom(page);
      const wide = (await cameraOf(page)).distance;
      expect(wide).toBeCloseTo(await wideRoom(page), 1);
      await page.setViewportSize({ width: 1024, height: 1366 });
      await roomDistance(page).above(wide + 2);
    });

    test("brings the room's view back in when the box widens", async ({ page }) => {
      await drawn(page, { width: 1024, height: 1366 });
      await enterRoom(page);
      const narrow = (await cameraOf(page)).distance;
      expect(narrow).toBeCloseTo(await wideRoom(page), 1);
      await page.setViewportSize({ width: 1280, height: 800 });
      // 0.90 of the tall box is free, and 0.83 of this one.
      await expect.poll(() => freeShare(page)).toBeLessThan(0.87);
      const wide = await wideRoom(page);
      expect(wide).toBeLessThan(narrow - 2);
      await roomDistance(page).near(wide);
    });

    test('steps all the way back for a card that opens with the room (#376)', async ({ page }) => {
      await drawn(page, { width: 1024, height: 1366 });
      // The second time the room's code is there, so the step comes before the card was ever measured.
      await enterRoom(page);
      await run(page, 'exit');
      await patient.poll(() => roomOf(page)).toBeUndefined();
      await page.getByRole('button', { name: 'Hide', exact: true }).click();
      await expect(page.getByRole('region', { name: 'Details' })).toBeHidden();
      await arrived(page);
      await enterRoom(page);
      const { distance, limits } = await cameraOf(page);
      expect(distance).toBeCloseTo(await wideRoom(page), 1);
      // It was held at a limit worked out for the room without the card.
      expect(limits.maxDistance).toBeGreaterThan(distance + 2);
    });

    test('steps inside on a double click on a pod, not on a control plane component', async ({ page }) => {
      await drawn(page);
      const pod = await spotOf(page, 'pod:huskyhub', 2);
      await page.mouse.dblclick(pod.x, pod.y);
      await expect(echo(page, 'kubectl exec -it huskyhub -- sh')).toHaveCount(1);
      await inRoom(page, 'huskyhub');
      await run(page, 'exit');
      await patient.poll(() => roomOf(page)).toBeUndefined();
      // A control plane component is no project pod: it's described. (The first click moves the camera, so the
      // second can land beside it.) Its middle can be behind the CKAD flag, which picks over it (#309).
      await page.keyboard.press('Escape');
      await arrived(page);
      const etcd = await spotOf(page, 'component:etcd-control-plane');
      await page.mouse.dblclick(etcd.x, etcd.y);
      await expect(echo(page, 'kubectl describe pod etcd-control-plane -n kube-system')).not.toHaveCount(0);
      expect(await roomOf(page)).toBeUndefined();
      await expect(
        page.locator('[role="log"][aria-label="Terminal output"]').getByText(/^\$ kubectl exec/),
        'only the pod was stepped into',
      ).toHaveCount(1);
    });

    for (const motion of ['no-preference', 'reduce'] as const) {
      test(`About keeps the room, and the cluster crumb goes home after it (motion: ${motion})`, async ({
        page,
      }) => {
        // Into a pod, About, and out again: CI's software WebGL in WebKit can take most of the usual 30 s.
        test.slow();
        await page.emulateMedia({ reducedMotion: motion });
        await drawn(page);
        // With the terminal folded, as About leaves it (#359).
        const home = (await cameraOf(page)).distance;
        await enterRoom(page);
        const before = await echo(page, 'kubectl cluster-info').count();
        // The sections fold the terminal (#359), which leaves the picture as it is.
        const wide = await wideRoom(page);
        await (await chip(page, 'About')).click();
        await expect(echo(page, 'kubectl cluster-info')).toHaveCount(before + 1);
        await arrived(page);
        expect(await roomOf(page)).toBe('asktrace');
        expect((await cameraOf(page)).distance).toBeCloseTo(wide, 1);
        await crumb(page, 'sohan-cluster').click();
        await patient.poll(() => roomOf(page)).toBeUndefined();
        await expect.poll(async () => (await cameraOf(page)).distance).toBeCloseTo(home, 1);
      });
    }

    test('goes home when it leaves with nothing selected', async ({ page }) => {
      await drawn(page);
      const home = await homeBesideCards(page);
      await enterRoom(page);
      // A list clears the selection, so leaving changes nothing the camera could follow.
      await run(page, 'kubectl get nodes');
      await expect(echo(page, 'kubectl get nodes')).toHaveCount(1);
      await page.getByRole('banner').getByRole('link', { name: 'Contact' }).click();
      await patient.poll(() => roomOf(page)).toBeUndefined();
      await expect.poll(async () => (await cameraOf(page)).distance).toBeCloseTo(home, 1);
    });

    test('goes home when the cluster crumb is pressed during the step in', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await drawn(page);
      const home = await homeBesideCards(page);
      // On the first frame after the crumbs show: the flight only starts there, so it can't be over however slow the
      // frames are. A Playwright click can come after it, and so could a timer (#308).
      const pressed = page.evaluate(
        () =>
          new Promise<boolean>((resolve) => {
            const crumbs = document.querySelector<HTMLElement>('[data-crumbs]');
            if (!crumbs) throw new Error('no crumbs');
            new MutationObserver((_, observer) => {
              if (crumbs.hidden) return;
              observer.disconnect();
              requestAnimationFrame(() => {
                const gliding = window.__scene3d?.gliding?.() === true;
                crumbs.querySelector<HTMLElement>('[data-leave]')?.click();
                resolve(gliding);
              });
            }).observe(crumbs, { attributes: true });
          }),
      );
      await run(page, 'kubectl exec -it asktrace -- sh');
      expect(await pressed, 'pressed during the step').toBe(true);
      await expect(crumb(page, 'sohan-cluster')).toBeHidden();
      await arrived(page);
      expect(await roomOf(page)).toBeUndefined();
      expect((await cameraOf(page)).distance).toBeCloseTo(home, 1);
    });

    test('cuts in and out under reduced motion, with nothing turning or flowing', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await drawn(page);
      await countMotion(page);
      await run(page, 'kubectl exec -it asktrace -- sh');
      await inRoom(page, 'asktrace');
      expect((await cameraOf(page)).position.map((n) => Math.round(n * 10) / 10)).toEqual(
        await roomPosition(page),
      );
      await run(page, 'kubectl get configmap asktrace-config -o yaml');
      await expect(echo(page, 'kubectl get configmap asktrace-config -o yaml')).toHaveCount(1);
      await run(page, 'exit');
      await patient.poll(() => roomOf(page)).toBeUndefined();
      const near = 39 / (await freeShare(page));
      await expect.poll(async () => (await cameraOf(page)).distance).toBeCloseTo(near, 1);
      expect(await movingFrames(page)).toBe(0);
    });

    test('steps outside to another project that is picked inside a pod (#366)', async ({ page }) => {
      await drawn(page);
      await run(page, 'kubectl exec -it huskyhub -- sh');
      await inRoom(page, 'huskyhub');
      await run(page, 'kubectl get pods -n projects');
      await expect(echo(page, 'kubectl get pods -n projects')).toHaveCount(1);
      expect(await roomOf(page)).toBe('huskyhub');
      const details = page.getByRole('region', { name: 'Details' });
      await details.getByRole('link', { name: 'asktrace', exact: true }).click();
      await expect(details.getByRole('heading', { name: 'askTRACE' })).toBeVisible();
      await patient.poll(() => roomOf(page)).toBeUndefined();
      await expect.poll(async () => (await sceneState(page))?.selected).toBe('pod:asktrace');
      await expect(page.getByRole('navigation', { name: 'Where you are' })).not.toContainText('huskyhub');
    });

    test('leaves by a crumb or exit, for what that command shows; other commands stay (#259)', async ({
      page,
    }) => {
      await drawn(page);
      await run(page, 'kubectl exec -it asktrace -- sh');
      await inRoom(page, 'asktrace');
      await page
        .getByRole('navigation', { name: 'Where you are' })
        .getByRole('button', { name: 'northeastern' })
        .click();
      await patient.poll(() => roomOf(page)).toBeUndefined();
      await expect.poll(async () => (await sceneState(page))?.selected).toBe('node:northeastern');
      await run(page, 'kubectl exec -it safehaven -- sh');
      await inRoom(page, 'safehaven');
      // Any other command, a typo included, keeps the room (#259); exit leaves.
      await run(page, 'kubectl get nodes');
      await run(page, 'kubectl gte pods');
      await expect(echo(page, 'kubectl gte pods')).toHaveCount(1);
      expect(await roomOf(page)).toBe('safehaven');
      await run(page, 'exit');
      await patient.poll(() => roomOf(page)).toBeUndefined();
      // The cluster is back, and its objects take clicks again.
      const pod = await screenOf(page, 'pod:asktrace');
      await page.mouse.click(pod.x, pod.y);
      await expect(echo(page, 'kubectl describe pod asktrace')).toHaveCount(1);
    });

    // The details window opens under the finger: at 320 its Close button lands on the Secret, and its
    // links on the Service. The tap's own click must not reach them.
    test('a tap never presses what its details window put under the finger (#266)', async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width: 320, height: 568 },
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      await page.addInitScript(() => {
        window.__software3d = true;
        const clicks: string[] = [];
        Object.assign(window, { clicksInWindow: clicks });
        window.addEventListener(
          'click',
          ({ target }) => {
            if (target instanceof Element && target.closest('[data-details]')) clicks.push(target.tagName);
          },
          true,
        );
      });
      await drawn(page, { width: 320, height: 568 }, './?run=kubectl+describe+pod+asktrace');
      await details(page).getByRole('link', { name: 'Step inside', exact: true }).press('Enter');
      await inRoom(page, 'asktrace');
      for (const key of ['room:configmap', 'room:secret', 'room:service', 'room:events']) {
        await details(page).getByRole('button', { name: 'Close' }).press('Enter');
        await expect(details(page)).toBeHidden();
        // Closing refits the scene a frame later: tap once the object has stopped moving.
        await expect(async () => {
          const last = await screenOf(page, key);
          await page.evaluate(() => new Promise((done) => setTimeout(done, 100)));
          const now = await screenOf(page, key);
          expect(Math.hypot(now.x - last.x, now.y - last.y)).toBeLessThan(0.5);
        }).toPass();
        const at = await screenOf(page, key);
        await page.evaluate(() => {
          (window as Window & { clicksInWindow?: string[] }).clicksInWindow?.splice(0);
        });
        await page.touchscreen.tap(at.x, at.y);
        await expect(details(page)).toBeVisible();
        // Past the click a browser sends after a tap, one task later.
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 50))));
        expect(
          await page.evaluate(() => (window as Window & { clicksInWindow?: string[] }).clicksInWindow),
          key,
        ).toEqual([]);
        await expect(details(page)).toBeVisible();
      }
      await context.close();
    });

    // Cancelling the tap's click must not cancel this too: a tablet's keyboard closes as the prompt blurs.
    test('a tap on the scene takes focus from the prompt, as a tap anywhere does (#266)', async ({
      browser,
    }) => {
      const context = await browser.newContext({
        viewport: { width: 1180, height: 820 },
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      await drawn(page, { width: 1180, height: 820 });
      const input = page.getByRole('combobox', { name: 'Command' });
      await input.tap();
      await expect(input).toBeFocused();
      const at = await spotOf(page, 'node:northeastern', 2);
      await page.touchscreen.tap(at.x, at.y);
      await expect(details(page).getByText('describe node/northeastern')).toBeVisible();
      await expect(input).not.toBeFocused();
      await context.close();
    });

    // Found on my iPhone (#266): sideways, the button sat on the container.
    for (const [width, height] of [
      [752, 290],
      [568, 320],
    ] as const) {
      test(`keeps Leave off the room's objects on a phone sideways at ${String(width)}px`, async ({
        page,
      }) => {
        await drawn(page, { width, height });
        const pod = await screenOf(page, 'pod:neu-grade-calculator');
        await page.mouse.click(pod.x, pod.y);
        await details(page).getByRole('link', { name: 'Step inside', exact: true }).press('Enter');
        await inRoom(page, 'neu-grade-calculator');
        const leave = page.getByRole('button', { name: 'Leave pod/neu-grade-calculator' });
        const clear = async () => {
          const box = await leave.boundingBox();
          const stage = await page.getByRole('region', { name: 'Cluster map' }).boundingBox();
          if (!box || !stage) throw new Error('no box');
          expect(box.height).toBeGreaterThanOrEqual(MIN_TARGET);
          // The room's objects start about a third of the way down (a little more since the header sits above
          // the scene, #305).
          expect(box.y + box.height).toBeLessThanOrEqual(stage.y + stage.height * 0.4);
          const container = await screenOf(page, 'room:container');
          expect(container.y).toBeGreaterThan(box.y + box.height);
        };
        await expect(details(page)).toBeVisible();
        await clear();
        await details(page).getByRole('button', { name: 'Close' }).press('Enter');
        await expect(details(page)).toBeHidden();
        await clear();
        await expect(page.getByRole('heading', { level: 1, name: 'Sohan Patil' })).toBeVisible();
        await leave.press('Enter');
        await patient.poll(() => roomOf(page)).toBeUndefined();
      });
    }

    // The longest names we have (#311).
    for (const [width, height] of [
      [320, 568],
      [375, 812],
      [812, 375],
      [1280, 800],
    ] as const) {
      test(`shows all five labels without overlap at ${String(width)}x${String(height)}`, async ({
        page,
      }) => {
        const slug = 'neu-grade-calculator';
        await drawn(page, { width, height });
        const pod = await screenOf(page, `pod:${slug}`);
        await page.mouse.click(pod.x, pod.y);
        await details(page).getByRole('link', { name: 'Step inside', exact: true }).press('Enter');
        await inRoom(page, slug);
        await arrived(page);
        await details(page)
          .getByRole('button', { name: /^(Close|Hide)$/ })
          .press('Enter');
        await expect(details(page)).toBeHidden();
        await expect(async () => {
          const boxes = await labelBoxes(page);
          expect(boxes.labels.map(({ key }) => key).sort()).toEqual(Object.keys(ROOM).sort());
          expectDecluttered(boxes);
        }).toPass({ timeout: 10_000 });
      });
    }

    test('fills a phone with the room; a tap opens its details, and Leave goes back', async ({ page }) => {
      await drawn(page, { width: 375, height: 667 });
      const pod = await upClose(page, 'pod:asktrace', 'northeastern');
      await page.mouse.click(pod.x, pod.y);
      const step = details(page).getByRole('link', { name: 'Step inside', exact: true });
      const box = await step.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(36);
      // The button's hit area reaches 44px, as the skip button's does.
      const hit = await step.evaluate((button) => {
        const after = getComputedStyle(button, '::after');
        return button.getBoundingClientRect().height - 2 * parseFloat(after.top);
      });
      expect(hit).toBeGreaterThanOrEqual(MIN_TARGET);
      await step.press('Enter');
      await inRoom(page, 'asktrace');
      // From the keyboard, focus goes on to the details, which now say what's in the room.
      await expect(details(page)).toBeFocused();
      await details(page).getByRole('button', { name: 'Close' }).click();
      await expect(details(page)).toBeHidden();
      await expect(labels(page)).toHaveText(['container: main', 'ConfigMap', 'Secret', 'Service', 'Events'], {
        useInnerText: true,
      });
      // The floor fits across.
      const canvas = await page.locator('[data-scene3d] canvas').boundingBox();
      const left = await screenOf(page, 'room:configmap');
      const right = await screenOf(page, 'room:secret');
      if (!canvas) throw new Error('no canvas');
      expect(left.x).toBeGreaterThan(canvas.x);
      expect(right.x).toBeLessThan(canvas.x + canvas.width);
      const secret = await screenOf(page, 'room:secret');
      await page.mouse.click(secret.x, secret.y);
      await expect(details(page)).toBeVisible();
      await expect(details(page).getByRole('heading', { name: 'Secret: the story' })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await details(page).getByRole('button', { name: 'Close' }).click();
      await page.getByRole('button', { name: 'Leave pod/asktrace' }).click();
      await patient.poll(() => roomOf(page)).toBeUndefined();
      await expect.poll(async () => (await sceneState(page))?.selected).toBe('pod:asktrace');
    });
  });

  test.describe('until 3D is ready (#185)', () => {
    /**
     * From before the first paint until the scene is ready, notes every frame on which a 2D map shows
     * (`window.saw2d`), so a flash of the map between first paint and 3D fails.
     */
    const watchForMap = (page: Page) =>
      page.addInitScript(() => {
        const seen: string[] = [];
        const watch = { seen, frames: 0 };
        Object.assign(window, { saw2d: watch });
        const sample = () => {
          if (document.querySelector('[data-renderer="webgl"]')) return;
          // Nothing is painted until every stylesheet in the head has loaded (they block rendering): from
          // then on, no map may show.
          const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];
          if (links.length === 0 || links.some((link) => link.sheet === null)) {
            requestAnimationFrame(sample);
            return;
          }
          watch.frames += 1;
          for (const map of document.querySelectorAll<SVGElement>('[data-cluster-map]')) {
            const box = map.getBoundingClientRect();
            if (box.width > 0 && getComputedStyle(map).visibility === 'visible') {
              seen.push(`${map.dataset.clusterMap ?? ''}@${String(Math.round(performance.now()))}ms`);
            }
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
    /** The maps seen after the first paint, and how many frames were checked (none would prove nothing). */
    const saw2d = (page: Page) =>
      page.evaluate(
        () =>
          (window as Window & { saw2d?: { seen: string[]; frames: number } }).saw2d ?? {
            seen: ['no sampler'],
            frames: 0,
          },
      );

    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      test(`never shows the 2D map before 3D at ${String(viewport.width)}x${String(viewport.height)}`, async ({
        page,
      }) => {
        await watchForMap(page);
        await drawn(page, viewport);
        const { seen, frames } = await saw2d(page);
        expect(seen).toEqual([]);
        expect(frames).toBeGreaterThan(0);
      });
    }

    test('shows the map from the first paint without WebGL2', async ({ page }) => {
      await page.addInitScript(() => {
        Reflect.deleteProperty(window, 'WebGL2RenderingContext');
      });
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('./');
      expect(await page.evaluate(() => document.documentElement.hasAttribute('data-hold3d'))).toBe(false);
      await expect(page.locator('[data-cluster-map="wide"]')).toBeVisible();
    });

    test('shows the map after 6 seconds if 3D never arrives', async ({ page }) => {
      // Paused from the start, so only runFor moves time: a running clock also counts the page's load.
      await page.clock.install({ time: 0 });
      await page.clock.pauseAt(1000);
      // The chunk is asked for and never answered.
      await page.route(SCENE_CHUNK, () => undefined);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('./');
      const map = page.locator('[data-cluster-map="wide"]');
      await expect(map).toBeHidden();
      await page.clock.runFor(5000);
      await expect(map).toBeHidden();
      await page.clock.runFor(1000);
      await expect(map).toBeVisible();
    });

    test('shows the map without JavaScript', async ({ browser }) => {
      const context = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width: 1280, height: 800 },
      });
      const page = await context.newPage();
      await page.goto('./');
      await expect(page.locator('[data-cluster-map="wide"]')).toBeVisible();
      await context.close();
    });
  });

  test.describe('the bay around the harbor (#339)', () => {
    test.describe.configure({ timeout: LONG_MS });
    const takeHelm = async (page: Page) => {
      await page.getByRole('button', { name: 'Take the helm' }).click();
      await expect(page.getByRole('button', { name: 'Leave the helm' })).toBeVisible(FRAMED);
    };

    test('sails out to the bottle, past where the harbor ends, and home from there', async ({ page }) => {
      await drawn(page);
      await inTheBay(page);
      // From the pier nearest to it, where the ship is at once while motion is reduced: from its berth the trip took a
      // busy computer most of the test's time (#343).
      await run(page, 'kubectl describe node personal');
      await expect.poll(async () => (await sceneState(page))?.selected, FRAMED).toBe('node:personal');
      await still(page);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await takeHelm(page);
      // The keys go down and up in the page, on the frame they should: at three frames a second, one frame of a full
      // turn is most of a quarter.
      const there = page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const key = (type: 'keydown' | 'keyup', code: string) =>
              document.body.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
            const held = new Set<string>();
            const hold = (code: string, on: boolean) => {
              if (held.has(code) === on) return;
              if (on) held.add(code);
              else held.delete(code);
              key(on ? 'keydown' : 'keyup', code);
            };
            const from = window.__scene3d?.frames?.().drawn ?? 0;
            const look = () => {
              const [x, , z] = window.__scene3d?.ship?.() ?? [NaN, 0, NaN];
              const [gx, , gz] = window.__scene3d?.bay?.()?.finds.bottle.near ?? [NaN, 0, NaN];
              const far = Math.hypot(gx - x, gz - z);
              if (far < 20 || (window.__scene3d?.frames?.().drawn ?? 0) - from > 1500) {
                for (const code of ['KeyW', 'KeyA', 'KeyD']) hold(code, false);
                resolve(far);
                return;
              }
              const off = Math.atan2(z - gz, gx - x) - (window.__scene3d?.heading?.() ?? 0);
              const turn = Math.atan2(Math.sin(off), Math.cos(off));
              hold('KeyW', true);
              hold('KeyA', turn > 0.12);
              hold('KeyD', turn < -0.12);
              requestAnimationFrame(look);
            };
            look();
          }),
      );
      expect(await there).toBeLessThan(20);
      await fromList(page, 'node:mastercontrol');
      await expect.poll(async () => (await sceneState(page))?.selected, FRAMED).toBe('node:mastercontrol');
      await expect(page.getByRole('button', { name: 'Leave the helm' })).toHaveCount(0);
      await still(page);
      const home = await page.evaluate(() => {
        const [x, , z] = window.__scene3d?.ship?.() ?? [NaN, 0, NaN];
        return Math.hypot(x, z);
      });
      // At its pier, 84 from the middle.
      expect(home).toBeLessThan(90);
    });

    test('is there and lies still with reduced motion', async ({ page }) => {
      await drawn(page);
      // What loads last draws a frame or two each, up to a second apart.
      await allHere(page);
      await still(page);
      const frames = () => page.evaluate(() => window.__scene3d?.frames?.().drawn ?? 0);
      // What just loaded shows at once, and the frames that draw it and the tags come right after (#343).
      const rests = async () => {
        const before = await frames();
        await page.waitForTimeout(600);
        return (await frames()) === before;
      };
      await expect.poll(rests, { timeout: 10_000 }).toBe(true);
      expect(await rests(), 'and it stays at rest').toBe(true);
    });

    test('is there again in the other arrangement, once the window turns', async ({ page }) => {
      await drawn(page);
      await inTheBay(page);
      const wide = await page.evaluate(() => window.__scene3d?.bay?.()?.middle);
      await page.setViewportSize({ width: 390, height: 844 });
      await expect
        .poll(() => page.evaluate(() => window.__scene3d?.bay?.()?.middle ?? null), FRAMED)
        .not.toEqual(wide);
      await inTheBay(page);
      await expect(page.locator('[data-scene3d] canvas')).toHaveCount(1);
    });

    test.describe('when its chunk fails to load', () => {
      test.use({
        expectedConsoleError:
          /Failed to load resource|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/,
      });

      test('keeps the harbor, and the helm in it', async ({ page }) => {
        let aborted = false;
        await page.route(/\/bay\.[^/]*\.js$/, async (route) => {
          aborted = true;
          await route.abort();
        });
        const stage = await drawn(page);
        await expect.poll(() => aborted, FRAMED).toBe(true);
        await takeHelm(page);
        await expect(stage).toHaveAttribute('data-renderer', 'webgl');
        expect(await page.evaluate(() => window.__scene3d?.bay?.() === undefined)).toBe(true);
      });
    });
  });

  test.describe('what each island was (#343)', () => {
    test.describe.configure({ timeout: LONG_MS });
    const tags = (page: Page) => page.locator('[data-label^="group:"]:not([data-hidden])');
    /** Looks straight down from as far out as it goes. */
    const lookDown = async (page: Page) => {
      const box = await page.locator('[data-scene3d] canvas').boundingBox();
      if (!box) throw new Error('no canvas');
      const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await page.mouse.move(middle.x, middle.y - 100);
      await page.mouse.down();
      await page.mouse.move(middle.x, middle.y + 200, { steps: 4 });
      await page.mouse.up();
      for (let i = 0; i < 24; i++) await page.mouse.wheel(0, 400);
      await still(page);
    };

    test('names the kinds of islands from above, clear of the header, and not from near the water', async ({
      page,
    }) => {
      await drawn(page);
      await inTheBay(page);
      await expect(tags(page)).toHaveCount(0);
      await lookDown(page);
      await expect(tags(page)).toHaveText(
        [/^role=education\s+2 nodes$/, /^role=work\s+3 nodes$/, /^role=personal\s+1 node$/],
        {
          timeout: FRAMED.timeout,
        },
      );
      const header = await page.locator('[data-scene-header]').boundingBox();
      if (!header) throw new Error('no header');
      for (const name of [
        'mumbai',
        'sparks-foundation',
        'northeastern',
        'mastercontrol',
        'capgemini',
        'personal',
      ])
        expect((await screenOf(page, `node:${name}`)).y, name).toBeGreaterThan(header.y + header.height);
      await page.keyboard.press('Escape');
      await arrived(page);
      await expect(tags(page)).toHaveCount(0);
    });

    test.describe('when their chunk fails to load', () => {
      test.use({
        expectedConsoleError:
          /Failed to load resource|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/,
      });

      test('keeps the islands plain, and everything on them works', async ({ page }) => {
        let aborted = false;
        await page.route(/\/landmarks\.[^/]*\.js$/, async (route) => {
          aborted = true;
          await route.abort();
        });
        const stage = await drawn(page);
        await expect.poll(() => aborted, FRAMED).toBe(true);
        await run(page, 'kubectl describe node capgemini');
        await expect.poll(async () => (await sceneState(page))?.selected, FRAMED).toBe('node:capgemini');
        await expect(stage).toHaveAttribute('data-renderer', 'webgl');
        expect(await page.evaluate(() => window.__scene3d?.landmarks?.())).toBe(false);
      });
    });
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
      await expect(stage.locator('[data-cluster-map="wide"]')).toBeVisible();
    });
  });
});
