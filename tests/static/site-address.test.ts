import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { site } from '@/config/site';

/**
 * The site's address lives in `site.url`, but GitHub Pages reads it from `public/CNAME` and workflows
 * can't import TypeScript. These keep every copy the same (ADR 0013).
 */

const { host } = new URL(site.url);
const read = (path: string): string => readFileSync(path, 'utf8');

/** The host before the custom domain. Checked with `//` before it, so repo links and the package name pass. */
const OLD_HOST = 'roarceus.github.io';
/** Regex escapes dropped, so a pattern that spells the address counts too. */
const plain = (text: string): string => text.replaceAll('\\', '');
/** Records of their time, kept as written. */
const HISTORY = /^(CHANGELOG\.md|docs\/(STATUS\.md|adr\/|concepts\/|plans\/|postmortems\/))/;

const liveFiles = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter((path) => path && !HISTORY.test(path) && !/\.(png|pdf|woff2?)$/.test(path) && existsSync(path));

describe('the site address', () => {
  it('is a bare https origin', () => {
    expect(site.url).toBe(`https://${host}`);
  });

  it('is the domain GitHub Pages serves (public/CNAME)', () => {
    expect(read('public/CNAME')).toBe(`${host}\n`);
  });

  it('is what the workflows deploy to and check', () => {
    const release = read('.github/workflows/release.yml');
    expect(release).toContain(`      url: ${site.url}/\n`);
    expect(release).toContain(`SMOKE_BASE_URL: ${site.url}/\n`);
    expect(read('.github/workflows/scheduled.yml')).toContain(`SITE_URL: ${site.url}/\n`);
    expect(read('.github/workflows/preview.yml')).toContain(`pages-base-url: ${host}\n`);
  });

  it('is skipped by the link checker', () => {
    expect(read('lychee.toml')).toContain(`"^${site.url.replaceAll('.', String.raw`\\.`)}/"`);
  });

  it('has replaced the github.io address in every live file', () => {
    expect(liveFiles.length).toBeGreaterThan(100);
    expect(liveFiles.filter((path) => plain(read(path)).includes(`//${OLD_HOST}`))).toEqual([]);
  });
});
