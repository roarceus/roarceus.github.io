import { readdirSync, readFileSync } from 'node:fs';

import { expectNoHorizontalOverflow, expectNoSeriousA11yViolations, expectTappable } from '../support/checks';
import { expect, test } from '../support/fixtures';

import type { Page } from '@playwright/test';

const SECTIONS = [
  'Experience',
  'Projects',
  'Skills',
  'Education',
  'Certifications',
  'Awards',
  'Updates',
  'Contact',
] as const;

test.describe('plain view', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./plain/');
  });

  test('introduces me with title, location, and links', async ({ page }) => {
    await expect(page).toHaveTitle(/Sohan Patil/);
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1, name: 'Sohan Patil' })).toBeVisible();
    await expect(main.getByText('San Francisco Bay Area', { exact: true })).toBeVisible();
    await expect(main.getByText('Open to work')).toBeVisible();
    await expect(main.getByRole('link', { name: 'GitHub', exact: true }).first()).toHaveAttribute(
      'href',
      'https://github.com/roarceus',
    );
  });

  test('has a section and an on-this-page link for every part of the portfolio', async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'On this page' });
    for (const name of SECTIONS) {
      const id = name.toLowerCase();
      await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeAttached();
      await expect(page.locator(`section#${id}`)).toHaveCount(1);
      await expect(nav.getByRole('link', { name, exact: true })).toHaveAttribute('href', `#${id}`);
    }
  });

  test('jumps to a section from the on-this-page links', async ({ page }) => {
    await page
      .getByRole('navigation', { name: 'On this page' })
      .getByRole('link', { name: 'Projects', exact: true })
      .click();
    await expect(page).toHaveURL(/#projects$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Projects', exact: true })).toBeInViewport();
  });

  test('lists roles in their order, with plain date ranges and metrics', async ({ page }) => {
    const roles = page.locator('#experience article');
    // Industry jobs first, whatever the dates (#401).
    await expect(roles).toContainText(['MasterControl', 'Capgemini', 'Northeastern University', 'Sparks']);
    const mastercontrol = roles.filter({ hasText: 'MasterControl' });
    await expect(mastercontrol).toContainText('Jun 2025 - Dec 2025');
    await expect(mastercontrol).toContainText('60+ repos');
  });

  test('shows featured projects with their status as text', async ({ page }) => {
    const featured = page.getByRole('list', { name: 'Featured projects' }).locator(':scope > li');
    await expect(featured).toHaveCount(3);
    await expect(featured.first()).toContainText('askTRACE');
    await expect(featured.first()).toContainText('Completed');
    // The other projects sit in a closed expander, so they are in the page but not on screen.
    expect(
      await page
        .getByRole('list', { name: 'More projects', includeHidden: true })
        .locator(':scope > li')
        .count(),
    ).toBeGreaterThan(0);
  });

  test('shows the CKA as issued with its credential, and the CKAD as in progress', async ({ page }) => {
    const certifications = page.locator('#certifications');
    await expect(certifications.getByText('In progress')).toHaveCount(1);
    await expect(certifications.getByText('Issued', { exact: true })).toHaveCount(1);
    await expect(certifications.getByRole('link', { name: /^Verify credential/ })).toHaveAttribute(
      'href',
      /^https:\/\/www\.credly\.com\/badges\//,
    );
  });

  // Every built page, so a new one can't be missed. What the islands draw later has component tests.
  test('opens external links and the resume in a new tab, on every page', async ({ page }) => {
    const files = readdirSync('dist', { recursive: true, encoding: 'utf8' }).filter((file) =>
      file.endsWith('.html'),
    );
    const pages = files.map(
      (file) => [file.replaceAll('\\', '/'), readFileSync(`dist/${file}`, 'utf8')] as const,
    );
    const links = await page.evaluate(
      (all) =>
        all.flatMap(([file, html]) =>
          [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('a[href]')]
            .map((a) => ({
              file,
              href: a.getAttribute('href') ?? '',
              target: a.getAttribute('target'),
              rel: a.getAttribute('rel'),
            }))
            .filter(({ href }) => /^https?:/i.test(href) || /\.pdf$/i.test(href)),
        ),
      pages,
    );
    const resumes = links.filter(({ href }) => href.endsWith('.pdf')).map(({ file }) => file);
    expect(resumes).toEqual(expect.arrayContaining(['index.html', 'plain/index.html']));
    expect(links.filter(({ target, rel }) => target !== '_blank' || rel !== 'noopener noreferrer')).toEqual(
      [],
    );
  });

  test('links a resume that serves a PDF', async ({ page }) => {
    const href = await page
      .getByRole('banner')
      .getByRole('link', { name: 'Resume', exact: true })
      .getAttribute('href');
    expect(href).toBeTruthy();
    const response = await page.request.get(new URL(href ?? '', page.url()).toString());
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/pdf');
  });

  test('keeps header controls visible and tappable', async ({ page }) => {
    const header = page.getByRole('banner');
    await expectTappable(header, 'Resume');
    await expectTappable(header, 'Contact');
  });

  test('never shows a content placeholder', async ({ page }) => {
    await expect(page.getByText('TODO(sohan)')).toHaveCount(0);
  });

  test('renders copy without AI-style punctuation', async ({ page }) => {
    // Markdown "smart" typography would turn ' and -- into curly quotes and dashes.
    const text = await page.locator('body').innerText();
    expect(text.match(/[–—·‘’“”…→]/gu) ?? []).toEqual([]);
  });

  test('has no horizontal overflow', async ({ page }) => {
    await expectNoHorizontalOverflow(page);
  });

  test('has no serious or critical accessibility violations', async ({ page }) => {
    await expectNoSeriousA11yViolations(page);
  });

  // Links print with their address, which WebKit didn't wrap in a flex link: 848px on a 700px page (#266).
  test('prints link addresses inside the page', async ({ page }) => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'runs in the 1280px project');
    // About the printed width of A4 and Letter.
    await page.setViewportSize({ width: 700, height: 900 });
    await page.goto('plain/');
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('banner')).toBeHidden();
    await expectNoHorizontalOverflow(page);
  });

  test('prints without the header and on-this-page navigation', async ({ page }) => {
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('banner')).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'On this page' })).toBeHidden();
    await expect(page.getByRole('heading', { level: 1, name: 'Sohan Patil' })).toBeVisible();
  });
});

// Stage 2: a shorter plain view (design doc §4.7) that keeps every word in the HTML and in print.
test.describe('plain view, shortened', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./plain/');
  });

  test('keeps the section links in view while scrolling', async ({ page }) => {
    await page.evaluate(() => {
      window.scrollTo(0, 2000);
    });
    await expect(page.getByRole('navigation', { name: 'On this page' })).toBeInViewport();
  });

  test('lands a jumped-to heading below the sticky links and marks the link current', async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'On this page' });
    const link = nav.getByRole('link', { name: 'Projects', exact: true });
    await link.click();
    await expect(link).toHaveAttribute('aria-current', 'location');
    const heading = await page
      .getByRole('heading', { level: 2, name: 'Projects', exact: true })
      .boundingBox();
    const bar = await nav.boundingBox();
    if ((page.viewportSize()?.width ?? 1280) < 1024) {
      expect(heading?.y ?? 0).toBeGreaterThanOrEqual((bar?.y ?? 0) + (bar?.height ?? 0) - 1);
    } else {
      expect(heading?.y ?? -1).toBeGreaterThanOrEqual(0);
    }
  });

  test('marks the section a direct link lands on', async ({ page }) => {
    await page.goto('./plain/#projects');
    await expect(
      page
        .getByRole('navigation', { name: 'On this page' })
        .getByRole('link', { name: 'Projects', exact: true }),
    ).toHaveAttribute('aria-current', 'location');
  });

  test('moves the current-section mark as the page scrolls', async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'On this page' });
    for (const name of ['Skills', 'Updates', 'Projects'] as const) {
      await page.evaluate((id) => {
        const top = document.getElementById(id)?.getBoundingClientRect().top ?? 0;
        window.scrollTo(0, window.scrollY + top);
      }, name.toLowerCase());
      await expect(nav.getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'location');
      await expect(nav.locator('[aria-current="location"]')).toHaveCount(1);
    }
  });

  test('shows two highlights per role and folds the rest behind a counted expander', async ({ page }) => {
    const roles = page.locator('#experience article');
    const count = await roles.count();
    expect(count).toBeGreaterThan(0);
    let folded = 0;
    for (let i = 0; i < count; i += 1) {
      const role = roles.nth(i);
      const shown = await role
        .getByRole('list', { name: /^Highlights at / })
        .locator(':scope > li')
        .count();
      const hidden = await role
        .getByRole('list', { name: /^More highlights at /, includeHidden: true })
        .locator(':scope > li')
        .count();
      expect(shown).toBeLessThanOrEqual(2);
      if (hidden === 0) {
        await expect(role.locator('details')).toHaveCount(0);
      } else {
        folded += 1;
        expect(shown).toBe(2);
        await expect(role.locator('summary')).toHaveText(
          `Show ${String(hidden)} more ${hidden === 1 ? 'highlight' : 'highlights'}`,
        );
      }
    }
    expect(folded).toBeGreaterThan(0);
  });

  test('folds the other projects into one counted expander', async ({ page }) => {
    const more = page.locator('#projects details');
    await expect(more).toHaveCount(1);
    const items = await more
      .getByRole('list', { name: 'More projects', includeHidden: true })
      .locator(':scope > li')
      .count();
    expect(items).toBeGreaterThan(0);
    await expect(more.locator('summary')).toHaveText(`Show ${String(items)} more projects`);
  });

  test('opens an expander from the keyboard', async ({ page }) => {
    const more = page.locator('#projects details');
    await more.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(more).toHaveAttribute('open', '');
    await expect(more.getByRole('list', { name: 'More projects' })).toBeVisible();
  });

  test('shows the latest three updates and a link to all of them', async ({ page }) => {
    await expect(page.locator('#updates ol > li')).toHaveCount(3);
    await expect(page.locator('#updates').getByRole('link', { name: 'All updates' })).toBeVisible();
  });

  test('prints every folded item open', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'print rendering of ::details-content is checked in Chromium');
    await page.emulateMedia({ media: 'print' });
    await expect(
      page.locator('#projects details').getByRole('list', { name: 'More projects' }),
    ).toBeVisible();
    await expect(page.locator('#experience details li').first()).toBeVisible();
    await expect(page.locator('#projects details summary')).toBeHidden();
  });
});

// Stage 8, Task 12 (#314): one still picture of the harbor on top, with no 3D.
test.describe('plain view, harbor picture', () => {
  const ALT = 'The cluster drawn as a harbor at dusk';

  test('keeps its place before it loads, so nothing moves when it comes', async ({ page }) => {
    const { promise: held, resolve: send } = Promise.withResolvers<undefined>();
    await page.route(/\/assets\/harbor\./, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('./plain/', { waitUntil: 'domcontentloaded' });
    // Not `fonts.ready`: in WebKit that waits for the page's load, which waits for the picture.
    await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded');
    const picture = page.getByRole('img', { name: ALT });
    const name = page.getByRole('heading', { level: 1 });
    const places = async () => ({ picture: await picture.boundingBox(), name: await name.boundingBox() });
    const before = await places();
    expect(before.picture?.height).toBeGreaterThan(100);
    send(undefined);
    await expect
      .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
      .toBe(true);
    expect(await places()).toEqual(before);
  });

  test('downloads at most 60 KB on a phone and 160 KB on a desk, sharp enough for the screen', async ({
    page,
  }) => {
    await page.goto('./plain/');
    const picture = page.getByRole('img', { name: ALT });
    await expect
      .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
      .toBe(true);
    const { src, drawn } = await picture.evaluate((img: HTMLImageElement) => {
      const { width, height } = img.getBoundingClientRect();
      return { src: img.currentSrc, drawn: Math.max(width, (height * 8) / 3) * devicePixelRatio };
    });
    const bytes = (await (await page.request.get(src)).body()).byteLength;
    const phone = Math.min(page.viewportSize()?.width ?? 0, page.viewportSize()?.height ?? 0) < 600;
    expect(bytes).toBeLessThanOrEqual((phone ? 60 : 160) * 1024);
    // The file's own width, which `naturalWidth` divides by the density in `sizes`.
    const wide = await page.evaluate(async (url) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image.naturalWidth;
    }, src);
    expect(wide).toBeGreaterThanOrEqual(Math.min(2400, drawn) * 0.95);
  });

  test('runs no scene code', async ({ page }) => {
    const scripts: string[] = [];
    page.on('request', (request) => {
      if (request.resourceType() === 'script') scripts.push(new URL(request.url()).pathname);
    });
    await page.goto('./plain/');
    await page.waitForLoadState('networkidle');
    expect(scripts.filter((path) => /scene|three|bay|landmarks|react-runtime/i.test(path))).toEqual([]);
    await expect(page.locator('canvas')).toHaveCount(0);
  });

  test('stays out of print', async ({ page }) => {
    await page.goto('./plain/');
    const picture = page.getByAltText(ALT);
    await expect(picture).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    await expect(picture).toBeHidden();
  });

  for (const width of [320, 2560]) {
    test(`fits a ${String(width)}px wide window`, async ({ page }) => {
      test.skip(!test.info().project.name.endsWith('-1280'), 'sets its own size, so once per engine');
      await page.setViewportSize({ width, height: 900 });
      await page.goto('./plain/');
      await expect(page.getByAltText(ALT)).toBeInViewport({ ratio: 1 });
      await expectNoHorizontalOverflow(page);
    });
  }
});

// #355: a way back up, and links that scroll there instead of jumping.
test.describe('plain view, section links', () => {
  const links = (page: Page) => page.getByRole('navigation', { name: 'On this page' });
  const about = (page: Page) => links(page).getByRole('link', { name: 'About', exact: true });

  test('About comes first and brings my name back from the bottom', async ({ page }) => {
    await page.goto('./plain/');
    await expect(links(page).getByRole('link').first()).toHaveText('About');
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await expect(about(page)).not.toHaveAttribute('aria-current');
    await about(page).click();
    await expect(page).toHaveURL(/#about$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Sohan Patil' })).toBeInViewport({ ratio: 1 });
    await expect(about(page)).toHaveAttribute('aria-current', 'location');
  });

  test('marks About at the top, and loading never scrolls the page', async ({ page }) => {
    await page.goto('./plain/');
    await expect(about(page)).toHaveAttribute('aria-current', 'location');
    await expect(links(page).locator('[aria-current="location"]')).toHaveCount(1);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  // Up there the picture is where the sections' band is, so no section says it's the current one.
  test('marks About again after a jump straight to the top', async ({ page }) => {
    await page.goto('./plain/#contact');
    await expect(links(page).getByRole('link', { name: 'Contact', exact: true })).toHaveAttribute(
      'aria-current',
      'location',
    );
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await expect(about(page)).toHaveAttribute('aria-current', 'location');
    await expect(links(page).locator('[aria-current="location"]')).toHaveCount(1);
  });

  // Smooth scrolling is for links on the page: from another page it ran through all of the plain view first.
  test('lands on a section at once when another page links to it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
      const places = new Set<number>();
      Object.assign(window, { places });
      const look = () => {
        places.add(Math.round(window.scrollY));
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.goto('./updates/');
    await page.getByRole('banner').getByRole('link', { name: 'Contact', exact: true }).click();
    await expect(page).toHaveURL(/plain\/#contact$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Contact', exact: true })).toBeInViewport();
    // The top, the section, and perhaps a correction once the fonts are in.
    const places = await page.evaluate(() => (window as unknown as { places: Set<number> }).places.size);
    expect(places).toBeLessThanOrEqual(3);
  });

  /** Clicks a link and counts the places the page passes on its way to the end of the scroll. */
  const stopsTo = (page: Page, name: string) =>
    page.evaluate(async (label) => {
      const link = [...document.querySelectorAll<HTMLAnchorElement>('[data-section-link]')].find(
        ({ textContent }) => textContent.trim() === label,
      );
      const seen = new Set<number>();
      const marks = new Set<string>();
      let last = -1;
      let rest = 0;
      link?.click();
      await new Promise<void>((done) => {
        const look = () => {
          const at = window.scrollY;
          seen.add(at);
          marks.add(document.querySelector('[aria-current="location"]')?.textContent.trim() ?? '');
          rest = at === last && at > 0 ? rest + 1 : 0;
          last = at;
          if (rest > 20) done();
          else requestAnimationFrame(look);
        };
        look();
      });
      return { stops: seen.size, marks: [...marks] };
    }, name);

  test('scrolls to a section, with the mark on it all the way', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./plain/');
    const { stops, marks } = await stopsTo(page, 'Education');
    expect(stops).toBeGreaterThan(3);
    expect(marks).toEqual(['Education']);
    await expect(page.getByRole('heading', { level: 2, name: 'Education', exact: true })).toBeInViewport();
  });

  // Chromium drops a jump that starts while the page still scrolls smoothly to the focused link (#355), so Enter soon after
  // Tab stopped short of the section. Nothing reads the page right after the click: `scrollY` alone made the jump count, which hid the bug.
  test('gets to the section when the link was only just focused', async ({ page }) => {
    test.skip(!test.info().project.name.endsWith('-1280'), 'sets its own size, so once per engine');
    // A narrow window: the links are a row under the introduction there, out of view at the top.
    await page.setViewportSize({ width: 320, height: 800 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./plain/');
    await page.waitForLoadState('networkidle');
    const top = await page.evaluate(async () => {
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      const link = document.querySelector<HTMLAnchorElement>('[data-section-link="skills"]');
      link?.focus();
      await wait(150);
      link?.click();
      let last: number;
      do {
        await wait(1000);
        last = window.scrollY;
        await wait(200);
      } while (window.scrollY !== last);
      return document.querySelector('#skills')?.getBoundingClientRect().top;
    });
    // Under the sticky row on phones, near the top beside the sidebar.
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top).toBeLessThan(100);
    await expect(links(page).locator('[aria-current="location"]')).toHaveText('Skills');
  });

  test('jumps at once with reduced motion', async ({ page }) => {
    await page.goto('./plain/');
    const { stops } = await stopsTo(page, 'Education');
    expect(stops).toBeLessThanOrEqual(2);
  });
});
