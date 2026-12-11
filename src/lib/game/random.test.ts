import { describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';

import { emptyGame, type GameState, withGame } from './overlay';
import { createRandom, gameRandom, pickChaosTarget, seedRandom } from './random';

const take = (next: () => number, count: number) => Array.from({ length: count }, () => next());

describe('createRandom', () => {
  it('gives the same numbers for the same seed', () => {
    expect(take(createRandom(1), 5)).toEqual(take(createRandom(1), 5));
  });

  it('gives numbers in [0, 1)', () => {
    for (const value of take(createRandom(1), 1000)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('gives different numbers for another seed', () => {
    expect(take(createRandom(2), 5)).not.toEqual(take(createRandom(1), 5));
  });
});

describe('pickChaosTarget', () => {
  const failing = (slug: string): GameState => ({
    ...emptyGame(),
    pods: { [slug]: { phase: 'CrashLoopBackOff', size: 1 } },
  });

  it('takes floor(rng() * n) of the candidates sorted by slug', () => {
    expect(pickChaosTarget(SNAPSHOT, () => 0)).toBe('asktrace');
    expect(pickChaosTarget(SNAPSHOT, () => 0.99)).toBe('deployment-gating-bot');
  });

  it('skips a pod already failing', () => {
    expect(pickChaosTarget(withGame(SNAPSHOT, failing('asktrace')), () => 0)).toBe('deployment-gating-bot');
  });

  it('skips a pod that a delete is taking down or bringing back', () => {
    for (const phase of ['Terminating', 'ContainerCreating'] as const) {
      const game: GameState = { ...emptyGame(), pods: { asktrace: { phase, size: 1 } } };
      expect(pickChaosTarget(withGame(SNAPSHOT, game), () => 0)).toBe('deployment-gating-bot');
    }
  });

  it('never picks an unscheduled pod or one on a cordoned node', () => {
    const cordoned = {
      ...SNAPSHOT,
      nodes: SNAPSHOT.nodes.map((node) => ({ ...node, cordoned: node.name === 'northeastern' })),
    };
    expect(pickChaosTarget(cordoned, () => 0)).toBe('deployment-gating-bot');
    expect(pickChaosTarget(SNAPSHOT, () => 0.99)).not.toBe('roarceus-github-io');
  });

  it('counts clones as candidates', () => {
    const live = withGame(SNAPSHOT, { ...emptyGame(), replicas: { asktrace: 2 } });
    expect(pickChaosTarget(live, () => 0.4)).toBe('asktrace-r2');
  });

  it('gives undefined when every pod is already failing', () => {
    const game: GameState = {
      ...emptyGame(),
      pods: {
        asktrace: { phase: 'CrashLoopBackOff', size: 1 },
        'deployment-gating-bot': { phase: 'CrashLoopBackOff', size: 1 },
      },
    };
    expect(pickChaosTarget(withGame(SNAPSHOT, game), () => 0)).toBeUndefined();
  });
});

describe('seedRandom', () => {
  it('makes gameRandom repeat the seeded generator', () => {
    seedRandom(7);
    const first = take(gameRandom, 3);
    seedRandom(7);
    expect(take(gameRandom, 3)).toEqual(first);
    expect(first).toEqual(take(createRandom(7), 3));
  });
});
