import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';

const KEY = 'roarceus.game.v1';

/** A fresh store per test: the progress module reads storage once. */
async function load(stored?: string) {
  vi.resetModules();
  const store = new Map<string, string>(stored === undefined ? [] : [[KEY, stored]]);
  const storage = {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store.set(key, value);
    }),
  };
  vi.stubGlobal('localStorage', storage);
  const { $snapshot } = await import('./snapshot-loader');
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  const progress = await import('./progress');
  return { ...progress, storage, stored: () => store.get(KEY) };
}

const texts = (lines: { text: string }[]) => lines.map((line) => line.text);

beforeEach(() => {
  vi.spyOn(console, 'error');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('recordRun (design §6.1)', () => {
  it('prints first command once and stores it', async () => {
    const { recordRun, $progress, stored } = await load();
    expect(texts(recordRun([], {}))).toEqual(['badge unlocked: first command']);
    expect(recordRun([], {})).toEqual([]);
    expect($progress.get().badges).toEqual(['first-command']);
    expect(JSON.parse(stored() ?? '')).toEqual({ badges: ['first-command'], seen: [] });
  });

  it('marks seen keys, and prints viewed all nodes on the last node', async () => {
    const { recordRun, $progress } = await load();
    recordRun(['node/northeastern'], {});
    expect(recordRun(['node/mastercontrol'], {})).toEqual([
      { text: 'badge unlocked: viewed all nodes', tone: 'warn' },
    ]);
    expect($progress.get().seen).toEqual(['node/northeastern', 'node/mastercontrol']);
  });

  it('never marks a key the cluster lacks', async () => {
    const { recordRun, $progress } = await load();
    recordRun(['pod/asktrace-r2', 'node/gone'], {});
    expect($progress.get().seen).toEqual([]);
  });

  it('unlocks survived chaos with no line of its own', async () => {
    const { recordRun, $progress } = await load(JSON.stringify({ badges: ['first-command'], seen: [] }));
    expect(recordRun([], { restart: true })).toEqual([]);
    expect($progress.get().badges).toEqual(['first-command', 'survived-chaos']);
  });

  it('prints found an easter egg once', async () => {
    const { recordRun } = await load(JSON.stringify({ badges: ['first-command'], seen: [] }));
    expect(texts(recordRun([], { egg: true }))).toEqual(['badge unlocked: found an easter egg']);
    expect(recordRun([], { egg: true })).toEqual([]);
  });
});

describe('storage (design §6.3)', () => {
  it('reads what an earlier visit stored, dropping stale keys and unknown badges', async () => {
    const { $progress } = await load(
      JSON.stringify({ badges: ['first-command', 'speedrun'], seen: ['updates', 'node/gone'] }),
    );
    expect($progress.get()).toEqual({ badges: ['first-command'], seen: ['updates'] });
  });

  it('writes only on a change', async () => {
    const { recordRun, storage } = await load();
    recordRun(['updates'], {});
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    recordRun(['updates'], {});
    expect(storage.setItem).toHaveBeenCalledTimes(1);
  });

  it('starts empty after bad JSON and replaces it on the next change', async () => {
    const { recordRun, $progress, stored } = await load('{"badges": 5}');
    expect($progress.get()).toEqual({ badges: [], seen: [] });
    recordRun([], {});
    expect(JSON.parse(stored() ?? '')).toEqual({ badges: ['first-command'], seen: [] });
  });

  it('keeps the game working when storage throws, and stores nothing', async () => {
    const { recordRun, $progress, storage, stored } = await load();
    storage.getItem.mockImplementation(() => {
      throw new Error('SecurityError');
    });
    storage.setItem.mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(texts(recordRun(['updates'], {}))).toEqual(['badge unlocked: first command']);
    expect($progress.get()).toEqual({ badges: ['first-command'], seen: ['updates'] });
    expect(stored()).toBeUndefined();
    expect(console.error).not.toHaveBeenCalled();
  });

  it('works when touching localStorage itself throws', async () => {
    vi.resetModules();
    vi.stubGlobal('localStorage', undefined);
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError');
      },
    });
    const { $snapshot } = await import('./snapshot-loader');
    $snapshot.set({ status: 'ready', data: SNAPSHOT });
    const { recordRun } = await import('./progress');
    expect(texts(recordRun([], {}))).toEqual(['badge unlocked: first command']);
  });

  it('records nothing until the cluster loads', async () => {
    vi.resetModules();
    const { $snapshot } = await import('./snapshot-loader');
    $snapshot.set({ status: 'error' });
    const { recordRun, $progress } = await import('./progress');
    expect(recordRun(['updates'], {})).toEqual([]);
    expect($progress.get()).toEqual({ badges: [], seen: [] });
  });
});

describe('resetProgress (#258)', () => {
  it('returns the held badges in catalog order, then empties memory and storage', async () => {
    const stored = JSON.stringify({ badges: ['easter-egg', 'first-command'], seen: ['node:northeastern'] });
    const { resetProgress, $progress, progress, stored: read } = await load(stored);
    expect(progress().badges).toEqual(['easter-egg', 'first-command']);
    expect(resetProgress()).toEqual(['first-command', 'easter-egg']);
    expect($progress.get()).toEqual({ badges: [], seen: [] });
    expect(JSON.parse(read() ?? '')).toEqual({ badges: [], seen: [] });
    expect(resetProgress()).toEqual([]);
  });

  it('still clears memory when storage throws, with no console error (Review Focus 4)', async () => {
    const { resetProgress, $progress, progress, storage } = await load(
      JSON.stringify({ badges: ['first-command'], seen: [] }),
    );
    progress();
    storage.setItem.mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(resetProgress()).toEqual(['first-command']);
    expect($progress.get()).toEqual({ badges: [], seen: [] });
    expect(console.error).not.toHaveBeenCalled();
  });

  it('keeps a reset made before the cluster loads, so stored badges never come back', async () => {
    const { resetProgress, progress, $progress, storage } = await load(
      JSON.stringify({ badges: ['first-command'], seen: [] }),
    );
    const { $snapshot } = await import('./snapshot-loader');
    $snapshot.set({ status: 'loading', data: undefined });
    storage.setItem.mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    resetProgress();
    $snapshot.set({ status: 'ready', data: SNAPSHOT });
    expect(progress()).toEqual({ badges: [], seen: [] });
    expect($progress.get()).toEqual({ badges: [], seen: [] });
  });
});
