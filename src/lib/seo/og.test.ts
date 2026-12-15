import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { TEMPLATE_VERSION, isDraftSource, ogCardPath, ogManifestKey, ogSourceHash } from './og';

describe('ogCardPath', () => {
  it('puts the home card at og/home.png', () => {
    expect(ogCardPath('home')).toBe('og/home.png');
  });

  it.each([
    ['projects', 'asktrace', 'og/projects/asktrace.png'],
    ['updates', 'launched-asktrace', 'og/updates/launched-asktrace.png'],
  ] as const)('puts a %s card under its kind: %s', (kind, slug, expected) => {
    expect(ogCardPath(kind, slug)).toBe(expected);
  });

  it('needs a slug for projects and updates', () => {
    expect(() => ogCardPath('projects')).toThrow(/slug/);
    expect(() => ogCardPath('updates', '')).toThrow(/slug/);
  });

  it('rejects a slug that would leave its folder', () => {
    expect(() => ogCardPath('projects', '../home')).toThrow(/slug/);
    expect(() => ogCardPath('updates', 'a/b')).toThrow(/slug/);
  });

  it('never returns a root path, so it can go through url()', () => {
    expect(ogCardPath('home').startsWith('/')).toBe(false);
  });
});

describe('ogManifestKey', () => {
  it('keys home as home and the rest as kind/slug', () => {
    expect(ogManifestKey('home')).toBe('home');
    expect(ogManifestKey('projects', 'asktrace')).toBe('projects/asktrace');
  });
});

describe('ogSourceHash', () => {
  it('is the sha256 hex of the source plus the template version', () => {
    const expected = createHash('sha256')
      .update(`a\n${String(TEMPLATE_VERSION)}`)
      .digest('hex');
    expect(ogSourceHash('a\n')).toBe(expected);
  });

  it('is stable for the same source and changes with it', () => {
    expect(ogSourceHash('title: x\n')).toBe(ogSourceHash('title: x\n'));
    expect(ogSourceHash('title: x\n')).not.toBe(ogSourceHash('title: y\n'));
  });

  it('ignores CRLF line endings, so a Windows checkout matches CI', () => {
    expect(ogSourceHash('a\r\nb\r\n')).toBe(ogSourceHash('a\nb\n'));
  });

  it('is at template version 2 (the cards print sohanpatil.dev)', () => {
    expect(TEMPLATE_VERSION).toBe(2);
  });
});

describe('isDraftSource', () => {
  it('finds draft: true in the frontmatter only', () => {
    expect(isDraftSource('---\ntitle: a\ndraft: true\n---\nbody\n')).toBe(true);
    expect(isDraftSource('---\r\ndraft: true\r\n---\r\n')).toBe(true);
    expect(isDraftSource('---\ntitle: a\ndraft: false\n---\n')).toBe(false);
    expect(isDraftSource('---\ntitle: a\n---\ndraft: true\n')).toBe(false);
    expect(isDraftSource('no frontmatter\n')).toBe(false);
  });
});
