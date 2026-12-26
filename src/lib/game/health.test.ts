import { describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';

import { breakablePods, failingPods } from './health';
import { emptyGame, type GamePod, withGame } from './overlay';

const live = (phases: Record<string, GamePod['phase']>, replicas: Record<string, number> = {}) =>
  withGame(SNAPSHOT, {
    ...emptyGame(),
    pods: Object.fromEntries(Object.entries(phases).map(([slug, phase]) => [slug, { phase, size: 1 }])),
    replicas,
  });

describe('failingPods and breakablePods (#359)', () => {
  it('has nothing to heal and every pod on a Ready node to break while all are healthy', () => {
    expect(failingPods(SNAPSHOT)).toEqual([]);
    expect(breakablePods(SNAPSHOT)).toEqual(['asktrace', 'deployment-gating-bot']);
  });

  it('has some of both while some fail', () => {
    const snapshot = live({ asktrace: 'CrashLoopBackOff' });
    expect(failingPods(snapshot)).toEqual(['asktrace']);
    expect(breakablePods(snapshot)).toEqual(['deployment-gating-bot']);
  });

  it('has nothing left to break once all fail', () => {
    const snapshot = live({ asktrace: 'CrashLoopBackOff', 'deployment-gating-bot': 'CrashLoopBackOff' });
    expect(failingPods(snapshot)).toEqual(['asktrace', 'deployment-gating-bot']);
    expect(breakablePods(snapshot)).toEqual([]);
  });

  it.each(['Terminating', 'ContainerCreating'] as const)('counts a pod that is %s as neither', (phase) => {
    const snapshot = live({ asktrace: phase });
    expect(failingPods(snapshot)).toEqual([]);
    expect(breakablePods(snapshot)).toEqual(['deployment-gating-bot']);
  });

  it("counts a past node's pods as neither", () => {
    const now = live({ asktrace: 'CrashLoopBackOff' });
    const snapshot = {
      ...now,
      nodes: now.nodes.map((node) => ({ ...node, cordoned: node.name === 'northeastern' })),
    };
    expect(failingPods(snapshot)).toEqual([]);
    expect(breakablePods(snapshot)).toEqual(['deployment-gating-bot']);
  });

  it('counts clones', () => {
    const snapshot = live({ 'asktrace-r2': 'CrashLoopBackOff' }, { asktrace: 3 });
    expect(failingPods(snapshot)).toEqual(['asktrace-r2']);
    expect(breakablePods(snapshot)).toEqual(['asktrace', 'asktrace-r3', 'deployment-gating-bot']);
  });
});
