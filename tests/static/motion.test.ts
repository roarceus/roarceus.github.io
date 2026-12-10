import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { VIEW_TRANSITION_STYLE } from '@/components/layout/view-transition';

// Stage 5 design §4: every transition and animation we add sits inside
// `@media (prefers-reduced-motion: no-preference)`, so reduced motion never gets one.
const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

const NO_PREFERENCE = /^@media\s*\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)$/;

interface Rule {
  prelude: string;
  parents: string[];
  /** The declarations directly in the rule's block, such as `transition: opacity 150ms`. */
  declarations: string[];
}

/** Each rule's prelude (`@view-transition`, `::view-transition-old(root)`, ...) with its enclosing preludes. */
function rules(css: string): Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const found: Rule[] = [];
  const stack: Rule[] = [];
  let start = 0;
  const declare = (end: number) => {
    const declaration = text.slice(start, end).trim().replace(/\s+/g, ' ');
    if (declaration !== '') stack.at(-1)?.declarations.push(declaration);
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '{') {
      const prelude = text.slice(start, i).trim().replace(/\s+/g, ' ');
      const rule = { prelude, parents: stack.map((parent) => parent.prelude), declarations: [] };
      found.push(rule);
      stack.push(rule);
      start = i + 1;
    } else if (char === '}') {
      declare(i);
      stack.pop();
      start = i + 1;
    } else if (char === ';') {
      declare(i);
      start = i + 1;
    }
  }
  return found;
}

const inMotionQuery = ({ parents }: Rule) => parents.some((parent) => NO_PREFERENCE.test(parent));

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
        .filter((rule) => !inMotionQuery(rule))
        .map(({ prelude }) => prelude);
      expect(outside).toEqual([]);
    },
  );

  it('names the top bar so it holds its place between pages', () => {
    expect(read('src/components/layout/TopBar.astro')).toMatch(/<header[^>]*view-transition-name:top-bar/);
  });
});

// Stage 5 design §4, #208: the panel's view, the phone's details window, and a new terminal result
// fade in with `@starting-style`, and nothing of it reaches reduced motion.
describe('in-page transitions (#208)', () => {
  const global = rules(read('src/styles/global.css'));
  /** Transitions a rule starts, not the `duration-*` utilities or the reduced-motion override. */
  const starts = (rule: Rule) =>
    rule.prelude === '@starting-style' ||
    rule.declarations.some((declaration) => /^transition(-property)?\s*:/.test(declaration));

  it('keeps every transition and starting style in global.css inside the no-preference motion query', () => {
    const outside = global
      .filter((rule) => starts(rule) && !inMotionQuery(rule))
      .map(({ prelude }) => prelude);
    expect(outside).toEqual([]);
  });

  it.each([
    ['a new terminal result', "[role='log'][data-motion] > div > div", 'opacity var(--duration-fast)'],
    ['the panel view', "[data-testid='panel-pages'][data-motion] > div", 'opacity var(--duration-fast)'],
    ['the phone window', '[data-details]', 'opacity var(--duration-ui)'],
  ])('fades in %s from a starting style', (_, selector, timing) => {
    const rule = global.find(({ prelude }) => prelude.split(/\s*,\s*/).includes(selector));
    expect(rule?.declarations.join('; ') ?? '', selector).toContain(timing);
    const start = global.find(
      ({ prelude, parents }) => prelude === '@starting-style' && parents.includes(rule?.prelude ?? ''),
    );
    expect(start?.declarations, selector).toContain('opacity: 0');
  });
});
