import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { VIEW_TRANSITION_STYLE } from '@/components/layout/view-transition';

// Stage 5 design §4: every transition and animation we add sits inside
// `@media (prefers-reduced-motion: no-preference)`, so reduced motion never gets one.
const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

const NO_PREFERENCE = /^@media\s*\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)$/;

/** Each rule's prelude (`@view-transition`, `::view-transition-old(root)`, ...) with its enclosing preludes. */
function rules(css: string): { prelude: string; parents: string[] }[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const found: { prelude: string; parents: string[] }[] = [];
  const stack: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '{') {
      const prelude = text.slice(start, i).trim().replace(/\s+/g, ' ');
      found.push({ prelude, parents: [...stack] });
      stack.push(prelude);
      start = i + 1;
    } else if (char === '}') {
      stack.pop();
      start = i + 1;
    } else if (char === ';') {
      start = i + 1;
    }
  }
  return found;
}

describe('page transitions (#207)', () => {
  const sources = {
    'the inline opt-in': VIEW_TRANSITION_STYLE,
    'src/styles/global.css': read('src/styles/global.css'),
  };

  it('opts in to cross-document view transitions inline, in every page head', () => {
    expect(rules(VIEW_TRANSITION_STYLE).map(({ prelude }) => prelude)).toContain('@view-transition');
    expect(read('src/layouts/BaseLayout.astro')).toMatch(
      /<head>[\s\S]*<style is:inline set:html=\{VIEW_TRANSITION_STYLE\} \/>[\s\S]*<\/head>/,
    );
  });

  it('times the crossfade with the UI token', () => {
    expect(sources['src/styles/global.css']).toMatch(
      /::view-transition-new\(\*\)\s*\{\s*animation-duration: var\(--duration-ui\);/,
    );
  });

  it.each(Object.entries(sources))(
    'keeps every view transition rule in %s inside the no-preference motion query',
    (_, css) => {
      const outside = rules(css)
        .filter(({ prelude }) => prelude.includes('view-transition'))
        .filter(({ parents }) => !parents.some((parent) => NO_PREFERENCE.test(parent)))
        .map(({ prelude }) => prelude);
      expect(outside).toEqual([]);
    },
  );

  it('names the top bar so it holds its place between pages', () => {
    expect(read('src/components/layout/TopBar.astro')).toMatch(/<header[^>]*view-transition-name:top-bar/);
  });
});
