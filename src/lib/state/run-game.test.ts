import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import { LIFT_MS } from '@/lib/scene/lift';

import { $game, resetGame } from './game';
import { $panel } from './panel';
import { runCommand, setRunContext } from './run';
import { $insidePod } from './scene';
import { $selection } from './selection';
import { $snapshot } from './snapshot-loader';
import { $terminal } from './terminal';

const entries = () => $terminal.get().entries;
const texts = (index: number) => {
  const result = entries().at(index)?.result;
  return result?.kind === 'lines' ? result.lines.map((line) => line.text) : [];
};
/** The crane sets a pod down, then a pause before it's Running (`steps.ts`). */
const BACK_MS = LIFT_MS.in + 350;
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

    await vi.advanceTimersByTimeAsync(BACK_MS);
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
    await vi.advanceTimersByTimeAsync(8 * 420 + BACK_MS - 100);
    expect(entries().map((entry) => entry.input)).toEqual(['delete pod asktrace']);
    await vi.advanceTimersByTimeAsync(200);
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

describe('scale down (#257)', () => {
  it('scales 1 to 3, then at once 3 to 1: the newest go first and none stays Terminating', async () => {
    void runCommand('scale deploy/asktrace --replicas=3', 'input');
    const down = runCommand('scale deploy/asktrace --replicas=1', 'input');
    await vi.advanceTimersByTimeAsync(20_000);
    await down;
    expect($game.get().replicas.asktrace).toBe(1);
    expect(Object.keys($game.get().pods).filter((slug) => slug.startsWith('asktrace-r'))).toEqual([]);
    // Under the second scale's own output, in its entry, not in blocks of their own.
    expect(entries()).toHaveLength(2);
    expect(texts(1)).toEqual([
      'deployment.apps/asktrace scaled to 1',
      'pod "asktrace-r3" deleted',
      'pod "asktrace-r2" deleted',
    ]);
  });

  it('shows the replica Terminating and shrunk before it goes', async () => {
    await runCommand('scale deploy/asktrace --replicas=2', 'input');
    await vi.advanceTimersByTimeAsync(20_000);
    await runCommand('scale deploy/asktrace --replicas=1', 'input');
    await vi.advanceTimersByTimeAsync(3 * 420 + 100);
    expect($game.get().pods['asktrace-r2']).toEqual({ phase: 'Terminating', size: 0.05 });
    expect($game.get().replicas.asktrace).toBe(2);
    await vi.advanceTimersByTimeAsync(LIFT_MS.out);
    expect($game.get().replicas.asktrace).toBe(1);
    expect($game.get().pods['asktrace-r2']).toBeUndefined();
  });
});

describe('what a game button does inside a pod (#362)', () => {
  it('Break something crashes that pod and steps out; Self-heal steps out to the crane', async () => {
    $insidePod.set('asktrace');
    await runCommand('kubectl chaos start', 'chip');
    expect($insidePod.get()).toBeUndefined();
    expect(phase()).toBe('CrashLoopBackOff');
    expect($panel.get()?.target).toEqual({ kind: 'pod', name: 'asktrace' });

    $insidePod.set('asktrace');
    await runCommand('kubectl delete po --field-selector=status.phase=Failed', 'chip');
    expect($insidePod.get()).toBeUndefined();
    expect(phase()).toBe('Terminating');
  });

  it('stays inside when nothing broke or healed', async () => {
    $insidePod.set('asktrace');
    await runCommand('kubectl delete po --field-selector=status.phase=Failed', 'chip');
    expect($insidePod.get()).toBe('asktrace');
    for (const pod of ['asktrace', 'deployment-gating-bot']) {
      await runCommand('kubectl chaos start', 'chip');
      expect($game.get().pods[pod]?.phase).toBe('CrashLoopBackOff');
    }
    $insidePod.set('asktrace');
    await runCommand('kubectl chaos start', 'chip');
    expect($insidePod.get()).toBe('asktrace');
    $insidePod.set(undefined);
  });
});

describe('inside a pod during a game sequence (#259, Review Focus 1)', () => {
  it('keeps the pod for a typo mid-heal, and the sequence finishes', async () => {
    $insidePod.set(undefined);
    await runCommand('kubectl exec -it asktrace -- sh', 'input');
    await runCommand('delete pod asktrace', 'input');
    await vi.advanceTimersByTimeAsync(100);
    expect(phase()).toBe('Terminating');
    await runCommand('kubectl gte pods', 'input');
    expect($insidePod.get()).toBe('asktrace');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(phase()).toBe('Running');
    expect($insidePod.get()).toBe('asktrace');
    $insidePod.set(undefined);
  });
});
