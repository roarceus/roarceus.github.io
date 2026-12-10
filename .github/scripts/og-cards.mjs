// Share cards (Stage 5 design §5): `pnpm og`. Builds the fixtures build into dist-og, serves it, and
// screenshots each card page (src/pages/fixtures/og/[...card].astro) with Playwright's Chromium into
// public/og/, then writes public/og/manifest.json with each source file's hash and deletes dist-og.
// tests/static/og-cards.test.ts fails when a card is missing or stale. Node strips the TypeScript
// types on import.
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';

import { chromium } from '@playwright/test';

import { isDraftSource, ogCardPath, ogManifestKey, ogSourceHash } from '../../src/lib/seo/og.ts';

const ROOT = process.cwd();
const OUT = join(ROOT, 'dist-og');
const PUBLIC_OG = join(ROOT, 'public/og');
// Cards render here first and replace public/og only when every card succeeds.
const STAGED = join(OUT, '_cards');
const MAX_BYTES = 204_800;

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

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.png': 'image/png',
  '.json': 'application/json',
};

/** A static server for dist-og on a free port, so no preview process is left behind. */
function serve(dir) {
  const server = createServer((request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname));
    let file = resolve(dir, `.${path}`);
    if (!file.startsWith(dir)) {
      response.writeHead(403).end();
      return;
    }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    response.end(readFileSync(file));
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

function build() {
  const env = { ...process.env, PUBLIC_ENABLED_FLAGS: 'fixtures' };
  delete env.BASE_PATH;
  const result = spawnSync('pnpm', ['exec', 'astro', 'build', '--outDir', 'dist-og'], {
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) throw new Error('the fixtures build into dist-og failed');
}

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  build();
  const server = await serve(OUT);
  const { port } = server.address();
  const browser = await chromium.launch();
  const manifest = {};
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    for (const { kind, slug, source } of cards) {
      const key = ogManifestKey(kind, slug);
      const response = await page.goto(`http://127.0.0.1:${String(port)}/fixtures/og/${key}/`);
      if (response?.status() !== 200) throw new Error(`no card page for ${key}`);
      // Every card waits for its fonts before the screenshot (design §7).
      await page.evaluate(() => globalThis.document.fonts.ready);
      const file = join(STAGED, ogCardPath(kind, slug).replace(/^og\//, ''));
      mkdirSync(dirname(file), { recursive: true });
      await page.getByTestId('og-card').screenshot({ path: file, animations: 'disabled' });
      const bytes = statSync(file).size;
      if (bytes >= MAX_BYTES) throw new Error(`${key} is ${String(bytes)} bytes, over ${String(MAX_BYTES)}`);
      manifest[key] = ogSourceHash(readFileSync(join(ROOT, source), 'utf8'));
      console.log(`og: ${key} (${String(bytes)} bytes)`);
    }
    writeFileSync(join(STAGED, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    rmSync(PUBLIC_OG, { recursive: true, force: true });
    renameSync(STAGED, PUBLIC_OG);
  } finally {
    await browser.close();
    server.close();
    rmSync(OUT, { recursive: true, force: true });
  }
  console.log(`og: wrote ${String(cards.length)} cards and public/og/manifest.json`);
}

await main();
