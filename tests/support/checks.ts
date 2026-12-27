import { AxeBuilder } from '@axe-core/playwright';

import { expect } from './fixtures';

import type { Locator, Page } from '@playwright/test';

/** Waits until clicks run commands in place. Phones hide the prompt, but it's in the page once React is. */
export async function expectHydrated(page: Page): Promise<void> {
  await expect(page.getByLabel('Command', { exact: true })).toBeAttached();
}

const bar = (page: Page) => page.getByRole('navigation', { name: 'Commands' });

/** Swaps the sections in, in the place of `Explore` (#359). */
export async function explore(page: Page): Promise<void> {
  const button = bar(page).getByRole('button', { name: 'Explore', exact: true });
  await expect(button).toBeVisible();
  if ((await button.getAttribute('aria-expanded')) === 'false') await button.press('Enter');
  await expect(button).toHaveAttribute('aria-expanded', 'true');
}

/**
 * The button that runs a command, wherever it is now (#359): `Self-heal` and `Break something` beside the helm while a
 * pod fails, those two that act in the desk's open terminal, and the rest under `Explore`. Shows it first.
 */
export async function chip(page: Page, name: string): Promise<Locator> {
  const link = bar(page).getByRole('link', { name, exact: true });
  if (name === 'Self-heal' || (await link.isVisible())) return link;
  if ((page.viewportSize()?.width ?? 0) >= 900 && /^(Step|Break)/.test(name)) {
    const show = page.getByRole('button', { name: 'Show terminal', exact: true });
    if (await show.isVisible()) await show.press('Enter');
    const next = page.locator('[data-fold]').getByRole('link', { name, exact: true });
    // `Next` goes by the last command (#361): after `help` it has both.
    await expect(page.locator('[data-next]')).toBeVisible();
    if (!(await next.isVisible())) {
      await page.getByLabel('Command', { exact: true }).fill('help');
      await page.getByLabel('Command', { exact: true }).press('Enter');
    }
    return next;
  }
  await explore(page);
  return link;
}

/**
 * Opens the desk's cards, which start folded (SPEC §4). Phones have neither. With nothing to go back to there's no
 * `Show details` (#359), so the about view opens.
 */
export async function unfold(page: Page, ...cards: ('details' | 'terminal')[]): Promise<void> {
  await expectHydrated(page);
  for (const card of cards) {
    const show = page.getByRole('button', { name: `Show ${card}`, exact: true });
    if (card === 'details' && !(await show.isVisible())) {
      await (await chip(page, 'About')).click();
      await expect(page.getByRole('region', { name: 'Details' })).toBeVisible();
    } else await show.click();
  }
}

/**
 * Call before leaving the dashboard for another page: WebKit reports the terminal's data file, cut off
 * mid-load, as a page error ("due to access control checks").
 */
export async function finishLoading(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
}

/** SPEC §4: no horizontal page scroll at any width. */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  // Measured together with what sticks out, so a CI-only failure can be diagnosed from the log alone.
  const { scrollWidth, innerWidth, clientWidth, wide } = await page.evaluate(() => {
    const clipped = (el: Element) => {
      for (let up = el.parentElement; up && up !== document.body; up = up.parentElement)
        if (getComputedStyle(up).overflowX !== 'visible') return true;
      return false;
    };
    const root = document.documentElement;
    const past = [...document.body.querySelectorAll('*')].filter(
      (el) => el.getBoundingClientRect().right > root.clientWidth + 0.5 && !clipped(el),
    );
    return {
      scrollWidth: root.scrollWidth,
      innerWidth: window.innerWidth,
      clientWidth: root.clientWidth,
      wide: past.slice(0, 8).map((el) => {
        const { left, right } = el.getBoundingClientRect();
        return `<${el.tagName.toLowerCase()} class="${(el.getAttribute('class') ?? '').slice(0, 60)}"> ${String(left)} to ${String(right)}`;
      }),
    };
  });
  expect(
    scrollWidth,
    `content ${String(clientWidth)}px wide; past it: ${wide.join(' | ')}`,
  ).toBeLessThanOrEqual(innerWidth);
}

/**
 * SPEC §10: zero serious or critical axe violations, and none of any impact on a WCAG A or AA rule (#264).
 * `targetSize` adds WCAG 2.5.8, which axe leaves off by default.
 */
export async function expectNoSeriousA11yViolations(page: Page, { targetSize = false } = {}): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .options({ rules: { 'target-size': { enabled: targetSize } } })
    .analyze();
  const serious = violations.filter(
    (v) =>
      v.impact === 'serious' || v.impact === 'critical' || v.tags.some((tag) => /^wcag2\d*a{1,2}$/.test(tag)),
  );
  const summary = serious.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
  );
  // On a contrast failure, say what axe measured and what the browser computed for each node, so a
  // CI-only failure can be diagnosed from the log alone.
  const details: string[] = [];
  for (const node of serious.filter((v) => v.id === 'color-contrast').flatMap((v) => v.nodes)) {
    const selector = node.target.join(' ');
    const computed = await page.evaluate((target) => {
      const element = document.querySelector(target);
      if (!element) return 'not found';
      const style = getComputedStyle(element);
      return `color=${style.color} fill=${style.getPropertyValue('-webkit-text-fill-color')}`;
    }, selector);
    details.push(`${selector}: ${node.failureSummary ?? ''} [computed now: ${computed}]`);
  }
  expect(summary, details.join(' | ')).toEqual([]);
}

/**
 * SPEC §4 touch targets are 44 CSS pixels. Browsers report boxes as floats, and Firefox can measure a
 * 2.75rem box as 43.99994px, so the check allows 0.01px of rounding (never a real shortfall).
 */
export const MIN_TARGET = 44 - 0.01;

/**
 * SPEC §4 touch targets: a visible link whose hit area is at least 44 by 44 CSS pixels. The concept
 * draws some controls smaller and grows the hit area with a transparent `::after` (gap audit §6), so
 * this measures the larger of the box and its absolutely placed `::after` (which sits inside the
 * border), then asks the browser what a tap 1px inside each edge of that area lands on, so nothing
 * covers it (hit testing rounds a point on the edge out).
 */
export async function expectTappable(scope: Page | Locator, name: string): Promise<void> {
  const link = scope.getByRole('link', { name, exact: true });
  await expect(link).toBeVisible();
  // Hit testing only sees the viewport.
  await link.scrollIntoViewIfNeeded();
  const { width, height, reach } = await link.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const css = getComputedStyle(el);
    const after = getComputedStyle(el, '::after');
    const px = (value: string) => Number.parseFloat(value) || 0;
    let { top, bottom, left, right } = r;
    if (after.position === 'absolute' && after.content !== 'none') {
      top = Math.min(top, r.top + px(css.borderTopWidth) + px(after.top));
      bottom = Math.max(bottom, r.bottom - px(css.borderBottomWidth) - px(after.bottom));
      left = Math.min(left, r.left + px(css.borderLeftWidth) + px(after.left));
      right = Math.max(right, r.right - px(css.borderRightWidth) - px(after.right));
    }
    const x = (left + right) / 2;
    const y = (top + bottom) / 2;
    const lands = (pointX: number, pointY: number) => {
      const hit = document.elementFromPoint(pointX, pointY);
      return hit !== null && el.contains(hit);
    };
    return {
      width: right - left,
      height: bottom - top,
      reach: [lands(x, top + 1), lands(x, bottom - 1), lands(left + 1, y), lands(right - 1, y)],
    };
  });
  expect(height, `${name} hit area height`).toBeGreaterThanOrEqual(MIN_TARGET);
  expect(width, `${name} hit area width`).toBeGreaterThanOrEqual(MIN_TARGET);
  expect(reach, `${name}: a tap just inside each edge of the hit area reaches it`).toEqual([
    true,
    true,
    true,
    true,
  ]);
}
