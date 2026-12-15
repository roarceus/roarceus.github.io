import { describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';

import { emptyGame, failing, withGame, type GameState } from './overlay';

const game = (next: Partial<GameState>): GameState => ({ ...emptyGame(), ...next });

describe('withGame', () => {
  it('leaves the snapshot as it is with an empty game', () => {
    expect(withGame(SNAPSHOT, emptyGame())).toEqual(SNAPSHOT);
  });

  it('shows a phase override on the pod, in the projects and on its node', () => {
    const live = withGame(SNAPSHOT, game({ pods: { asktrace: { phase: 'CrashLoopBackOff', size: 1 } } }));
    expect(live.projects.find((p) => p.slug === 'asktrace')?.phase).toBe('CrashLoopBackOff');
    expect(live.nodes[0]?.pods[0]).toMatchObject({ slug: 'asktrace', phase: 'CrashLoopBackOff' });
    expect(SNAPSHOT.projects[0]?.phase).toBe('Completed');
  });

  it('adds replicas as clones right after their pod, on its node', () => {
    const live = withGame(SNAPSHOT, game({ replicas: { asktrace: 3 } }));
    expect(live.nodes[0]?.pods.map((pod) => pod.slug)).toEqual(['asktrace', 'asktrace-r2', 'asktrace-r3']);
    expect(live.nodes[0]?.pods[1]).toMatchObject({
      name: 'askTRACE',
      phase: 'Completed',
      cloneOf: 'asktrace',
    });
    expect(live.projects.map((p) => p.slug)).toEqual([
      'asktrace',
      'asktrace-r2',
      'asktrace-r3',
      'roarceus-github-io',
      'deployment-gating-bot',
    ]);
    expect(live.projects[1]).toMatchObject({ node: 'northeastern', cloneOf: 'asktrace' });
  });

  it('adds clones of an unscheduled pod to the unscheduled list', () => {
    const live = withGame(SNAPSHOT, game({ replicas: { 'roarceus-github-io': 2 } }));
    expect(live.unscheduled.map((pod) => pod.slug)).toEqual(['roarceus-github-io', 'roarceus-github-io-r2']);
  });

  it('keeps a replica that waits for room off its node: Pending, with no node (#280)', () => {
    const live = withGame(SNAPSHOT, game({ replicas: { asktrace: 3 }, waiting: ['asktrace-r3'] }));
    expect(live.nodes[0]?.pods.map((pod) => pod.slug)).toEqual(['asktrace', 'asktrace-r2']);
    // Still listed after its pod, so `get pods` shows it where its replicas are.
    expect(live.projects.slice(0, 3).map((p) => p.slug)).toEqual(['asktrace', 'asktrace-r2', 'asktrace-r3']);
    expect(live.projects[2]).toMatchObject({ phase: 'Pending', node: undefined, cloneOf: 'asktrace' });
    expect(live.unscheduled.map((pod) => pod.slug)).toEqual(['roarceus-github-io', 'asktrace-r3']);
    expect(live.unscheduled[1]).toEqual({
      slug: 'asktrace-r3',
      name: 'askTRACE',
      phase: 'Pending',
      cloneOf: 'asktrace',
    });
  });

  it('lists waiting replicas in the order they came, whatever their pod (#280)', () => {
    const live = withGame(
      SNAPSHOT,
      game({
        replicas: { asktrace: 2, 'deployment-gating-bot': 2 },
        waiting: ['deployment-gating-bot-r2', 'asktrace-r2'],
      }),
    );
    expect(live.unscheduled.slice(1).map((pod) => pod.slug)).toEqual([
      'deployment-gating-bot-r2',
      'asktrace-r2',
    ]);
  });

  it('shows a waiting replica going down as Terminating', () => {
    const live = withGame(
      SNAPSHOT,
      game({
        replicas: { asktrace: 2 },
        waiting: ['asktrace-r2'],
        pods: { 'asktrace-r2': { phase: 'Terminating', size: 0.05 } },
      }),
    );
    expect(live.unscheduled[1]?.phase).toBe('Terminating');
  });

  it('ignores a waiting name with no replica yet', () => {
    expect(withGame(SNAPSHOT, game({ waiting: ['asktrace-r2'] }))).toEqual(SNAPSHOT);
  });

  it('gives a clone its own phase override', () => {
    const live = withGame(
      SNAPSHOT,
      game({
        replicas: { asktrace: 2 },
        pods: { 'asktrace-r2': { phase: 'ContainerCreating', size: 0.05 } },
      }),
    );
    expect(live.projects[1]).toMatchObject({ slug: 'asktrace-r2', phase: 'ContainerCreating' });
    expect(live.projects[0]?.phase).toBe('Completed');
  });

  it('ignores overrides and replicas for pods the snapshot lacks', () => {
    const live = withGame(
      SNAPSHOT,
      game({ pods: { ghost: { phase: 'Terminating', size: 1 } }, replicas: { ghost: 3 } }),
    );
    expect(live).toEqual(SNAPSHOT);
  });
});

describe('failing', () => {
  it('counts no pod failing in an empty game', () => {
    expect(failing(emptyGame(), SNAPSHOT)).toBe(0);
  });

  it('counts pods in CrashLoopBackOff, clones included, and nothing else', () => {
    const state = game({
      replicas: { asktrace: 2 },
      pods: {
        asktrace: { phase: 'CrashLoopBackOff', size: 1 },
        'asktrace-r2': { phase: 'CrashLoopBackOff', size: 1 },
        'deployment-gating-bot': { phase: 'Terminating', size: 1 },
      },
    });
    expect(failing(state, SNAPSHOT)).toBe(2);
  });
});
