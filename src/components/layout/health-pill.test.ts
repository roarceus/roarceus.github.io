// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import { emptyGame } from '@/lib/game/overlay';
import { $game } from '@/lib/state/game';
import { $snapshot } from '@/lib/state/snapshot-loader';

import { startHealthPill } from './health-pill';

/** The pill as TopBar.astro writes it. */
function pill(): HTMLElement {
  const el = document.createElement('span');
  el.dataset.healthPill = '';
  el.dataset.health = 'ok';
  const text = document.createElement('span');
  text.dataset.healthText = '';
  text.textContent = 'All pods healthy';
  el.append(text);
  return el;
}

const crash = (...slugs: string[]) => ({
  ...emptyGame(),
  pods: Object.fromEntries(slugs.map((slug) => [slug, { phase: 'CrashLoopBackOff' as const, size: 1 }])),
});

beforeEach(() => {
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
});
afterEach(() => {
  $game.set(emptyGame());
  $snapshot.set({ status: 'idle' });
});

describe('startHealthPill', () => {
  it('counts the failing pods, clones included, and is healthy again once they heal', () => {
    const el = pill();
    const stop = startHealthPill(el);
    expect([el.textContent, el.dataset.health]).toEqual(['All pods healthy', 'ok']);
    $game.set(crash('asktrace'));
    expect([el.textContent, el.dataset.health]).toEqual(['1 pod failing', 'bad']);
    $game.set({ ...crash('asktrace', 'asktrace-r2'), replicas: { asktrace: 2 } });
    expect([el.textContent, el.dataset.health]).toEqual(['2 pods failing', 'bad']);
    $game.set(emptyGame());
    expect([el.textContent, el.dataset.health]).toEqual(['All pods healthy', 'ok']);
    stop();
  });

  it('only counts CrashLoopBackOff, as the concept does: a pod on its way back is not failing', () => {
    const el = pill();
    const stop = startHealthPill(el);
    $game.set({ ...emptyGame(), pods: { asktrace: { phase: 'Terminating', size: 0.05 } } });
    expect(el.dataset.health).toBe('ok');
    stop();
  });

  it('stays healthy before the snapshot loads, and stops following the game when stopped', () => {
    $snapshot.set({ status: 'loading' });
    const el = pill();
    const stop = startHealthPill(el);
    $game.set(crash('asktrace'));
    expect(el.dataset.health).toBe('ok');
    $snapshot.set({ status: 'ready', data: SNAPSHOT });
    expect(el.dataset.health).toBe('bad');
    stop();
    $game.set(emptyGame());
    expect(el.dataset.health).toBe('bad');
  });
});
