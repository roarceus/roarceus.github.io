// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';

import { emptyGame } from '@/lib/game/overlay';
import { createRandom, gameRandom } from '@/lib/game/random';
import { $game } from '@/lib/state/game';

import { startGameHook } from './game-hook';

afterEach(() => {
  $game.set(emptyGame());
});

describe('startGameHook', () => {
  it('lets a test set the game and read it back, filling in what it leaves out', () => {
    const stop = startGameHook();
    window.__game?.set({ pods: { asktrace: { phase: 'CrashLoopBackOff', size: 1 } } });
    expect($game.get()).toEqual({ pods: { asktrace: { phase: 'CrashLoopBackOff', size: 1 } }, replicas: {} });
    expect(window.__game?.state()).toEqual($game.get());
    stop();
  });

  it('is gone once stopped', () => {
    startGameHook()();
    expect(window.__game).toBeUndefined();
  });
});

describe('__game.seed', () => {
  it('seeds the game generator, so chaos picks a known pod', () => {
    const stop = startGameHook();
    window.__game?.seed(3);
    const first = gameRandom();
    window.__game?.seed(3);
    expect(gameRandom()).toBe(first);
    expect(first).toBe(createRandom(3)());
    stop();
  });
});
