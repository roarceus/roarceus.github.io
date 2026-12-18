import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import playwright from '../../playwright.config';

/** The dashboard job's parts in ci.yml: the projects each runs (a trailing `*` matches), and its shard. */
const parts = [
  ...readFileSync('.github/workflows/ci.yml', 'utf8').matchAll(/\{ part: ([\w-]+), .*?args: (.+?) \}/g),
].map(([, part = '', args = '']) => ({
  part,
  projects: [...args.matchAll(/--project=(\S+)/g)].map(([, name = '']) => name),
  shard: /--shard=(\d)\/(\d)/.exec(args)?.slice(1).map(Number) ?? [1, 1],
}));

const runs = (pattern: string, project: string) =>
  pattern.endsWith('*') ? project.startsWith(pattern.slice(0, -1)) : project === pattern;

describe('the e2e dashboard job', () => {
  it.each((playwright.projects ?? []).map(({ name = '' }) => name))('runs all of %s, once', (project) => {
    const shards = parts
      .filter(({ projects }) => projects.some((pattern) => runs(pattern, project)))
      .map(({ shard }) => shard);
    const [of = 0] = shards.map(([, total = 0]) => total);
    expect(shards).toEqual(Array.from({ length: of }, (_, i) => [i + 1, of]));
    expect(of).toBeGreaterThan(0);
  });
});
