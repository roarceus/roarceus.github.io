import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { type OgKind, isDraftSource, ogCardPath, ogManifestKey, ogSourceHash } from '@/lib/seo/og';

// Stage 5 design §5: share cards are committed, so a release build needs no browser. Every project
// and published update (and home, from the profile) has a card whose manifest hash matches its
// source today. The cards also show the harbor picture, so a new one makes them all stale.
const ROOT = process.cwd();
const RUN = 'run pnpm og to regenerate the share cards';
const PICTURE = 'src/assets/harbor.webp';
const MAX_BYTES = 204_800;

interface Card {
  kind: OgKind;
  slug?: string;
  source: string;
}

const listed = (kind: 'projects' | 'updates'): Card[] =>
  readdirSync(join(ROOT, 'src/content', kind))
    .filter((name) => name.endsWith('.md'))
    .map((name) => ({ kind, slug: name.slice(0, -3), source: `src/content/${kind}/${name}` }))
    // Drafts have no page (getUpdates drops them), so they get no card.
    .filter(({ source }) => !isDraftSource(readFileSync(join(ROOT, source), 'utf8')));

const cards: Card[] = [
  { kind: 'home', source: 'src/content/profile/profile.md' },
  ...listed('projects'),
  ...listed('updates'),
];

const manifestPath = join(ROOT, 'public/og/manifest.json');
const manifest: Record<string, string> = existsSync(manifestPath)
  ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, string>)
  : {};

/** Width and height from a JPEG's frame header, or undefined when the bytes are not a JPEG. */
function jpegSize(bytes: Buffer): { width: number; height: number } | undefined {
  if (bytes.readUInt16BE(0) !== 0xffd8) return undefined;
  for (let at = 2; at + 9 < bytes.length; at += 2 + bytes.readUInt16BE(at + 2)) {
    const marker = bytes.readUInt16BE(at);
    if (marker === 0xffc0 || marker === 0xffc2)
      return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
  }
  return undefined;
}

describe('share cards', () => {
  it('has a manifest', () => {
    expect(existsSync(manifestPath), `public/og/manifest.json is missing: ${RUN}`).toBe(true);
  });

  it('was made from the harbor picture we have now', () => {
    const hash = createHash('sha256')
      .update(readFileSync(join(ROOT, PICTURE)))
      .digest('hex');
    expect(manifest.picture, `${PICTURE} changed: ${RUN}`).toBe(hash);
  });

  it('covers projects and updates', () => {
    expect(cards.filter((card) => card.kind === 'projects').length).toBeGreaterThan(0);
    expect(cards.filter((card) => card.kind === 'updates').length).toBeGreaterThan(0);
  });

  describe.each(cards)('$source', ({ kind, slug, source }) => {
    const key = ogManifestKey(kind, slug);
    const file = join(ROOT, 'public', ogCardPath(kind, slug));

    it('has a fresh manifest hash', () => {
      const hash = ogSourceHash(readFileSync(join(ROOT, source), 'utf8'));
      expect(manifest[key], `card ${key} is missing or stale: ${RUN}`).toBe(hash);
    });

    it('has a 1200x630 JPEG under 200 KB', () => {
      expect(existsSync(file), `public/${ogCardPath(kind, slug)} is missing: ${RUN}`).toBe(true);
      expect(jpegSize(readFileSync(file))).toEqual({ width: 1200, height: 630 });
      expect(statSync(file).size).toBeLessThan(MAX_BYTES);
    });
  });

  it('has no cards for sources that are gone', () => {
    const keys = new Set(['picture', ...cards.map((card) => ogManifestKey(card.kind, card.slug))]);
    const orphans = Object.keys(manifest).filter((key) => !keys.has(key));
    expect(orphans, `cards without a source: ${RUN}`).toEqual([]);
    for (const kind of ['projects', 'updates'] as const) {
      const dir = join(ROOT, 'public/og', kind);
      const files = existsSync(dir) ? readdirSync(dir) : [];
      const extra = files.filter((name) => !keys.has(`${kind}/${name.replace(/\.jpg$/, '')}`));
      expect(extra, `stray files in public/og/${kind}: ${RUN}`).toEqual([]);
    }
  });
});
