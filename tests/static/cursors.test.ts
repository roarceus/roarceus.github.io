import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

import { CURSORS } from '@/lib/utils/cursor';

/**
 * No control shows a browser cursor (#338). Links and fields get theirs from `styles/cursors.css`; a button says what
 * it does with `data-cursor`, so one without it fails here.
 */
const ROOT = process.cwd();
const CSS = 'src/styles/cursors.css';
const names: readonly string[] = CURSORS;

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.(astro|tsx?|css)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
const sources = files(join(ROOT, 'src')).map((path) => ({
  file: relative(ROOT, path).split(sep).join('/'),
  text: readFileSync(path, 'utf8'),
}));

/** The opening tags of `<button>` and `<summary>`; an arrow function's `=>` doesn't end one. */
const tags = (text: string) => text.match(/<(?:button|summary)\s(?:=>|[^>])*>/g) ?? [];

/** The names a tag gives `data-cursor`, `undefined` without one or where it can be left out. */
function named(tag: string): string[] | undefined {
  const value = /data-cursor=(?:"([^"]*)"|\{([^}]*)\})/.exec(tag);
  if (!value) return undefined;
  if (value[1] !== undefined) return [value[1]];
  // Button.astro's prop, which TypeScript checks.
  if (value[2] === 'cursor') return ['hook'];
  const found = [...(value[2] ?? '').matchAll(/'([^']*)'/g)].map((match) => match[1] ?? '');
  return found.length === 0 || /\bundefined\b/.test(value[2] ?? '') ? undefined : found;
}

describe('every control has a cursor of ours', () => {
  it('finds the tags, arrow functions and all', () => {
    expect(tags('<button onClick={() => { run(a) }} data-cursor="hook">x</button><buttonish >')).toEqual([
      '<button onClick={() => { run(a) }} data-cursor="hook">',
    ]);
    expect(named(`<button data-cursor={open ? 'shut' : 'open'}>`)).toEqual(['shut', 'open']);
    for (const tag of [
      '<button type="button">',
      '<button data-cursor={anything}>',
      "<button data-cursor={busy ? 'glass' : undefined}>",
    ])
      expect(named(tag)).toBeUndefined();
  });

  it('names one on every button and summary', () => {
    const all = sources.flatMap(({ file, text }) => tags(text).map((tag) => ({ file, tag })));
    expect(all.length).toBeGreaterThan(15);
    const wrong = all.filter(({ tag }) => named(tag)?.every((name) => names.includes(name)) !== true);
    expect(wrong).toEqual([]);
  });

  it('names one on every button that a script makes', () => {
    const wrong = sources.filter(
      ({ text }) =>
        (text.match(/createElement\('button'\)/g) ?? []).length >
        (text.match(/dataset\.cursor = /g) ?? []).length,
    );
    expect(wrong.map(({ file }) => file)).toEqual([]);
  });

  it('sets a cursor nowhere else, so none can bring a browser one back', () => {
    const wrong = sources.filter(
      ({ file, text }) =>
        file !== CSS &&
        // The searchlight takes the cursor's place at the helm.
        (/(?<![\w-])cursor-(?!none!)[a-z]+(?=[\s'"`])/.test(text.replaceAll(/data-cursor-?\w*/g, '')) ||
          /(?<![\w-])cursor:\s*[a-z]/.test(text)),
    );
    expect(wrong.map(({ file }) => file)).toEqual([]);
  });
});

describe('the drawings', () => {
  const css = readFileSync(join(ROOT, CSS), 'utf8');
  const drawings = readdirSync(join(ROOT, 'src/styles/cursors'));

  it('has one for each name, and none left over', () => {
    expect(drawings.map((file) => file.replace(/\.svg$/, '')).sort()).toEqual([...names].sort());
  });

  it.each(CURSORS)('%s: 32px, with its hot spot inside and a normal cursor to fall back on', (name) => {
    const svg = readFileSync(join(ROOT, `src/styles/cursors/${name}.svg`), 'utf8');
    // Browsers drop a larger one near the window's edge.
    expect(svg).toContain('width="32" height="32"');
    const rule = new RegExp(
      `--cursor-${name}:\\s*url\\('\\./cursors/${name}\\.svg'\\) (\\d+) (\\d+),\\s*([a-z-]+);`,
    ).exec(css);
    expect(rule).not.toBeNull();
    expect(Number(rule?.[1])).toBeLessThan(32);
    expect(Number(rule?.[2])).toBeLessThan(32);
  });
});
