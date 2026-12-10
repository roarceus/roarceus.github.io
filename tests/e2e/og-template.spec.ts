import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

// Share card template (Stage 5 design §5), fixtures build only. `pnpm og` screenshots these pages with
// Chromium, so the overflow checks run there. Every real card is checked, the longest titles included:
// text wraps and clamps inside its box and never spills out of the 1200x630 card.
const ROOT = process.cwd();

/** One frontmatter field from a content file, quotes removed. */
function field(path: string, name: string): string {
  const match = new RegExp(`^${name}:\\s*(.+)$`, 'm').exec(readFileSync(path, 'utf8'));
  return (match?.[1] ?? '').trim().replace(/^'(.*)'$/, '$1');
}

const listed = (kind: 'projects' | 'updates', titleField: string) =>
  readdirSync(join(ROOT, 'src/content', kind))
    .filter((name) => name.endsWith('.md'))
    .map((name) => ({
      route: `${kind}/${name.slice(0, -3)}`,
      title: field(join(ROOT, 'src/content', kind, name), titleField),
    }));

const cards = [
  { route: 'home', title: field(join(ROOT, 'src/content/profile/profile.md'), 'title') },
  ...listed('projects', 'name'),
  ...listed('updates', 'title'),
];
const longest = (prefix: string) =>
  cards
    .filter((card) => card.route.startsWith(prefix))
    .reduce((a, b) => (b.title.length > a.title.length ? b : a));

test.describe('share card template @dashboard', () => {
  test.use({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  test.skip(
    ({ browserName, isMobile }) => browserName !== 'chromium' || isMobile,
    'cards render in Chromium',
  );

  test('the longest project and update titles wrap onto more than one line', async ({ page }) => {
    for (const card of [longest('projects/'), longest('updates/')]) {
      await page.goto(`./fixtures/og/${card.route}/`);
      const title = page.getByTestId('og-title');
      await expect(title).toHaveText(card.title);
      const lines = await title.evaluate((el) => {
        const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight);
        return Math.round(el.getBoundingClientRect().height / lineHeight);
      });
      expect(lines, card.route).toBeGreaterThan(1);
      expect(lines, card.route).toBeLessThanOrEqual(3);
    }
  });

  test('every card keeps its text inside its boxes and the card', async ({ page }) => {
    for (const card of cards) {
      await page.goto(`./fixtures/og/${card.route}/`);
      await page.evaluate(() => document.fonts.ready);
      const root = page.getByTestId('og-card');
      expect(await page.evaluate(() => document.fonts.check('600 64px "Inter Variable"'))).toBe(true);
      const fit = await root.evaluate((el) => {
        const box = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
        // Inter's glyphs reach a few pixels past a 1.1 line height, so scrollHeight can pass clientHeight
        // by that much; a line cut off by the clamp would add a whole line, so allow under half of one.
        const fits = (node: HTMLElement | null) => {
          if (node === null) return false;
          const slack = Number.parseFloat(getComputedStyle(node).lineHeight) / 2;
          return node.scrollHeight - node.clientHeight < slack && node.scrollWidth <= node.clientWidth;
        };
        const rect = el.getBoundingClientRect();
        return {
          title: fits(box('og-title')),
          summary: fits(box('og-summary')),
          card: [rect.width, rect.height],
          page: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
        };
      });
      expect(fit, card.route).toEqual({
        title: true,
        summary: true,
        card: [1200, 630],
        page: [1200, 630],
      });
    }
  });
});
