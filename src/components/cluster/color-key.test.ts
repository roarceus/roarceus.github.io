// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import { play, resetGame } from '@/lib/state/game';
import { $selection } from '@/lib/state/selection';
import { $snapshot } from '@/lib/state/snapshot-loader';

import { startColorKey } from './color-key';

let key: HTMLElement;
let stop: () => void;
beforeEach(() => {
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  $selection.set(undefined);
  key = document.createElement('ul');
  stop = startColorKey(key);
});
afterEach(() => {
  stop();
  resetGame();
  $selection.set(undefined);
});

const on = () => key.dataset.on !== undefined;

describe('startColorKey (#359)', () => {
  it('shows with a node or a pod selected, whose colors it explains', () => {
    expect(on()).toBe(false);
    $selection.set({ kind: 'pod', name: 'asktrace' });
    expect(on()).toBe(true);
    $selection.set({ kind: 'certificate', name: 'cka' });
    expect(on()).toBe(false);
    $selection.set({ kind: 'node', name: 'northeastern' });
    expect(on()).toBe(true);
    $selection.set(undefined);
    expect(on()).toBe(false);
  });

  it('shows while a pod fails', () => {
    void play([{ kind: 'phase', slug: 'asktrace', phase: 'CrashLoopBackOff' }]);
    expect(on()).toBe(true);
    resetGame();
    expect(on()).toBe(false);
  });
});
