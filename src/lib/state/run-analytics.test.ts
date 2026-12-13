import { describe, expect, it, vi } from 'vitest';

import type * as Analytics from '@/lib/analytics/goatcounter';
import { SNAPSHOT } from '@/lib/commands/fixtures';

const count = vi.fn();
vi.mock('@/lib/analytics/goatcounter', async (load) => {
  const actual = await load<typeof Analytics>();
  return { ...actual, count };
});

/** Fresh modules per test, so no run's queue carries over. */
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
    const { runCommand } = await fresh();
    await runCommand('   ', 'input');
    await runCommand('help', 'input');
    await vi.waitFor(() => {
      expect(count).toHaveBeenCalledTimes(1);
    });
    expect(count).toHaveBeenCalledWith('cmd/help', { event: true });
  });
});
