import {
  chip,
  expectHydrated,
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  explore,
  finishLoading,
  MIN_TARGET,
  unfold,
} from '../support/checks';
import { expect, test } from '../support/fixtures';

import type { Locator, Page } from '@playwright/test';

// The cluster dashboard shell on `/` (design doc §4.6). Runs on the fixtures build
// (PUBLIC_ENABLED_FLAGS=fixtures, CI's dashboard job); the default e2e run skips @dashboard.
// These specs check the shell and the 2D map; the 3D scene has its own spec (scene3d.spec.ts), so here
// WebGL is off and the map stays the view at every size.
test.use({ webgl: false });

/** Turns the details to their last page: a view's buttons close it (WebKit adds a page late, so re-read). */
async function toLastPage(details: Locator) {
  const count = details.getByText(/^\d+ \/ \d+$/);
  const box = details.getByTestId('panel-pages');
  // The view may still be swapping in: re-read the count each try. Only a view that fits has none: the pager
  // comes a moment after the view, and a check in between took a view with two pages for one (#322).
  await expect(async () => {
    if ((await count.count()) === 0) {
      // Under a line over is a last button's hit area, which adds no page (usePager).
      const fits = await box.evaluate(
        (el) =>
          el.clientHeight > 0 &&
          el.scrollHeight - el.clientHeight < parseFloat(getComputedStyle(el).lineHeight),
      );
      expect(fits, 'the view fits on one page').toBe(true);
      return;
    }
    const [at, pages] = (await count.innerText({ timeout: 500 })).split(' / ');
    if (at !== pages) await details.getByRole('button', { name: 'Next', exact: true }).click();
    expect(at).toBe(pages);
  }).toPass({ intervals: [50] });
}

const width = (page: Page): number => page.viewportSize()?.width ?? 1280;
/** The phone page, which has no terminal and has its own spec (phone.spec.ts). */
const isMobile = (page: Page): boolean => width(page) < 900;
const skipPhones = (page: Page) => {
  test.skip(isMobile(page), 'covered by phone.spec.ts');
};

test.describe('cluster dashboard @dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./');
  });

  test('fills the page with the stage and floats both cards over it', async ({ page }) => {
    skipPhones(page);
    await unfold(page, 'details', 'terminal');
    const stage = page.getByRole('region', { name: 'Cluster map' });
    const details = page.getByRole('region', { name: 'Details' });
    const terminal = page.getByRole('region', { name: 'Terminal' });
    await expect(stage).toBeVisible();
    await expect(details).toBeVisible();
    await expect(terminal).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Sohan Patil' })).toBeVisible();

    const s = await stage.boundingBox();
    const d = await details.boundingBox();
    const t = await terminal.boundingBox();
    expect(s?.width).toBe(width(page));
    expect((s?.y ?? 0) + (s?.height ?? 0)).toBeGreaterThanOrEqual((t?.y ?? 0) + (t?.height ?? 0));
    expect((d?.y ?? 0) + (d?.height ?? 0), 'the cards never overlap').toBeLessThanOrEqual(t?.y ?? 0);
  });

  test('folds and unfolds each card from the keyboard, and keeps focus (#304)', async ({ page }) => {
    skipPhones(page);
    // `Show details` is there once there's something to go back to (#359).
    await expectHydrated(page);
    await page.locator('[data-object="pod:asktrace"]:visible').click();
    await page
      .getByRole('region', { name: 'Details' })
      .getByRole('button', { name: 'Hide', exact: true })
      .press('Enter');
    for (const [show, hide, region] of [
      ['Show details', 'Hide', page.getByRole('region', { name: 'Details' })],
      ['Show terminal', 'Hide terminal', page.getByRole('log', { name: 'Terminal output' })],
    ] as const) {
      const showButton = page.getByRole('button', { name: show, exact: true });
      const hideButton = page.getByRole('button', { name: hide, exact: true });
      await expect(showButton).toHaveAttribute('aria-expanded', 'false');
      await expect(region).toBeHidden();
      await showButton.press('Enter');
      await expect(region).toBeVisible();
      await expect(hideButton).toBeFocused();
      await expect(hideButton).toHaveAttribute('aria-expanded', 'true');
      await hideButton.press('Enter');
      await expect(region).toBeHidden();
      await expect(showButton).toBeFocused();
    }
  });

  test('keeps the selection when the details fold, and opens them again on the next run', async ({
    page,
  }) => {
    skipPhones(page);
    await expectHydrated(page);
    const pod = page.locator('[data-object="pod:asktrace"]:visible');
    const details = page.getByRole('region', { name: 'Details' });
    await pod.click();
    await expect(details.getByText('describe pod/asktrace')).toBeVisible();
    // A click on the map opens the details alone.
    await expect(page.getByRole('log', { name: 'Terminal output' })).toBeHidden();
    await details.getByRole('button', { name: 'Hide', exact: true }).click();
    await expect(details).toBeHidden();
    await expect(pod).toHaveAttribute('aria-current', 'true');
    await expect(page).toHaveURL(/run=/);
    // The selected pod's box holds its floating label too, so click the pod itself.
    await pod.locator('.shape').click();
    await expect(details.getByText('describe pod/asktrace')).toBeVisible();
  });

  test('shows the open to work status under my name and in the about panel', async ({ page }) => {
    skipPhones(page);
    await unfold(page, 'details');
    // The header has the concept's pill after my role (#359), and the about panel its status row.
    await expect(page.getByText('Open to work', { exact: true }).filter({ visible: true })).toHaveCount(2);
    await expect(page.getByRole('banner').getByText('Open to work', { exact: true })).toBeVisible();
    const details = page.getByRole('region', { name: 'Details' });
    await expect(details.getByText('Open to work', { exact: true })).toBeVisible();
  });

  test('draws the nodes from content, with no crumbs at home', async ({ page }) => {
    skipPhones(page);
    const stage = page.getByRole('region', { name: 'Cluster map' });
    const count = await stage.locator('[data-object^="node:"]').count();
    expect(count).toBeGreaterThan(0);
    // The header shows my role until something is selected (#305).
    await expect(page.getByRole('navigation', { name: 'Where you are' })).toBeHidden();
    await expect(stage.getByText(/nodes ready/)).toHaveCount(0);
    // Nothing is selected at first: the panel shows the about view (#143).
    await expect(stage.locator('[data-object][aria-current]')).toHaveCount(0);
    await expect(stage.locator('[data-object][data-selected]')).toHaveCount(0);
    // Side projects run on the personal node; only pending projects are unscheduled (stage-4 §7).
    await expect(stage.locator('[data-object="node:personal"]:visible')).toBeVisible();
  });

  test('draws every kind of object on the map, cordoned eras included', async ({ page }) => {
    const stage = page.getByRole('region', { name: 'Cluster map' });
    await expect(stage.getByRole('link', { name: 'node mumbai, cordoned, 6 pods' })).toBeVisible();
    await expect(
      stage.getByRole('link', { name: /^pod asktrace, Go, Python, Completed, on northeastern$/ }),
    ).toBeVisible();
    // The lighthouse island is a node too, on either map (#309).
    await expect(stage.locator('[data-object="node:control-plane"]:visible').first()).toHaveAttribute(
      'aria-label',
      'node control-plane, 4 pods',
    );
    for (const name of ['kube-apiserver', 'etcd', 'kube-scheduler', 'kube-controller-manager']) {
      await expect(stage.getByRole('link', { name: `control plane component ${name}` })).toBeVisible();
    }
    await expect(stage.getByRole('link', { name: 'certificate CKA issued', exact: true })).toBeVisible();
    await expect(stage.getByRole('link', { name: 'achievement star-award' })).toBeVisible();
    const box = await stage.locator('[data-cluster-map]:visible').boundingBox();
    expect(box?.height ?? 0, 'the map is not an empty box').toBeGreaterThan(80);
  });

  test('runs a map object in place, keeps the page, and follows the selection', async ({ page }) => {
    skipPhones(page);
    const stage = page.getByRole('region', { name: 'Cluster map' });
    // Clicks run in place once the terminal has hydrated (before that, they are plain links).
    await expect(page.getByRole('combobox', { name: 'Command' })).toBeVisible();
    const pod = stage.locator('[data-object="pod:asktrace"]:visible');
    await pod.click();
    await unfold(page, 'terminal');
    await expect(page.getByRole('log', { name: 'Terminal output' })).toContainText(
      'kubectl describe pod asktrace',
    );
    expect(new URL(page.url()).pathname, 'stays on the page').toMatch(/\/$/);
    await expect(pod).toHaveAttribute('aria-current', 'true');
    await expect(stage.locator('[data-object="node:mastercontrol"]:visible')).not.toHaveAttribute(
      'aria-current',
      'true',
    );

    const input = page.getByRole('combobox', { name: 'Command' });
    await input.fill('kubectl get pods -l skill=kafka -n projects');
    await input.press('Enter');
    await expect(page.getByRole('navigation', { name: 'Where you are' })).toHaveText(
      /sohan-cluster\s*\/\s*skill=kafka/,
    );
    await expect(stage.locator('[data-object="pod:asktrace"]:visible')).not.toHaveAttribute('data-dimmed');
    await expect(stage.locator('[data-object="pod:safehaven"]:visible')).toHaveAttribute('data-dimmed', '');
  });

  test('opens the details on the about panel (cluster-info), location included', async ({ page }) => {
    skipPhones(page);
    await unfold(page, 'details');
    const details = page.getByRole('region', { name: 'Details' });
    await expect(details.getByText('cluster-info', { exact: true })).toBeVisible();
    await expect(details.getByRole('heading', { name: 'Sohan Patil', exact: true })).toBeVisible();
    // The location left the top bar on desk (#141); the about panel shows it.
    await expect(details.getByText(/, San Francisco Bay Area\.$/)).toBeVisible();
    // The concept's kv rows (inventory §3), plus my profiles as outside links (P3b-2).
    const kv = details.locator('dl');
    await expect(kv).toContainText(/Status\s*Open to work/);
    await expect(kv).toContainText(/Nodes\s*\d+ Ready, \d+ cordoned/);
    await expect(kv).toContainText(/Pods\s*\d+ projects/);
    for (const name of [/^github\.com\//, /^linkedin\.com\//]) {
      const link = kv.getByRole('link', { name });
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  for (const [way, command] of [
    ['running cluster-info', 'kubectl cluster-info'],
    ['clearing the terminal', 'clear'],
  ] as const) {
    test(`goes back to the about panel and clears the selection by ${way}`, async ({ page }) => {
      skipPhones(page);
      const stage = page.getByRole('region', { name: 'Cluster map' });
      const details = page.getByRole('region', { name: 'Details' });
      const input = page.getByRole('combobox', { name: 'Command' });
      await expect(input).toBeVisible();
      const node = stage.locator('[data-object="node:mastercontrol"]:visible');
      await input.fill('kubectl describe node mastercontrol');
      await input.press('Enter');
      await expect(details.getByText('describe node/mastercontrol')).toBeVisible();
      await expect(node).toHaveAttribute('aria-current', 'true');
      await input.fill(command);
      await input.press('Enter');
      await expect(stage.locator('[data-object][aria-current]')).toHaveCount(0);
      // `clear` folds the details (the start's way); they come back on the about view.
      if (command === 'clear') await unfold(page, 'details');
      await expect(details.getByRole('heading', { name: 'Sohan Patil', exact: true })).toBeVisible();
    });
  }

  test('shows a component, a certificate, and an achievement in the details when clicked', async ({
    page,
  }) => {
    skipPhones(page);
    await expect(page.getByRole('combobox', { name: 'Command' })).toBeVisible();
    const stage = page.getByRole('region', { name: 'Cluster map' });
    const details = page.getByRole('region', { name: 'Details' });
    for (const [key, head, heading] of [
      ['component:etcd-control-plane', 'describe pod/etcd-control-plane -n kube-system', 'etcd'],
      ['certificate:cka', 'describe certificate/cka', /Certified Kubernetes Administrator/],
      ['achievement:labs-intern-award', 'describe achievement/labs-intern-award', /Labs Intern Award/],
    ] as const) {
      await stage.locator(`[data-object="${key}"]:visible`).click();
      await expect(details.getByText(head, { exact: true })).toBeVisible();
      await expect(details.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    }
    await expect(details.locator('dl')).toContainText(/Node\s*mastercontrol/);
  });

  test('prints kubectl cluster-info in the terminal with clickable chips', async ({ page }) => {
    skipPhones(page);
    await unfold(page, 'terminal');
    const terminal = page.getByRole('region', { name: 'Terminal' });
    await expect(terminal.getByText('$ kubectl cluster-info').filter({ visible: true })).toBeVisible();
    await expect(
      terminal.getByText(/^Kubernetes control plane is running at /).filter({ visible: true }),
    ).toBeVisible();
    // The concept's seven sections, in its order: names only, the command as a tooltip (#305). The three that act are
    // in the open terminal, or beside the helm once a pod fails (#359).
    for (const [name, command] of [
      ['Step inside a pod', 'exec -it asktrace -- sh'],
      ['Break something', 'chaos start'],
    ] as const) {
      const link = terminal.getByRole('link', { name, exact: true });
      expect(await link.getAttribute('title')).toBe(`kubectl ${command}`);
      expect(await link.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('1px');
    }
    await expect(terminal.getByRole('link', { name: 'Self-heal' })).toHaveCount(0);
    await explore(page);
    const chips = terminal
      .getByRole('navigation', { name: 'Commands' })
      .getByRole('link')
      .filter({ visible: true });
    const COMMANDS = [
      ['About', 'cluster-info'],
      ['Experience', 'get nodes'],
      ['Projects', 'get pods -n projects'],
      ['Skills', 'top skills'],
      ['Certifications', 'get certificates'],
      ['Achievements', 'get achievements'],
      ['Updates', 'logs updates'],
    ] as const;
    await expect(chips).toHaveText(COMMANDS.map(([label]) => label));
    for (const [index, chip] of (await chips.all()).entries()) {
      const [, command] = COMMANDS[index] ?? ['', ''];
      expect(await chip.getAttribute('title')).toBe(`kubectl ${command}`);
    }
  });

  test('keeps the stage footprint fixed while the page settles', async ({ page }) => {
    const stage = page.getByRole('region', { name: 'Cluster map' });
    const before = await stage.boundingBox();
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    expect(await stage.boundingBox()).toEqual(before);
  });

  // ADR 0008: held upright, the nodes stand in two columns.
  for (const [viewport, arrangement] of [
    [{ width: 320, height: 640 }, 'upright'],
    [{ width: 375, height: 812 }, 'upright'],
    [{ width: 768, height: 1024 }, 'upright'],
    [{ width: 844, height: 390 }, 'wide'],
    [{ width: 1024, height: 1366 }, 'wide'],
  ] as const) {
    test(`draws the ${arrangement} map at ${String(viewport.width)}x${String(viewport.height)}`, async ({
      page,
    }) => {
      test.skip(!test.info().project.name.endsWith('-1280'), 'runs in the 1280px project');
      await finishLoading(page);
      await page.setViewportSize(viewport);
      await page.goto('./');
      const map = page.locator('[data-cluster-map]:visible');
      await expect(map).toHaveAttribute('data-cluster-map', arrangement);
      const names = await map.locator('.name').evaluateAll((els) =>
        els.map((el) => {
          const { left, right, top, bottom } = el.getBoundingClientRect();
          return { name: el.textContent.trim(), left, right, top, bottom };
        }),
      );
      expect(names.length).toBeGreaterThan(1);
      for (const a of names) {
        expect(a.left, a.name).toBeGreaterThanOrEqual(0);
        expect(a.right, a.name).toBeLessThanOrEqual(viewport.width);
        const over = names.filter(
          (b) => a !== b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom,
        );
        expect(over, `nothing over ${a.name}`).toEqual([]);
      }
      await expectNoHorizontalOverflow(page);
      await expectNoSeriousA11yViolations(page);
    });
  }

  test('switches to the cluster view from the plain view', async ({ page }) => {
    await finishLoading(page);
    await page.goto('./plain/');
    const link = page.getByRole('navigation', { name: 'Site' }).getByRole('link', { name: 'Cluster view' });
    await expect(link).toBeVisible();
    expect(await link.getAttribute('href')).toMatch(/\/$/);
  });

  test('has no horizontal overflow or serious accessibility issues', async ({ page }) => {
    await expectNoHorizontalOverflow(page);
    await expectNoSeriousA11yViolations(page);
  });
});

// The dashboard is a playground, not a page of text: it uses wide screens up to 120rem (1920px),
// keeps the detail panel a readable fixed column, and lines up with the top bar and status line.
// The terminal's content snapshot (stage-3 design §5.1): content-hashed, preloaded, under the base path.
test('preloads the hashed cluster snapshot @dashboard', async ({ page, request }) => {
  await page.goto('./');
  const link = page.locator('link[rel="preload"][as="fetch"]');
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute('crossorigin', 'anonymous');
  const href = await link.evaluate((el) => (el as HTMLLinkElement).href);
  expect(new URL(href).pathname).toMatch(/\/cluster\.[0-9a-f]{10}\.json$/);
  const response = await request.get(href);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/json');
  const snapshot = (await response.json()) as { version: number; nodes: unknown[] };
  expect(snapshot.version).toBe(6);
  expect(snapshot.nodes.length).toBeGreaterThan(0);
});

test.describe('cluster dashboard width @dashboard', () => {
  const box = async (page: Page, selector: string) => {
    const b = await page.locator(selector).first().boundingBox();
    if (!b) throw new Error(`${selector} has no box`);
    return b;
  };

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 },
  ]) {
    test(`fills the screen edge to edge under a full-width header at ${String(viewport.width)}px`, async ({
      page,
    }) => {
      // Sets its own viewport, so one desktop project per engine is enough.
      test.skip(!test.info().project.name.endsWith('-1280'), 'runs in the 1280px project');
      await page.setViewportSize(viewport);
      await page.goto('./');

      // Every viewport here is a one-screen desk, where the dashboard runs edge to edge (#141).
      const main = await box(page, 'main#main');
      expect(main.x, 'main left edge').toBe(0);
      expect(Math.abs(main.width - viewport.width), 'main width').toBeLessThanOrEqual(1);

      const header = await box(page, 'body > header');
      expect(Math.abs(header.x - main.x), 'header left edge').toBeLessThanOrEqual(1);
      expect(Math.abs(header.width - main.width), 'header width').toBeLessThanOrEqual(1);
      // No status line under the panel (gap audit §8.2): the version is in the header.
      await expect(page.locator('[data-status-line]')).toHaveCount(0);
      await unfold(page, 'details');
      const details = await page.getByRole('region', { name: 'Details' }).boundingBox();
      expect(details?.width).toBe(viewport.width >= 1800 ? 420 : 372);
      await expectNoHorizontalOverflow(page);
    });
  }
});

test.describe('cluster dashboard without JavaScript @dashboard', () => {
  test.use({ javaScriptEnabled: false });

  test('links every map object to the plain view', async ({ page }) => {
    await page.goto('./');
    const stage = page.getByRole('region', { name: 'Cluster map' });
    const href = (object: string) => stage.locator(`[data-object="${object}"]:visible`).getAttribute('href');
    expect(await href('pod:asktrace')).toMatch(/\/projects\/asktrace\/$/);
    expect(await href('node:mastercontrol')).toMatch(/\/plain\/#experience$/);
    expect(await href('certificate:cka')).toMatch(/\/plain\/#certifications$/);
    expect(await href('achievement:star-award')).toMatch(/\/plain\/#awards$/);
    expect(await href('component:etcd-control-plane')).toMatch(/\/plain\/$/);
    await stage.locator('[data-object="pod:asktrace"]:visible').click();
    await expect(page).toHaveURL(/\/projects\/asktrace\/$/);
  });

  test('shows both cards, the whole about view in reach (#304)', async ({ page }) => {
    skipPhones(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('./');
    await expect(page.getByRole('log', { name: 'Terminal output' })).toBeVisible();
    const details = page.getByRole('region', { name: 'Details' });
    const last = details.getByText(/^Nodes are places I worked and studied/);
    await last.scrollIntoViewIfNeeded();
    const line = await last.boundingBox();
    const card = await details.boundingBox();
    expect((line?.y ?? 0) + (line?.height ?? 0)).toBeLessThanOrEqual((card?.y ?? 0) + (card?.height ?? 0));
    // A visitor has to be able to scroll to it: without a pager, a clipped box would hide the rest.
    const box = page.getByTestId('panel-pages');
    expect(await box.evaluate((el) => getComputedStyle(el).overflowY)).toBe('auto');
  });
});

// The terminal island (stage-3 design §5.4): every run happens in place, through one run path.
test.describe('terminal @dashboard', () => {
  async function open(page: Page) {
    skipPhones(page);
    await page.goto('./');
    const input = page.getByRole('combobox', { name: 'Command' });
    await expect(input).toBeVisible();
    return { input, terminal: page.getByRole('region', { name: 'Terminal' }) };
  }

  async function run(page: Page, command: string) {
    const { input } = await open(page);
    await input.fill(command);
    await input.press('Enter');
  }

  /** Records every navigation of the main frame after the first load. */
  /**
   * Marks the current document. `stayed()` is true while the same document is still loaded on the same
   * path: `?run=` updates the URL with pushState, but nothing may reload or leave the page.
   */
  async function markDocument(page: Page) {
    await page.evaluate(() => {
      (window as Window & { stayHere?: boolean }).stayHere = true;
    });
    const path = new URL(page.url()).pathname;
    return async () =>
      new URL(page.url()).pathname === path &&
      (await page.evaluate(() => (window as Window & { stayHere?: boolean }).stayHere === true));
  }

  test('steps inside a pod, reads its resources, and leaves with exit (#106)', async ({ page }) => {
    const { input, terminal } = await open(page);
    const type = async (line: string) => {
      await input.fill(line);
      await input.press('Enter');
    };
    // The log, not the live region that repeats the last line for screen readers.
    const log = terminal.getByRole('log', { name: 'Terminal output' });
    const shown = (text: string | RegExp) => log.getByText(text, { exact: true }).filter({ visible: true });

    await type('kubectl exec -it asktrace -- sh');
    await expect(shown('Defaulted container "main" in pod "asktrace"')).toBeVisible();
    // Tab knows the pod you're in (#279).
    await input.fill('k get sec');
    await input.press('Tab');
    await expect(input).toHaveValue('k get secrets ');
    await input.fill('k get secret ');
    await input.press('Tab');
    await expect(input).toHaveValue('k get secret asktrace-story ');
    await type('get configmap');
    await expect(log.getByRole('table', { name: 'get configmap' })).toContainText('asktrace-config');
    await type('decode asktrace');
    await expect(
      shown("$ kubectl get secret asktrace-story -o jsonpath='{.data.story}' | base64 -d"),
    ).toBeVisible();
    await expect(shown('note: base64 is an encoding, not encryption. Anyone can decode it.')).toBeVisible();
    await type('exit');
    await expect(shown('exit')).toBeVisible();
    // Back at the cluster level, exit is an unknown command again.
    await type('exit');
    await expect(shown('error: unknown command "exit"')).toBeVisible();
  });

  test('steps inside from the pod panel, reads each view, and leaves by Esc and the crumbs (#107)', async ({
    page,
  }) => {
    const { input } = await open(page);
    const details = page.getByRole('region', { name: 'Details' });
    const crumbs = page.getByRole('navigation', { name: 'Where you are' });
    const title = (name: string) => details.getByRole('heading', { level: 2, name, exact: true });
    await input.fill('kubectl describe pod asktrace');
    await input.press('Enter');
    await expect(details.getByText('describe pod/asktrace', { exact: true })).toBeVisible();
    await toLastPage(details);
    await details.getByRole('link', { name: 'Step inside' }).click();
    await expect(details.getByText(/^describe pod\/asktrace\s+container main$/)).toBeVisible();
    await expect(crumbs).toBeVisible();
    await expect(crumbs).toContainText('pod/asktrace');
    await expect(crumbs.getByRole('button', { name: 'exit', exact: true })).toBeVisible();

    await details.getByRole('link', { name: 'Secret', exact: true }).click();
    await expect(title('Secret: the story')).toBeVisible();
    await details.getByRole('link', { name: 'Decode (base64 -d)' }).click();
    await expect(details.getByText('get secret asktrace-story | base64 -d', { exact: true })).toBeVisible();
    await expect(title('askTRACE')).toBeVisible();

    // Esc leaves, showing the pod.
    await page.locator('body').click({ position: { x: 1, y: 1 } });
    await page.keyboard.press('Escape');
    // Out of the pod, which stays selected: its crumbs, with no exit.
    await expect(crumbs.getByRole('button', { name: 'exit', exact: true })).toHaveCount(0);
    await expect(crumbs).toContainText('pod/asktrace');
    await expect(details.getByText('describe pod/asktrace', { exact: true })).toBeVisible();

    await toLastPage(details);
    await details.getByRole('link', { name: 'Step inside' }).click();
    await details.getByRole('link', { name: 'Service', exact: true }).click();
    const forward = details.getByRole('link', { name: 'port-forward' }).first();
    await expect(forward).toHaveAttribute('target', '_blank');
    await expect(forward).toHaveAttribute('rel', 'noopener noreferrer');

    // The node's crumb leaves for its node.
    await crumbs.getByRole('button', { name: 'northeastern' }).click();
    await expect(crumbs.getByRole('button', { name: 'exit', exact: true })).toHaveCount(0);
    await expect(crumbs).toHaveText(/^sohan-cluster\s*\/\s*northeastern$/);
    await expect(details.getByText('describe node/northeastern', { exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test('shows the pod room on the 2D map, whose tiles run the panel commands (#190)', async ({ page }) => {
    const { input } = await open(page);
    const details = page.getByRole('region', { name: 'Details' });
    const map = page.locator('[data-cluster-map]:visible');
    const room = map.getByRole('group', { name: 'Inside pod/asktrace' });
    const tile = (name: string) => room.getByRole('link', { name, exact: true });
    await expect(room).toBeHidden();
    await input.fill('kubectl exec -it asktrace -- sh');
    await input.press('Enter');
    await expect(room).toBeVisible();
    await expect(map.locator('[data-object="pod:asktrace"]')).toBeHidden();

    for (const [name, shown] of [
      ['ConfigMap asktrace-config', 'get configmap asktrace-config -o yaml'],
      ['Secret asktrace-story', 'get secret asktrace-story -o yaml'],
      ['Service asktrace', 'describe svc asktrace'],
      ['Events for pod/asktrace', 'get events --for pod/asktrace'],
    ] as const) {
      // The tile's target is the area round its shape (the label sits above it).
      const target = tile(name).locator('.hit');
      const box = await target.boundingBox();
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(MIN_TARGET);
      await target.click();
      await expect(details.getByText(shown, { exact: true })).toBeVisible();
    }
    // By keyboard too, with the tile's focus showing.
    const halo = room.locator('.halo');
    await expect(halo).toBeHidden();
    // A key press first, so the browser shows focus after all those clicks.
    await page.keyboard.press('Tab');
    await tile('Service asktrace').focus();
    await expect(halo).toBeVisible();
    await tile('container main').focus();
    await page.keyboard.press('Enter');
    await expect(details.getByText(/^describe pod\/asktrace\s+container main$/)).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // A phase the game brings has a color of its own, never SVG's black.
    const fill = () =>
      tile('container main')
        .locator('.shape')
        .evaluate((el) => getComputedStyle(el).fill);
    const before = await fill();
    await page.evaluate(() => {
      window.__game?.set({ pods: { asktrace: { phase: 'CrashLoopBackOff', size: 1 } } });
    });
    await expect(room).toHaveAttribute('data-phase', 'crashloopbackoff');
    expect(await fill()).not.toBe('rgb(0, 0, 0)');
    expect(await fill()).not.toBe(before);

    await input.fill('exit');
    await input.press('Enter');
    await expect(room).toBeHidden();
    await expect(map.locator('[data-object="pod:asktrace"]')).toBeVisible();
  });

  // With our longest names (#311). The smallest desk keeps the terminal open, which leaves the map the least.
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [375, 812],
    [812, 375],
    [1024, 700],
    [1280, 800],
  ] as const) {
    test(`keeps the flat room's names and targets apart at ${String(width)}x${String(height)}`, async ({
      page,
    }) => {
      test.skip(isMobile(page), 'sets its own sizes');
      await page.setViewportSize({ width, height });
      await page.goto('./');
      await expectHydrated(page);
      const map = page.locator('[data-cluster-map]:visible');
      if (width === 1024) {
        const input = page.getByRole('combobox', { name: 'Command' });
        await input.fill('kubectl exec -it neu-grade-calculator -- sh');
        await input.press('Enter');
      } else {
        await map.locator('[data-object="pod:neu-grade-calculator"]').press('Enter');
        const details = page.getByRole('region', { name: 'Details' });
        await details.getByRole('link', { name: 'Step inside', exact: true }).press('Enter');
      }
      await expect(map.locator('[data-room]')).toBeVisible();
      // Linux rounds each letter's width to whole pixels, 6.6 to 7, so names ran together there and not on Windows.
      // This rounds them everywhere, plus 0.42px to spare. To the nearest one: Firefox says 6.05 where others say 6.
      await map.evaluate((svg) => {
        const u = Number((svg as SVGSVGElement).style.getPropertyValue('--u'));
        for (const text of svg.querySelectorAll<SVGTextElement>('[data-room] text')) {
          const letter = text.getSubStringLength(0, 1) / u;
          const spacing = Math.round(letter) - letter + 0.42;
          text.style.letterSpacing = `calc(${String(spacing)}px * var(--u))`;
        }
      });
      // Without the names' outlines, which Firefox counts in an element's box.
      const measure = () =>
        map.evaluate((svg) => {
          const boxOf = (el: SVGGraphicsElement) => {
            const { x, y, width: w, height: h } = el.getBBox();
            const by = el.getScreenCTM() ?? new DOMMatrix();
            const from = new DOMPoint(x, y).matrixTransform(by);
            const to = new DOMPoint(x + w, y + h).matrixTransform(by);
            return { name: el.textContent.trim(), left: from.x, top: from.y, right: to.x, bottom: to.y };
          };
          const all = (selector: string) =>
            [...svg.querySelectorAll<SVGGraphicsElement>(`[data-room] ${selector}`)].map(boxOf);
          const { left, right, top, bottom } = svg.getBoundingClientRect();
          return { names: all('text'), targets: all('.hit'), stage: { left, right, top, bottom } };
        });
      await expect(async () => {
        const { names, targets, stage } = await measure();
        expect([names.length, targets.length]).toEqual([5, 5]);
        // The pod's name is in the labels where there's space for it.
        expect(await map.getByText('neu-grade-calculator-config').isVisible()).toBe(width === 1280);
        for (const list of [names, targets]) {
          list.forEach((a, i) => {
            for (const b of list.slice(i + 1)) {
              const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
              expect(apart, `${JSON.stringify(a)} / ${JSON.stringify(b)}`).toBe(true);
            }
          });
        }
        for (const name of names) {
          expect(name.left, name.name).toBeGreaterThanOrEqual(stage.left);
          expect(name.right, name.name).toBeLessThanOrEqual(stage.right);
          expect(name.top, name.name).toBeGreaterThanOrEqual(stage.top);
        }
        for (const target of targets) {
          expect(Math.min(target.right - target.left, target.bottom - target.top)).toBeGreaterThanOrEqual(
            MIN_TARGET,
          );
        }
      }).toPass({ timeout: 5000 });
    });
  }

  test('runs typed commands and prints real kubectl output', async ({ page }) => {
    const { input, terminal } = await open(page);
    await input.fill('kubectl get nodes');
    await input.press('Enter');
    await expect(terminal.getByRole('table', { name: 'kubectl get nodes' })).toBeVisible();
    await expect(input).toHaveValue('');

    await input.fill('k get pods -n projects');
    await input.press('Enter');
    await expect(terminal.getByRole('table', { name: 'kubectl get pods -n projects' })).toBeVisible();

    await input.fill('kubectl top skills');
    await input.press('Enter');
    await expect(terminal.getByRole('table', { name: 'kubectl top skills' })).toBeVisible();

    await input.fill('help');
    await input.press('Enter');
    await expect(terminal.getByText('$ kubectl help').filter({ visible: true })).toBeVisible();
    await expect(
      terminal.getByRole('link', { name: 'get nodes', exact: true }).filter({ visible: true }),
    ).toBeVisible();
  });

  test('runs chips and table names in place without navigating', async ({ page }) => {
    const { input, terminal } = await open(page);
    const stayed = await markDocument(page);
    // The page opens on cluster-info (#143), so list the roles first.
    await input.fill('kubectl get experience');
    await input.press('Enter');
    // A table name first: only the latest result stays on screen.
    const names = terminal.getByRole('table', { name: 'kubectl get experience' });
    await names.getByRole('link').first().click();
    await expect(page.getByRole('region', { name: 'Details' }).getByText(/^describe node\//)).toBeVisible();
    // The chip shows its name only (#305).
    await (await chip(page, 'Skills')).click();
    // The sections fold the terminal (#359), which has the output all the same.
    await expect(page.locator('[aria-label="Terminal output"]')).toContainText('$ kubectl top skills');
    // Self-heal is there once Break something has broken a pod.
    for (const name of ['About', 'Projects', 'Updates', 'Break something', 'Self-heal', 'Step inside a pod'])
      await (await chip(page, name)).click();
    expect(await stayed()).toBe(true);
    expect(new URL(page.url()).pathname).toMatch(/\/$/);
  });

  test('suggests a command for an unknown one, without kubectl in front', async ({ page }) => {
    const { input, terminal } = await open(page);
    await input.fill('g nodes');
    await input.press('Enter');
    await expect(terminal.getByText('$ kubectl g nodes').filter({ visible: true })).toBeVisible();
    await expect(
      terminal.getByText('error: unknown command "g nodes"', { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await expect(
      terminal.getByText('Did you mean this? kubectl get nodes', { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await terminal
      .getByRole('link', { name: 'kubectl get nodes', exact: true })
      .filter({ visible: true })
      .click();
    await expect(terminal.getByRole('table', { name: 'kubectl get nodes' })).toBeVisible();
  });

  test('clear empties the output', async ({ page }) => {
    await run(page, 'clear');
    const log = page.getByRole('log', { name: 'Terminal output' });
    await expect(log.locator('p')).toHaveCount(0);
  });

  test('has no overflow or serious accessibility issues after running commands', async ({ page }) => {
    const { input, terminal } = await open(page);
    const command = 'kubectl get pods -n projects -o wide';
    await input.fill(command);
    await input.press('Enter');
    await expect(terminal.getByRole('table', { name: command })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoSeriousA11yViolations(page);
  });

  test.describe('when the data fails to load', () => {
    // The browser logs the blocked fetch (and the unused preload) itself.
    test.use({ expectedConsoleError: /Failed to load resource|net::ERR_FAILED|NetworkError|preload/i });

    test('shows the error, keeps offline commands working, and recovers with Retry', async ({ page }) => {
      await page.route('**/cluster.*.json', (route) => route.abort());
      const { input, terminal } = await open(page);
      await expect(
        terminal.getByText('Unable to connect to the server: failed to load cluster data'),
      ).toBeVisible();
      await input.fill('kubectl version');
      await input.press('Enter');
      await expect(terminal.getByText(/^Client Version: v[\d.]+$/).filter({ visible: true })).toBeVisible();

      await page.unroute('**/cluster.*.json');
      await terminal.getByRole('button', { name: 'Retry' }).click();
      await expect(terminal.getByRole('button', { name: 'Retry' })).toBeHidden();
      await input.fill('kubectl get nodes');
      await input.press('Enter');
      await expect(terminal.getByRole('table', { name: 'kubectl get nodes' })).toBeVisible();
    });
  });
});

// The one-screen desktop layout (stage-3 plan, Task 6b): from 900px wide the dashboard fills the window
// (ADR 0008); printed, the page flows as usual.
test.describe('one-screen desktop @dashboard', () => {
  // Sets its own viewports, so one desktop project per engine is enough.
  test.beforeEach(() => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'runs in the 1280px project');
  });

  async function open(page: Page, viewport: { width: number; height: number }) {
    await page.setViewportSize(viewport);
    await page.goto('./');
    const input = page.getByRole('combobox', { name: 'Command' });
    await expect(input).toBeVisible();
    return input;
  }

  const pageScrolls = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight);

  /**
   * Tabs from the top of the page and collects the accessible names of the focused elements. Starts
   * on the skip link: Firefox ignores body.focus(), which would leave focus where it was.
   */
  async function tabStops(page: Page): Promise<string[]> {
    const names: string[] = [];
    await page.getByRole('link', { name: 'Skip to content' }).focus();
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press('Tab');
      names.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? ''));
    }
    return names;
  }

  async function fillOutput(page: Page, input: Locator) {
    for (const command of ['kubectl top skills', 'kubectl get pods -n projects -o wide', 'help']) {
      await input.fill(command);
      await input.press('Enter');
    }
    const log = page.getByRole('log', { name: 'Terminal output' });
    await expect.poll(() => log.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    return log;
  }

  for (const viewport of [
    { width: 900, height: 700 },
    { width: 1024, height: 600 },
    { width: 1024, height: 700 },
    { width: 1280, height: 650 },
    { width: 1785, height: 675 },
    { width: 1280, height: 800 },
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 },
  ]) {
    test(`fits one screen at ${String(viewport.width)}x${String(viewport.height)}`, async ({ page }) => {
      const input = await open(page, viewport);
      expect(await pageScrolls(page)).toBe(false);
      await expect(page.getByRole('region', { name: 'Cluster map' })).toBeInViewport({ ratio: 1 });
      await expect(input).toBeInViewport({ ratio: 1 });
      await expect(page.locator('body > footer')).toBeHidden();
      await expectNoSeriousA11yViolations(page);
      await unfold(page, 'details', 'terminal');
      await expect(page.getByRole('region', { name: 'Details' })).toBeVisible();
      // With both cards open, a window under 700px may scroll instead of squeezing them.
      if (viewport.height >= 650) {
        expect(await pageScrolls(page)).toBe(false);
        await expect(page.getByRole('region', { name: 'Details' })).toBeInViewport({ ratio: 1 });
        await expect(page.getByRole('region', { name: 'Terminal' })).toBeInViewport({ ratio: 1 });
      }
      await expectNoHorizontalOverflow(page);
      await expectNoSeriousA11yViolations(page);
    });
  }

  test('the map keeps its height when it is laid out again (#322)', async ({ page }) => {
    await open(page, { width: 1280, height: 800 });
    await unfold(page, 'details', 'terminal');
    // Hidden and shown, as when 3D takes over and falls back; with something new in the scene's slot, as when 3D
    // mounts; and with the notice of a fallback (#309). WebKit then gave it half the window, so the map was small,
    // and the jump raised a ResizeObserver error now and then.
    const heights = await page.getByRole('region', { name: 'Cluster map' }).evaluate((stage) => {
      const map = stage.querySelector<SVGSVGElement>('[data-cluster-map="wide"]');
      const slot = stage.querySelector('[data-scene-slot]');
      const notice = stage.querySelector<HTMLElement>('[data-scene-notice]');
      if (!map || !slot || !notice) throw new Error('no map, slot, or notice');
      const height = () => map.getBoundingClientRect().height;
      const before = height();
      map.style.display = 'none';
      height();
      map.style.display = '';
      const shown = height();
      const scene = document.createElement('div');
      scene.className = 'absolute inset-0';
      slot.prepend(scene);
      const mounted = height();
      notice.hidden = false;
      return { before, shown, mounted, noticed: height() };
    });
    const { before } = heights;
    // What the header, the legend, and the open terminal leave of 800.
    expect(before).toBeGreaterThan(350);
    expect(heights).toEqual({ before, shown: before, mounted: before, noticed: before });
  });

  // The harbor's desk layout (#304, ADR 0014): the scene fills the window, and the header (#305), the details,
  // and the terminal float over it, the cards 24px from the window's sides and never on each other.
  for (const viewport of [
    { width: 900, height: 700 },
    { width: 1024, height: 700 },
    { width: 1785, height: 675 },
    { width: 1280, height: 800 },
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 },
  ]) {
    test(`floats the cards over a full-window scene at ${String(viewport.width)}x${String(viewport.height)}`, async ({
      page,
    }) => {
      const input = await open(page, viewport);
      await unfold(page, 'details', 'terminal');
      const box = async (locator: Locator) => {
        const b = await locator.boundingBox();
        expect(b, 'pane is laid out').not.toBeNull();
        return {
          left: b?.x ?? 0,
          top: b?.y ?? 0,
          right: (b?.x ?? 0) + (b?.width ?? 0),
          bottom: (b?.y ?? 0) + (b?.height ?? 0),
        };
      };
      const near = (actual: number, expected: number, what: string) => {
        expect(
          Math.abs(actual - expected),
          `${what}: ${String(actual)} vs ${String(expected)}`,
        ).toBeLessThanOrEqual(1);
      };
      const stageRegion = page.getByRole('region', { name: 'Cluster map' });
      const terminalRegion = page.getByRole('region', { name: 'Terminal' });
      const top = await box(page.locator('body > header'));
      const stage = await box(stageRegion);
      const details = await box(page.getByRole('region', { name: 'Details' }));
      const terminal = await box(terminalRegion);
      const { width, height } = viewport;

      near(stage.left, 0, 'scene left');
      near(stage.top, 0, 'scene from the top');
      near(top.top, 0, 'header over the scene');
      near(stage.right, width, 'scene right');
      near(stage.bottom, height, 'scene down to the foot');
      near(terminal.left, 24, 'terminal left');
      near(terminal.right, width - 24, 'terminal right');
      near(terminal.bottom, height - 20, 'terminal near the foot');
      near(details.top, 92, 'details 92px from the top');
      near(details.right, width - 24, 'details right');
      near(details.right - details.left, width >= 1800 ? 420 : 372, 'details width');
      expect(details.bottom, 'details end above the terminal').toBeLessThan(terminal.top);

      // Both cards share one see-through background and a 1px line. The terminal has the line and corners of the
      // groups it opens from (#359).
      const look = (pane: Locator) =>
        pane.evaluate((el) => {
          const { borderTopWidth, borderRadius, backgroundColor } = getComputedStyle(el);
          return { borderTopWidth, rounded: Number.parseFloat(borderRadius) > 0, backgroundColor };
        });
      const card = await look(page.locator('[data-group][data-fold]'));
      expect(card).toMatchObject({ borderTopWidth: '1px', rounded: true });
      expect(await look(page.getByRole('region', { name: 'Details' }))).toEqual(card);

      // The name, role, and pill sit in the header, as in the concept (#305): one h1, the buttons on
      // the name's row, and the role at every desk width (it ends in an ellipsis when short of room).
      const heading = page.getByRole('heading', { level: 1, name: 'Sohan Patil' });
      await expect(heading).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      expect(await page.locator('body > header').getByRole('heading', { level: 1 }).count()).toBe(1);
      await expect(page.locator('body > header').getByText('Open to work', { exact: true })).toBeVisible();
      await expect(page.locator('[data-top-role]')).toBeVisible();
      const nav = await box(page.getByRole('navigation', { name: 'Site' }));
      const name = await box(heading);
      expect(nav.top, 'nav on the same row as the name').toBeLessThan(name.bottom);
      // The header ends above the details card's top edge on its right, where the buttons are.
      expect(nav.bottom, 'buttons above the details').toBeLessThanOrEqual(details.top);

      // The scene keeps its size when a command runs (#137).
      await input.fill('kubectl get pods -n projects -o wide');
      await input.press('Enter');
      await expect(page.getByRole('log', { name: 'Terminal output' })).toContainText('TECH');
      expect(await box(stageRegion)).toEqual(stage);
      expect(await pageScrolls(page)).toBe(false);
      await expectNoHorizontalOverflow(page);
    });
  }

  // The concept's proportions (#304): a ?run= link opens the details alone, over a scene that fills the
  // window, with room for one pod above the prompt and the chips.
  for (const [viewport, min] of [
    [
      { width: 1024, height: 700 },
      { panel: 310, pages: 2 },
    ],
    [
      { width: 1280, height: 800 },
      { panel: 400, pages: 1 },
    ],
    [
      { width: 1920, height: 1080 },
      { panel: 380, pages: 1 },
    ],
  ] as const) {
    test(`gives the scene and the panel room at ${String(viewport.width)}x${String(viewport.height)}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto('./?run=kubectl%20describe%20pod%20aws-iaas');
      await expect(page.getByRole('combobox', { name: 'Command' })).toBeVisible();
      const details = page.getByRole('region', { name: 'Details' });
      await expect(details.getByText('describe pod/aws-iaas')).toBeVisible();
      const stage = await page.getByRole('region', { name: 'Cluster map' }).boundingBox();
      const panel = await details.boundingBox();
      const terminal = await page.getByRole('region', { name: 'Terminal' }).boundingBox();
      expect((stage?.y ?? 0) + (stage?.height ?? 0), 'scene down to the foot').toBe(viewport.height);
      expect(stage?.width, 'scene width').toBe(viewport.width);
      expect(panel?.height ?? 0, 'panel height').toBeGreaterThanOrEqual(min.panel);
      expect(terminal?.y ?? 0).toBeGreaterThanOrEqual((panel?.y ?? 0) + (panel?.height ?? 0) - 1);
      const count = details.getByText(/^\d+ \/ \d+$/);
      const pages =
        (await count.count()) > 0 ? Number((/\/ (\d+)$/.exec(await count.innerText()) ?? [])[1]) : 1;
      expect(pages, 'pages for one pod').toBeLessThanOrEqual(min.pages);
      // The legend floats over the scene but never takes a click meant for the map under it.
      const legend = page.getByRole('list', { name: 'Legend' });
      expect(await legend.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
      expect(await pageScrolls(page)).toBe(false);
    });
  }

  test('reaches every scroll box with Tab and scrolls it with the arrow keys', async ({
    page,
    browserName,
  }) => {
    const input = await open(page, { width: 1024, height: 700 });
    // The typed commands open both cards.
    await fillOutput(page, input);
    const stops = await tabStops(page);
    // The terminal output and the detail panel page instead; the map draws to fit, so it never scrolls.
    for (const name of ['Terminal output', 'Details']) expect(stops, `${name} takes focus`).toContain(name);
    const map = page.getByRole('region', { name: 'Cluster map' });
    expect(await map.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    // Safari tabs to links only with Option+Tab (a browser setting), so WebKit skips the map's links.
    if (browserName !== 'webkit')
      expect(stops, 'map objects take focus').toContain('node mastercontrol, Ready, 2 pods');
    expect(await pageScrolls(page)).toBe(false);
  });

  test('lists what can follow over the output without resizing the terminal', async ({ page }) => {
    const input = await open(page, { width: 1024, height: 700 });
    const terminal = page.getByRole('region', { name: 'Terminal' });
    await unfold(page, 'terminal');
    const before = await terminal.boundingBox();
    await input.fill('kubectl get ');
    const list = page.getByRole('listbox', { name: 'Suggestions' });
    await expect(list).toBeVisible();
    const box = await list.boundingBox();
    const field = await input.boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(field?.y ?? 0);
    expect(await terminal.boundingBox()).toEqual(before);
    await input.press('Escape');
    await expect(list).toBeHidden();
  });

  // The seven sections are in one row, in the place of `Explore` (#359).
  for (const [width, height, rows] of [
    [1280, 800, 1],
    [1024, 700, 1],
  ] as const) {
    test(`lays the chips out in ${String(rows)} row at ${String(width)}x${String(height)}`, async ({
      page,
    }) => {
      await open(page, { width, height });
      await page.evaluate(() => document.fonts.ready);
      await explore(page);
      const chips = page
        .getByRole('navigation', { name: 'Commands' })
        .getByRole('link')
        .filter({ visible: true });
      await expect(chips).toHaveCount(7);
      const boxes = await chips.evaluateAll((els) =>
        els.map((el) => {
          const { y, height } = el.getBoundingClientRect();
          return { y, height };
        }),
      );
      expect(new Set(boxes.map((box) => box.y)).size).toBe(rows);
      for (const box of boxes) expect(box.height).toBeCloseTo(44, 0);
    });
  }

  test('clears the skill filter with Esc, then goes back to the about view', async ({ page }) => {
    const input = await open(page, { width: 1280, height: 800 });
    const details = page.getByRole('region', { name: 'Details' });
    await input.fill('kubectl get pods -l skill=kafka');
    await input.press('Enter');
    // The header's crumbs name the filter (#305).
    const filter = page
      .getByRole('navigation', { name: 'Where you are' })
      .getByText('skill=kafka', { exact: true });
    await expect(filter).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(filter).toBeHidden();
    await expect(details.getByText(/^get pods -l skill=kafka/)).toBeVisible();
    await expect(page).toHaveURL(/run=/);
    await page.keyboard.press('Escape');
    // As in the concept, going home folds the details, which hold the about view again.
    await expect(details).toBeHidden();
    await expect(page).not.toHaveURL(/run=/);
    // The terminal goes home too (#361).
    const shown = (text: string) => page.getByText(text).filter({ visible: true });
    await expect(shown('$ kubectl cluster-info')).toBeVisible();
    await expect(shown('$ kubectl get pods -l skill=kafka')).toHaveCount(0);
    await unfold(page, 'details');
    await expect(details.getByText('cluster-info', { exact: true })).toBeVisible();
  });

  test('keeps keyboard focus in place when a pressed link is replaced (WCAG 2.4.3, #264)', async ({
    page,
  }) => {
    const input = page.getByRole('combobox', { name: 'Command' });
    const log = page.getByRole('log', { name: 'Terminal output' });
    const details = page.getByRole('region', { name: 'Details' });
    await page.goto('./');
    await input.fill('kubectl get nodes');
    await input.press('Enter');
    // The terminal shows only the newest result, so the pressed link goes with its table.
    await log.getByRole('link', { name: 'mastercontrol' }).press('Enter');
    await expect(details.getByText('describe node/mastercontrol')).toBeVisible();
    await expect(log).toBeFocused();
    await input.fill('kubectl describe pod asktrace');
    await input.press('Enter');
    await details.getByRole('link', { name: 'Step inside' }).press('Enter');
    await expect(details.getByText(/container main$/)).toBeVisible();
    await expect(details).toBeFocused();
  });

  test('keeps a drafted contact message on Esc', async ({ page }) => {
    const input = await open(page, { width: 1280, height: 800 });
    await input.fill('kubectl apply -f contact.yaml');
    await input.press('Enter');
    const message = page.getByRole('region', { name: 'Details' }).getByRole('textbox').first();
    await message.fill('hello');
    await message.press('Escape');
    await expect(message).toHaveValue('hello');
  });

  test('keeps Up and Down in the input for history, never scrolling', async ({ page }) => {
    const input = await open(page, { width: 1280, height: 800 });
    const log = await fillOutput(page, input);
    await log.evaluate((el) => {
      el.scrollTop = 0;
    });
    await input.press('ArrowUp');
    await expect(input).toHaveValue('help');
    await input.press('ArrowDown');
    expect(await log.evaluate((el) => el.scrollTop)).toBe(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  // A result's length never moves the scene: the output keeps one height and the echo one line.
  for (const viewport of [
    { width: 1024, height: 700 },
    { width: 1280, height: 800 },
    { width: 1920, height: 1080 },
  ]) {
    test(`keeps the scene's size whatever a command prints at ${String(viewport.width)}x${String(viewport.height)}`, async ({
      page,
    }) => {
      const input = await open(page, viewport);
      const stage = page.getByRole('region', { name: 'Cluster map' });
      const terminal = page.getByRole('region', { name: 'Terminal' });
      const size = async () => {
        const [scene, term] = await Promise.all([stage.boundingBox(), terminal.boundingBox()]);
        return { scene: scene?.height, terminal: term?.height };
      };
      await unfold(page, 'details', 'terminal');
      const before = await size();
      for (const command of [
        'kubectl describe node capgemini',
        'kubectl version',
        'kubectl get pods -n projects -o wide',
        'kubectl describe pod etcd-control-plane -n kube-system',
      ]) {
        await input.fill(command);
        await input.press('Enter');
        const echo = terminal.getByText(`$ ${command}`, { exact: true }).filter({ visible: true });
        await expect(echo).toBeVisible();
        expect((await echo.boundingBox())?.height, `${command} stays on one line`).toBeLessThanOrEqual(20);
        expect(await size(), command).toEqual(before);
      }
    });
  }

  for (const viewport of [
    { width: 1024, height: 700 },
    { width: 1280, height: 800 },
  ]) {
    test(`pages long output instead of scrolling at ${String(viewport.width)}x${String(viewport.height)}`, async ({
      page,
    }) => {
      const input = await open(page, viewport);
      await input.fill('kubectl get experience -o yaml');
      await input.press('Enter');
      const log = page.getByRole('log', { name: 'Terminal output' });
      // Only the latest result, in a box that clips instead of scrolling (ADR 0005).
      const terminal = page.getByRole('region', { name: 'Terminal' });
      await expect(terminal.getByText(/^\$ /).filter({ visible: true })).toHaveCount(1);
      expect(await log.evaluate((el) => getComputedStyle(el).overflowY)).toBe('hidden');
      // The concept's 124px box: five lines a page and the paging line last (ADR 0014).
      const frame = await log.evaluate((el) => el.parentElement?.getBoundingClientRect().height);
      expect(frame).toBe(124);
      const more = page.getByText(/^-- more \(1\/\d+\) -- Space for next page$/);
      await expect(more).toBeVisible();
      const pages = Number((/\/(\d+)\)/.exec(await more.innerText()) ?? [])[1]);
      expect(pages).toBeGreaterThan(1);
      const label = (page: number) => `-- more (${String(page)}/${String(pages)}) -- Space for next page`;

      await log.hover();
      await page.mouse.wheel(0, 400);
      expect(await log.evaluate((el) => el.scrollTop), 'the wheel never scrolls it').toBe(0);

      // Space pages from anywhere but a control (here, with nothing focused), and wraps to page 1.
      await input.blur();
      await page.keyboard.press('Space');
      await expect(page.getByText(label(2))).toBeVisible();
      await log.focus();
      for (let i = 2; i < pages; i++) await page.keyboard.press('Space');
      await expect(page.getByText(label(pages))).toBeVisible();
      await page.keyboard.press('Space');
      await expect(page.getByText(label(1))).toBeVisible();
      // Space in the input types a space; Page Up and Down still page the focused log.
      await input.focus();
      await page.keyboard.press('Space');
      await expect(input).toHaveValue(' ');
      await expect(page.getByText(label(1))).toBeVisible();
      await log.focus();
      await page.keyboard.press('PageDown');
      await expect(page.getByText(label(2))).toBeVisible();
      // A tap on the paging line moves on too, for touch screens without a keyboard.
      await terminal.getByRole('button', { name: label(2) }).click();
      await expect(page.getByText(label(pages > 2 ? 3 : 1))).toBeVisible();
      // The prompt row has no pager buttons of its own.
      for (const name of ['Previous page', 'Next page', 'Collapse'])
        await expect(terminal.getByRole('button', { name, exact: true })).toHaveCount(0);
      expect(await pageScrolls(page)).toBe(false);
    });
  }

  test('Space after a click on the output pages it with no ring, which the keyboard still gets', async ({
    page,
  }) => {
    const input = await open(page, { width: 1280, height: 800 });
    await input.fill('kubectl get experience -o yaml');
    await input.press('Enter');
    const more = page.getByRole('button', { name: / -- Space for next page$/ });
    const log = page.getByRole('log', { name: 'Terminal output' });
    const ringed = () =>
      page.evaluate(() => document.querySelector('[data-frame]')?.querySelector(':focus-visible') !== null);
    await expect(more).toContainText('(1/');
    await log.click({ position: { x: 300, y: 10 } });
    await expect(more).toContainText('(2/');
    await page.keyboard.press('Space');
    await expect(more).toContainText('(3/');
    expect(await ringed(), 'after a click on the output').toBe(false);
    await more.click();
    const shown = await more.textContent();
    await page.keyboard.press('Space');
    await expect(more).not.toHaveText(shown ?? '');
    expect(await ringed(), 'after a click on the paging line').toBe(false);
    // The keyboard still sees where it is. By Tab, as `focus()` after a click draws no ring in Firefox.
    await input.focus();
    await expect(async () => {
      await page.keyboard.press('Shift+Tab');
      await expect(log).toBeFocused({ timeout: 100 });
    }).toPass();
    expect(await ringed(), 'by keyboard').toBe(true);
  });

  test('never cuts a line off: long lines and wide tables wrap', async ({ page }) => {
    const input = await open(page, { width: 1024, height: 700 });
    const log = page.getByRole('log', { name: 'Terminal output' });
    for (const command of [
      'kubectl get experience -o yaml',
      'kubectl get pods -n projects -o wide',
      'kubectl get pods -A',
    ]) {
      await input.fill(command);
      await input.press('Enter');
      await expect(
        page.getByRole('region', { name: 'Terminal' }).getByText(`$ ${command}`).filter({ visible: true }),
      ).toBeVisible();
      expect(await log.evaluate((el) => el.scrollWidth - el.clientWidth), command).toBeLessThanOrEqual(0);
    }
  });

  test('sets the output and the prompt in the concept type, 16px on touch screens', async ({
    page,
    browser,
    browserName,
  }) => {
    const input = await open(page, { width: 1280, height: 800 });
    const log = page.getByRole('log', { name: 'Terminal output' });
    await unfold(page, 'terminal');
    const font = (locator: Locator) =>
      locator.evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).lineHeight]);
    expect(await font(log.getByText('$ kubectl cluster-info'))).toEqual(['12.5px', '20px']);
    expect((await font(input))[0]).toBe('14px');
    expect(await input.getAttribute('placeholder')).toBe('kubectl get pods');
    const box = await input.boundingBox();
    // For a mouse and a finger (#359).
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TARGET);
    // iOS zooms into inputs under 16px: on a coarse pointer the prompt is 16px (gap audit §6).
    test.skip(browserName === 'firefox', 'Firefox has no touch emulation');
    const touch = await browser.newContext({ hasTouch: true, viewport: { width: 1280, height: 800 } });
    const tablet = await touch.newPage();
    await tablet.goto(page.url());
    const prompt = tablet.getByRole('combobox', { name: 'Command' });
    await expect(prompt).toBeVisible();
    expect((await font(prompt))[0]).toBe('16px');
    expect((await prompt.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(MIN_TARGET);
    await touch.close();
  });

  test('sizes terminal tables to their content, not the full width', async ({ page }) => {
    const input = await open(page, { width: 1920, height: 1080 });
    await input.fill('kubectl get namespaces');
    await input.press('Enter');
    const table = page.getByRole('table', { name: 'kubectl get namespaces' });
    const log = page.getByRole('log', { name: 'Terminal output' });
    const t = (await table.boundingBox())?.width ?? 0;
    const l = (await log.boundingBox())?.width ?? 0;
    expect(t).toBeLessThan(l * 0.75);
  });

  // ADR 0008: the layout stays in a very short window, at its least height, and the page scrolls.
  test('scrolls the page under 560px tall, with every part whole', async ({ page }) => {
    const input = await open(page, { width: 1280, height: 420 });
    expect(await pageScrolls(page)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(560);
    // Open cards make the page longer instead of squeezing each other.
    await unfold(page, 'details', 'terminal');
    for (const name of ['Cluster map', 'Details', 'Terminal']) {
      const box = await page.getByRole('region', { name }).boundingBox();
      expect(box?.height ?? 0, `${name} has room`).toBeGreaterThanOrEqual(180);
    }
    await input.click();
    await expect(input).toBeInViewport({ ratio: 1 });
    await expectNoHorizontalOverflow(page);
  });

  test('prints in normal flow, with the privacy link and no footer', async ({ page }) => {
    await open(page, { width: 1280, height: 800 });
    await page.emulateMedia({ media: 'print' });
    // The one-screen layout is screen only: printed, the body flows instead of filling the window. (The
    // about view and terminal can fit in 800px, so whether the page scrolls says nothing here.)
    expect(await page.evaluate(() => getComputedStyle(document.body).display)).toBe('block');
    // The cards are folded on screen, but paper can't unfold them: the about view and the output print.
    const details = page.getByRole('region', { name: 'Details' });
    await expect(details.getByRole('heading', { name: 'Sohan Patil', exact: true })).toBeVisible();
    await expect(page.getByRole('log', { name: 'Terminal output' })).toBeVisible();
    // `/` has no footer (#305): the about view links the privacy page.
    await expect(page.locator('body > footer')).toHaveCount(0);
    await expect(details.getByRole('link', { name: 'Privacy' })).toBeVisible();
    for (const name of ['Cluster map', 'Details']) {
      const overflow = await page
        .getByRole('region', { name })
        .evaluate((el) => getComputedStyle(el).overflowY);
      expect(overflow, `${name} prints in full`).toBe('visible');
    }
  });
});

// The detail panel island (stage-3 plan, Task 7): it follows describe runs in place, shows the concept's
// list views (P3b), and pages instead of scrolling.
test.describe('detail panel @dashboard', () => {
  async function open(page: Page) {
    skipPhones(page);
    await page.goto('./');
    await expect(page.getByRole('combobox', { name: 'Command' })).toBeVisible();
    return page.getByRole('region', { name: 'Details' });
  }

  async function run(page: Page, line: string) {
    const input = page.getByRole('combobox', { name: 'Command' });
    await input.fill(line);
    await input.press('Enter');
  }

  test('runs a pod from the panel in place and opens outside links in a new tab', async ({ page }) => {
    skipPhones(page);
    const details = await open(page);
    // The page opens on the about view (#143): open a node with pods first.
    const input = page.getByRole('combobox', { name: 'Command' });
    await input.fill('kubectl describe node mastercontrol');
    await input.press('Enter');
    await expect(details.getByText('describe node/mastercontrol')).toBeVisible();
    await page.evaluate(() => {
      (window as Window & { stayHere?: boolean }).stayHere = true;
    });
    // Pod rows are the links named by a slug (award rows have titles).
    const pod = details.getByRole('link', { name: /^[a-z0-9]+(-[a-z0-9]+)*$/ }).first();
    const slug = await pod.innerText();
    // On the one-screen layout the pods may be on a later page: page forward until it shows in the box.
    // (A trial click would scroll the clipped box behind the pager's back.)
    const box = page.getByTestId('panel-pages');
    for (let i = 0; i < 12; i++) {
      const [link, frame] = [await pod.boundingBox(), await box.boundingBox()];
      if (link && frame && link.y >= frame.y && link.y + link.height <= frame.y + frame.height) break;
      await details.getByRole('button', { name: 'Next', exact: true }).click();
    }
    await pod.click();
    await expect(details.getByText(`describe pod/${slug}`)).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: 'Terminal' })
        .getByText(`$ kubectl describe pod ${slug}`)
        .filter({ visible: true }),
    ).toBeVisible();
    for (const link of await details.locator('a[target="_blank"]').all()) {
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(await link.getAttribute('href')).toMatch(/^https:\/\//);
    }
    // The same document, still on `/`: nothing reloaded or left the page.
    expect(await page.evaluate(() => (window as Window & { stayHere?: boolean }).stayHere)).toBe(true);
    expect(new URL(page.url()).pathname).toMatch(/\/$/);
  });

  // P3b (#160): each list command opens its view (inventory §1 and §3); rows run their commands.
  test('opens each list in the panel, and a row runs its command', async ({ page, browserName }) => {
    const details = await open(page);
    for (const [line, eyebrow, title] of [
      ['kubectl get nodes', 'get nodes', 'Experience and education'],
      ['kubectl get pods', 'get pods -n projects', 'Projects'],
      ['kubectl top skills', 'top skills', 'Skills'],
      ['kubectl get pods -l skill=kubernetes', 'get pods -l skill=kubernetes', 'Kubernetes'],
      ['kubectl get certificates', 'get certificates', 'Certifications'],
      ['kubectl get achievements', 'get achievements', 'Achievements'],
      ['k logs updates', 'logs updates', 'Updates'],
    ] as const) {
      await run(page, line);
      await expect(details.getByRole('heading', { name: title, exact: true }), line).toBeVisible();
      await expect(details.getByText(eyebrow, { exact: true }), line).toBeVisible();
    }
    await run(page, 'kubectl get pods');
    await details.getByRole('link', { name: 'asktrace', exact: true }).click();
    await expect(details.getByText('describe pod/asktrace')).toBeVisible();
    await run(page, 'kubectl top skills');
    // The first skill: later ones may sit on another page of the paged panel.
    await details.getByRole('link', { name: /^TypeScript/ }).click();
    await expect(details.getByText('get pods -l skill=typescript', { exact: true })).toBeVisible();
    // And back to the list, from the keyboard: the link goes away, so focus stays in the details (#380).
    const back = details.getByRole('link', { name: 'Back to Skills' });
    await expect(back).toBeVisible();
    // With Tab, past `Hide`: Firefox doesn't take focus that a script moved after a click for the keyboard's.
    await details.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    // WebKit's Tab skips links.
    if (browserName === 'webkit') await back.focus();
    await expect(back).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(details.getByRole('heading', { name: 'Skills', exact: true })).toBeVisible();
    await expect(back).toHaveCount(0);
    await expect(details).toBeFocused();
    await details.getByRole('link', { name: /^TypeScript/ }).click();
    await expect(back).toBeVisible();
    // No footer (gap audit §8.2).
    await expect(details.getByRole('button', { name: 'Copy link' })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
  });

  test('pages a long list at 1024x700 with the concept pager', async ({ page }) => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'runs in the 1280px project');
    await page.setViewportSize({ width: 1024, height: 700 });
    const details = await open(page);
    await run(page, 'kubectl get nodes');
    await expect(details.getByRole('heading', { name: 'Experience and education' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(false);
    const next = details.getByRole('button', { name: 'Next', exact: true });
    test.skip((await next.count()) === 0, 'the list fits on one page');
    await expect(details.getByText(/^1 \/ \d+$/)).toBeVisible();
    const drawn = await next.boundingBox();
    expect(drawn?.height ?? 0).toBeCloseTo(32, 0);
    // The 44px hit area: 21px above and below the centre still reach the button.
    const reach = await next.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      return [y - 21, y + 21].every((at) => el.contains(document.elementFromPoint(x, at)));
    });
    expect(reach).toBe(true);
    await next.click();
    await expect(details.getByText(/^2 \/ \d+$/)).toBeVisible();
    await details.getByRole('button', { name: 'Previous', exact: true }).click();
    await expect(details.getByText(/^1 \/ \d+$/)).toBeVisible();
  });

  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [844, 390],
    [1280, 800],
    [2560, 1440],
  ] as const)
    test(`groups experience and education, no heading alone on a page, at ${String(width)}x${String(height)} (#401)`, async ({
      page,
    }) => {
      test.skip(!test.info().project.name.endsWith('-1280'), 'sets its own viewports');
      await page.setViewportSize({ width, height });
      const details = await open(page);
      await run(page, 'kubectl get nodes');
      await expect(details.locator('h3')).toHaveText(['Experience', 'Education']);
      await expect(details.getByText('Jun 2025 - Dec 2025')).toHaveCount(1);
      /** Which headings, and which parts of the row under each, can be seen on this page. */
      const seen = () =>
        details.evaluate((card) => {
          const shows = (el: Element | null | undefined) => {
            const box = el?.getBoundingClientRect();
            if (!el || !box) return false;
            return [box.top + 1, box.bottom - 1].every((y) => {
              const at = document.elementFromPoint(box.left + 8, y);
              return at !== null && el.contains(at);
            });
          };
          return [...card.querySelectorAll('h3')].map((heading) => ({
            title: heading.textContent,
            heading: shows(heading),
            row: shows(heading.parentElement?.querySelector('a')),
            dates: shows(heading.parentElement?.querySelector('p')),
          }));
        });
      const next = details.getByRole('button', { name: 'Next', exact: true });
      const found = new Set<string>();
      await expect(async () => {
        for (const { title, heading, row, dates } of await seen()) {
          if (!heading) continue;
          expect([row, dates], `the first row under ${title}`).toEqual([true, true]);
          found.add(title);
        }
        if (found.size < 2) await next.click({ timeout: 1000 });
        expect([...found]).toEqual(['Experience', 'Education']);
      }).toPass({ timeout: 15_000 });
      await expectNoHorizontalOverflow(page);
    });

  // P3b-2 (#163): the object views, field by field (inventory §3); each pages at 1024x700.
  test('shows each object view in the concept fields, paging at 1024x700', async ({ page }) => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'runs in the 1280px project');
    await page.setViewportSize({ width: 1024, height: 700 });
    const details = await open(page);
    for (const [line, eyebrow, keys] of [
      ['kubectl describe node mastercontrol', 'describe node/mastercontrol', ['Labels', 'Pods', 'Awards']],
      ['kubectl describe pod asktrace', 'describe pod/asktrace', ['Node', 'Status', 'Started', 'Finished']],
      [
        'kubectl describe pod etcd-control-plane -n kube-system',
        'describe pod/etcd-control-plane -n kube-system',
        ['Namespace', 'Status', 'Node'],
      ],
      ['kubectl describe certificate cka', 'describe certificate/cka', ['Issuer', 'Ready', 'Status']],
      [
        'kubectl describe achievement labs-intern-award',
        'describe achievement/labs-intern-award',
        ['Org', 'Date', 'Node'],
      ],
    ] as const) {
      await run(page, line);
      await expect(details.getByText(eyebrow, { exact: true }), line).toBeVisible();
      await expect(details.getByRole('heading', { level: 2 }), line).toBeVisible();
      for (const key of keys)
        await expect(details.locator('dt', { hasText: key }).first(), line).toBeAttached();
      expect(
        await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight),
        line,
      ).toBe(false);
      const count = details.getByText(/^\d+ \/ \d+$/);
      if ((await count.count()) > 0) {
        // Each step reads the count again, in case a later layout (a ResizeObserver) changes it.
        const next = details.getByRole('button', { name: 'Next', exact: true });
        // #196: bounded, and each try says where it stood, so a stuck pager fails with its state.
        await expect(async () => {
          const text = await count.innerText({ timeout: 2000 });
          const [at, pages] = text.split(' / ');
          const state = `${line}: count "${text}", Next disabled ${String(await next.isDisabled())}`;
          if (at !== pages) await next.click({ timeout: 2000 });
          expect(at, state).toBe(pages);
        }).toPass({ intervals: [50], timeout: 10_000 });
      }
    }
    // A pod's skill chip runs its selector.
    await run(page, 'kubectl describe pod asktrace');
    const chip = details.getByRole('link', { name: /^skill=/ }).first();
    const label = await chip.innerText();
    // By keyboard: with Step inside (#107) the chips can sit past page 1, where clicks are unreliable.
    await chip.press('Enter');
    await expect(details.getByText(`get pods -l ${label}`, { exact: true })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('never scrolls on the one-screen layout: long details page', async ({ page }) => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'runs in the 1280px project');
    await page.setViewportSize({ width: 1024, height: 700 });
    const details = await open(page);
    await unfold(page, 'details');
    const box = page.getByTestId('panel-pages');
    expect(await box.evaluate((el) => getComputedStyle(el).overflowY)).toBe('hidden');
    expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await box.hover();
    await page.mouse.wheel(0, 400);
    expect(await box.evaluate((el) => el.scrollTop), 'the wheel never scrolls it').toBe(0);
    const count = details.getByText(/^\d+ \/ \d+$/);
    if ((await count.count()) > 0) {
      const pages = Number((/\/ (\d+)$/.exec(await count.innerText()) ?? [])[1]);
      for (let i = 1; i < pages; i++)
        await details.getByRole('button', { name: 'Next', exact: true }).click();
      await expect(count).toHaveText(`${String(pages)} / ${String(pages)}`);
    }
    expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(false);
  });
});

// ?run= deep links (stage-3 plan, Task 7b; SPEC §4 "One playground"): a link opens a view, Back and
// Forward step through views, and anything that isn't a read-only command is ignored.
test.describe('deep links @dashboard', () => {
  const details = (page: Page) => page.getByRole('region', { name: 'Details' });
  const run = (page: Page) => new URL(page.url()).searchParams.get('run');

  test('opens the view a ?run= link names', async ({ page }) => {
    await page.goto('./?run=kubectl+describe+pod+asktrace');
    await expect(details(page).getByText('describe pod/asktrace')).toBeVisible();
    expect(run(page)).toBe('kubectl describe pod asktrace');
  });

  test('steps back through each describe, then to the starting view', async ({ page }) => {
    skipPhones(page);
    await page.goto('./');
    await expect(page.getByRole('combobox', { name: 'Command' })).toBeVisible();
    const about = details(page).getByText('cluster-info', { exact: true });

    const node = 'mastercontrol';
    const input = page.getByRole('combobox', { name: 'Command' });
    await input.fill(`kubectl describe node ${node}`);
    await input.press('Enter');
    await expect.poll(() => run(page)).toBe(`kubectl describe node ${node}`);
    await expect(details(page).getByText(`describe node/${node}`)).toBeVisible();

    await input.fill('kubectl describe pod asktrace');
    await input.press('Enter');
    await expect(details(page).getByText('describe pod/asktrace')).toBeVisible();
    expect(run(page)).toBe('kubectl describe pod asktrace');

    await page.goBack();
    await expect(details(page).getByText(`describe node/${node}`)).toBeVisible();
    expect(run(page)).toBe(`kubectl describe node ${node}`);
    await page.goBack();
    // The start, where the details are folded.
    await expect(details(page)).toBeHidden();
    expect(run(page)).toBeNull();
    await unfold(page, 'details');
    await expect(about).toBeVisible();
    expect(new URL(page.url()).pathname).toMatch(/\/$/);

    await page.goForward();
    await expect(details(page).getByText(`describe node/${node}`)).toBeVisible();
  });

  for (const [label, query] of [
    ['markup', '?run=%3Cscript%3E'],
    ['a command that changes something', '?run=apply+-f+contact.yaml'],
    ['an unknown command', '?run=rm+-rf+%2F'],
  ] as const) {
    test(`ignores ${label} and loads the default page`, async ({ page }) => {
      await page.goto(`./${query}`);
      await expectHydrated(page);
      if (isMobile(page)) {
        await expect(details(page)).toBeHidden();
        return;
      }
      await expect(details(page), 'nothing opens').toBeHidden();
      await unfold(page, 'details', 'terminal');
      await expect(details(page).getByText('cluster-info', { exact: true })).toBeVisible();
      await expect(
        page
          .getByRole('region', { name: 'Terminal' })
          .getByText('$ kubectl cluster-info')
          .filter({ visible: true }),
      ).toBeVisible();
    });
  }

  test('drops ?run= when the terminal is cleared', async ({ page }) => {
    skipPhones(page);
    await page.goto('./?run=kubectl+get+nodes');
    const input = page.getByRole('combobox', { name: 'Command' });
    await expect(input).toBeVisible();
    await expect.poll(() => run(page)).toBe('kubectl get nodes');
    await input.fill('clear');
    await input.press('Enter');
    await expect.poll(() => run(page)).toBeNull();
  });
});
