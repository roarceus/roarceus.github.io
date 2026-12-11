import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as Features from '@/config/features';
import { SNAPSHOT } from '@/lib/commands/fixtures';

import { $game, resetGame } from './game';
import { $panel } from './panel';
import { runCommand, setRunContext } from './run';
import { $selection } from './selection';
import { $snapshot } from './snapshot-loader';
import { $terminal } from './terminal';

// The game commands register only with `chaosMode` (Stage 6), so this file turns it on.
vi.mock('@/config/features', async (load) => {
  const actual = await load<typeof Features>();
  return { ...actual, isEnabled: (flag: string) => flag === 'chaosMode' };
});

const entries = () => $terminal.get().entries;
const texts = (index: number) => {
  const result = entries().at(index)?.result;
  return result?.kind === 'lines' ? result.lines.map((line) => line.text) : [];
};
const phase = () => $game.get().pods.asktrace?.phase;

beforeEach(() => {
  vi.useFakeTimers();
  setRunContext({ build: { version: '0.4.0', commit: 'abc1234' }, base: '/' });
  $terminal.set({ entries: [], history: [], announcement: '' });
  $selection.set(undefined);
  $panel.set(undefined);
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
});

afterEach(() => {
  resetGame();
  vi.useRealTimers();
});

describe('delete pod (#152)', () => {
  it('prints the first lines, opens the pod, heals it, then prints the final lines with no echo', async () => {
    await runCommand('delete pod asktrace', 'chip');
    expect(texts(0)).toEqual(['pod "asktrace" deleted', 'controller-manager: replicaset wants 1, has 0']);
    expect($selection.get()).toEqual({ kind: 'pod', name: 'asktrace' });
    expect($panel.get()?.target).toEqual({ kind: 'pod', name: 'asktrace' });
    await vi.advanceTimersByTimeAsync(0);
    expect(phase()).toBe('Terminating');
    expect($game.get().pods.asktrace?.size).toBe(0.05);

    await vi.advanceTimersByTimeAsync(8 * 420);
    expect(phase()).toBe('ContainerCreating');
    expect($game.get().pods.asktrace?.size).toBe(1);
    expect(entries()).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(900);
    expect(phase()).toBe('Running');
    expect(entries()).toHaveLength(2);
    expect(entries()[1]).toMatchObject({ input: '', source: 'game' });
    expect(texts(1)).toEqual([
      'pod "asktrace" deleted',
      'asktrace   Terminating > ContainerCreating > Running',
      'the controller recreated it: self-healing',
    ]);
    expect($terminal.get().announcement).toBe('pod "asktrace" deleted, and 2 more lines');
  });

  it('runs get pods at once mid-delete, showing Terminating 0/1', async () => {
    await runCommand('delete pod asktrace', 'input');
    await vi.advanceTimersByTimeAsync(100);
    await runCommand('get pods', 'input');
    expect(entries()[1]?.result).toMatchObject({
      rows: [{ name: { text: 'asktrace' }, ready: '0/1', status: 'Terminating' }, {}, {}],
    });
  });

  it('prints only the error, and plays nothing, for an unscheduled pod', async () => {
    await runCommand('delete pod roarceus-github-io', 'input');
    await vi.advanceTimersByTimeAsync(5000);
    expect(entries()).toHaveLength(1);
    expect(entries()[0]?.result).toEqual({
      kind: 'error',
      message: 'error: only pods on Ready nodes can be recreated here',
    });
    expect($game.get().pods).toEqual({});
  });

  it('holds a second delete, and a line typed after it, until the first heals', async () => {
    await runCommand('delete pod asktrace', 'input');
    const second = runCommand('delete pod deployment-gating-bot', 'input');
    const after = runCommand('get nodes', 'input');
    await vi.advanceTimersByTimeAsync(4000);
    expect(entries().map((entry) => entry.input)).toEqual(['delete pod asktrace']);
    await vi.advanceTimersByTimeAsync(1000);
    await Promise.all([second, after]);
    expect(entries().map((entry) => entry.input)).toEqual([
      'delete pod asktrace',
      '',
      'delete pod deployment-gating-bot',
      'get nodes',
    ]);
    expect($game.get().pods['deployment-gating-bot']?.phase).toBe('Terminating');
  });

  it('drops a delete that waited through a reset (leaving /), so the game stays empty', async () => {
    await runCommand('delete pod asktrace', 'input');
    const second = runCommand('delete pod deployment-gating-bot', 'input');
    await vi.advanceTimersByTimeAsync(100);
    resetGame();
    await second;
    await vi.advanceTimersByTimeAsync(10_000);
    expect($game.get()).toEqual({ pods: {}, replicas: {} });
    expect(entries().map((entry) => entry.input)).toEqual(['delete pod asktrace']);
  });
});
