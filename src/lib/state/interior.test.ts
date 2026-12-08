import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import { routeOf } from '@/lib/scene/packets';

import { readRunParam } from './deep-link';
import { $panel } from './panel';
import { $lastRun, escapeScene, runCommand, setRunContext } from './run';
import { $insidePod } from './scene';
import { $selection } from './selection';
import { $snapshot } from './snapshot-loader';
import { $terminal } from './terminal';

// The interior is behind `podInterior` (on by default, ADR 0009); these tests pin it on.
vi.mock(import('@/config/features'), async (original) => ({
  ...(await original()),
  isEnabled: () => true,
}));

beforeEach(() => {
  setRunContext({ build: { version: '0.4.0', commit: 'abc1234' }, base: '/' });
  $terminal.set({ entries: [], history: [], announcement: '' });
  $panel.set(undefined);
  $insidePod.set(undefined);
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
});

const last = () => $terminal.get().entries.at(-1);

describe('the terminal inside a pod (#106)', () => {
  it('goes in with exec, showing the container with the pod selected (#107)', async () => {
    await runCommand('kubectl exec -it asktrace -- sh', 'input');
    expect($insidePod.get()).toBe('asktrace');
    expect($panel.get()?.target).toMatchObject({
      kind: 'interior',
      view: { part: 'container', pod: 'asktrace' },
    });
    expect($selection.get()).toEqual({ kind: 'pod', name: 'asktrace' });
  });

  it('stays for the interior commands, help, a mistake there, and clear', async () => {
    $insidePod.set('asktrace');
    for (const line of ['get configmap', 'get secret', 'describe svc', 'help', 'decode nope', 'clear']) {
      await runCommand(line, 'input');
      expect($insidePod.get()).toBe('asktrace');
    }
  });

  it('leaves with exit and with any other command', async () => {
    for (const line of ['exit', 'get nodes', 'nope', 'get pods |']) {
      $insidePod.set('asktrace');
      await runCommand(line, 'input');
      expect($insidePod.get()).toBeUndefined();
    }
  });

  it('leaves with Esc as exit does, showing the pod (#107)', async () => {
    $insidePod.set('asktrace');
    escapeScene();
    await vi.waitFor(() => {
      expect(last()?.input).toBe('exit');
    });
    expect($insidePod.get()).toBeUndefined();
    expect($panel.get()?.target).toEqual({ kind: 'pod', name: 'asktrace' });
  });

  it('leaves once for a second Esc while exit is still queued', async () => {
    $insidePod.set('asktrace');
    escapeScene();
    escapeScene();
    await vi.waitFor(() => {
      expect(last()?.input).toBe('exit');
    });
    await runCommand('help', 'input');
    expect($terminal.get().entries.filter((entry) => entry.input === 'exit')).toHaveLength(1);
  });

  it('echoes decode as the pipeline it stands for, and keeps what was typed in history', async () => {
    $insidePod.set('asktrace');
    await runCommand('decode asktrace', 'input');
    expect(last()?.input).toBe("kubectl get secret asktrace-story -o jsonpath='{.data.story}' | base64 -d");
    expect($terminal.get().history.at(-1)).toBe('decode asktrace');
  });

  it("opens each answer's view inside, keeps it for help and mistakes, and shows the pod on exit", async () => {
    $insidePod.set('asktrace');
    await runCommand('get events', 'input');
    expect($panel.get()?.target).toMatchObject({ kind: 'interior', view: { part: 'events' } });
    for (const line of ['help', 'decode nope']) {
      await runCommand(line, 'input');
      expect($panel.get()?.target).toMatchObject({ view: { part: 'events' } });
    }
    await runCommand('exit', 'input');
    expect($panel.get()?.target).toEqual({ kind: 'pod', name: 'asktrace' });
    expect($selection.get()).toEqual({ kind: 'pod', name: 'asktrace' });
  });

  it('sends packets for exec only, not for what runs inside', async () => {
    await runCommand('exec -it asktrace -- sh', 'input');
    const request = $lastRun.get()?.request;
    if (!request) throw new Error('no run');
    expect(routeOf(request, SNAPSHOT).dots).toHaveLength(1);
    await runCommand('get configmap', 'input');
    const inside = $lastRun.get()?.request;
    if (!inside) throw new Error('no run');
    expect(routeOf(inside, SNAPSHOT)).toEqual({ dots: [], pulses: [] });
  });
});

describe('?run= and the interior', () => {
  it('refuses exec and exit, which move the terminal', () => {
    expect(readRunParam('?run=exec+-it+asktrace+--+sh')).toBeUndefined();
    expect(readRunParam('?run=exit')).toBeUndefined();
  });

  it('runs the reads', () => {
    expect(readRunParam('?run=get+events+--for+pod/asktrace')).toBe('kubectl get events --for pod/asktrace');
  });
});
