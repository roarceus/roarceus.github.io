import { describe, expect, it } from 'vitest';

import { defaultFeatures, isEnabled } from './features';

describe('features', () => {
  it('ships the approved cluster flags on in production (ADR 0009)', () => {
    for (const flag of ['clusterDashboard', 'cluster3d', 'bootSequence', 'podInterior'] as const) {
      expect(defaultFeatures).toHaveProperty(flag, true);
    }
  });

  it('keeps test-only and unfinished features off in production (SPEC §10b)', () => {
    expect(defaultFeatures).toHaveProperty('fixtures', false);
    expect(defaultFeatures).toHaveProperty('chaosMode', false);
  });

  it('reads a flag from the build set (no PUBLIC_ENABLED_FLAGS in unit tests)', () => {
    expect(isEnabled('chaosMode')).toBe(false);
    expect(isEnabled('clusterDashboard')).toBe(true);
  });

  it('reads a flag from an explicit set', () => {
    expect(isEnabled('clusterDashboard', { ...defaultFeatures, clusterDashboard: false })).toBe(false);
  });
});
