import { describe, expect, it, vi } from 'vitest';

import type * as Features from '@/config/features';
import type * as Analytics from '@/lib/analytics/goatcounter';
import { SNAPSHOT } from '@/lib/commands/fixtures';

// GoatCounter events (Stage 6, design §8) exist only with `analytics`.
let analytics = true;
vi.mock('@/config/features', async (load) => {
  const actual = await load<typeof Features>();
  return { ...actual, isEnabled: (flag: string) => flag === 'analytics' && analytics };
});

const count = vi.fn();
vi.mock('@/lib/analytics/goatcounter', async (load) => {
  const actual = await load<typeof Analytics>();
  return { ...actual, count };
});

/** Fresh modules per test: run.ts reads the flag at module load. */
async function fresh() {
  vi.resetModules();
  count.mockClear();
  const { $snapshot } = await import('./snapshot-loader');
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  const run = await import('./run');
  run.setRunContext({ build: { version: '0.4.0', commit: 'abc1234' }, base: '/' });
  return run;
}

/** The events counted so far. */
const sent = () => count.mock.calls.map(([path, options]: unknown[]) => ({ path, options }));

describe('command events in runs (design §8)', () => {
  it('counts every run once, as verb and resource, from any source', async () => {
    analytics = true;
    const { runCommand } = await fresh();
    await runCommand('get pods', 'input');
    await runCommand('describe pod asktrace -n projects', 'chip');
    await runCommand('getpods', 'input');
    await runCommand('get pods "asktrace', 'input');
    await runCommand('clear', 'input');
    await vi.waitFor(() => {
      expect(count).toHaveBeenCalledTimes(5);
    });
    expect(sent()).toEqual(
      ['cmd/get-pods', 'cmd/describe-pod', 'cmd/unknown', 'cmd/unknown', 'cmd/clear'].map((path) => ({
        path,
        options: { event: true },
      })),
    );
  });

  it('counts nothing for a blank line', async () => {
    analytics = true;
    const { runCommand } = await fresh();
    await runCommand('   ', 'input');
    await runCommand('help', 'input');
    await vi.waitFor(() => {
      expect(count).toHaveBeenCalledTimes(1);
    });
    expect(count).toHaveBeenCalledWith('cmd/help', { event: true });
  });

  it('never loads the analytics module with the flag off', async () => {
    analytics = false;
    const { runCommand } = await fresh();
    await runCommand('get pods', 'input');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(count).not.toHaveBeenCalled();
  });
});
