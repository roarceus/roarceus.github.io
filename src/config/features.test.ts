import { describe, expect, it } from 'vitest';

import { defaultFeatures, isEnabled } from './features';

describe('features', () => {
  it('keeps only the flags for unfinished or test-only features (the cluster flags are gone)', () => {
    expect(Object.keys(defaultFeatures)).toEqual(['fixtures', 'chaosMode', 'analytics']);
  });

  it('keeps test-only and unfinished features off in production (SPEC §10b)', () => {
    expect(defaultFeatures).toHaveProperty('fixtures', false);
    expect(defaultFeatures).toHaveProperty('chaosMode', false);
    expect(defaultFeatures).toHaveProperty('analytics', false);
  });

  it('reads a flag from the build set (no PUBLIC_ENABLED_FLAGS in unit tests)', () => {
    expect(isEnabled('chaosMode')).toBe(false);
  });

  it('reads a flag from an explicit set', () => {
    expect(isEnabled('chaosMode', { ...defaultFeatures, chaosMode: true })).toBe(true);
  });
});
