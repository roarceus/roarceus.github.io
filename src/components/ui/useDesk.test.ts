import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { DESK_QUERY } from '@/lib/utils/screen';

describe('the one-screen layout', () => {
  const css = readFileSync('src/styles/global.css', 'utf8');
  // ADR 0008: the concept's breakpoint, at any height, but not phones on their side (932x430).
  // From 1024px wide the height doesn't count: a tablet's on-screen keyboard can shrink the window.
  const CONDITION =
    '(min-width: 56.25rem) and ((min-width: 64rem) or (min-height: 30.0625rem) or (pointer: fine))';

  it('uses the same media query in CSS and scripts', () => {
    expect(DESK_QUERY).toBe(`screen and ${CONDITION}`);
    expect(css).toContain(`@custom-variant desk (@media ${DESK_QUERY});`);
  });

  it('leaves every other screen to the phone page', () => {
    expect(css).toContain(`@custom-variant phone (@media screen and (not (${CONDITION})));`);
  });
});
