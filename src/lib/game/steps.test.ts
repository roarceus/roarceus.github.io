import { describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import type { Step } from '@/lib/commands/types';
import { HOP_MS as REST_MS } from '@/lib/scene/crane';
import { LIFT_MS } from '@/lib/scene/lift';
import { HOP_MS } from '@/lib/scene/packets';

import { emptyGame, withGame } from './overlay';
import { chaosSteps, deleteSteps, healSteps, LOOK_MS, restartSteps, scaleSteps } from './steps';

/** From ContainerCreating to Running: the crane sets it down, and what stood on it hops back (#308). */
const DOWN_MS = LIFT_MS.in + 350;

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
      { kind: 'wait', ms: DOWN_MS },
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

  it('gives the crane the time it needs, out and in (#308)', () => {
    const steps = deleteSteps(SNAPSHOT, 'asktrace');
    const at = (phase: string) => steps.findIndex((step) => step.kind === 'phase' && step.phase === phase);
    const between = (a: number, b: number) =>
      steps.slice(a, b).reduce((ms, step) => ms + (step.kind === 'wait' ? step.ms : 0), 0);
    expect(between(at('Terminating'), at('ContainerCreating'))).toBeGreaterThanOrEqual(LIFT_MS.out);
    expect(between(at('ContainerCreating'), at('Running'))).toBeGreaterThanOrEqual(REST_MS.in);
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

  it('waits for the camera and a moment more when it brings its lines, and prints them as it breaks (#367)', () => {
    const lines = [{ text: 'chaos: asktrace is in CrashLoopBackOff' }];
    expect(chaosSteps('asktrace', lines)).toEqual([
      { kind: 'select', selection: { kind: 'pod', name: 'asktrace' } },
      { kind: 'wait', ms: LOOK_MS },
      { kind: 'phase', slug: 'asktrace', phase: 'CrashLoopBackOff' },
      { kind: 'print', lines, join: true },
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
      { kind: 'wait', ms: DOWN_MS },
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

  it('restarts the original, then each clone of it, one at a time: an island has one crane (#308)', () => {
    const live = withGame(SNAPSHOT, {
      ...emptyGame(),
      pods: { 'asktrace-r3': { phase: 'CrashLoopBackOff', size: 1 } },
      replicas: { asktrace: 3, 'deployment-gating-bot': 2 },
    });
    const steps = restartSteps(live, 'asktrace');
    const recreated = (slug: string, out: Step[]): Step[] => [
      { kind: 'phase', slug, phase: 'Terminating' },
      { kind: 'size', slug, size: 0.05 },
      ...out,
      { kind: 'size', slug, size: 1 },
      { kind: 'phase', slug, phase: 'ContainerCreating' },
      { kind: 'wait', ms: DOWN_MS },
      { kind: 'phase', slug, phase: 'Running' },
    ];
    expect(steps.slice(1, -1)).toEqual([
      ...recreated('asktrace', steps.slice(3, 7)),
      ...recreated('asktrace-r2', [{ kind: 'wait', ms: LIFT_MS.out }]),
      ...recreated('asktrace-r3', [{ kind: 'wait', ms: LIFT_MS.out }]),
    ]);
    expect(steps.slice(3, 7).map((step) => step.kind)).toEqual(['route', 'wait', 'route', 'wait']);
    expect(routes(steps)).toHaveLength(2);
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

  it('adds each clone after its packet, Running once the crane set it down, then selects the node', () => {
    // The concept starts the next packet while the last clone is still ContainerCreating.
    expect(scaleSteps(SNAPSHOT, 'asktrace', 3)).toEqual([
      ...request,
      ...packet('northeastern'),
      { kind: 'wait', ms: 3 * HOP_MS },
      { kind: 'phase', slug: 'asktrace-r2', phase: 'ContainerCreating' },
      { kind: 'replicas', slug: 'asktrace', count: 2 },
      ...packet('northeastern'),
      { kind: 'wait', ms: LIFT_MS.in },
      { kind: 'phase', slug: 'asktrace-r2', phase: 'Running' },
      { kind: 'phase', slug: 'asktrace-r3', phase: 'ContainerCreating' },
      { kind: 'replicas', slug: 'asktrace', count: 3 },
      node,
      { kind: 'wait', ms: LIFT_MS.in },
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

  /** One replica going (#257): Terminating, lifted out, its removal, and its line. */
  const going = (clone: string, left: number): Step[] => [
    { kind: 'phase', slug: clone, phase: 'Terminating' },
    { kind: 'size', slug: clone, size: 0.05 },
    { kind: 'wait', ms: LIFT_MS.out },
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

  /** The packet for a replica with no room: the scheduler finds no node, so it never reaches a kubelet. */
  const refusedPacket: Step = {
    kind: 'route',
    route: { dots: [{ stops: ['apiserver', 'scheduler', 'apiserver'], after: 0 }], pulses: [] },
  };
  const queued = (clone: string, count: number): Step[] => [
    { kind: 'queue', slug: clone, waiting: true },
    { kind: 'replicas', slug: 'asktrace', count },
    unscheduled(clone),
  ];

  it('keeps each replica that does not fit as a waiting one, with its line (#274, #280)', () => {
    expect(scaleSteps(crowded(11), 'asktrace', 2)).toEqual([
      ...request,
      refusedPacket,
      { kind: 'wait', ms: 2 * HOP_MS },
      ...queued('asktrace-r2', 2),
      node,
    ]);
    expect(scaleSteps(crowded(10), 'asktrace', 4)).toEqual([
      ...request,
      ...packet('northeastern'),
      { kind: 'wait', ms: 3 * HOP_MS },
      { kind: 'phase', slug: 'asktrace-r2', phase: 'ContainerCreating' },
      { kind: 'replicas', slug: 'asktrace', count: 2 },
      refusedPacket,
      { kind: 'wait', ms: LIFT_MS.in },
      { kind: 'phase', slug: 'asktrace-r2', phase: 'Running' },
      ...queued('asktrace-r3', 3),
      refusedPacket,
      { kind: 'wait', ms: 2 * HOP_MS },
      ...queued('asktrace-r4', 4),
      node,
    ]);
  });

  describe('with replicas waiting (#280)', () => {
    /** A second deployment beside asktrace, and the node full: asktrace runs 3, web runs `web - waiting`. */
    const full = (web: number, waiting: string[], asktrace = 3) => {
      const base = crowded(0);
      const [project] = base.projects;
      const pod = { slug: 'web', name: 'web', phase: 'Running' as const };
      const onNode = asktrace + web - waiting.length;
      const filler = Array.from({ length: 12 - onNode }, (_, i) => ({ ...pod, slug: `filler-${String(i)}` }));
      return withGame(
        {
          ...base,
          nodes: base.nodes.map((each) =>
            each.name === 'northeastern' ? { ...each, pods: [...each.pods, pod, ...filler] } : each,
          ),
          projects: project ? [...base.projects, { ...project, ...pod }] : [],
        },
        { pods: {}, replicas: { asktrace, web }, waiting },
      );
    };
    const changes = (steps: Step[]) =>
      steps.flatMap((step) =>
        step.kind === 'replicas'
          ? [`${step.slug}=${String(step.count)}`]
          : step.kind === 'queue'
            ? [`${step.slug} ${step.waiting ? 'waits' : 'placed'}`]
            : step.kind === 'print'
              ? step.lines.map((line) => line.text)
              : [],
      );

    it('places the oldest waiting replica once a pod goes, with its packet and the Scheduled line', () => {
      const steps = scaleSteps(full(3, ['web-r2', 'web-r3']), 'asktrace', 2);
      expect(steps).toEqual([
        ...request,
        node,
        ...going('asktrace-r3', 2),
        ...packet('northeastern'),
        { kind: 'wait', ms: 3 * HOP_MS },
        { kind: 'phase', slug: 'web-r2', phase: 'ContainerCreating' },
        { kind: 'queue', slug: 'web-r2', waiting: false },
        {
          kind: 'print',
          lines: [
            {
              text: 'Normal  Scheduled  pod/web-r2  Successfully assigned projects/web-r2 to northeastern',
              tone: 'ok',
            },
          ],
          join: true,
        },
        { kind: 'wait', ms: LIFT_MS.barge + 350 },
        { kind: 'phase', slug: 'web-r2', phase: 'Running' },
      ]);
    });

    it('places as many as pods went, oldest first, and no more than wait', () => {
      const placed = (steps: Step[]) =>
        steps.flatMap((step) => (step.kind === 'queue' && !step.waiting ? [step.slug] : []));
      expect(placed(scaleSteps(full(3, ['web-r2', 'web-r3']), 'asktrace', 1))).toEqual(['web-r2', 'web-r3']);
      expect(placed(scaleSteps(full(2, ['web-r2']), 'asktrace', 1))).toEqual(['web-r2']);
    });

    it("takes the deployment's own waiting replicas first, which frees no room", () => {
      expect(changes(scaleSteps(full(4, ['web-r3', 'web-r4']), 'web', 2))).toEqual([
        'web=3',
        'pod "web-r4" deleted',
        'web=2',
        'pod "web-r3" deleted',
      ]);
    });

    it('takes a waiting replica off the barge with no crane, so sooner (#308)', () => {
      const steps = scaleSteps(full(3, ['web-r3']), 'web', 1);
      const waits = steps.flatMap((step) => (step.kind === 'wait' ? [step.ms] : []));
      expect(waits).toEqual([3 * HOP_MS, 600, LIFT_MS.out]);
    });

    it('frees a slot for another deployment only once its own waiting replicas are gone', () => {
      expect(changes(scaleSteps(full(3, ['web-r3', 'asktrace-r3']), 'web', 1))).toEqual([
        'web=2',
        'pod "web-r3" deleted',
        'web=1',
        'pod "web-r2" deleted',
        'asktrace-r3 placed',
        'Normal  Scheduled  pod/asktrace-r3  Successfully assigned projects/asktrace-r3 to northeastern',
      ]);
    });

    it('never places a replica that waits for another node', () => {
      const live = withGame(SNAPSHOT, {
        pods: {},
        replicas: { asktrace: 2, 'deployment-gating-bot': 2 },
        waiting: ['deployment-gating-bot-r2'],
      });
      expect(scaleSteps(live, 'asktrace', 1).some((step) => step.kind === 'queue')).toBe(false);
    });

    it('adds a replica after the ones that wait already, with a line only for the new one', () => {
      expect(changes(scaleSteps(full(2, ['web-r2']), 'web', 3))).toEqual([
        'web-r3 waits',
        'web=3',
        expect.stringMatching(/^Warning {2}FailedScheduling {2}pod\/web-r3 /),
      ]);
    });

    it('leaves waiting replicas alone on a restart', () => {
      const steps = restartSteps(full(2, ['web-r2']), 'web');
      expect(steps.some((step) => 'slug' in step && step.slug === 'web-r2')).toBe(false);
    });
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
