import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { site } from '@/config/site';
import { OPT_OUT_KEY } from '@/lib/analytics/goatcounter';

/** Our own checks on the live site open it like a visitor would, so each must opt out of GoatCounter. */
describe('production checks are not counted as visits', () => {
  it('the weekly Lighthouse run opens the opt-out address', () => {
    const workflow = readFileSync('.github/workflows/scheduled.yml', 'utf8');
    expect(workflow).toContain('--collect.url=${{ env.SITE_URL }}?count=off\n');
  });

  it('the smoke tests start with the opt-out stored', async () => {
    vi.stubEnv('SMOKE_BASE_URL', `${site.url}/`);
    const { default: config } = await import('../../playwright.smoke.config');
    expect(config.use?.storageState).toEqual({
      cookies: [],
      origins: [{ origin: site.url, localStorage: [{ name: OPT_OUT_KEY, value: '1' }] }],
    });
    vi.unstubAllEnvs();
  });
});
