import { beforeEach, describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';

import { $booth, visitBooth } from './booth';
import { $panel, $panelOpen, closePanel } from './panel';
import { escapeScene, runCommand } from './run';
import { $insidePod, $sceneFilter } from './scene';
import { $selection } from './selection';
import { $snapshot } from './snapshot-loader';
import { $terminal, $terminalOpen } from './terminal';

const ASK = 'kubectl describe svc sohan';
const PERSONAL = { kind: 'node', name: 'personal' } as const;

beforeEach(() => {
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  $terminal.set({ entries: [], history: [], announcement: '' });
  $insidePod.set(undefined);
  $panelOpen.set(false);
  $terminalOpen.set(false);
  $panel.set(undefined);
  $selection.set(undefined);
  $booth.set(undefined);
});

describe('the booth (#344)', () => {
  it('opens with the command, which selects personal so the ship sails there', async () => {
    const seen: (string | undefined)[] = [];
    // The scene moves the camera as the selection changes, so it has to know by then.
    const stop = $selection.listen(() => seen.push($booth.get()));
    await runCommand(ASK, 'link');
    stop();
    expect($booth.get()).toBe('hello');
    expect($selection.get()).toEqual(PERSONAL);
    expect(seen).toEqual(['hello']);
    // Left over from before, the details would show another view once the booth is over.
    expect($panel.get()?.target).toEqual(PERSONAL);
  });

  it('shows its answer where there is no booth to show: the flat map, or before it loads', async () => {
    await runCommand(ASK, 'link');
    expect($terminalOpen.get()).toBe(true);
  });

  it('folds the cards for a visit, and stays open', async () => {
    $panelOpen.set(true);
    await runCommand(ASK, 'input');
    visitBooth();
    expect([$panelOpen.get(), $terminalOpen.get()]).toEqual([false, false]);
    expect($booth.get()).toBe('hello');
  });

  it('is over with the first Esc, also while a skill filter is on', async () => {
    $sceneFilter.set({ skill: 'kubernetes' });
    await runCommand(ASK, 'link');
    visitBooth();
    escapeScene();
    expect($booth.get()).toBeUndefined();
    expect($sceneFilter.get()).toEqual({ skill: 'kubernetes' });
    escapeScene();
    expect($sceneFilter.get()).toBeUndefined();
  });

  it.each([
    ['a command with a view', () => runCommand('kubectl describe node personal', 'link')],
    ['one that only prints', () => runCommand('kubectl version', 'input')],
    ['one that fails', () => runCommand('kubectl describe svc nobody', 'input')],
    ['stepping inside a pod', () => runCommand('kubectl exec -it asktrace -- sh', 'link')],
    ['Esc', escapeScene],
    ['clear', () => runCommand('clear', 'input')],
    ['closing the details', closePanel],
    [
      'opening the details',
      () => {
        $panelOpen.set(true);
      },
    ],
    [
      'opening the terminal',
      () => {
        $terminalOpen.set(true);
      },
    ],
    [
      'another selection',
      () => {
        $selection.set({ kind: 'pod', name: 'asktrace' });
      },
    ],
  ] as [string, () => unknown][])('is over with %s', async (_, act) => {
    await runCommand(ASK, 'link');
    visitBooth();
    await act();
    expect($booth.get()).toBeUndefined();
  });
});
