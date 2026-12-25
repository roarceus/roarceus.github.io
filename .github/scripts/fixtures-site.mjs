// The fixtures build for the scripts that take pictures of the site (og-cards.mjs, harbor-picture.mjs): builds it into
// dist-og, and serves a build on a free port, so no preview process is left behind.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

/** Where `buildFixtures` puts the site. Git, ESLint, and Prettier ignore it; whoever builds it deletes it. */
export const OUT = join(process.cwd(), 'dist-og');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.webp': 'image/webp',
  '.json': 'application/json',
};

export function buildFixtures() {
  rmSync(OUT, { recursive: true, force: true });
  const env = { ...process.env, PUBLIC_ENABLED_FLAGS: 'fixtures' };
  delete env.BASE_PATH;
  const result = spawnSync('pnpm', ['exec', 'astro', 'build', '--outDir', 'dist-og'], {
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) throw new Error('the fixtures build into dist-og failed');
}

/** Serves `dir` on a free port of this computer only. */
export async function serve(dir) {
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
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${String(server.address().port)}/`,
    close: () => {
      server.close();
    },
  };
}
