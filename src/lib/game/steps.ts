import type { Line, Step } from '@/lib/commands/types';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import type { Route } from '@/lib/scene/route';

/**
 * A game command's sequence as timed steps (design §3, `Step` in `commands/types.ts`). A game command
 * returns its first lines and its steps, built by the pure functions here (Tasks 2 to 5); `run.ts` hands
 * them to the sequencer in `lib/state/game.ts`. Only the lazy game chunk builds steps, so nothing here
 * runs at startup.
 */

/**
 * `HOP_MS` in `lib/scene/packets.ts`, which imports the scene layout, so the game chunk keeps its own
 * copy; `steps.test.ts` checks the two agree.
 */
const HOP_MS = 420;
/** What a pod shrinks to while it goes (inventory §4). */
const GONE = 0.05;
/** From ContainerCreating to Running after a delete (the concept's). */
const CREATING_MS = 900;
/** The same after a rollout restart (the concept's). */
const RESTART_MS = 800;

/** One packet through `stops`, then a wait until it lands, as the concept awaits each `send`. */
const hop = (...stops: Route['dots'][number]['stops']): Step[] => [
  { kind: 'route', route: { dots: [{ stops, after: 0 }], pulses: [] } },
  { kind: 'wait', ms: (stops.length - 1) * HOP_MS },
];

/** The concept's `request()`: kubectl to the apiserver, which writes to etcd. */
const request = () => hop('kubectl', 'apiserver', 'etcd', 'apiserver');

/**
 * What delete and restart share: select `slug`; `pods` go Terminating and shrink; the packets; they grow
 * back as ContainerCreating and are Running `ms` later (even if they were Completed); the final lines.
 */
function recreate(slug: string, pods: string[], packets: Step[], ms: number, lines: Line[]): Step[] {
  return [
    { kind: 'select', selection: { kind: 'pod', name: slug } },
    ...pods.flatMap((pod): Step[] => [
      { kind: 'phase', slug: pod, phase: 'Terminating' },
      { kind: 'size', slug: pod, size: GONE },
    ]),
    ...packets,
    ...pods.flatMap((pod): Step[] => [
      { kind: 'size', slug: pod, size: 1 },
      { kind: 'phase', slug: pod, phase: 'ContainerCreating' },
    ]),
    { kind: 'wait', ms },
    ...pods.map((pod): Step => ({ kind: 'phase', slug: pod, phase: 'Running' })),
    { kind: 'print', lines },
  ];
}

/**
 * `delete pod <slug>` (inventory §6): the pod goes Terminating and shrinks; a request reaches the
 * apiserver, which asks the controller-manager, then the scheduler, then the pod's kubelet; the pod grows
 * back as ContainerCreating and is Running 900 ms later. The command checked that the pod is on a Ready
 * node.
 */
export function deleteSteps(snapshot: ClusterSnapshot, slug: string): Step[] {
  const node = snapshot.projects.find((project) => project.slug === slug)?.node ?? '';
  return recreate(
    slug,
    [slug],
    [
      ...request(),
      ...hop('apiserver', 'controller-manager', 'apiserver'),
      ...hop('apiserver', 'scheduler', 'apiserver'),
      ...hop('apiserver', `kubelet/${node}`),
    ],
    CREATING_MS,
    [
      { text: `pod "${slug}" deleted`, tone: 'warn' },
      { text: `${slug}   Terminating > ContainerCreating > Running`, tone: 'ok' },
      { text: 'the controller recreated it: self-healing', tone: 'muted' },
    ],
  );
}

/**
 * `chaos start` (inventory §6): the camera glides to the pod and it goes CrashLoopBackOff (red, shaking
 * while motion is allowed). Nothing waits: the pill and `get pods` follow the game's state.
 */
export const chaosSteps = (slug: string): Step[] => [
  { kind: 'select', selection: { kind: 'pod', name: slug } },
  { kind: 'phase', slug, phase: 'CrashLoopBackOff' },
];

/**
 * `rollout restart deploy/<slug>` (inventory §6): the pod and every clone of it go Terminating and
 * shrink; the request reaches the apiserver, then one packet runs through the controller-manager and the
 * scheduler to the pod's kubelet; they grow back as ContainerCreating and are Running 800 ms later. The
 * badge line prints on every restart (design §4). `snapshot` is the live one, so it holds the clones.
 */
export function restartSteps(snapshot: ClusterSnapshot, slug: string): Step[] {
  const pods = snapshot.projects.filter((project) => project.slug === slug || project.cloneOf === slug);
  return recreate(
    slug,
    pods.map((pod) => pod.slug),
    [
      ...request(),
      ...hop(
        'apiserver',
        'controller-manager',
        'apiserver',
        'scheduler',
        'apiserver',
        `kubelet/${pods[0]?.node ?? ''}`,
      ),
    ],
    RESTART_MS,
    [
      { text: `deployment.apps/${slug} restarted`, tone: 'ok' },
      { text: `${slug}   1/1   Running`, tone: 'ok' },
      { text: 'badge unlocked: survived chaos', tone: 'warn' },
    ],
  );
}
