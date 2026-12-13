import { afterEach, describe, expect, it, vi } from 'vitest';

import type * as Features from '@/config/features';
import { ctx, SNAPSHOT } from '@/lib/commands/fixtures';
import type { CommandResult } from '@/lib/commands/types';

// Easter eggs exist only with `chaosMode` (Stage 6, design §7), so this file turns it on.
vi.mock('@/config/features', async (load) => {
  const actual = await load<typeof Features>();
  return { ...actual, isEnabled: (flag: string) => flag === 'chaosMode' };
});

const FIRST = { text: 'badge unlocked: first command', tone: 'warn' };
const EGG = { text: 'badge unlocked: found an easter egg', tone: 'warn' };
const HIDDEN = new Set(['sudo', 'rm', 'vim', 'vi', 'nano', 'k9s', 'whoami', 'auth', 'secrets', 'secret']);
const EGGS = ['sudo get pods', 'rm -rf /', 'get secrets', 'vim', 'k9s', 'whoami', 'auth whoami'];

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
  const { completions } = await import('@/lib/commands/run');
  const last = (): CommandResult | undefined => $terminal.get().entries.at(-1)?.result;
  return { ...run, $terminal, $progress, $panel, completions, last };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('easter eggs in runs (design §7)', () => {
  it.each(EGGS)('%s prints its egg and unlocks easter-egg', async (input) => {
    const t = await fresh({ badges: ['first-command'], seen: [] });
    await t.runCommand(input, 'input');
    expect(t.last()).toMatchObject({ egg: true, after: [EGG] });
    expect(t.$progress.get().badges).toEqual(['first-command', 'easter-egg']);
  });

  it('prints the unlock line once, after first command on a new visit', async () => {
    const t = await fresh();
    await t.runCommand('sudo get pods', 'input');
    expect(t.last()?.after).toEqual([FIRST, EGG]);
    expect(t.$terminal.get().entries.at(-1)?.unlocked).toEqual([FIRST, EGG]);
    await t.runCommand('vim', 'input');
    expect(t.last()?.after).toBeUndefined();
    expect(t.last()?.egg).toBe(true);
  });

  it('sends no packet and leaves the panel alone', async () => {
    const t = await fresh({ badges: ['first-command'], seen: [] });
    for (const input of EGGS) await t.runCommand(input, 'input');
    expect(t.$lastRun.get()).toBeUndefined();
    expect(t.$panel.get()).toBeUndefined();
  });

  it("runs the interior's get secrets inside a pod", async () => {
    const t = await fresh({ badges: ['first-command'], seen: [] });
    await t.runCommand('kubectl exec -it asktrace -- sh', 'input');
    await t.runCommand('get secrets', 'input');
    expect(t.last()?.egg).toBeUndefined();
    expect(t.last()?.pod).toBe('asktrace');
    expect(t.$progress.get().badges).toEqual(['first-command']);
  });

  it('is still an unknown command when only the verb matches', async () => {
    const t = await fresh({ badges: ['first-command'], seen: [] });
    await t.runCommand('rm notes.txt', 'input');
    expect(t.last()).toMatchObject({ kind: 'error', message: 'error: unknown command "rm notes.txt"' });
    expect(t.$progress.get().badges).toEqual(['first-command']);
  });

  it('hides every egg from Tab completion and help', async () => {
    const t = await fresh();
    const context = ctx();
    for (const input of ['s', 'r', 'v', 'n', 'k', 'w', 'a', 'kubectl s', 'get s', 'auth w']) {
      for (const line of t.completions(input, context)) {
        expect(line.split(' ').filter((word) => HIDDEN.has(word))).toEqual([]);
      }
    }
    await t.runCommand('help', 'input');
    expect(JSON.stringify(t.last())).not.toMatch(/sudo|vim|nano|k9s|whoami|secret/);
  });

  it("prints the unknown-command error when the game chunk can't load", async () => {
    vi.resetModules();
    vi.doMock('@/lib/commands/game', () => {
      throw new Error('offline');
    });
    const { exec } = await import('@/lib/commands/test-utils');
    expect(await exec('rm notes.txt')).toMatchObject({
      kind: 'error',
      message: 'error: unknown command "rm notes.txt"',
    });
    vi.doUnmock('@/lib/commands/game');
  });
});
