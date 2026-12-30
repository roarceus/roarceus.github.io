// Share cards (Stage 5 design §5): `pnpm og`. Builds the fixtures build into dist-og, serves it, and
// screenshots each card page (src/pages/fixtures/og/[...card].astro) with Playwright's Chromium into
// public/og/, then writes public/og/manifest.json with each source file's hash and deletes dist-og.
// tests/static/og-cards.test.ts fails when a card is missing or stale. Node strips the TypeScript
// types on import.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { chromium } from '@playwright/test';

import { isDraftSource, ogCardPath, ogManifestKey, ogSourceHash } from '../../src/lib/seo/og.ts';
import { OUT, buildFixtures, serve } from './fixtures-site.mjs';

const ROOT = process.cwd();
const PUBLIC_OG = join(ROOT, 'public/og');
// Cards render here first and replace public/og only when every card succeeds.
const STAGED = join(OUT, '_cards');
/** Every card shows it, so its hash is in the manifest too. */
const PICTURE = join(ROOT, 'src/assets/harbor.webp');
const MAX_BYTES = 204_800;
/** The repo's social image on GitHub: the home card in GitHub's size. I upload it by hand (docs/runbooks/share-image.md). */
const SOCIAL = { file: join(ROOT, 'docs/assets/social-preview.jpg'), width: 1280, height: 640 };

const sources = (kind) =>
  readdirSync(join(ROOT, 'src/content', kind))
    .filter((name) => name.endsWith('.md'))
    .map((name) => ({ kind, slug: name.slice(0, -3), source: `src/content/${kind}/${name}` }))
    .filter(({ source }) => !isDraftSource(readFileSync(join(ROOT, source), 'utf8')));
const cards = [
  { kind: 'home', slug: undefined, source: 'src/content/profile/profile.md' },
  ...sources('projects'),
  ...sources('updates'),
];

async function main() {
  buildFixtures();
  const site = await serve(OUT);
  const browser = await chromium.launch();
  const manifest = { picture: createHash('sha256').update(readFileSync(PICTURE)).digest('hex') };
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    for (const { kind, slug, source } of cards) {
      const key = ogManifestKey(kind, slug);
      const response = await page.goto(`${site.url}fixtures/og/${key}/`);
      if (response?.status() !== 200) throw new Error(`no card page for ${key}`);
      // Every card waits for its fonts (design §7) and the harbor picture before the screenshot.
      await page.evaluate(() => globalThis.document.fonts.ready);
      await page.getByTestId('og-picture').evaluate((image) => image.decode());
      const file = join(STAGED, ogCardPath(kind, slug).replace(/^og\//, ''));
      mkdirSync(dirname(file), { recursive: true });
      await page
        .getByTestId('og-card')
        .screenshot({ path: file, type: 'jpeg', quality: 90, animations: 'disabled' });
      const bytes = statSync(file).size;
      if (bytes >= MAX_BYTES) throw new Error(`${key} is ${String(bytes)} bytes, over ${String(MAX_BYTES)}`);
      manifest[key] = ogSourceHash(readFileSync(join(ROOT, source), 'utf8'));
      console.log(`og: ${key} (${String(bytes)} bytes)`);
    }
    const { file, width, height } = SOCIAL;
    await page.setViewportSize({ width, height });
    await page.goto(`${site.url}fixtures/og/home/`);
    const card = page.getByTestId('og-card');
    await card.evaluate((el, size) => Object.assign(el.style, size), {
      width: `${String(width)}px`,
      height: `${String(height)}px`,
    });
    await page.evaluate(() => globalThis.document.fonts.ready);
    await page.getByTestId('og-picture').evaluate((image) => image.decode());
    await card.screenshot({ path: file, type: 'jpeg', quality: 90, animations: 'disabled' });
    console.log(`og: docs/assets/social-preview.jpg (${String(statSync(file).size)} bytes)`);
    writeFileSync(join(STAGED, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    rmSync(PUBLIC_OG, { recursive: true, force: true });
    renameSync(STAGED, PUBLIC_OG);
  } finally {
    await browser.close();
    site.close();
    rmSync(OUT, { recursive: true, force: true });
  }
  console.log(`og: wrote ${String(cards.length)} cards and public/og/manifest.json`);
}

await main();
