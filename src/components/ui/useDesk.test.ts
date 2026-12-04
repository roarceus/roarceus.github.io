import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { DESK_QUERY } from './useDesk';

describe('the one-screen layout', () => {
  // ADR 0008: the concept's breakpoint, at any height.
  it('starts at 900px wide, whatever the height', () => {
    expect(DESK_QUERY).toBe('screen and (min-width: 56.25rem)');
  });

  it('uses the same media query in CSS and scripts', () => {
    const css = readFileSync('src/styles/global.css', 'utf8');
    expect(css).toContain(`@custom-variant desk (@media ${DESK_QUERY});`);
  });
});
