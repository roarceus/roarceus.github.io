import { describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import type { Step } from '@/lib/commands/types';
import { HOP_MS } from '@/lib/scene/packets';

import { emptyGame, withGame } from './overlay';
import { chaosSteps, deleteSteps, healSteps, restartSteps, scaleSteps } from './steps';

const routes = (steps: Step[]) =>
  steps.flatMap((step) => (step.kind === 'route' ? [step.route.dots.map(({ stops }) => stops)] : []));

describe('deleteSteps', () => {
  // The waits use packets.ts's HOP_MS, so the chunk's own copy can't drift from the scene's.
  it('selects the pod, takes it down, sends the packets, and brings it back Running', () => {
    expect(deleteSteps(SNAPSHOT, 'asktrace')).toEqual([
      { kind: 'select', selection: { kind: 'pod', name: 'asktrace' } },
      { kind: 'phase', slug: 'asktrace', phase: 'Terminating' },
      { kind: 'size', slug: 'asktrace', size: 0.05 },
      {
        kind: 'route',
        route: { dots: [{ stops: ['kubectl', 'apiserver', 'etcd', 'apiserver'], after: 0 }], pulses: [] },
      },
      { kind: 'wait', ms: 3 * HOP_MS },
      {
        kind: 'route',
        route: { dots: [{ stops: ['apiserver', 'controller-manager', 'apiserver'], after: 0 }], pulses: [] },
      },
      { kind: 'wait', ms: 2 * HOP_MS },
      {
        kind: 'route',
        route: { dots: [{ stops: ['apiserver', 'scheduler', 'apiserver'], after: 0 }], pulses: [] },
      },
      { kind: 'wait', ms: 2 * HOP_MS },
      {
        kind: 'route',
        route: { dots: [{ stops: ['apiserver', 'kubelet/northeastern'], after: 0 }], pulses: [] },
      },
      { kind: 'wait', ms: HOP_MS },
      { kind: 'size', slug: 'asktrace', size: 1 },
      { kind: 'phase', slug: 'asktrace', phase: 'ContainerCreating' },
      { kind: 'wait', ms: 900 },
      { kind: 'phase', slug: 'asktrace', phase: 'Running' },
      {
        kind: 'print',
        lines: [
          { text: 'pod "asktrace" deleted', tone: 'warn' },
          { text: 'asktrace   Terminating > ContainerCreating > Running', tone: 'ok' },
          { text: 'the controller recreated it: self-healing', tone: 'muted' },
        ],
      },
    ]);
  });

  it("ends Running even for a Completed pod, and reaches the pod's own kubelet", () => {
    const steps = deleteSteps(SNAPSHOT, 'deployment-gating-bot');
    expect(SNAPSHOT.projects.find((p) => p.slug === 'deployment-gating-bot')?.phase).toBe('Completed');
    expect(steps.filter((step) => step.kind === 'phase').at(-1)).toEqual({
      kind: 'phase',
      slug: 'deployment-gating-bot',
      phase: 'Running',
    });
    expect(routes(steps).map((dots) => dots[0]?.at(-1))).toEqual([
      'apiserver',
      'apiserver',
      'apiserver',
      'kubelet/mastercontrol',
    ]);
  });

  it("sends a clone's packets to its original's node", () => {
    const live = withGame(SNAPSHOT, { ...emptyGame(), replicas: { asktrace: 2 } });
    expect(routes(deleteSteps(live, 'asktrace-r2')).at(-1)).toEqual([['apiserver', 'kubelet/northeastern']]);
  });
});

describe('healSteps (#256)', () => {
  const crashed = withGame(SNAPSHOT, {
    pods: {
      'deployment-gating-bot': { phase: 'CrashLoopBackOff', size: 1 },
      asktrace: { phase: 'CrashLoopBackOff', size: 1 },
    },
    replicas: {},
  });
  // deleteSteps without its final print: today's delete pod, one pod after another.
  const recreated = (slug: string) => deleteSteps(crashed, slug).slice(0, -1);

  it("plays each pod's delete steps in the order given, then one summary line per pod", () => {
    expect(healSteps(crashed, ['deployment-gating-bot', 'asktrace'])).toEqual([
      ...recreated('deployment-gating-bot'),
      ...recreated('asktrace'),
      {
        kind: 'print',
        lines: [
          { text: 'deployment-gating-bot   Terminating > ContainerCreating > Running', tone: 'ok' },
          { text: 'asktrace   Terminating > ContainerCreating > Running', tone: 'ok' },
          { text: 'the controller recreated them: self-healing', tone: 'muted' },
        ],
      },
    ]);
  });

  it('says it for one pod', () => {
    expect(healSteps(crashed, ['asktrace']).at(-1)).toEqual({
      kind: 'print',
      lines: [
        { text: 'asktrace   Terminating > ContainerCreating > Running', tone: 'ok' },
        { text: 'the controller recreated it: self-healing', tone: 'muted' },
      ],
    });
  });

  it('ends every pod Running', () => {
    const phases = healSteps(crashed, ['deployment-gating-bot', 'asktrace']).filter(
      (step) => step.kind === 'phase',
    );
    expect(phases.filter((step) => step.phase === 'Running').map((step) => step.slug)).toEqual([
      'deployment-gating-bot',
      'asktrace',
    ]);
  });
});

describe('chaosSteps', () => {
  it('selects the pod and puts it in CrashLoopBackOff, with nothing to wait for', () => {
    expect(chaosSteps('asktrace')).toEqual([
      { kind: 'select', selection: { kind: 'pod', name: 'asktrace' } },
      { kind: 'phase', slug: 'asktrace', phase: 'CrashLoopBackOff' },
    ]);
  });
});

describe('restartSteps', () => {
  it('takes the pod down, sends the request and the one long packet, and brings it back Running', () => {
    expect(restartSteps(SNAPSHOT, 'asktrace')).toEqual([
      { kind: 'select', selection: { kind: 'pod', name: 'asktrace' } },
      { kind: 'phase', slug: 'asktrace', phase: 'Terminating' },
      { kind: 'size', slug: 'asktrace', size: 0.05 },
      {
        kind: 'route',
        route: { dots: [{ stops: ['kubectl', 'apiserver', 'etcd', 'apiserver'], after: 0 }], pulses: [] },
      },
      { kind: 'wait', ms: 3 * HOP_MS },
      {
        kind: 'route',
        route: {
          dots: [
            {
              stops: [
                'apiserver',
                'controller-manager',
                'apiserver',
                'scheduler',
                'apiserver',
                'kubelet/northeastern',
              ],
              after: 0,
            },
          ],
          pulses: [],
        },
      },
      { kind: 'wait', ms: 5 * HOP_MS },
      { kind: 'size', slug: 'asktrace', size: 1 },
      { kind: 'phase', slug: 'asktrace', phase: 'ContainerCreating' },
      { kind: 'wait', ms: 800 },
      { kind: 'phase', slug: 'asktrace', phase: 'Running' },
      {
        kind: 'print',
        lines: [
          { text: 'deployment.apps/asktrace restarted', tone: 'ok' },
          { text: 'asktrace   1/1   Running', tone: 'ok' },
          { text: 'badge unlocked: survived chaos', tone: 'warn' },
        ],
      },
    ]);
  });

  it('restarts the original and every clone of it together', () => {
    const live = withGame(SNAPSHOT, {
      ...emptyGame(),
      pods: { 'asktrace-r3': { phase: 'CrashLoopBackOff', size: 1 } },
      replicas: { asktrace: 3, 'deployment-gating-bot': 2 },
    });
    const steps = restartSteps(live, 'asktrace');
    const slugs = (kind: 'phase' | 'size', value: string | number) =>
      steps.flatMap((step) =>
        step.kind === kind && (step.kind === 'phase' ? step.phase : step.size) === value ? [step.slug] : [],
      );
    const all = ['asktrace', 'asktrace-r2', 'asktrace-r3'];
    expect(slugs('phase', 'Terminating')).toEqual(all);
    expect(slugs('size', 0.05)).toEqual(all);
    expect(slugs('size', 1)).toEqual(all);
    expect(slugs('phase', 'ContainerCreating')).toEqual(all);
    expect(slugs('phase', 'Running')).toEqual(all);
    expect(routes(steps)).toHaveLength(2);
    expect(steps.filter((step) => step.kind === 'wait').at(-1)).toEqual({ kind: 'wait', ms: 800 });
  });
});

describe('scaleSteps', () => {
  const packet = (node: string): Step[] => [
    {
      kind: 'route',
      route: {
        dots: [{ stops: ['apiserver', 'scheduler', 'apiserver', `kubelet/${node}`], after: 0 }],
        pulses: [],
      },
    },
  ];
  const request: Step[] = [
    {
      kind: 'route',
      route: { dots: [{ stops: ['kubectl', 'apiserver', 'etcd', 'apiserver'], after: 0 }], pulses: [] },
    },
    { kind: 'wait', ms: 3 * HOP_MS },
  ];
  const node = { kind: 'select', selection: { kind: 'node', name: 'northeastern' } } as const;
  /** The live snapshot with `extra` more pods of its own on asktrace's node. */
  const crowded = (extra: number) => ({
    ...SNAPSHOT,
    nodes: SNAPSHOT.nodes.map((each) =>
      each.name === 'northeastern'
        ? {
            ...each,
            pods: [
              ...each.pods,
              ...Array.from({ length: extra }, (_, i) => ({
                slug: `filler-${String(i)}`,
                name: `filler-${String(i)}`,
                phase: 'Running' as const,
              })),
            ],
          }
        : each,
    ),
  });

  it('adds each clone after its packet, Running 700 ms after it appears, then selects the node', () => {
    // The concept starts the next packet while the last clone is still ContainerCreating.
    expect(scaleSteps(SNAPSHOT, 'asktrace', 3)).toEqual([
      ...request,
      ...packet('northeastern'),
      { kind: 'wait', ms: 3 * HOP_MS },
      { kind: 'phase', slug: 'asktrace-r2', phase: 'ContainerCreating' },
      { kind: 'replicas', slug: 'asktrace', count: 2 },
      ...packet('northeastern'),
      { kind: 'wait', ms: 700 },
      { kind: 'phase', slug: 'asktrace-r2', phase: 'Running' },
      { kind: 'wait', ms: 3 * HOP_MS - 700 },
      { kind: 'phase', slug: 'asktrace-r3', phase: 'ContainerCreating' },
      { kind: 'replicas', slug: 'asktrace', count: 3 },
      node,
      { kind: 'wait', ms: 700 },
      { kind: 'phase', slug: 'asktrace-r3', phase: 'Running' },
    ]);
  });

  it('adds only what is missing', () => {
    const live = withGame(SNAPSHOT, { ...emptyGame(), replicas: { asktrace: 3 } });
    const added = scaleSteps(live, 'asktrace', 4).flatMap((step) =>
      step.kind === 'replicas' ? [step.count] : [],
    );
    expect(added).toEqual([4]);
  });

  /** One replica going (#257): Terminating, a shrink, a wait, its removal, and its line. */
  const going = (clone: string, left: number): Step[] => [
    { kind: 'phase', slug: clone, phase: 'Terminating' },
    { kind: 'size', slug: clone, size: 0.05 },
    { kind: 'wait', ms: 600 },
    { kind: 'replicas', slug: 'asktrace', count: left },
    { kind: 'print', lines: [{ text: `pod "${clone}" deleted`, tone: 'warn' }], join: true },
  ];

  it('takes the newest replicas down one at a time, as delete pod does (#257)', () => {
    const live = withGame(SNAPSHOT, { ...emptyGame(), replicas: { asktrace: 3 } });
    expect(scaleSteps(live, 'asktrace', 1)).toEqual([
      ...request,
      node,
      ...going('asktrace-r3', 2),
      ...going('asktrace-r2', 1),
    ]);
  });

  it('removes a replica still ContainerCreating the same way (Review Focus 2)', () => {
    const live = withGame(SNAPSHOT, {
      pods: { 'asktrace-r3': { phase: 'ContainerCreating', size: 1 } },
      replicas: { asktrace: 3 },
    });
    const steps = scaleSteps(live, 'asktrace', 1);
    expect(steps.filter((step) => step.kind === 'replicas').at(-1)).toEqual({
      kind: 'replicas',
      slug: 'asktrace',
      count: 1,
    });
    expect(steps.flatMap((step) => (step.kind === 'phase' ? [step.slug] : []))).toEqual([
      'asktrace-r3',
      'asktrace-r2',
    ]);
  });

  it('changes nothing at the same count', () => {
    const live = withGame(SNAPSHOT, { ...emptyGame(), replicas: { asktrace: 4 } });
    expect(scaleSteps(live, 'asktrace', 4)).toEqual([...request, node]);
  });

  // kubectl's FailedScheduling event for a replica pinned to a full node (#274): the fixture has 2 nodes.
  const unscheduled = (slug: string): Step => ({
    kind: 'print',
    lines: [
      {
        text: `Warning  FailedScheduling  pod/${slug}  0/2 nodes are available: 1 Too many pods, 1 node(s) didn't match Pod's node affinity/selector.`,
        tone: 'warn',
      },
    ],
    join: true,
  });

  it('stops adding once the node holds 12 pods, after the packet that found it full, with a line per replica left out (#274)', () => {
    expect(scaleSteps(crowded(11), 'asktrace', 2)).toEqual([
      ...request,
      ...packet('northeastern'),
      { kind: 'wait', ms: 3 * HOP_MS },
      unscheduled('asktrace-r2'),
      node,
    ]);
    expect(scaleSteps(crowded(10), 'asktrace', 4)).toEqual([
      ...request,
      ...packet('northeastern'),
      { kind: 'wait', ms: 3 * HOP_MS },
      { kind: 'phase', slug: 'asktrace-r2', phase: 'ContainerCreating' },
      { kind: 'replicas', slug: 'asktrace', count: 2 },
      ...packet('northeastern'),
      { kind: 'wait', ms: 700 },
      { kind: 'phase', slug: 'asktrace-r2', phase: 'Running' },
      { kind: 'wait', ms: 3 * HOP_MS - 700 },
      unscheduled('asktrace-r3'),
      unscheduled('asktrace-r4'),
      node,
    ]);
  });

  it('counts a cordoned node as unschedulable, as the scheduler does', () => {
    const full = crowded(11);
    const cordoned = {
      ...full,
      nodes: full.nodes.map((each) => (each.name === 'mastercontrol' ? { ...each, cordoned: true } : each)),
    };
    expect(scaleSteps(cordoned, 'asktrace', 2).find((step) => step.kind === 'print')).toEqual({
      kind: 'print',
      lines: [
        {
          text: 'Warning  FailedScheduling  pod/asktrace-r2  0/2 nodes are available: 1 Too many pods, 1 node(s) were unschedulable.',
          tone: 'warn',
        },
      ],
      join: true,
    });
  });

  it('prints no warning while the node has room', () => {
    expect(scaleSteps(crowded(8), 'asktrace', 4).filter((step) => step.kind === 'print')).toEqual([]);
  });
});
