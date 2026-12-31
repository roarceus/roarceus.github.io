import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import playwright from '../../playwright.config';

/** The dashboard job's parts in ci.yml: the files and projects each runs (a trailing `*` matches), and its shard. */
const parts = [
  ...readFileSync('.github/workflows/ci.yml', 'utf8').matchAll(
    /\{\s+part: ([\w-]+),[^{}]*?args: (.+?),?\s+\}/g,
  ),
].map(([line, part = '', args = '']) => ({
  part,
  files: new RegExp(/files: '?(.+?)'?,/.exec(line)?.[1] ?? 'tests/e2e'),
  projects: [...args.matchAll(/--project=(\S+)/g)].map(([, name = '']) => name),
  shard: /--shard=(\d)\/(\d)/.exec(args)?.slice(1).map(Number) ?? [1, 1],
}));

const runs = (pattern: string, project: string) =>
  pattern.endsWith('*') ? project.startsWith(pattern.slice(0, -1)) : project === pattern;

describe('the e2e dashboard job', () => {
  it('draws the 3D scene once before its first test, in the engine it tests (#307)', () => {
    const job = /\n {2}e2e-dashboard:\n[\s\S]*?(?=\n {2}\S)/.exec(
      readFileSync('.github/workflows/ci.yml', 'utf8'),
    )?.[0];
    expect(job).toContain('WARM_UP: ${{ matrix.engine }}');
    expect(playwright.globalSetup).toBe('./tests/support/warm-up.ts');
  });

  it.each((playwright.projects ?? []).map(({ name = '' }) => name))('runs all of %s, once', (project) => {
    const specs = readdirSync('tests/e2e').filter((name) => name.endsWith('.spec.ts'));
    expect(specs.length).toBeGreaterThan(10);
    for (const spec of specs) {
      const running = parts.filter(
        ({ files, projects }) =>
          files.test(`tests/e2e/${spec}`) && projects.some((pattern) => runs(pattern, project)),
      );
      // Shards cut up one list of tests, so they must have the same one.
      expect(new Set(running.map(({ files }) => files.source)).size, spec).toBe(1);
      const shards = running.map(({ shard }) => shard);
      const [of = 0] = shards.map(([, total = 0]) => total);
      expect(shards, spec).toEqual(Array.from({ length: of }, (_, i) => [i + 1, of]));
    }
  });

  it('runs each size of Firefox in a part of its own (#361)', () => {
    const sizes = ['firefox-1280', 'firefox-1920'];
    const own = sizes.map((size) =>
      parts.filter(({ projects }) => projects.some((name) => runs(name, size))),
    );
    expect(own.map((each) => each.map(({ projects }) => projects))).toEqual(sizes.map((size) => [[size]]));
  });

  it.each([
    ['chromium', 4],
    ['webkit', 2],
  ])(
    'runs the slow 3D tests in parts of their own at 1280 in %s, %i of them (#339, #341, #315, #414)',
    (engine, count) => {
      const three = parts.filter(
        ({ files, projects }) =>
          projects.includes(`${engine}-1280`) && files.test('tests/e2e/scene3d.spec.ts'),
      );
      expect(three).toHaveLength(count);
      for (const { files } of three) expect(files.test('tests/e2e/game.spec.ts')).toBe(false);
    },
  );

  it('runs what sails, talks, and arrives in Chromium in two parts: one took 14 of its 15 minutes (#411)', () => {
    const sailing = parts.filter(
      ({ files, projects }) => projects.includes('chromium-1280') && files.test('tests/e2e/signal.spec.ts'),
    );
    expect(sailing).toHaveLength(2);
    for (const { files } of sailing) expect(files.test('tests/e2e/scene3d.spec.ts')).toBe(false);
  });
});
