/**
 * Share card helpers (Stage 5 design §5). `pnpm og` renders the cards and writes a manifest of source
 * hashes; a static test hashes the sources the same way to catch a missing or stale card.
 * Build and Node only (node:crypto): never import this from an island. Cards also show site.ts (name,
 * host) and SiteMark: bump TEMPLATE_VERSION when those or the template change.
 */
import { createHash } from 'node:crypto';

/** Bump when the card template changes, so every card counts as stale until `pnpm og` runs again. */
export const TEMPLATE_VERSION = 1;

export type OgKind = 'home' | 'projects' | 'updates';

const SLUG = /^[a-z0-9][a-z0-9-]*$/;

function checkedSlug(kind: OgKind, slug: string | undefined): string {
  if (slug === undefined || !SLUG.test(slug)) {
    throw new Error(`a ${kind} card needs a slug of lowercase letters, digits, and hyphens`);
  }
  return slug;
}

/** The card's key in public/og/manifest.json: `home`, or `<kind>/<slug>`. */
export function ogManifestKey(kind: OgKind, slug?: string): string {
  return kind === 'home' ? 'home' : `${kind}/${checkedSlug(kind, slug)}`;
}

/** The card's path under public/, without a leading slash so it can go through `url()`. */
export function ogCardPath(kind: OgKind, slug?: string): string {
  return `og/${ogManifestKey(kind, slug)}.png`;
}

/** sha256 hex of the source file text (line endings as LF) plus TEMPLATE_VERSION. */
export function ogSourceHash(source: string): string {
  const text = source.replaceAll('\r\n', '\n');
  return createHash('sha256')
    .update(`${text}${String(TEMPLATE_VERSION)}`)
    .digest('hex');
}

/** True when a Markdown source's frontmatter says `draft: true`: drafts have no page, so no card. */
export function isDraftSource(source: string): boolean {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source)?.[1] ?? '';
  return /^draft:\s*true\s*$/m.test(frontmatter);
}
