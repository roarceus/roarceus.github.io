import { afterEach, describe, expect, it, vi } from 'vitest';

import type * as Features from '@/config/features';
import { SNAPSHOT } from '@/lib/commands/fixtures';
import type { CommandResult } from '@/lib/commands/types';

// Badges exist only with `chaosMode` (Stage 6), so this file turns it on.
vi.mock('@/config/features', async (load) => {
  const actual = await load<typeof Features>();
  return { ...actual, isEnabled: (flag: string) => flag === 'chaosMode' };
});

const FIRST = { text: 'badge unlocked: first command', tone: 'warn' };

/** Fresh stores per test: the progress module reads storage once. */
async function fresh(stored?: object) {
  vi.resetModules();
  const store = new Map<string, string>(
    stored === undefined ? [] : [['roarceus.game.v1', JSON.stringify(stored)]],
  );
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
  const { $snapshot } = await import('./snapshot-loader');
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  const run = await import('./run');
  run.setRunContext({ build: { version: '0.4.0', commit: 'abc1234' }, base: '/' });
  const { $terminal } = await import('./terminal');
  const { $progress } = await import('./progress');
  const { $panel } = await import('./panel');
  const { resetGame } = await import('./game');
  const last = (): CommandResult | undefined => $terminal.get().entries.at(-1)?.result;
  return {
    ...run,
    $terminal,
    $progress,
    $panel,
    resetGame,
    last,
    stored: () => store.get('roarceus.game.v1'),
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('badges in runs (design §6.1)', () => {
  it('prints first command under the first command only, and announces it', async () => {
    const t = await fresh();
    await t.runCommand('kubectl get nodes', 'chip');
    expect(t.last()?.after).toEqual([FIRST]);
    expect(t.$terminal.get().announcement).toBe('kubectl get nodes: 3 rows. badge unlocked: first command');
    await t.runCommand('kubectl get pods', 'chip');
    expect(t.last()?.after).toBeUndefined();
    expect(JSON.parse(t.stored() ?? '')).toEqual({ badges: ['first-command'], seen: [] });
  });

  it('counts an error as a command, but not a blank line', async () => {
    const t = await fresh();
    await t.runCommand('   ', 'input');
    expect(t.$progress.get().badges).toEqual([]);
    await t.runCommand('kubectl nope', 'input');
    expect(t.last()).toMatchObject({ kind: 'error', after: [FIRST] });
  });

  it('marks details seen by any route, lists never, and prints viewed all nodes on the last node', async () => {
    const t = await fresh({ badges: ['first-command'], seen: [] });
    await t.runCommand('kubectl get certificates', 'chip');
    await t.runCommand('kubectl describe node northeastern', 'link');
    await t.runCommand('kubectl describe certificate cka', 'input');
    await t.runCommand('kubectl logs updates', 'chip');
    expect(t.$progress.get().seen).toEqual(['node/northeastern', 'certificate/cka', 'updates']);
    await t.runCommand('kubectl describe node mastercontrol', 'link');
    expect(t.last()?.after).toEqual([{ text: 'badge unlocked: viewed all nodes', tone: 'warn' }]);
  });

  it('marks interior on stepping inside', async () => {
    const t = await fresh({ badges: ['first-command'], seen: [] });
    await t.runCommand('kubectl exec -it asktrace -- sh', 'input');
    expect(t.$progress.get().seen).toEqual(['interior']);
  });

  it("doesn't mark the pod a game command opens, and unlocks survived chaos on a restart", async () => {
    vi.useFakeTimers();
    const t = await fresh({ badges: ['first-command'], seen: [] });
    await t.runCommand('kubectl rollout restart deploy/asktrace', 'input');
    expect(t.$panel.get()?.target).toEqual({ kind: 'pod', name: 'asktrace' });
    expect(t.last()?.after).toBeUndefined();
    expect(t.$progress.get()).toEqual({ badges: ['first-command', 'survived-chaos'], seen: [] });
    t.resetGame();
  });

  it('earns first command before get badges reads it, so the table agrees with the line', async () => {
    const t = await fresh();
    await t.runCommand('kubectl get badges', 'input');
    const result = t.last();
    expect(result?.kind === 'table' && result.rows[0]?.status).toEqual({ text: 'Unlocked', tone: 'ok' });
    expect(result?.after).toEqual([{ text: 'cluster explored: 0%' }, FIRST]);
    expect(t.$terminal.get().entries.at(-1)?.unlocked).toEqual([FIRST]);
    await t.runCommand('kubectl get badges', 'input');
    expect(t.$terminal.get().entries.at(-1)?.unlocked).toBeUndefined();
  });

  it('opens no panel for get badges -o yaml, like any get', async () => {
    const t = await fresh({ badges: ['first-command'], seen: [] });
    await t.runCommand('kubectl get badges -o yaml', 'input');
    expect(t.$panel.get()).toBeUndefined();
  });

  it('shows the badges table and its panel list', async () => {
    const t = await fresh({ badges: ['first-command'], seen: ['updates'] });
    await t.runCommand('kubectl get badges', 'link');
    const result = t.last();
    expect(result?.kind).toBe('table');
    expect(result?.kind === 'table' && result.rows[0]?.status).toEqual({ text: 'Unlocked', tone: 'ok' });
    expect(t.$panel.get()?.target).toEqual({ kind: 'badges' });
  });
});
