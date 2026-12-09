import { describe, expect, it } from 'vitest';

import { resolveFlags } from './flags';

const DEFAULTS = { fixtures: false, chaosMode: false } as const;

describe('resolveFlags', () => {
  it.each([undefined, '', '  ', ','])('keeps the defaults for %j', (enabled) => {
    expect(resolveFlags(DEFAULTS, enabled)).toEqual(DEFAULTS);
  });

  it('turns on the listed flags, ignoring spaces and empty entries', () => {
    expect(resolveFlags(DEFAULTS, ' fixtures , ')).toEqual({
      fixtures: true,
      chaosMode: false,
    });
    expect(resolveFlags(DEFAULTS, 'chaosMode,fixtures')).toEqual({
      fixtures: true,
      chaosMode: true,
    });
  });

  it('fails loudly on a mistyped flag, naming it', () => {
    expect(() => resolveFlags(DEFAULTS, 'fixturs')).toThrow('Unknown feature flag "fixturs"');
  });

  it('does not change the defaults object', () => {
    const defaults = { fixtures: false };
    resolveFlags(defaults, 'fixtures');
    expect(defaults.fixtures).toBe(false);
  });
});
