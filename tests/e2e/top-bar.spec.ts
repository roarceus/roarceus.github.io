import {
  chip,
  expectHydrated,
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTappable,
  finishLoading,
  MIN_TARGET,
} from '../support/checks';
import { expect, test } from '../support/fixtures';
import { holdScene, LONG_MS, patient } from '../support/scene';

import type { Locator, Page } from '@playwright/test';

// SPEC §4: the simple controls never hide behind interaction. Design doc §4.5. `/` has the header over the
// scene instead (#305), tested below.
const PAGES = [
  { path: 'plain/', view: 'Cluster view', viewHref: /\/$/ },
  { path: 'projects/asktrace/', view: 'Plain view', viewHref: /\/plain\/$/ },
  { path: 'updates/', view: 'Plain view', viewHref: /\/plain\/$/ },
];

const width = (page: Page): number => page.viewportSize()?.width ?? 1280;
const isNarrow = (page: Page): boolean => width(page) < 640;

for (const { path, view, viewHref } of PAGES) {
  test.describe(`top bar on ${path}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(path);
    });

    test('links home with the cluster name', async ({ page }) => {
      const home = page.getByRole('banner').getByRole('link').first();
      await expect(home).toHaveAccessibleName(isNarrow(page) ? 'sohan' : 'sohan-cluster');
      expect(await home.getAttribute('href')).toMatch(/\/$/);
      const box = await home.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TARGET);
    });

    test('keeps the view switch, Resume, and Contact visible and tappable', async ({ page }) => {
      const nav = page.getByRole('banner').getByRole('navigation', { name: 'Site' });
      await expectTappable(nav, view);
      await expectTappable(nav, 'Resume');
      await expectTappable(nav, 'Contact');
      expect(await nav.getByRole('link', { name: view, exact: true }).getAttribute('href')).toMatch(viewHref);
      expect(await nav.getByRole('link', { name: 'Contact', exact: true }).getAttribute('href')).toMatch(
        /\/plain\/#contact$/,
      );
    });

    test('marks the view switch with a symbol', async ({ page }) => {
      const nav = page.getByRole('banner').getByRole('navigation', { name: 'Site' });
      await expect(nav.getByRole('link', { name: view, exact: true }).locator('svg')).toBeVisible();
    });

    test('shows cluster status and version from 768px up', async ({ page }) => {
      const banner = page.getByRole('banner');
      const health = banner.getByText('All pods healthy', { exact: true });
      const version = banner.getByText(/^v\d+\.\d+\.\d+/);
      if (width(page) < 768) {
        await expect(health).toBeHidden();
        await expect(version).toBeHidden();
      } else {
        await expect(health).toBeVisible();
        await expect(version).toBeVisible();
      }
    });

    test('fits on one row', async ({ page }) => {
      await page.evaluate(() => document.fonts.ready);
      const nav = await page.getByRole('navigation', { name: 'Site' }).boundingBox();
      const home = await page.getByRole('banner').getByRole('link').first().boundingBox();
      expect(nav?.y ?? 0).toBeLessThan((home?.y ?? 0) + (home?.height ?? 0));
    });

    test('has no horizontal overflow', async ({ page }) => {
      await expectNoHorizontalOverflow(page);
      const banner = await page.getByRole('banner').boundingBox();
      expect((banner?.x ?? 0) + (banner?.width ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
    });

    test('is hidden in print', async ({ page }) => {
      await page.emulateMedia({ media: 'print' });
      await expect(page.getByRole('banner')).toBeHidden();
    });
  });
}

// No project is 360px wide, and it is the tightest width that isn't 320px.
test('fits on one row at 360px @dashboard', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('plain/');
  await page.evaluate(() => document.fonts.ready);
  const nav = await page.getByRole('navigation', { name: 'Site' }).boundingBox();
  const home = await page.getByRole('banner').getByRole('link').first().boundingBox();
  expect(nav?.y ?? 0).toBeLessThan((home?.y ?? 0) + (home?.height ?? 0));
});

// The same for the harbor's header, where a wide row of buttons once covered the end of my name (#362).
for (const size of [360, 375]) {
  test(`keeps the buttons off my name at ${String(size)}px @dashboard`, async ({ page }) => {
    await page.setViewportSize({ width: size, height: 740 });
    await page.goto('./');
    await page.evaluate(() => document.fonts.ready);
    const name = await page.getByRole('heading', { level: 1 }).boundingBox();
    const nav = page.getByRole('banner').getByRole('navigation', { name: 'Site' });
    const plate = await nav.boundingBox();
    expect(plate?.y ?? 0).toBeLessThan((name?.y ?? 0) + (name?.height ?? 0));
    expect((plate?.x ?? 0) - (name?.x ?? 0) - (name?.width ?? 0)).toBeGreaterThanOrEqual(8);
    // Still wide enough for a thumb.
    for (const link of await nav.getByRole('link').all()) {
      expect((await link.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(44);
    }
  });
}

/** The one-screen layout's width (ADR 0008): every project at least 900px wide is a desk here. */
const isDesk = (page: Page): boolean => width(page) >= 900;

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return box;
}

// The header of `/` (#305, design §4): over the scene on desk; name, role, and buttons above it on phones.
test.describe('header on /', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./');
  });

  test.afterEach(async ({ page }) => {
    await finishLoading(page);
  });

  test('names me, once, with my role and Open to work, but not that sideways (#359)', async ({ page }) => {
    const banner = page.getByRole('banner');
    const name = banner.getByRole('heading', { level: 1, name: 'Sohan Patil' });
    await expect(name).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(banner.getByText('Software Engineer (DevOps, Cloud, Full Stack)')).toBeVisible();
    const open = banner.getByText('Open to work', { exact: true });
    const size = await name.evaluate((el) => getComputedStyle(el).fontSize);
    if (isDesk(page)) {
      await expect(open).toBeVisible();
      expect(size).toBe(width(page) >= 1800 ? '32px' : '26px');
    } else {
      // As in the concept: the pill under my role on an upright phone, and not on a phone on its side.
      const sideways = width(page) > (page.viewportSize()?.height ?? 0);
      await (sideways ? expect(open).toBeHidden() : expect(open).toBeVisible());
      expect(size).toBe('21px');
    }
  });

  // Lighthouse's largest paint (#305): the 2D map waits for 3D and can show late, so the role line, in the
  // first paint, must outsize every map label, or the late label is the LCP and the mobile score drops.
  test('paints a role line larger than any 2D map label on phones', async ({ page }) => {
    // The budget is Lighthouse's mobile run; on desk the labels are larger, and the 3D scene covers them.
    test.skip(isDesk(page), 'phones only');
    // The labels keep their boxes while the map is hidden, held for 3D or under it.
    await expect(page.locator('svg.cluster-map text.name').first()).toBeAttached();
    // The area of each element's text, as the largest paint measures it: not the block, which spans the row.
    const areas = await page.evaluate(() => {
      const area = (el: Element) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const box = range.getBoundingClientRect();
        return box.width * box.height;
      };
      const role = document.querySelector('[data-top-role]');
      return {
        role: role ? area(role) : 0,
        labels: [...document.querySelectorAll('svg.cluster-map text.name')].map(area),
      };
    });
    expect(areas.labels.length).toBeGreaterThan(0);
    expect(areas.role).toBeGreaterThan(Math.max(...areas.labels) * 1.1);
  });

  test('keeps Plain view, Resume, and Contact tappable, Contact in orange', async ({ page }) => {
    const nav = page.getByRole('banner').getByRole('navigation', { name: 'Site' });
    await expectTappable(nav, 'Plain view');
    await expectTappable(nav, 'Resume');
    await expectTappable(nav, 'Contact');
    const contact = nav.getByRole('link', { name: 'Contact', exact: true });
    expect(await contact.getAttribute('data-run')).toBe('kubectl apply -f contact.yaml');
    const [fill, orange] = await contact.evaluate((el) => {
      const probe = document.createElement('span');
      probe.style.backgroundColor = 'var(--primary)';
      document.body.append(probe);
      const colors = [getComputedStyle(el).backgroundColor, getComputedStyle(probe).backgroundColor];
      probe.remove();
      return colors;
    });
    expect(fill).toBe(orange);
  });

  test('shows the health pill only while a pod fails, on desk (#359)', async ({ page }) => {
    test.skip(!isDesk(page), 'phones have no pill');
    await expectHydrated(page);
    const pill = page.getByRole('banner').locator('[data-health-pill]');
    await expect(pill).toBeHidden();
    await expect(page.getByRole('banner').getByText(/^v\d+\.\d+/)).toHaveCount(0);
    await (await chip(page, 'Break something')).click();
    await expect(pill).toBeVisible();
    await expect(pill).toHaveText('1 pod failing');
    await (await chip(page, 'Self-heal')).click();
    await expect(pill).toBeHidden();
  });

  test('keeps Self-heal where it is when the harbor comes in (#420)', async ({ page }) => {
    test.skip(!isDesk(page), 'phones have Self-heal over the row');
    test.setTimeout(LONG_MS);
    const open = await holdScene(page);
    await page.reload();
    await expectHydrated(page);
    const webgl2 = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    test.skip(!webgl2, 'this browser has no WebGL2 here');
    await (await chip(page, 'Break something')).click();
    const heal = await chip(page, 'Self-heal');
    await expect(heal).toBeVisible();
    const before = await heal.boundingBox();
    open();
    const helm = page.locator('[data-helm-button]');
    await patient(helm).toBeAttached();
    expect(await heal.boundingBox()).toEqual(before);
    await expect(helm).toBeHidden();
    // Healed, the row has the helm as always.
    await heal.click();
    await patient(helm).toBeVisible();
    await expect(heal).toBeHidden();
  });

  test('has equal gaps between the buttons, in two short lines (#359)', async ({ page }) => {
    await page.evaluate(() => document.fonts.ready);
    const nav = page.getByRole('banner').getByRole('navigation', { name: 'Site' });
    const { plain, resume, contact } = await nav.evaluate((el) => {
      const [first, second, last] = [...el.querySelectorAll('a')];
      const words = (link: Element | undefined) => {
        const range = document.createRange();
        if (link) range.selectNodeContents(link);
        const { left, right } = range.getBoundingClientRect();
        return { left, right };
      };
      return { plain: words(first), resume: words(second), contact: last?.getBoundingClientRect().left ?? 0 };
    });
    expect(Math.abs(resume.left - plain.right - (contact - resume.right))).toBeLessThanOrEqual(1);
    const header = await boxOf(page.getByRole('banner'));
    const size = page.viewportSize() ?? { width: 0, height: 0 };
    if (isDesk(page)) expect(header.height).toBeLessThanOrEqual(74);
    else expect(header.height).toBeLessThanOrEqual(size.width > size.height ? 70 : 110);
    // Cut off only where it can't fit.
    if (size.width < 390) return;
    const role = page.locator('[data-top-role]');
    expect(await role.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });

  test('floats over the scene on desk, and sits above it on phones', async ({ page }) => {
    await page.evaluate(() => document.fonts.ready);
    const header = await boxOf(page.getByRole('banner'));
    const stage = await boxOf(page.getByRole('region', { name: 'Cluster map' }));
    if (isDesk(page)) {
      expect(stage.y).toBe(0);
      expect(header.y + header.height).toBeGreaterThan(stage.y);
      return;
    }
    // My name with the three buttons beside it, my role, then the harbor. At 320 the buttons go last (#359).
    const name = await boxOf(page.getByRole('heading', { level: 1 }));
    const role = await boxOf(page.locator('[data-top-role]'));
    const nav = await boxOf(page.getByRole('banner').getByRole('navigation', { name: 'Site' }));
    expect(name.y + name.height).toBeLessThanOrEqual(role.y + 0.5);
    const sideways = width(page) > (page.viewportSize()?.height ?? 0);
    if (sideways) expect(nav.x).toBeGreaterThanOrEqual(role.x + role.width - 0.5);
    else if (width(page) < 360) expect(role.y + role.height).toBeLessThanOrEqual(nav.y + 0.5);
    else expect(nav.y + nav.height).toBeLessThanOrEqual(role.y + 0.5);
    expect(header.y + header.height).toBeLessThanOrEqual(stage.y + 0.5);
  });

  test('has no horizontal overflow and hides in print', async ({ page }) => {
    await expectNoHorizontalOverflow(page);
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('banner')).toBeHidden();
  });

  // The footer moved off `/` (design §4): its privacy link is in the about view, under Explore (#359).
  test('reaches Plain view and the privacy link by keyboard', async ({ page, browserName }) => {
    test.skip(!isDesk(page), 'phones have no keyboard focus order to walk');
    await expectHydrated(page);
    const plain = page.getByRole('banner').getByRole('link', { name: 'Plain view' });
    const privacy = page.getByRole('region', { name: 'Details' }).getByRole('link', { name: 'Privacy' });
    if (browserName === 'webkit') {
      // WebKit's Tab skips links (tests/e2e/CLAUDE.md): check they are in the order instead.
      expect(await plain.evaluate((el: HTMLElement) => el.tabIndex)).toBe(0);
      await (await chip(page, 'About')).press('Enter');
      await expect(privacy).toBeVisible();
      expect(await privacy.evaluate((el: HTMLElement) => el.tabIndex)).toBe(0);
      return;
    }
    const tabTo = async (target: Locator, most: number, key = 'Tab') => {
      for (let step = 0; step < most; step += 1) {
        await page.keyboard.press(key);
        if (await target.evaluate((el) => el === document.activeElement)) return;
      }
      throw new Error(`not reached in ${String(most)} presses`);
    };
    await tabTo(plain, 10);
    // Each link on the 2D map is a stop on the way; the 3D harbor is one.
    const links = await page.locator('[data-cluster-map]:visible a[data-object]').count();
    await tabTo(page.getByRole('button', { name: 'Explore', exact: true }), links + 10);
    // Opens with the focus on its first section, About.
    await page.keyboard.press('Enter');
    await expect(page.getByRole('link', { name: 'About', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    // Back: the details come before the buttons, and past the last one Firefox's Tab leaves the page for good.
    await expect(privacy).toBeVisible();
    await tabTo(privacy, 15, 'Shift+Tab');
    await expect(privacy).toBeFocused();
  });
});

test('Esc from the details draws no ring around my name, and Tab goes on from it (#362)', async ({
  page,
}) => {
  await page.goto('./?run=kubectl%20describe%20pod%20asktrace');
  test.skip(!isDesk(page), 'phones have no Esc');
  await expectHydrated(page);
  // A click in the card, not on a link: the card takes the focus, and Esc takes the card away.
  await page.getByRole('region', { name: 'Details' }).getByRole('heading', { name: 'askTRACE' }).click();
  await page.keyboard.press('Escape');
  const name = page.getByRole('heading', { level: 1 });
  await expect(name).toBeFocused();
  await expect(name).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Tab');
  await expect(name).not.toBeFocused();
  const next = page.locator(':focus');
  await expect(next).toHaveCount(1);
  // The harbor's list, or the prompt while the harbor is still on its way (#383): that one's ring is on its box.
  const ring = await next.evaluate((el) => {
    const { outlineStyle, outlineWidth } = getComputedStyle(
      el.closest('input') ? (el.closest('.plate') ?? el) : el,
    );
    return `${outlineStyle} ${outlineWidth}`;
  });
  expect(ring).toBe('solid 2px');
});

test('thickens the link underline on hover and keyboard focus', async ({ page }) => {
  await page.goto('plain/');
  const link = page.locator('main a.link').first();
  const thickness = () => link.evaluate((el) => getComputedStyle(el).textDecorationThickness);
  await expect.poll(thickness).toBe('1px');
  await link.hover();
  await expect.poll(thickness).toBe('2px');
  await page.mouse.move(0, 0);
  await link.focus();
  expect(await link.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
  await expect.poll(thickness).toBe('2px');
});

test('keeps the skip link first and the header accessible on /', async ({ page }) => {
  await page.goto('./');
  // WebKit skips links on Tab by default (a Safari setting), so check document order instead.
  const first = await page.evaluate(() =>
    document.querySelector('a[href], button, input, select, textarea, summary')?.textContent.trim(),
  );
  expect(first).toBe('Skip to content');
  await expectNoSeriousA11yViolations(page);
});
