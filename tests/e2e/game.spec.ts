import {
  chip,
  expectHydrated,
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTappable,
  finishLoading,
  unfold,
} from '../support/checks';
import { expect, test } from '../support/fixtures';
import { allHere, arrivedBefore, FRAMED, LOAD_MS, LONG_MS, spotOf, still } from '../support/scene';

import type { Page } from '@playwright/test';

/**
 * Stage 6 game state (#241): the fixtures build puts the game on `window.__game`, so these set a
 * pod's state straight away and read it on the health pill and the 2D map. Phases are read from the DOM, never from pixels.
 */

type GameState = NonNullable<Window['__game']> extends { set: (state: infer S) => void } ? S : never;

/** Waits for the hook (it comes with the island) and sets the game's state. */
async function setGame(page: Page, state: GameState): Promise<void> {
  await page.waitForFunction(() => window.__game !== undefined);
  await page.evaluate((next) => {
    window.__game?.set(next);
  }, state);
}

const crash = (slug: string): GameState => ({ pods: { [slug]: { phase: 'CrashLoopBackOff', size: 1 } } });
const pill = (page: Page) => page.getByRole('banner').locator('[data-health-pill]');

test.describe('game state @dashboard', () => {
  // The 2D map holds the state in its DOM; the scene's look is unit tested (adapter.test.ts).
  test.use({ webgl: false });
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'each test sets its own viewport, so one desktop project per engine runs them',
  );

  test('shows the health pill while a pod fails, and hides it after (#359)', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    await expect(pill(page)).toHaveText('All pods healthy');
    await expect(pill(page)).toHaveAttribute('data-health', 'ok');
    await expect(pill(page)).toBeHidden();

    await setGame(page, crash('asktrace'));
    await expect(pill(page)).toHaveText('1 pod failing');
    await expect(pill(page)).toHaveAttribute('data-health', 'bad');
    await expect(pill(page)).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await setGame(page, {});
    await expect(pill(page)).toBeHidden();
    await expect(pill(page)).toHaveText('All pods healthy');
    await expect(pill(page)).toHaveAttribute('data-health', 'ok');
  });

  test("shows a pod's phase and its clones on the 2D map at 320", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./');
    await expectHydrated(page);
    const pod = (slug: string) => page.locator(`[data-cluster-map] [data-object="pod:${slug}"]:visible`);
    await expect(pod('asktrace')).toHaveAttribute('data-phase', 'completed');

    await setGame(page, { ...crash('asktrace'), replicas: { asktrace: 2 } });
    await expect(pod('asktrace')).toHaveAttribute('data-phase', 'crashloopbackoff');
    // Color is never the only sign: the link's name says the phase.
    await expect(pod('asktrace')).toHaveAttribute('aria-label', /, CrashLoopBackOff,/);
    await expect(pod('asktrace-r2')).toHaveCount(1);
    await expect(pod('asktrace-r2')).toHaveAttribute('data-run', 'kubectl describe pod asktrace-r2');
    // The pill stays hidden on phones, as it always has.
    await expect(pill(page)).toBeHidden();
    await expectNoHorizontalOverflow(page);
    await expectNoSeriousA11yViolations(page);

    await setGame(page, {});
    await expect(pod('asktrace')).toHaveAttribute('data-phase', 'completed');
    await expect(pod('asktrace-r2')).toHaveCount(0);
  });

  test('starts clean after leaving / and coming back', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    await setGame(page, crash('asktrace'));
    await expect(pill(page)).toHaveText('1 pod failing');
    await finishLoading(page);

    const nav = page.getByRole('banner').getByRole('navigation', { name: 'Site' });
    await nav.getByRole('link', { name: 'Plain view', exact: true }).click();
    await expect(page).toHaveURL(/\/plain\/$/);
    await expect(pill(page)).toHaveText('All pods healthy');
    await nav.getByRole('link', { name: 'Cluster view', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expectHydrated(page);

    await expect(pill(page)).toHaveText('All pods healthy');
    await expect(pill(page)).toHaveAttribute('data-health', 'ok');
    await page.waitForFunction(() => window.__game !== undefined);
    expect(await page.evaluate(() => window.__game?.state())).toEqual({ pods: {}, replicas: {} });
  });
});

const log = (page: Page) => page.getByRole('log', { name: 'Terminal output' });
const mapPod = (page: Page, slug: string) =>
  page.locator(`[data-cluster-map] [data-object="pod:${slug}"]:visible`);
const phaseOf = (page: Page, slug: string) =>
  page.evaluate((name) => window.__game?.state().pods[name]?.phase, slug);

const FIRST = ['pod "safehaven" deleted', 'controller-manager: replicaset wants 1, has 0'];
const FINAL = [
  'pod "safehaven" deleted',
  'safehaven   Terminating > ContainerCreating > Running',
  'the controller recreated it: self-healing',
];

/** Every line the terminal shows, in order. */
const lines = async (page: Page) => (await log(page).locator('p').allTextContents()).map((t) => t.trim());

/** Expects `group` as consecutive lines, after the line at `from`; returns where it starts. */
function indexOfGroup(all: string[], group: string[], from = 0): number {
  const at = all.findIndex((_, i) => i >= from && group.every((line, j) => all[i + j] === line));
  expect(at, `${group.join(' | ')} in ${all.join(' | ')}`).toBeGreaterThanOrEqual(0);
  return at;
}

/** Waits for every animation that ends (the panel and terminal fades), at most 10 s; endless ones don't count. */
async function fadesDone(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const ending = document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.race([
      Promise.all(ending.map((animation) => animation.finished.catch(() => undefined))),
      new Promise((resolve) => setTimeout(resolve, 10_000)),
    ]);
  });
}

async function type(page: Page, command: string): Promise<void> {
  const input = page.getByLabel('Command', { exact: true });
  await input.fill(command);
  await input.press('Enter');
}

/**
 * Pauses the installed clock just ahead of the page's time. A slow runner can pass that time before the
 * pause lands ("Cannot fast-forward to the past"), so each try reads the time again.
 */
async function pauseSoon(page: Page, ms: number) {
  await expect(async () => {
    await page.clock.pauseAt(await page.evaluate((ahead) => Date.now() + ahead, ms));
  }).toPass({ intervals: [0] });
}

test.describe('delete pod @dashboard', () => {
  // The 2D map and the terminal hold the state; the 3D test below reads the scene's packets.
  test.use({ webgl: false });
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'each test sets its own viewport, so one desktop project per engine runs them',
  );

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 700 },
  ]) {
    test(`delete pod takes safehaven down and brings it back Running at ${String(viewport.width)}x${String(viewport.height)}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.setViewportSize(viewport);
      await page.goto('./');
      await expectHydrated(page);
      await page.waitForFunction(() => window.__game !== undefined);
      await type(page, 'kubectl delete pod safehaven');

      await expect(log(page).getByText(FIRST[1] ?? '', { exact: true })).toBeVisible();
      await expect(mapPod(page, 'safehaven')).toHaveAttribute('data-phase', 'terminating');
      // The pod's panel opens with it, its status live.
      const details = page.getByRole('region', { name: 'Details' });
      await expect(details.getByRole('heading', { name: 'SafeHaven' })).toBeVisible();
      // Mid-sequence: Terminating lasts its four packets, about 3.4 s. axe waits on timers, so the clock
      // stays real here (the test below freezes it). The panel's fade ends first, so axe never reads
      // contrast mid-fade (a11y.spec.ts waits the same way).
      await fadesDone(page);
      await expectNoSeriousA11yViolations(page);

      await expect(mapPod(page, 'safehaven')).toHaveAttribute('data-phase', 'running', { timeout: 10_000 });
      await expect(log(page).getByText(FINAL[1] ?? '', { exact: true })).toBeVisible();
      const all = await lines(page);
      indexOfGroup(all, FINAL, indexOfGroup(all, FIRST) + FIRST.length);
      expect(await phaseOf(page, 'safehaven')).toBe('Running');
      await expectNoHorizontalOverflow(page);
      // The final lines fade in too: axe read them mid-fade once on CI's WebKit.
      await fadesDone(page);
      await expectNoSeriousA11yViolations(page);
    });
  }

  test('prints both groups at once with reduced motion', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    await page.waitForFunction(() => window.__game !== undefined);
    await type(page, 'kubectl delete pod safehaven');
    await expect(log(page).getByText(FINAL[2] ?? '', { exact: true })).toBeVisible({ timeout: 1000 });
    const all = await lines(page);
    indexOfGroup(all, FINAL, indexOfGroup(all, FIRST) + FIRST.length);
    // Both groups land in one tick, so the live region says the final lines (they repeat the first).
    await expect(page.locator('.sr-only[aria-live="polite"]')).toHaveText(
      'pod "safehaven" deleted, and 2 more lines',
    );
    await expect(mapPod(page, 'safehaven')).toHaveAttribute('data-phase', 'running');
    expect(await page.evaluate(() => window.__game?.state().pods.safehaven)).toEqual({
      phase: 'Running',
      size: 1,
    });
  });

  test('runs get pods at once mid-delete, then prints the final lines once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await arrivedBefore(page);
    await page.clock.install();
    await page.goto('./');
    await expectHydrated(page);
    await page.waitForFunction(() => window.__game !== undefined);
    // Time stands still from here, so the sequence waits on its first packet.
    await pauseSoon(page, 100);
    await type(page, 'kubectl delete pod safehaven');
    await expect(log(page).getByText(FIRST[0] ?? '', { exact: true })).toBeVisible();
    await expect(mapPod(page, 'safehaven')).toHaveAttribute('data-phase', 'terminating');

    await type(page, 'kubectl get pods');
    const row = log(page)
      .getByRole('table', { name: 'kubectl get pods' })
      .getByRole('row', { name: /safehaven/ });
    await expect(row).toContainText('Terminating');
    await expect(row).toContainText('0/1');

    // The packets (3.4 s), then the crane and the pause before Running (2.1 s).
    await page.clock.runFor(6000);
    await expect(log(page).getByText(FINAL[2] ?? '', { exact: true })).toHaveCount(1);
    // The final lines come after the table that was typed mid-delete.
    const all = await lines(page);
    expect(all.indexOf(FINAL[2] ?? '')).toBeGreaterThan(all.indexOf('$ kubectl get pods'));
  });

  test('refuses a pod on a cordoned node', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    const cordoned = await page.evaluate(async () => {
      const url = document.querySelector<HTMLLinkElement>('link[rel="preload"][href*="cluster."]')?.href;
      const data = (await (await fetch(url ?? '')).json()) as {
        nodes: { name: string; cordoned: boolean }[];
        projects: { slug: string; node?: string }[];
      };
      const nodes = new Set(data.nodes.filter((node) => node.cordoned).map((node) => node.name));
      return data.projects.find((project) => project.node !== undefined && nodes.has(project.node))?.slug;
    });
    test.skip(cordoned === undefined, 'no pod sits on a cordoned node');
    await type(page, `kubectl delete pod ${String(cordoned)}`);
    await expect(
      log(page).getByText('error: only pods on Ready nodes can be recreated here', { exact: true }),
    ).toBeVisible();
    expect(await page.evaluate(() => window.__game?.state())).toEqual({ pods: {}, replicas: {} });
  });

  test("puts delete pod in the pod's panel as a 44px target, keyboard reachable", async ({
    page,
    browserName,
  }) => {
    await page.goto('./');
    await expectHydrated(page);
    await type(page, 'kubectl describe pod safehaven');
    const details = page.getByRole('region', { name: 'Details' });
    // With the terminal folded the pod fits on one page, its buttons at the foot.
    await page.getByRole('button', { name: 'Hide terminal', exact: true }).click();
    await expectTappable(details, 'delete pod');
    const button = details.getByRole('link', { name: 'delete pod', exact: true });
    if (browserName === 'webkit') {
      // WebKit's Tab skips links unless the system says otherwise: check it's in the tab order.
      expect(await button.evaluate((el) => el.tabIndex)).toBe(0);
      await button.focus();
    } else {
      await details.getByRole('link', { name: 'Step inside', exact: true }).focus();
      await page.keyboard.press('Tab');
    }
    await expect(button).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(log(page).getByText(FINAL[2] ?? '', { exact: true })).toBeVisible();
  });

  // Phones have no command input: the Self-heal tests below check the lines in the window at 320.
});

test.describe('delete pod in 3D @dashboard', () => {
  test.describe.configure({ timeout: LONG_MS });
  test.skip(() => !test.info().project.name.endsWith('-1280'), 'one desktop project per engine');

  test('sends a request, then packets to the controller-manager, the scheduler, and the kubelet', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    await expect(page.getByRole('region', { name: 'Cluster map' })).toHaveAttribute('data-scene3d', 'ready', {
      timeout: LOAD_MS,
    });
    await expectHydrated(page);
    const sent = async () => (await page.evaluate(() => window.__scene3d?.packets?.()))?.sent ?? -1;
    const before = await sent();
    await type(page, 'kubectl delete pod safehaven');
    // The selected pod's floating label shows its live phase, as the concept's does.
    const label = page.locator('[data-label="pod:safehaven"]');
    await expect(label).toHaveAttribute('data-look', 'selected');
    await expect(label).toContainText('Terminating');
    // They leave one by one (the steps' unit tests time them); a slow runner can read past the first.
    await expect.poll(sent, FRAMED).toBeGreaterThanOrEqual(before + 1);
    await expect.poll(sent, FRAMED).toBe(before + 4);
    await expect(log(page).getByText(FINAL[2] ?? '', { exact: true })).toBeVisible(FRAMED);
    await expect.poll(() => phaseOf(page, 'safehaven'), FRAMED).toBe('Running');
    await expect(label).toContainText('Running');
  });
});

/** `__game.seed(1)` makes `chaos start` pick this pod from today's content; new pods can move it. */
const SEEDED = 'neu-grade-calculator';
const CHAOS = [`chaos: ${SEEDED} is in CrashLoopBackOff`, `hint: kubectl rollout restart deploy/${SEEDED}`];

/** Waits for the hook and seeds the game's generator, so the next `chaos start` picks `SEEDED`. */
async function seed(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__game !== undefined);
  await page.evaluate(() => {
    window.__game?.seed(1);
  });
}

test.describe('chaos start @dashboard', () => {
  test.use({ webgl: false });
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'each test sets its own viewport, so one desktop project per engine runs them',
  );

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 700 },
  ]) {
    test(`Break something crashes the seeded pod at ${String(viewport.width)}x${String(viewport.height)}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.setViewportSize(viewport);
      await page.goto('./');
      await expectHydrated(page);
      await seed(page);
      await (await chip(page, 'Break something')).click();
      // A game command opens both cards, from a chip too: its lines show nowhere else.

      await expect(log(page).getByText(CHAOS[1] ?? '', { exact: true })).toBeVisible();
      indexOfGroup(await lines(page), CHAOS);
      await expect(mapPod(page, SEEDED)).toHaveAttribute('data-phase', 'crashloopbackoff');
      await expect(pill(page)).toHaveText('1 pod failing');
      await expect(pill(page)).toHaveAttribute('data-health', 'bad');
      expect(await phaseOf(page, SEEDED)).toBe('CrashLoopBackOff');
      // The pod's panel opens with it, its status live.
      const details = page.getByRole('region', { name: 'Details' });
      await expect(details.getByText('CrashLoopBackOff').first()).toBeVisible();

      await type(page, 'kubectl get pods');
      const row = log(page)
        .getByRole('table', { name: 'kubectl get pods' })
        .getByRole('row', { name: new RegExp(`^${SEEDED}\\b`) });
      await expect(row).toContainText('0/1');
      await expect(row).toContainText('CrashLoopBackOff');
      await expectNoHorizontalOverflow(page);
      await fadesDone(page);
      await expectNoSeriousA11yViolations(page);
    });
  }

  test('shows the lines in the window at 320', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./');
    await expectHydrated(page);
    await seed(page);
    await (await chip(page, 'Break something')).click();
    const details = page.getByRole('region', { name: 'Details' });
    await expect(details.getByText(CHAOS[0] ?? '', { exact: true })).toBeVisible();
    await expect(details.getByText(CHAOS[1] ?? '', { exact: true })).toBeVisible();
    await expect(mapPod(page, SEEDED)).toHaveAttribute('data-phase', 'crashloopbackoff');
    await expectNoHorizontalOverflow(page);
    await fadesDone(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('says every pod is already failing and changes nothing', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    await page.waitForFunction(() => window.__game !== undefined);
    // Break every pod on a Ready node, one chaos at a time, until none is left.
    const message = 'chaos: every pod is already failing';
    await expect(async () => {
      await type(page, 'kubectl chaos start');
      await expect(log(page).getByText(message, { exact: true })).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 30_000, intervals: [0] });
    // A slow runner can print the message more than once in the loop, so count from here.
    const said = await log(page).getByText(message, { exact: true }).count();
    const before = await page.evaluate(() => window.__game?.state());
    await type(page, 'kubectl chaos');
    await expect(log(page).getByText(message, { exact: true })).toHaveCount(said + 1);
    expect(await page.evaluate(() => window.__game?.state())).toEqual(before);
  });
});

/** The lines `delete pod <slug>` prints first and last; Self-heal prints the same for one failing pod. */
const firstLines = (slug: string) => [
  `pod "${slug}" deleted`,
  'controller-manager: replicaset wants 1, has 0',
];
const finalLines = (slug: string) => [
  `pod "${slug}" deleted`,
  `${slug}   Terminating > ContainerCreating > Running`,
  'the controller recreated it: self-healing',
];
/** The pod a `chaos start` line names. */
const crashedIn = (line: string) => /^chaos: (\S+) is in CrashLoopBackOff$/.exec(line)?.[1] ?? '';

test.describe('Self-heal @dashboard', () => {
  // Self-heal (#256, ADR 0012) runs `delete po --field-selector=status.phase=Failed`: it heals what
  // Break something broke. The 2D map and the terminal hold the state.
  test.use({ webgl: false });
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'each test sets its own viewport, so one desktop project per engine runs them',
  );

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 320, height: 568 },
  ]) {
    test(`heals the pod Break something broke, motion on, at ${String(viewport.width)}x${String(viewport.height)}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.setViewportSize(viewport);
      await page.goto('./');
      await expectHydrated(page);
      await seed(page);
      await (await chip(page, 'Break something')).click();
      await expect(mapPod(page, SEEDED)).toHaveAttribute('data-phase', 'crashloopbackoff');
      await expect(pill(page)).toHaveText('1 pod failing');

      // Self-heal answers in the terminal even when it was folded (#304).
      if (viewport.width > 320) {
        await page.getByRole('button', { name: 'Hide terminal', exact: true }).click();
        await expect(log(page)).toBeHidden();
      }
      await (await chip(page, 'Self-heal')).click();
      if (viewport.width > 320) await expect(log(page)).toBeVisible();
      // Phones show the lines in their window; the terminal's DOM holds them at every size.
      const output = page.locator('[aria-label="Terminal output"]');
      await expect(output).toContainText(firstLines(SEEDED)[1] ?? '');
      await expect(mapPod(page, SEEDED)).toHaveAttribute('data-phase', 'terminating');
      // Mid-heal: Terminating lasts its four packets, about 3.4 s, on a real clock (axe waits on timers).
      await fadesDone(page);
      await expectNoSeriousA11yViolations(page);

      await expect(mapPod(page, SEEDED)).toHaveAttribute('data-phase', 'running', { timeout: 10_000 });
      await expect(output).toContainText(finalLines(SEEDED)[2] ?? '');
      if (viewport.width === 320) {
        const details = page.getByRole('region', { name: 'Details' });
        await expect(details.getByText(finalLines(SEEDED)[1] ?? '', { exact: true })).toBeVisible();
      } else {
        const all = await lines(page);
        indexOfGroup(all, finalLines(SEEDED), indexOfGroup(all, firstLines(SEEDED)) + 2);
      }
      await expect(pill(page)).toHaveText('All pods healthy');
      await expect(pill(page)).toHaveAttribute('data-health', 'ok');
      expect(await phaseOf(page, SEEDED)).toBe('Running');
      await expectNoHorizontalOverflow(page);
      await fadesDone(page);
      await expectNoSeriousA11yViolations(page);
    });
  }

  test('heals two crashed pods in crash order at once with reduced motion', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await expectHydrated(page);
    await seed(page);
    await (await chip(page, 'Break something')).click();
    await expect(pill(page)).toHaveText('1 pod failing');
    await (await chip(page, 'Break something')).click();
    await expect(pill(page)).toHaveText('2 pods failing');
    const crashed = (await lines(page)).filter((line) => line.startsWith('chaos: ')).map(crashedIn);
    expect(crashed).toHaveLength(2);
    expect(crashed[0]).toBe(SEEDED);
    const [first = '', second = ''] = crashed;

    await (await chip(page, 'Self-heal')).click();
    await expect(
      log(page).getByText('the controller recreated them: self-healing', { exact: true }),
    ).toBeVisible({
      timeout: 1000,
    });
    const all = await lines(page);
    const deleted = indexOfGroup(all, [`pod "${first}" deleted`, `pod "${second}" deleted`]);
    indexOfGroup(
      all,
      [
        `${first}   Terminating > ContainerCreating > Running`,
        `${second}   Terminating > ContainerCreating > Running`,
        'the controller recreated them: self-healing',
      ],
      deleted + 2,
    );
    await expect(pill(page)).toHaveText('All pods healthy');
    expect(await phaseOf(page, first)).toBe('Running');
    expect(await phaseOf(page, second)).toBe('Running');
  });

  test('with nothing failing, says so, changes nothing, and links chaos start', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await expectHydrated(page);
    await seed(page);
    const pods = await page.evaluate(async () => {
      const url = document.querySelector<HTMLLinkElement>('link[rel="preload"][href*="cluster."]')?.href;
      return ((await (await fetch(url ?? '')).json()) as { projects: unknown[] }).projects.length;
    });
    // Its button is there only while a pod fails (#359), so typed.
    await type(page, 'kubectl delete po --field-selector=status.phase=Failed');
    await expect(
      log(page).getByText('No resources found in projects namespace.', { exact: true }),
    ).toBeVisible();
    await expect(
      log(page).getByText(`self-heal: all ${String(pods)} pods healthy, nothing to heal`, { exact: true }),
    ).toBeVisible();
    expect(await page.evaluate(() => window.__game?.state())).toEqual({ pods: {}, replicas: {} });
    await expect(pill(page)).toHaveText('All pods healthy');

    await log(page).getByRole('link', { name: 'kubectl chaos start', exact: true }).click();
    await expect(mapPod(page, SEEDED)).toHaveAttribute('data-phase', 'crashloopbackoff');
    await expect(pill(page)).toHaveText('1 pod failing');
  });
});

test.describe('chaos start in 3D @dashboard', () => {
  test.describe.configure({ timeout: LONG_MS });
  test.skip(() => !test.info().project.name.endsWith('-1280'), 'one desktop project per engine');

  for (const motion of ['no-preference', 'reduce'] as const) {
    test(`selects the seeded pod and ${motion === 'reduce' ? 'draws its smoke once with reduced motion' : 'lets it smoke'} (#308)`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await page.goto('./');
      const webgl2 = await page.evaluate(
        () => document.createElement('canvas').getContext('webgl2') !== null,
      );
      test.skip(!webgl2, 'this browser has no WebGL2 here');
      await expect(page.getByRole('region', { name: 'Cluster map' })).toHaveAttribute(
        'data-scene3d',
        'ready',
      );
      await expectHydrated(page);
      // Each draws frames as it comes, and this counts them.
      await allHere(page);
      await seed(page);
      await type(page, 'kubectl chaos start');

      const scene = () => page.evaluate(() => window.__scene3d?.state?.());
      await expect.poll(async () => (await scene())?.selected, FRAMED).toBe(`pod:${SEEDED}`);
      await expect(page.locator(`[data-label="pod:${SEEDED}"]`)).toContainText('CrashLoopBackOff');
      await expect.poll(async () => (await scene())?.smoking, FRAMED).toEqual([`pod:${SEEDED}`]);
      await expect
        .poll(() => page.evaluate(() => window.__scene3d?.gliding?.() ?? false), FRAMED)
        .toBe(false);
      const moving = () => page.evaluate(() => window.__scene3d?.moving?.());
      // The ship sails to the pod's island for longer than the camera glides (#310).
      await expect.poll(moving, FRAMED).toBe(false);
      const drawn = () => page.evaluate(() => window.__scene3d?.frames?.().drawn ?? 0);
      const before = await drawn();
      if (motion === 'reduce') {
        // The smoke shows, so red is never alone, but nothing keeps drawing it.
        await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 500)));
        expect((await drawn()) - before).toBeLessThanOrEqual(2);
      } else {
        await expect.poll(drawn, FRAMED).toBeGreaterThan(before + 3);
        // Idle motion, as the sea's: the pod itself stays put.
        expect(await moving()).toBe(false);
      }
    });
  }
});

/** The island a game command acts on, whole, and clear of the terminal and the details (#362). */
test.describe('the camera for a game command @dashboard', () => {
  test.describe.configure({ timeout: LONG_MS });
  test.skip(() => !test.info().project.name.endsWith('-1280'), 'sets its own size');

  test('keeps the broken pod clear of the cards, and a click on a pod still goes close', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    await expect(page.getByRole('region', { name: 'Cluster map' })).toHaveAttribute(
      'data-scene3d',
      'ready',
      FRAMED,
    );
    await expectHydrated(page);
    await seed(page);
    const away = () => page.evaluate(() => window.__scene3d?.camera?.().distance ?? 0);

    // From the row of buttons with the terminal still folded, which this opens.
    await type(page, 'kubectl chaos start');
    await expect(page.locator(`[data-label="pod:${SEEDED}"]`)).toContainText('CrashLoopBackOff', FRAMED);
    await still(page);
    const far = await away();
    expect(far).toBeGreaterThanOrEqual(55);
    const pod = await spotOf(page, `pod:${SEEDED}`);
    const terminal = await log(page).boundingBox();
    const details = await page.getByRole('region', { name: 'Details' }).boundingBox();
    expect(pod.x).toBeGreaterThan((terminal?.x ?? 0) + (terminal?.width ?? 0));
    expect(pod.x).toBeLessThan(details?.x ?? 0);

    // It holds still when the terminal folds.
    await page.getByRole('button', { name: 'Hide terminal', exact: true }).press('Enter');
    await still(page);
    expect((await spotOf(page, `pod:${SEEDED}`)).x).toBeCloseTo(pod.x, 0);

    await type(page, `kubectl describe pod ${SEEDED}`);
    await expect.poll(away, FRAMED).toBeLessThan(far - 5);

    // Self-heal goes back out, to see the crane at work.
    await type(page, 'kubectl delete po --field-selector=status.phase=Failed');
    await expect.poll(away, FRAMED).toBeGreaterThanOrEqual(55);
  });
});

/** The hint's command and what it prints first and last (design §4). */
const RESTART = `kubectl rollout restart deploy/${SEEDED}`;
const RESTARTED = `deployment.apps/${SEEDED} restarted`;
const RESTART_FINAL = [RESTARTED, `${SEEDED}   1/1   Running`, 'badge unlocked: survived chaos'];

test.describe('rollout restart @dashboard', () => {
  test.use({ webgl: false });
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'each test sets its own viewport, so one desktop project per engine runs them',
  );

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 700 },
  ]) {
    test(`the hint's command heals the seeded pod at ${String(viewport.width)}x${String(viewport.height)}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.setViewportSize(viewport);
      await page.goto('./');
      await expectHydrated(page);
      await seed(page);
      await (await chip(page, 'Break something')).click();
      await expect(log(page).getByText(CHAOS[1] ?? '', { exact: true })).toBeVisible();
      await expect(pill(page)).toHaveText('1 pod failing');

      await type(page, CHAOS[1]?.replace('hint: ', '') ?? '');
      // The final lines repeat this line, so match the first.
      await expect(log(page).getByText(RESTARTED, { exact: true }).first()).toBeVisible();
      await expect(mapPod(page, SEEDED)).toHaveAttribute('data-phase', 'terminating');
      // Mid-sequence (Terminating lasts its two packets, about 3.4 s), on a real clock for axe.
      await fadesDone(page);
      await expectNoSeriousA11yViolations(page);

      await expect(mapPod(page, SEEDED)).toHaveAttribute('data-phase', 'running', { timeout: 10_000 });
      await expect(log(page).getByText(RESTART_FINAL[2] ?? '', { exact: true })).toBeVisible();
      const all = await lines(page);
      indexOfGroup(all, RESTART_FINAL, all.indexOf(RESTARTED) + 1);
      expect(await phaseOf(page, SEEDED)).toBe('Running');
      await expect(pill(page)).toHaveText('All pods healthy');
      await expect(pill(page)).toHaveAttribute('data-health', 'ok');
      await expectNoHorizontalOverflow(page);
      await fadesDone(page);
      await expectNoSeriousA11yViolations(page);
    });
  }

  test('keeps 1 pod failing when another pod still fails', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    await setGame(page, {
      pods: {
        [SEEDED]: { phase: 'CrashLoopBackOff', size: 1 },
        safehaven: { phase: 'CrashLoopBackOff', size: 1 },
      },
    });
    await expect(pill(page)).toHaveText('2 pods failing');
    await type(page, RESTART);
    await expect(log(page).getByText(RESTART_FINAL[2] ?? '', { exact: true })).toBeVisible();
    expect(await phaseOf(page, SEEDED)).toBe('Running');
    expect(await phaseOf(page, 'safehaven')).toBe('CrashLoopBackOff');
    await expect(pill(page)).toHaveText('1 pod failing');
    await expect(pill(page)).toHaveAttribute('data-health', 'bad');
  });

  test('restarts the clones with their original, and finds no clone by name', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    await setGame(page, {
      pods: { 'safehaven-r2': { phase: 'CrashLoopBackOff', size: 1 } },
      replicas: { safehaven: 2 },
    });
    await type(page, 'kubectl rollout restart deploy/safehaven-r2');
    await expect(
      log(page).getByText('Error from server (NotFound): deployments.apps "safehaven-r2" not found', {
        exact: true,
      }),
    ).toBeVisible();
    await type(page, 'kubectl rollout restart safehaven');
    await expect(log(page).getByText('safehaven   1/1   Running', { exact: true })).toBeVisible();
    expect(await phaseOf(page, 'safehaven')).toBe('Running');
    expect(await phaseOf(page, 'safehaven-r2')).toBe('Running');
    await expect(mapPod(page, 'safehaven-r2')).toHaveAttribute('data-phase', 'running');
    await expect(pill(page)).toHaveText('All pods healthy');
  });

  test('runs from the hint on a phone, which has no command input, at 320', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./');
    await expectHydrated(page);
    await seed(page);
    await (await chip(page, 'Break something')).click();
    const details = page.getByRole('region', { name: 'Details' });
    await details.getByRole('link', { name: RESTART, exact: true }).click();
    for (const line of RESTART_FINAL.slice(1)) {
      await expect(details.getByText(line, { exact: true })).toBeVisible();
    }
    await expect(mapPod(page, SEEDED)).toHaveAttribute('data-phase', 'running');
    await expectNoHorizontalOverflow(page);
    await fadesDone(page);
    await expectNoSeriousA11yViolations(page);
  });
});

const SCALE = 'kubectl scale deploy/asktrace --replicas=3';
const mapNode = (page: Page, name: string) =>
  page.locator(`[data-cluster-map] [data-object="node:${name}"]:visible`);
/** The pod panel's game row (#249): a clone's panel has none of it. */
const GAME_ROW = ['Step inside', 'delete pod', 'scale to 3'];

async function expectNoGameRow(page: Page): Promise<void> {
  const details = page.getByRole('region', { name: 'Details' });
  for (const name of GAME_ROW) await expect(details.getByRole('link', { name, exact: true })).toHaveCount(0);
}

/** Presses the pod panel's `scale to 3` with the keyboard: on phones the row can sit past page 1. */
async function pressScale(page: Page): Promise<void> {
  const button = page
    .getByRole('region', { name: 'Details' })
    .getByRole('link', { name: 'scale to 3', exact: true });
  await button.focus();
  await page.keyboard.press('Enter');
}

/** Every northeastern pod scaled to 4 (#280): 12 fit, and these 8 wait. */
const WAITING = [
  'huskyhub-r2',
  'huskyhub-r3',
  'huskyhub-r4',
  'neu-grade-calculator-r2',
  'neu-grade-calculator-r3',
  'neu-grade-calculator-r4',
  'aws-iaas-r3',
  'aws-iaas-r4',
];
const FULL: GameState = {
  replicas: { asktrace: 4, safehaven: 4, 'aws-iaas': 4, huskyhub: 4, 'neu-grade-calculator': 4 },
  waiting: WAITING,
};

/** The three northeastern projects whose 4 replicas each fill it: 12 fit, 2 wait (#306). */
const THREE = ['asktrace', 'huskyhub', 'aws-iaas'];

/** Northeastern's pods and the ones that wait for it on the 2D map, sorted by name, with their middles. */
const northeastern = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<SVGElement>('[data-cluster-map] .pod')]
      .filter((el) => el.checkVisibility() && /, (on northeastern|unscheduled)$/.test(el.ariaLabel ?? ''))
      .map((el) => {
        const { left, top, width, height } = (el.querySelector('.shape') ?? el).getBoundingClientRect();
        const place = el.ariaLabel?.endsWith('unscheduled')
          ? 'barge'
          : el.hasAttribute('data-top')
            ? 'top'
            : 'ground';
        const slug = el.dataset.object?.slice(4) ?? '';
        return { slug, place, x: left + width / 2, y: top + height / 2, height };
      })
      .sort((a, b) => a.slug.localeCompare(b.slug)),
  );

/** Each pod on top has one right under it. */
function expectNothingOverAnEmptyPlace(pods: Awaited<ReturnType<typeof northeastern>>): void {
  const ground = pods.filter(({ place }) => place === 'ground');
  for (const top of pods.filter(({ place }) => place === 'top')) {
    const under = ground.filter(
      ({ x, y, height }) => Math.abs(x - top.x) < 1 && y > top.y && y - top.y < height,
    );
    expect(under, top.slug).toHaveLength(1);
  }
}

/** The 2D map has the same pods, on the same nodes, as `kubectl get pods`. */
async function expectMapMatchesGetPods(page: Page): Promise<void> {
  const onMap = (await northeastern(page)).map(
    ({ slug, place }) => `${slug} ${place === 'barge' ? '<none>' : 'northeastern'}`,
  );
  await type(page, 'kubectl get pods');
  const rows = log(page)
    .getByRole('table', { name: /^kubectl get pods/ })
    .last()
    .locator('tbody tr');
  await expect
    .poll(async () =>
      (
        await rows.evaluateAll((all) =>
          all.map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent.trim())),
        )
      )
        .map(
          (cells) => `${cells[0] ?? ''} ${cells.find((cell) => /^(northeastern|<none>)$/.test(cell)) ?? ''}`,
        )
        .filter((line) => !line.endsWith(' '))
        .sort((a, b) => a.localeCompare(b)),
    )
    .toEqual(onMap.sort((a, b) => a.localeCompare(b)));
}

test.describe('scale @dashboard', () => {
  test.use({ webgl: false });
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'each test sets its own viewport, so one desktop project per engine runs them',
  );

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 700 },
  ]) {
    test(`adds two clones on the node, selects it, and lists them at ${String(viewport.width)}x${String(viewport.height)}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.setViewportSize(viewport);
      await page.goto('./');
      await expectHydrated(page);
      await type(page, SCALE);
      await expect(
        log(page).getByText('deployment.apps/asktrace scaled to 3', { exact: true }),
      ).toBeVisible();
      // Each clone shows up ContainerCreating after its packets (about 2.5 s), Running once the crane set it down, 1.75 s later.
      // An assertion's later poll gaps could jump most of that, so poll fast.
      await expect
        .poll(() => mapPod(page, 'asktrace-r2').getAttribute('data-phase'), {
          intervals: [50],
          timeout: 10_000,
        })
        .toBe('containercreating');
      await fadesDone(page);
      await expectNoSeriousA11yViolations(page);
      await expect(mapPod(page, 'asktrace-r3')).toHaveAttribute('data-phase', 'running', { timeout: 10_000 });
      await expect(mapPod(page, 'asktrace-r2')).toHaveAttribute('data-phase', 'running');
      await expect(mapNode(page, 'northeastern')).toHaveAttribute('data-selected', '');
      // The node's panel opens at the end, as the concept's select does.
      await expect(
        page
          .getByRole('region', { name: 'Details' })
          .getByRole('heading', { name: 'Northeastern University' }),
      ).toBeVisible();
      expect(await page.evaluate(() => window.__game?.state().replicas)).toEqual({ asktrace: 3 });

      // asktrace's skill keeps the table short, so no pager hides a row.
      await type(page, 'kubectl get pods -l skill=kafka');
      const table = log(page).getByRole('table', { name: /^kubectl get pods/ });
      await expect(table.getByRole('row', { name: /asktrace-r3/ })).toBeVisible();
      const names = await table
        .locator('tbody tr')
        .evaluateAll((rows) => rows.map((row) => row.querySelector('td')?.textContent.trim()));
      const at = names.indexOf('asktrace');
      expect(names.slice(at, at + 3)).toEqual(['asktrace', 'asktrace-r2', 'asktrace-r3']);
      await expectNoHorizontalOverflow(page);
      await fadesDone(page);
      await expectNoSeriousA11yViolations(page);
    });
  }

  const DOWN = ['pod "asktrace-r3" deleted', 'pod "asktrace-r2" deleted'];
  /** The phase the 2D map shows for a clone, polled fast: each lasts as long as the crane takes, about 1.8 s (#308). */
  const pollPhase = (page: Page, slug: string) =>
    expect.poll(() => mapPod(page, slug).getAttribute('data-phase'), { intervals: [50], timeout: 10_000 });

  test('takes the newest clones down one at a time, Terminating first (#257)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await expectHydrated(page);
    await setGame(page, { replicas: { asktrace: 3 } });
    await expect(mapPod(page, 'asktrace-r3')).toHaveCount(1);
    await type(page, 'kubectl scale deploy/asktrace --replicas=1');
    await pollPhase(page, 'asktrace-r3').toBe('terminating');
    await pollPhase(page, 'asktrace-r2').toBe('terminating');
    await expect(mapPod(page, 'asktrace-r3')).toHaveCount(0);
    await expect(mapPod(page, 'asktrace-r2')).toHaveCount(0, { timeout: 10_000 });
    await expect(mapNode(page, 'northeastern')).toHaveAttribute('data-selected', '');
    // The map drops the pod a moment before React draws its line.
    await expect(log(page).getByText(DOWN[1] ?? '', { exact: true })).toBeVisible();
    // One block: under the command's own line, as kubectl prints a delete (#257).
    const all = await lines(page);
    expect(indexOfGroup(all, ['deployment.apps/asktrace scaled to 1', ...DOWN])).toBeGreaterThan(-1);
    const entry = log(page).locator('p', { hasText: 'deployment.apps/asktrace scaled to 1' }).locator('..');
    await expect(entry).toContainText(DOWN[1] ?? '');
    expect(await page.evaluate(() => window.__game?.state())).toEqual({
      pods: {},
      replicas: { asktrace: 1 },
    });
    await fadesDone(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('keeps a replica a full node has no room for as Pending, and places it when room frees (#274, #280)', async ({
    page,
  }) => {
    await page.goto('./');
    await expectHydrated(page);
    // Northeastern holds five pods; these replicas fill all but one of its 12 places.
    await setGame(page, { replicas: { asktrace: 4, safehaven: 4 } });
    await expect(mapPod(page, 'safehaven-r4')).toHaveCount(1);
    await type(page, 'kubectl scale deploy/aws-iaas --replicas=3');
    const warning = (slug: string) =>
      log(page).getByText(
        new RegExp(
          `^Warning\\s+FailedScheduling\\s+pod/${slug}\\s+0/\\d+ nodes are available: 1 Too many pods`,
        ),
      );
    await expect(warning('aws-iaas-r3')).toBeVisible();
    await expect(warning('aws-iaas-r2')).toHaveCount(0);
    await expect(mapPod(page, 'aws-iaas-r2')).toHaveAttribute('data-phase', 'running');
    await expect(mapPod(page, 'aws-iaas-r3')).toHaveAttribute('data-phase', 'pending');
    await expect(mapPod(page, 'aws-iaas-r3')).toHaveAttribute('aria-label', /, Pending, unscheduled$/);
    await expect(page.locator('[data-waiting-label]:visible')).toHaveText('unscheduled');

    await type(page, 'kubectl get pods');
    await expect(log(page).getByRole('row', { name: /^aws-iaas-r3 0\/1 Pending <none>$/ })).toBeVisible();
    await type(page, 'kubectl get deploy aws-iaas');
    await expect(log(page).getByRole('row', { name: /^aws-iaas 2\/3 3 2 / })).toBeVisible();
    await type(page, 'kubectl describe pod aws-iaas-r3');
    await expect(log(page).getByText(/^\s*Warning {2}FailedScheduling {2}default-scheduler/)).toBeVisible();
    await type(page, 'kubectl exec -it aws-iaas-r3 -- sh');
    await expect(
      log(page).getByText('Error from server (BadRequest): pod aws-iaas-r3 does not have a host assigned', {
        exact: true,
      }),
    ).toBeVisible();
    await fadesDone(page);
    await expectNoSeriousA11yViolations(page);

    await type(page, 'kubectl scale deploy/safehaven --replicas=3');
    await expect(
      log(page).getByText(
        'Normal  Scheduled  pod/aws-iaas-r3  Successfully assigned projects/aws-iaas-r3 to northeastern',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(mapPod(page, 'aws-iaas-r3')).toHaveAttribute('data-phase', 'running');
    await expect(mapPod(page, 'aws-iaas-r3')).toHaveAttribute('aria-label', /, Running, on northeastern$/);
    await expect(page.locator('[data-barge][data-open]')).toHaveCount(0);
    await fadesDone(page);
    await expectNoSeriousA11yViolations(page);
  });

  for (const viewport of [
    { width: 320, height: 568 },
    { width: 768, height: 1024 },
    { width: 1280, height: 800 },
    { width: 2560, height: 1440 },
  ]) {
    test(`stands 8 waiting replicas clear of every other pod on the map at ${String(viewport.width)} (#280)`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto('./');
      await expectHydrated(page);
      await setGame(page, FULL);
      for (const slug of WAITING) await expect(mapPod(page, slug)).toHaveAttribute('data-phase', 'pending');
      const boxes = await page.evaluate(() =>
        [...document.querySelectorAll<SVGElement>('[data-cluster-map] .pod')]
          .filter((el) => el.checkVisibility())
          .map((el) => {
            const { left, right, top, bottom } = (el.querySelector('.shape') ?? el).getBoundingClientRect();
            return { key: el.dataset.object, phase: el.dataset.phase, left, right, top, bottom };
          }),
      );
      const waiting = boxes.filter(({ phase }) => phase === 'pending');
      expect(waiting).toHaveLength(8);
      for (const one of waiting) {
        expect(one.left).toBeGreaterThanOrEqual(0);
        expect(one.right).toBeLessThanOrEqual(viewport.width);
        const covered = boxes.filter(
          (other) =>
            other !== one &&
            other.left < one.right &&
            other.right > one.left &&
            other.top < one.bottom &&
            other.bottom > one.top,
        );
        expect(covered.map(({ key }) => key)).toEqual([]);
      }
      // A click just inside any corner of one picks it, not its neighbor.
      const misses = await page.evaluate(() =>
        [...document.querySelectorAll<SVGElement>('.pod[data-phase="pending"]')]
          .filter((el) => el.checkVisibility())
          .filter((el) => {
            const box = (el.querySelector('.shape') ?? el).getBoundingClientRect();
            const inset = box.width * 0.02;
            return [box.left + inset, box.right - inset].some((x) =>
              [box.top + inset, box.bottom - inset].some(
                (y) => document.elementFromPoint(x, y)?.closest('.pod') !== el,
              ),
            );
          })
          .map((el) => el.dataset.object),
      );
      expect(misses).toEqual([]);
      await expectNoHorizontalOverflow(page);
      await expectNoSeriousA11yViolations(page);
    });
  }

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 700 },
  ]) {
    test(`stands four replicas each of three projects two high, two of them on the barge, and back at ${String(viewport.width)} (#306)`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto('./');
      await expectHydrated(page);
      const scaleAll = async (replicas: number) => {
        for (const slug of THREE) {
          await type(page, `kubectl scale deploy/${slug} --replicas=${String(replicas)}`);
          await expect(
            log(page).getByText(`deployment.apps/${slug} scaled to ${String(replicas)}`, { exact: true }),
          ).toBeVisible();
        }
      };
      await scaleAll(4);
      await expect(mapPod(page, 'aws-iaas-r4')).toHaveAttribute('data-phase', 'pending');
      const full = await northeastern(page);
      expect(full.filter(({ place }) => place === 'top')).toHaveLength(5);
      expect(full.filter(({ place }) => place === 'ground')).toHaveLength(7);
      expect(full.filter(({ place }) => place === 'barge').map(({ slug }) => slug)).toEqual([
        'aws-iaas-r3',
        'aws-iaas-r4',
      ]);
      // My own projects stay on the ground.
      for (const { slug, place } of full) if (!/-r\d+$/.test(slug)) expect(place, slug).toBe('ground');
      expectNothingOverAnEmptyPlace(full);
      await expect(page.locator('[data-waiting-label]:visible')).toHaveText('unscheduled');
      await expectMapMatchesGetPods(page);
      await expectNoHorizontalOverflow(page);
      await fadesDone(page);
      await expectNoSeriousA11yViolations(page);

      await scaleAll(1);
      await expect(page.locator('[data-clone]:visible')).toHaveCount(0);
      await expect(page.locator('[data-barge][data-open]')).toHaveCount(0);
      const after = await northeastern(page);
      expect(after.map(({ place }) => place)).toEqual(Array.from({ length: 5 }, () => 'ground'));
      await expectMapMatchesGetPods(page);
    });
  }

  // Phones have no command input, so these set the state.
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 360, height: 740 },
    { width: 375, height: 812 },
    { width: 768, height: 1024 },
    { width: 2560, height: 1440 },
  ]) {
    test(`keeps every stacked and waiting pod on screen at ${String(viewport.width)} (#306)`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto('./');
      await expectHydrated(page);
      const replicas = Object.fromEntries(THREE.map((slug) => [slug, 4]));
      await setGame(page, { replicas, waiting: ['aws-iaas-r3', 'aws-iaas-r4'] });
      await expect(mapPod(page, 'aws-iaas-r4')).toHaveAttribute('data-phase', 'pending');
      const full = await northeastern(page);
      expect(full).toHaveLength(14);
      expect(full.filter(({ place }) => place === 'top')).toHaveLength(5);
      expectNothingOverAnEmptyPlace(full);
      for (const { slug, x, y } of full) {
        expect(x, slug).toBeGreaterThan(0);
        expect(x, slug).toBeLessThan(viewport.width);
        expect(y, slug).toBeGreaterThan(0);
        expect(y, slug).toBeLessThan(viewport.height);
      }
      const under = await page.locator('[data-cluster-map]:visible').evaluate((map) => {
        const name = map.querySelector<SVGGraphicsElement>('[data-barge][data-open] [data-waiting-label]');
        if (!name) return ['no name'];
        // The box of what's filled: Firefox's client rect counts the stroke too, and a name's is an unseen outline.
        const boxOf = (el: SVGGraphicsElement) => {
          const { x, y, width, height } = el.getBBox();
          const matrix = el.getScreenCTM() ?? undefined;
          const [from, to] = [new DOMPoint(x, y), new DOMPoint(x + width, y + height)];
          const { x: left, y: top } = from.matrixTransform(matrix);
          const { x: right, y: bottom } = to.matrixTransform(matrix);
          return { left, top, right, bottom };
        };
        const a = boxOf(name);
        const hits = [...map.querySelectorAll<SVGGraphicsElement>('text, .pod .shape, .platform')]
          .filter(
            (el) =>
              el !== name &&
              // A hidden tip isn't drawn, but still has a `getBBox()`.
              el.checkVisibility() &&
              el.getBoundingClientRect().width > 0 &&
              (el.textContent !== '') !== el.matches('.shape, .platform'),
          )
          .filter((el) => {
            const b = boxOf(el);
            return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          })
          .map(
            (el) =>
              el.textContent ||
              (el.closest('[data-object], [data-barge]')?.getAttribute('aria-label') ?? 'barge'),
          );
        return a.left < 0 ? [...hits, 'the screen edge'] : hits;
      });
      expect(under, "what the barge's name touches").toEqual([]);
      await expectNoHorizontalOverflow(page);
      await expectNoSeriousA11yViolations(page);
      await setGame(page, {});
      await expect(page.locator('[data-clone]:visible, [data-barge][data-open]')).toHaveCount(0);
    });
  }

  test('lands the same lines and state at once with reduced motion (#257)', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    await setGame(page, { replicas: { asktrace: 4 } });
    await expect(mapPod(page, 'asktrace-r4')).toHaveCount(1);
    await type(page, 'kubectl scale deploy/asktrace --replicas=2');
    await expect(log(page).getByText('pod "asktrace-r3" deleted', { exact: true })).toBeVisible();
    expect(
      indexOfGroup(await lines(page), ['pod "asktrace-r4" deleted', 'pod "asktrace-r3" deleted']),
    ).toBeGreaterThan(-1);
    await expect(mapPod(page, 'asktrace-r3')).toHaveCount(0);
    await expect(mapPod(page, 'asktrace-r4')).toHaveCount(0);
    await expect(mapPod(page, 'asktrace-r2')).toHaveCount(1);
    await expect(mapNode(page, 'northeastern')).toHaveAttribute('data-selected', '');
  });

  test("scales from the pod window's button on a phone, which has no command input, at 320", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./?run=kubectl%20describe%20pod%20asktrace');
    await expectHydrated(page);
    const details = page.getByRole('region', { name: 'Details' });
    await expect(details.getByText('describe pod/asktrace')).toBeVisible();
    await pressScale(page);
    await expect(mapPod(page, 'asktrace-r3')).toHaveAttribute('data-phase', 'running', { timeout: 10_000 });
    await expect(mapPod(page, 'asktrace-r2')).toHaveAttribute('data-phase', 'running');
    await expect(mapNode(page, 'northeastern')).toHaveAttribute('data-selected', '');
    // The window keeps the result's line, not the node panel the select step opened.
    await expect(details.getByText('deployment.apps/asktrace scaled to 3', { exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await fadesDone(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('refuses a bad count or a clone, and a clone cannot be entered', async ({ page }) => {
    await page.goto('./');
    await expectHydrated(page);
    await setGame(page, { replicas: { asktrace: 2 } });
    // A clone's panel is its pod's, with none of the game row.
    await type(page, 'kubectl describe pod asktrace-r2');
    await expect(
      page.getByRole('region', { name: 'Details' }).getByText('describe pod/asktrace-r2'),
    ).toBeVisible();
    await expectNoGameRow(page);
    const refused = log(page).getByText('error: try scale deploy/<pod on a Ready node> --replicas=1..4', {
      exact: true,
    });
    await type(page, 'kubectl scale deploy/asktrace --replicas=5');
    await expect(refused).toBeVisible();
    await type(page, 'clear');
    await type(page, 'kubectl scale deploy/asktrace-r2 --replicas=2');
    await expect(refused).toBeVisible();
    await type(page, 'kubectl exec -it asktrace-r2 -- sh');
    await expect(
      log(page).getByText('error: replicas share the same insides, step into the original pod', {
        exact: true,
      }),
    ).toBeVisible();
  });
});

test.describe('scale in 3D @dashboard', () => {
  test.describe.configure({ timeout: LONG_MS });
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'each test sets its own viewport, so one desktop project per engine runs them',
  );

  const screenOf = (page: Page, key: string) =>
    page.evaluate((k) => window.__scene3d?.screen?.(k) ?? null, key);
  const selected = async (page: Page) => (await page.evaluate(() => window.__scene3d?.state?.()))?.selected;
  const listed = (page: Page) =>
    page
      .getByRole('region', { name: 'Cluster map' })
      .getByRole('toolbar', { name: 'Scene objects' })
      .locator('[data-object^="pod:asktrace-r"]');

  /** Draws 3D at `viewport` (software WebGL on phones too), with the pod's panel open. */
  async function drawn(page: Page, viewport: { width: number; height: number }) {
    await page.addInitScript(() => {
      window.__software3d = true;
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize(viewport);
    await page.goto('./?run=kubectl%20describe%20pod%20asktrace');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    await expect(page.getByRole('region', { name: 'Cluster map' })).toHaveAttribute('data-scene3d', 'ready', {
      timeout: LOAD_MS,
    });
    await expectHydrated(page);
    await expect(
      page.getByRole('region', { name: 'Details' }).getByText('describe pod/asktrace'),
    ).toBeVisible();
  }

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 320, height: 568 },
  ]) {
    test(`grows two clones in from the panel's scale to 3, each a pick target with a label, at ${String(viewport.width)}`, async ({
      page,
      browserName,
    }) => {
      await drawn(page, viewport);
      if (viewport.width >= 1024) {
        // The phone window pages its rows, so the row's hit areas are checked here.
        const details = page.getByRole('region', { name: 'Details' });
        await expectTappable(details, 'scale to 3');
        const scale = details.getByRole('link', { name: 'scale to 3', exact: true });
        if (browserName === 'webkit') {
          // WebKit's Tab skips links unless the system says otherwise: check it's in the tab order.
          expect(await scale.evaluate((el) => el.tabIndex)).toBe(0);
        } else {
          await details.getByRole('link', { name: 'delete pod', exact: true }).focus();
          await page.keyboard.press('Tab');
          await expect(scale).toBeFocused();
        }
      }
      if (viewport.width >= 1024) {
        // A pointer over the scene first: picking keeps its targets until they change, so the clones
        // must still be picked after it (#249's review).
        const pod = await screenOf(page, 'pod:asktrace');
        if (!pod) throw new Error('asktrace is not in the scene');
        await page.mouse.move(pod.x, pod.y);
      }
      await pressScale(page);
      // Each clone joins the scene as ContainerCreating, then turns Running.
      await expect.poll(() => screenOf(page, 'pod:asktrace-r2'), FRAMED).not.toBeNull();
      await expect.poll(() => phaseOf(page, 'asktrace-r3'), FRAMED).toBe('Running');
      expect(await screenOf(page, 'pod:asktrace-r3')).not.toBeNull();
      await expect.poll(() => selected(page), FRAMED).toBe('node:northeastern');
      await expect(listed(page)).toHaveCount(2);
      // A clone is a pick target: a click on it at 1280, its object list row on phones.
      await expect
        .poll(() => page.evaluate(() => window.__scene3d?.gliding?.() ?? false), FRAMED)
        .toBe(false);
      if (viewport.width >= 1024) {
        // It stands in the back row, partly behind another container.
        const point = await spotOf(page, 'pod:asktrace-r2', 2);
        await page.mouse.click(point.x, point.y);
      } else {
        await listed(page).first().focus();
        await page.keyboard.press('Enter');
      }
      await expect.poll(() => selected(page), FRAMED).toBe('pod:asktrace-r2');
      await expect(page.locator('[data-label="pod:asktrace-r2"]')).toContainText('Running');
      await expect(
        page.getByRole('region', { name: 'Details' }).getByText('describe pod/asktrace-r2'),
      ).toBeVisible();
      await expectNoGameRow(page);
      await expectNoHorizontalOverflow(page);
      await fadesDone(page);
      await expectNoSeriousA11yViolations(page);
    });
  }

  test('takes the clones out of the scene when scaled back down, Terminating first (#257)', async ({
    page,
  }) => {
    await drawn(page, { width: 1280, height: 800 });
    await setGame(page, { replicas: { asktrace: 3 } });
    await expect.poll(() => screenOf(page, 'pod:asktrace-r3'), FRAMED).not.toBeNull();
    await expect(listed(page)).toHaveCount(2);
    await type(page, 'kubectl scale deploy/asktrace --replicas=1');
    // The scene's pod label reads the game's phase (#244).
    await expect
      .poll(() => page.locator('[data-label="pod:asktrace-r3"]').textContent(), {
        ...FRAMED,
        intervals: [50],
      })
      .toContain('Terminating');
    try {
      await expect.poll(() => screenOf(page, 'pod:asktrace-r2'), FRAMED).toBeNull();
    } catch (error) {
      // Says why it stayed: a timer that came late, a tab that counted as hidden, or where the game stopped.
      const why = await page.evaluate(async () => {
        const asked = performance.now();
        await new Promise((resolve) => setTimeout(resolve, 100));
        return JSON.stringify({
          timer100: Math.round(performance.now() - asked),
          visibility: document.visibilityState,
          log: document.querySelector('[role="log"][aria-label="Terminal output"]')?.textContent.slice(-160),
        });
      });
      throw new Error(`${String(error)}\n${why}`, { cause: error });
    }
    expect(await screenOf(page, 'pod:asktrace-r3')).toBeNull();
    await expect(listed(page)).toHaveCount(0);
    await expect(page.locator('[data-label="pod:asktrace-r2"]')).toHaveCount(0);
  });
});

test.describe('cranes in 3D @dashboard (#308)', () => {
  test.describe.configure({ timeout: LONG_MS });
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'the scene is the same at every size, so one desktop project per engine runs them',
  );

  /** Draws 3D with asktrace selected, then two pods high: something stands on asktrace. */
  async function stacked(page: Page, reducedMotion: 'reduce' | 'no-preference') {
    await page.emulateMedia({ reducedMotion });
    await page.goto('./?run=kubectl%20describe%20pod%20asktrace');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    await expect(page.getByRole('region', { name: 'Cluster map' })).toHaveAttribute('data-scene3d', 'ready', {
      timeout: LOAD_MS,
    });
    await expectHydrated(page);
    // Typed too, so the terminal is open, as it is after the delete.
    await type(page, 'kubectl describe pod asktrace');
    await setGame(page, { replicas: { asktrace: 4, huskyhub: 4 } });
    await still(page);
    return places(page);
  }
  /** Back to the view `stacked` measured from: a delete shows the whole island from further out (#362). */
  async function closeUp(page: Page) {
    await type(page, 'kubectl describe pod asktrace');
    await still(page);
  }
  /** Where every pod on northeastern is on screen. */
  const places = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll('[role="toolbar"][aria-label="Scene objects"] [data-object^="pod:"]')]
        .filter((el) => (el.getAttribute('aria-label') ?? '').endsWith('on northeastern'))
        .map((el) => {
          const key = el.getAttribute('data-object') ?? '';
          const at = window.__scene3d?.screen?.(key);
          if (!at) throw new Error(`${key} is not in the scene`);
          return `${key} ${String(Math.round(at.x))},${String(Math.round(at.y))}`;
        }),
    );
  /** Notes, frame by frame, what the crane starts to carry and the pod's phase in the game then. */
  const watch = (page: Page) =>
    page.evaluate(() => {
      const seen: string[] = [];
      Object.assign(window, { __lifts: seen });
      let last = '';
      const look = () => {
        const lift = window.__scene3d?.state?.().lifting.join() ?? '';
        if (lift !== last && lift) {
          const phase = window.__game?.state().pods.asktrace?.phase ?? 'none';
          seen.push(`${lift} ${phase}`);
        }
        last = lift;
        requestAnimationFrame(look);
      };
      look();
    });
  const lifts = (page: Page) => page.evaluate(() => (window as unknown as { __lifts: string[] }).__lifts);

  test('a crane takes a deleted pod out from under another and sets the new one down', async ({ page }) => {
    const before = await stacked(page, 'no-preference');
    expect(before).toHaveLength(11);
    await watch(page);
    await type(page, 'kubectl delete pod asktrace');
    await expect(log(page).getByText(/^asktrace .*Running$/)).toBeVisible(FRAMED);
    await still(page);
    // The crane and the terminal tell the same story.
    expect(await lifts(page)).toEqual(['out:asktrace Terminating', 'in:asktrace ContainerCreating']);
    // Nothing floats, and nothing is left beside its place.
    await closeUp(page);
    expect(await places(page)).toEqual(before);
  });

  // A phone's size draws a new scene in the other arrangement, a smaller desk only fits this one again.
  for (const size of [
    { width: 1024, height: 700 },
    { width: 600, height: 900 },
  ]) {
    test(`leaves nothing hanging when the window goes to ${String(size.width)}x${String(size.height)} mid-lift (#310)`, async ({
      page,
    }) => {
      await page.addInitScript(() => {
        window.__software3d = true;
      });
      const before = await stacked(page, 'no-preference');
      await type(page, 'kubectl delete pod asktrace');
      await page.waitForFunction(() => window.__scene3d?.state?.().lifting.includes('out:asktrace'));
      await page.setViewportSize(size);
      await expect
        .poll(() => page.evaluate(() => window.__game?.state().pods.asktrace?.phase ?? 'none'), FRAMED)
        .toBe('Running');
      await still(page);
      const after = await places(page);
      expect(after).toHaveLength(before.length);
      // Every pod is where a scene drawn without any lift has it.
      await setGame(page, { replicas: { asktrace: 4, huskyhub: 4 } });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await still(page);
      expect(await places(page)).toEqual(after);
    });
  }

  test('ends the same with reduced motion', async ({ page }) => {
    const before = await stacked(page, 'reduce');
    await type(page, 'kubectl delete pod asktrace');
    await expect(log(page).getByText(/^asktrace .*Running$/)).toBeVisible();
    await still(page);
    await closeUp(page);
    expect(await places(page)).toEqual(before);
  });
});

test.describe('pending pods in 3D @dashboard', () => {
  test.describe.configure({ timeout: LONG_MS });
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'each test sets its own viewport, so one desktop project per engine runs them',
  );

  test('stands a waiting replica on its barge, then moves it to its node (#280)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./?run=kubectl%20describe%20pod%20asktrace');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    await expect(page.getByRole('region', { name: 'Cluster map' })).toHaveAttribute('data-scene3d', 'ready', {
      timeout: LOAD_MS,
    });
    await expectHydrated(page);
    await setGame(page, FULL);
    const listed = (slug: string) =>
      page
        .getByRole('region', { name: 'Cluster map' })
        .getByRole('toolbar', { name: 'Scene objects' })
        .locator(`[data-object="pod:${slug}"]`);
    await expect(listed('huskyhub-r2')).toHaveAccessibleName(/Pending, unscheduled/);
    // Its place in the scene, whatever the camera does: how far it is from a pod that never moves.
    const gap = (slug: string) =>
      page.evaluate((name) => {
        const of = (key: string) => window.__scene3d?.screen?.(`pod:${key}`);
        const [a, b] = [of(name), of('asktrace')];
        return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null;
      }, slug);
    await expect.poll(() => gap('huskyhub-r2'), FRAMED).not.toBeNull();
    await expect(page.locator('[data-label="barge:northeastern"]')).toHaveText('unscheduled');
    // Its barge came up from under the water for it (#308).
    const barges = () => page.evaluate(() => window.__scene3d?.state?.().barges);
    expect(await barges()).toEqual(['northeastern']);

    await type(page, 'kubectl scale deploy/safehaven --replicas=3');
    await expect(log(page).getByText(/Scheduled {2}pod\/huskyhub-r2 {2}Successfully assigned/)).toBeVisible(
      FRAMED,
    );
    await expect.poll(() => phaseOf(page, 'huskyhub-r2'), FRAMED).toBe('Running');
    await expect(listed('huskyhub-r2')).toHaveAccessibleName(/on northeastern/);
    await expect(listed('huskyhub-r3')).toHaveAccessibleName(/Pending, unscheduled/);
    expect(await page.evaluate(() => window.__game?.state().waiting)).toEqual(WAITING.slice(1));
    // On the node now: nearer to asktrace than the one still waiting.
    await expect
      .poll(async () => ((await gap('huskyhub-r2')) ?? Infinity) < ((await gap('huskyhub-r3')) ?? 0), FRAMED)
      .toBe(true);
    // One still waits, so the barge stays; with none it sinks, and then the scene is still.
    expect(await barges()).toEqual(['northeastern']);
    await setGame(page, { pods: {}, replicas: {} });
    await expect.poll(barges, FRAMED).toEqual([]);
    await expect.poll(() => page.evaluate(() => window.__scene3d?.moving?.()), FRAMED).toBe(false);
  });
});

/** On the 2D map they have the right side: the more recent one in front (#306). In 3D each has its own side (#343). */
test.describe('mastercontrol and capgemini @dashboard', () => {
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'each test sets its own viewport, so one desktop project per engine runs them',
  );

  interface Box {
    x: number;
    y: number;
    width: number;
    height: number;
  }
  const selected = async (page: Page) => (await page.evaluate(() => window.__scene3d?.state?.()))?.selected;
  const covers = (box: Box, { x, y }: { x: number; y: number }) =>
    x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 375, height: 812 },
    { width: 320, height: 568 },
  ]) {
    test.describe(`at ${String(viewport.width)}`, () => {
      test.describe('in 2D', () => {
        test.use({ webgl: false });
        test('stands my jobs on the left, the newest further up, with nothing over their pods or names (#313)', async ({
          page,
        }) => {
          await page.setViewportSize(viewport);
          await page.goto('./');
          await expectHydrated(page);
          const map = page.locator('[data-cluster-map]:visible');
          const middle = async (selector: string) => {
            const box = await map.locator(selector).boundingBox();
            if (!box) throw new Error(selector);
            return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          };
          const controlPlane = await middle('.control-plane');
          const newest = await middle('[data-object="node:mastercontrol"] .platform');
          const before = await middle('[data-object="node:capgemini"] .platform');
          expect(newest.x).toBeLessThan(controlPlane.x);
          expect(newest.y).toBeLessThan(controlPlane.y);
          expect(before.x).toBeLessThan(controlPlane.x);
          expect(before.y).toBeGreaterThan(controlPlane.y);
          const hidden = await map.evaluate((root) =>
            [...root.querySelectorAll<SVGElement>('[data-object]')]
              .filter((el) => /(on |node )(mastercontrol|capgemini)/.test(el.ariaLabel ?? ''))
              .map((el) => el.querySelector(el.matches('.pod') ? '.shape' : '.name') ?? el)
              .filter((el) => {
                const { left, top, width, height } = el.getBoundingClientRect();
                const at = document.elementFromPoint(left + width / 2, top + height / 2);
                return at?.closest('[data-object]') !== el.closest('[data-object]');
              })
              .map((el) => el.closest<SVGElement>('[data-object]')?.dataset.object),
          );
          expect(hidden).toEqual([]);
        });
      });

      test('shows their pods from their own islands in 3D, with nothing over them', async ({ page }) => {
        test.setTimeout(LONG_MS);
        await page.addInitScript(() => {
          window.__software3d = true;
        });
        await page.setViewportSize(viewport);
        const stage = page.getByRole('region', { name: 'Cluster map' });
        const at = async (key: string) => {
          const spot = await page.evaluate((k) => window.__scene3d?.screen?.(k), key);
          if (!spot) throw new Error(key);
          return spot;
        };
        for (const name of ['mastercontrol', 'capgemini']) {
          await page.goto(`./?run=kubectl+describe+node+${name}`);
          const webgl2 = await page.evaluate(
            () => document.createElement('canvas').getContext('webgl2') !== null,
          );
          test.skip(!webgl2, 'this browser has no WebGL2 here');
          await expect(stage).toHaveAttribute('data-scene3d', 'ready', { timeout: LOAD_MS });
          await expectHydrated(page);
          await expect.poll(() => selected(page), FRAMED).toBe(`node:${name}`);
          // On a phone the details open over the lower half: close them, as a visitor would to look.
          const close = page.getByRole('region', { name: 'Details' }).getByRole('button', { name: 'Close' });
          if (viewport.width < 1024) await close.click();
          await still(page);
          await expect(page.locator(`[data-label="node:${name}"]`)).toBeVisible();

          const canvas = await stage.locator('canvas').boundingBox();
          if (!canvas) throw new Error('no canvas');
          const over: Box[] = [];
          const cards = '[data-label]:visible, [data-group]:visible, [data-scene-header] > *:visible';
          for (const each of await page.locator(cards).all()) {
            const box = await each.boundingBox();
            if (box) over.push(box);
          }
          const pods = await page.evaluate(
            (island) =>
              [...document.querySelectorAll<SVGElement>('[data-cluster-map] .pod')]
                .filter((el) => el.getAttribute('aria-label')?.endsWith(`on ${island}`))
                .map((el) => el.dataset.object ?? ''),
            name,
          );
          expect(pods.length).toBeGreaterThan(0);
          for (const key of new Set(pods)) {
            const spot = await at(key);
            expect(covers(canvas, spot), `${key} on screen`).toBe(true);
            expect(
              over.filter((box) => covers(box, spot)),
              `over ${key}`,
            ).toEqual([]);
          }
        }
      });
    });
  }
});

test('ships the game in production, without its test hook', async ({ page }) => {
  test.skip(!test.info().project.name.endsWith('-1280'), 'one desktop project per engine');
  await page.goto('./');
  await expectHydrated(page);
  await finishLoading(page);
  expect(await page.evaluate(() => typeof window.__game)).toBe('undefined');
  // The Stage 6 sign-off removed `chaosMode`: the game chips show, and the pod panel has its buttons.
  await expect(pill(page)).toHaveText('All pods healthy');
  await (await chip(page, 'Break something')).click();
  await (await chip(page, 'Self-heal')).click();
  await expect(await chip(page, 'Self-heal')).toHaveCount(0);
  await type(page, 'kubectl describe pod safehaven');
  await expect(
    page.getByRole('region', { name: 'Details' }).getByRole('link', { name: 'delete pod', exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole('region', { name: 'Details' }).getByRole('link', { name: 'scale to 3', exact: true }),
  ).toHaveCount(1);
  // Every game command and the easter eggs run (design §4 and §7).
  await type(page, 'kubectl delete pod safehaven');
  // Reduced motion prints both groups at once; the final line is the last. The healed pod's own is in an older entry.
  await expect(
    log(page)
      .locator('[data-latest]')
      .getByText(FINAL[2] ?? '', { exact: true }),
  ).toBeVisible();
  await type(page, 'sudo get pods');
  await expect(
    log(page).getByText(/^Error from server \(Forbidden\): sudo is not a verb here/),
  ).toBeVisible();
  await type(page, 'kubectl get badges');
  await expect(log(page).getByRole('table', { name: /get badges/ })).toBeVisible();
});

const UNLOCKED = 'badge unlocked: first command';
const details = (page: Page) => page.getByRole('region', { name: 'Details' });
/** The badges table's STATUS for one badge. */
const badgeStatus = (page: Page, name: string) =>
  log(page)
    .getByRole('table', { name: /get badges/ })
    .last()
    .getByRole('row', { name: new RegExp(`^${name} `) })
    .getByRole('cell')
    .nth(1);

test.describe('badges @dashboard', () => {
  test.use({ webgl: false });
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'each test sets its own viewport, so one desktop project per engine runs them',
  );

  test('a first chip unlocks first command; a reload keeps it and resets pods', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await expectHydrated(page);
    await (await chip(page, 'Experience')).click();
    // The terminal is folded, so the line shows above the view; unfolded, it's under its output.
    await expect(details(page).getByText(UNLOCKED, { exact: true })).toBeVisible();
    await unfold(page, 'terminal');
    await expect(log(page).getByText(UNLOCKED, { exact: true })).toBeVisible();
    // Under the command's own output, in its entry.
    const all = await lines(page);
    expect(all.at(-1)).toBe(UNLOCKED);
    await (await chip(page, 'Projects')).click();
    // The sections fold the terminal (#359).
    await unfold(page, 'terminal');
    await expect(log(page).getByRole('table', { name: /get pods -n projects/ })).toBeVisible();
    expect((await lines(page)).filter((line) => line === UNLOCKED)).toHaveLength(1);
    await setGame(page, crash('asktrace'));

    await page.reload();
    await expectHydrated(page);
    await page.waitForFunction(() => window.__game !== undefined);
    expect(await page.evaluate(() => window.__game?.state())).toEqual({ pods: {}, replicas: {} });
    await type(page, 'kubectl get badges');
    await expect(badgeStatus(page, 'first-command')).toHaveText('Unlocked');
    await expect(badgeStatus(page, 'all-nodes')).toHaveText('Locked');
    await expect(log(page).getByText(/^cluster explored: \d+%$/)).toBeVisible();
    // Held from the last visit, so no line prints again.
    expect(await lines(page)).not.toContain(UNLOCKED);
    await expect(details(page).getByRole('heading', { name: 'Badges' })).toBeVisible();
    await fadesDone(page);
    await expectNoSeriousA11yViolations(page);
  });

  for (const viewport of [
    { width: 320, height: 640 },
    { width: 1280, height: 800 },
  ]) {
    test(`ends the about view with the explored line, which opens the badges at ${String(viewport.width)}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto('./');
      await expectHydrated(page);
      // Phones show the about view in the window once About runs; the desk once its details unfold.
      if (viewport.width < 768) {
        await (await chip(page, 'About')).click();
        // The window shows the view, not the output, so the unlock line sits above it.
        await expect(details(page).getByText(UNLOCKED, { exact: true })).toBeVisible();
      } else await unfold(page, 'details');
      const line = details(page).getByText(/^cluster explored: \d+%/);
      await expect(line).toHaveText(/^cluster explored: 0%\s+get badges$/);
      if (viewport.width < 768) {
        // The window pages the about view, and the line is its last row: turn to the last page.
        const counter = details(page).getByText(/^\d+ \/ \d+$/);
        const pages = Number((await counter.textContent())?.split(' / ')[1] ?? 1);
        for (let at = 2; at <= pages; at += 1) {
          await details(page).getByRole('button', { name: 'Next' }).click();
          await expect(counter).toHaveText(`${String(at)} / ${String(pages)}`);
        }
        await expectTappable(details(page), 'get badges');
      }
      // Enter, not a click: WebKit clicks rows past page 1 unreliably (tests/e2e/CLAUDE.md).
      await details(page).getByRole('link', { name: 'get badges', exact: true }).press('Enter');
      await expect(details(page).getByRole('heading', { name: 'Badges' })).toBeVisible();
      await expect(details(page).getByText('first-command', { exact: true })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await fadesDone(page);
      await expectNoSeriousA11yViolations(page);
    });
  }

  for (const viewport of [
    { width: 320, height: 640 },
    { width: 1280, height: 800 },
  ]) {
    test(`keeps the get badges link at 100% at ${String(viewport.width)} (#258)`, async ({ page }) => {
      await page.setViewportSize(viewport);
      const loaded = page.waitForResponse(/cluster\.[^/]+\.json$/);
      await page.goto('./');
      // Every key the explored line counts (`exploredKeys`), from the snapshot the page loads.
      const snapshot = (await (await loaded).json()) as {
        nodes: { name: string }[];
        projects: { slug: string }[];
        certifications: { id: string }[];
        achievements: { id: string }[];
      };
      const seen = [
        ...snapshot.nodes.map(({ name }) => `node/${name}`),
        ...snapshot.projects.map(({ slug }) => `pod/${slug}`),
        ...snapshot.certifications.map(({ id }) => `certificate/${id}`),
        ...snapshot.achievements.map(({ id }) => `achievement/${id}`),
        'updates',
        'interior',
      ];
      await page.evaluate(
        (stored) => {
          localStorage.setItem('roarceus.game.v1', stored);
        },
        JSON.stringify({ badges: ['first-command'], seen }),
      );
      await finishLoading(page);
      await page.reload();
      await expectHydrated(page);
      if (viewport.width < 768) await (await chip(page, 'About')).click();
      else await unfold(page, 'details');
      const line = details(page).getByText(/^cluster explored: \d+%/);
      await expect(line).toHaveText(/^cluster explored: 100%\s+get badges$/);
      if (viewport.width < 768) {
        const counter = details(page).getByText(/^\d+ \/ \d+$/);
        const pages = Number((await counter.textContent())?.split(' / ')[1] ?? 1);
        for (let at = 2; at <= pages; at += 1) {
          await details(page).getByRole('button', { name: 'Next' }).click();
          await expect(counter).toHaveText(`${String(at)} / ${String(pages)}`);
        }
        await expectTappable(details(page), 'get badges');
      }
      await details(page).getByRole('link', { name: 'get badges', exact: true }).press('Enter');
      await expect(details(page).getByRole('heading', { name: 'Badges' })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await fadesDone(page);
      await expectNoSeriousA11yViolations(page);
    });
  }

  test('delete badges --all clears the badges and the explored line, and a reload keeps it (#258)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await page.evaluate(() => {
      localStorage.setItem(
        'roarceus.game.v1',
        JSON.stringify({ badges: ['first-command', 'all-nodes'], seen: ['node/northeastern'] }),
      );
    });
    await finishLoading(page);
    await page.reload();
    await expectHydrated(page);
    await unfold(page, 'details');
    await expect(details(page).getByText(/^cluster explored: [1-9]\d*%/)).toBeVisible();
    await type(page, 'kubectl delete badges --all');
    await expect(log(page).getByText('badge "all-nodes" deleted', { exact: true })).toBeVisible();
    expect(
      indexOfGroup(await lines(page), ['badge "first-command" deleted', 'badge "all-nodes" deleted']),
    ).toBeGreaterThan(-1);
    expect(await lines(page)).not.toContain(UNLOCKED);
    await expect(details(page).getByText(/^cluster explored: 0%/)).toBeVisible();

    await page.reload();
    await expectHydrated(page);
    expect(await page.evaluate(() => localStorage.getItem('roarceus.game.v1'))).toBe(
      JSON.stringify({ badges: [], seen: [] }),
    );
    await unfold(page, 'details');
    await expect(details(page).getByText(/^cluster explored: 0%/)).toBeVisible();
    await type(page, 'kubectl get badges');
    await expect(badgeStatus(page, 'all-nodes')).toHaveText('Locked');
    await fadesDone(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('works when storage throws, and stores nothing', async ({ page }) => {
    await page.addInitScript(() => {
      const fail = () => {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      };
      Object.defineProperty(window, 'localStorage', { configurable: true, get: fail });
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await expectHydrated(page);
    await (await chip(page, 'Experience')).click();
    await expect(details(page).getByText(UNLOCKED, { exact: true })).toBeVisible();
    await type(page, 'kubectl get badges');
    await expect(badgeStatus(page, 'first-command')).toHaveText('Unlocked');
    // The fixtures fail the test on any console error or page error.
  });
});

const EGG_UNLOCKED = 'badge unlocked: found an easter egg';
const SUDO =
  'Error from server (Forbidden): sudo is not a verb here. RBAC already trusts you, try it without sudo.';

test.describe('easter eggs @dashboard', () => {
  test.use({ webgl: false });
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'each test sets its own viewport, so one desktop project per engine runs them',
  );

  test('sudo prints its line and the unlock line once; get badges then shows it at 1280', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await expectHydrated(page);
    await type(page, 'sudo get pods');
    await expect(log(page).getByText(SUDO, { exact: true })).toBeVisible();
    // The first command of a visit earns first command too, printed above the egg's line.
    expect((await lines(page)).slice(-3)).toEqual([SUDO, UNLOCKED, EGG_UNLOCKED]);
    await type(page, 'vim');
    await expect(
      log(page).getByText('vim: not installed in this image. You are safe, no :q! needed.', { exact: true }),
    ).toBeVisible();
    expect((await lines(page)).filter((line) => line === EGG_UNLOCKED)).toHaveLength(1);
    await type(page, 'kubectl get badges');
    await expect(badgeStatus(page, 'easter-egg')).toHaveText('Unlocked');
    await fadesDone(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('a get secrets link answers as for configmaps, with a link inside, and is no egg (#281)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('./?run=get+secrets');
    await expectHydrated(page);
    await expect(
      details(page).getByText('No resources found in projects namespace.', { exact: true }),
    ).toHaveCount(1);
    await expect(details(page).getByRole('link', { name: 'kubectl exec -it asktrace -- sh' })).toBeVisible();
    await expect(details(page).getByText(EGG_UNLOCKED, { exact: true })).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await fadesDone(page);
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe('inside a pod @dashboard', () => {
  test.use({ webgl: false });
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'phones have no command input, so one desktop project per engine types these',
  );
  const crumbs = (page: Page) => page.getByRole('navigation', { name: 'Where you are' });

  test('stays for a typo, the pipe error, and a typo mid-heal; prints the secret as kubectl does (#259)', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await expectHydrated(page);
    await type(page, 'kubectl exec -it asktrace -- sh');
    await expect(crumbs(page)).toContainText('pod/asktrace');
    const container = details(page).getByText(/^describe pod\/asktrace\s+container main$/);
    await expect(container).toBeVisible();

    await type(page, 'kubectl gte pods');
    await expect(log(page).getByText('error: unknown command "gte pods"', { exact: true })).toBeVisible();
    await type(page, 'kubectl get secret/asktrace-story | base64 -d');
    await expect(
      log(page).getByText(
        "error: the only pipe here is kubectl get secret asktrace-story -o jsonpath='{.data.story}' | base64 -d",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(crumbs(page)).toContainText('pod/asktrace');
    await expect(container).toBeVisible();

    await type(page, 'kubectl get secret asktrace-story');
    const table = log(page).getByRole('table', { name: 'kubectl get secret asktrace-story' });
    await expect(table.getByRole('columnheader')).toHaveText(['NAME', 'TYPE', 'DATA', 'AGE']);
    await expect(table.getByRole('row', { name: /asktrace-story\s+Opaque\s+1/ })).toBeVisible();
    await expect(details(page).getByText('get secret asktrace-story', { exact: true })).toBeVisible();

    // Review Focus 1: a typo while delete pod heals keeps the pod, and the heal finishes.
    await type(page, 'kubectl delete pod asktrace');
    await expect.poll(() => phaseOf(page, 'asktrace')).toBe('Terminating');
    await type(page, 'kubectl nope');
    await expect(crumbs(page)).toContainText('pod/asktrace');
    await expect.poll(() => phaseOf(page, 'asktrace'), { timeout: 10_000 }).toBe('Running');
    await expect(crumbs(page)).toContainText('pod/asktrace');
    await fadesDone(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('Break something crashes this pod and ends the session, and the room shows its health (#362)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await expectHydrated(page);
    // From outside, this seed breaks another pod.
    await seed(page);
    await type(page, 'kubectl exec -it asktrace -- sh');
    const room = page.locator('[data-cluster-map] [data-room]:visible');
    const box = room.locator('.container .shape').first();
    const fill = () => box.evaluate((el) => getComputedStyle(el).fill);
    await expect(room).toHaveAttribute('data-phase', 'completed');
    const healthy = await fill();

    await type(page, 'kubectl chaos start');
    await expect(
      log(page).getByText('chaos: asktrace is in CrashLoopBackOff', { exact: true }),
    ).toBeVisible();
    await expect(log(page).getByText('command terminated with exit code 137', { exact: true })).toBeVisible();
    await expect(room).toHaveCount(0);
    await expect(details(page).getByText('CrashLoopBackOff', { exact: true })).toBeVisible();

    // Back inside, it is red, and its events say why.
    await type(page, 'kubectl exec -it asktrace -- sh');
    await expect(room).toHaveAttribute('data-phase', 'crashloopbackoff');
    const failing = await fill();
    expect(failing).not.toBe(healthy);
    await type(page, 'kubectl get events');
    await expect(details(page).getByText('Back-off restarting failed container main')).toBeVisible();
    await fadesDone(page);
    await expectNoSeriousA11yViolations(page);

    // It can't crash twice: another does, outside.
    await type(page, 'kubectl chaos start');
    await expect(log(page).getByText(/^chaos: (?!asktrace )\S+ is in CrashLoopBackOff$/)).toBeVisible();
    await expect(room).toHaveCount(0);

    // Self-heal steps out as well, and what it healed is green inside.
    await type(page, 'kubectl exec -it asktrace -- sh');
    await expect(room).toHaveCount(1);
    await type(page, 'kubectl delete po --field-selector=status.phase=Failed');
    await expect(room).toHaveCount(0);
    await expect(log(page).getByText(/^asktrace .*Running$/)).toBeVisible(FRAMED);
    await type(page, 'kubectl exec -it asktrace -- sh');
    await expect(room).toHaveAttribute('data-phase', 'running');
    expect([healthy, failing]).not.toContain(await fill());
  });

  test("leaves the pod for the top bar's Contact button, as the crumbs do (#259)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await expectHydrated(page);
    await type(page, 'kubectl exec -it asktrace -- sh');
    await expect(crumbs(page)).toContainText('pod/asktrace');
    await page.getByRole('banner').getByRole('link', { name: 'Contact', exact: true }).click();
    await expect(crumbs(page)).toBeHidden();
    await expect(log(page).getByText('$ kubectl apply -f contact.yaml', { exact: true })).toBeVisible();
  });
});

/** The header's crumbs (#305), which name no namespace: nodes are cluster-scoped (#260). */
const headerCrumbs = (page: Page) =>
  page.getByRole('banner').getByRole('navigation', { name: 'Where you are' });
/** The crumbs as they read, the slashes between them. */
const crumbsText = (page: Page) =>
  headerCrumbs(page).evaluate((nav) => [...nav.children].map((child) => child.textContent).join(' '));

test.describe('namespaces and deployments @dashboard', () => {
  test.skip(
    () => !test.info().project.name.endsWith('-1280'),
    'each test sets its own viewport, so one desktop project per engine runs them',
  );

  test.describe('on the 2D map', () => {
    test.use({ webgl: false });

    test('names where you are in the header, no namespace, and lists namespaces (#260)', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('./');
      await expectHydrated(page);
      await expect(headerCrumbs(page)).toBeHidden();
      await type(page, 'kubectl describe node northeastern');
      await expect.poll(() => crumbsText(page)).toBe('sohan-cluster / northeastern');
      await type(page, 'kubectl describe pod etcd -n kube-system');
      await expect.poll(() => crumbsText(page)).toMatch(/^sohan-cluster \/ etcd/);
      await type(page, 'kubectl describe pod asktrace');
      await expect.poll(() => crumbsText(page)).toBe('sohan-cluster / northeastern / pod/asktrace');
      await expect(headerCrumbs(page)).not.toContainText('namespace');

      await type(page, 'kubectl get ns');
      const table = log(page).getByRole('table', { name: /^kubectl get ns/ });
      const names = await table
        .locator('tbody tr')
        .evaluateAll((rows) => rows.map((row) => row.querySelector('td')?.textContent.trim()));
      expect(names).toEqual(['default', 'kube-node-lease', 'kube-public', 'kube-system', 'projects']);
      // Only the namespaces with pods link to them.
      await expect(table.getByRole('link')).toHaveCount(2);
      await table.getByRole('link', { name: 'kube-system', exact: true }).click();
      await expect(log(page).getByRole('table', { name: /^kubectl get pods -n kube-system/ })).toBeVisible();
      await type(page, 'kubectl describe ns kube-public');
      await expect(log(page).getByText('No LimitRange resource.', { exact: true })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await fadesDone(page);
      await expectNoSeriousA11yViolations(page);
    });

    test('lists asktrace at 3/3 after scale, and describes it (#261)', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('./');
      await expectHydrated(page);
      await type(page, SCALE);
      await expect(mapPod(page, 'asktrace-r3')).toHaveCount(1);
      await type(page, 'kubectl get deploy asktrace');
      const row = log(page)
        .getByRole('table', { name: /^kubectl get deploy asktrace/ })
        .locator('tbody tr');
      await expect
        .poll(async () => (await row.locator('td').allTextContents()).slice(0, 4).map((t) => t.trim()))
        .toEqual(['asktrace', '3/3', '3', '3']);
      await row.getByRole('link', { name: 'asktrace', exact: true }).click();
      await expect(
        log(page).getByText(
          'Replicas:               3 desired | 3 updated | 3 total | 3 available | 0 unavailable',
          { exact: true },
        ),
      ).toBeVisible();
      await fadesDone(page);
      await expectNoSeriousA11yViolations(page);
    });
  });

  test('names where you are in the header over the 3D scene, motion on (#260)', async ({ page }) => {
    await page.addInitScript(() => {
      window.__software3d = true;
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    await expect(page.getByRole('region', { name: 'Cluster map' })).toHaveAttribute('data-scene3d', 'ready', {
      timeout: LOAD_MS,
    });
    await expectHydrated(page);
    await expect(headerCrumbs(page)).toBeHidden();
    await type(page, 'kubectl describe node northeastern');
    await expect.poll(() => crumbsText(page)).toBe('sohan-cluster / northeastern');
  });

  test('shows my name in the header at 320, no crumbs, and no old namespace anywhere (#260)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    // Phones have no prompt: a deep link selects the node.
    await page.goto('./?run=kubectl+describe+node+northeastern');
    await expectHydrated(page);
    await expect(
      page.getByRole('banner').getByRole('heading', { level: 1, name: 'Sohan Patil' }),
    ).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Details' }).getByText('describe node/northeastern'),
    ).toBeVisible();
    // Phones have no crumbs (design §4): the details window says where you are.
    await expect(headerCrumbs(page)).toBeHidden();
    await expect(page.getByText(/namespace: career/)).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
  });
});
