import type { Step } from '@/lib/commands/types';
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

/** One packet through `stops`, then a wait until it lands, as the concept awaits each `send`. */
const hop = (...stops: Route['dots'][number]['stops']): Step[] => [
  { kind: 'route', route: { dots: [{ stops, after: 0 }], pulses: [] } },
  { kind: 'wait', ms: (stops.length - 1) * HOP_MS },
];

/**
 * `delete pod <slug>` (inventory §6): the pod goes Terminating and shrinks; a request reaches the
 * apiserver, which asks the controller-manager, then the scheduler, then the pod's kubelet; the pod grows
 * back as ContainerCreating and is Running 900 ms later, even if it was Completed. The command checked
 * that the pod is on a Ready node.
 */
export function deleteSteps(snapshot: ClusterSnapshot, slug: string): Step[] {
  const node = snapshot.projects.find((project) => project.slug === slug)?.node ?? '';
  return [
    { kind: 'select', selection: { kind: 'pod', name: slug } },
    { kind: 'phase', slug, phase: 'Terminating' },
    { kind: 'size', slug, size: GONE },
    ...hop('kubectl', 'apiserver', 'etcd', 'apiserver'),
    ...hop('apiserver', 'controller-manager', 'apiserver'),
    ...hop('apiserver', 'scheduler', 'apiserver'),
    ...hop('apiserver', `kubelet/${node}`),
    { kind: 'size', slug, size: 1 },
    { kind: 'phase', slug, phase: 'ContainerCreating' },
    { kind: 'wait', ms: CREATING_MS },
    { kind: 'phase', slug, phase: 'Running' },
    {
      kind: 'print',
      lines: [
        { text: `pod "${slug}" deleted`, tone: 'warn' },
        { text: `${slug}   Terminating > ContainerCreating > Running`, tone: 'ok' },
        { text: 'the controller recreated it: self-healing', tone: 'muted' },
      ],
    },
  ];
}

/**
 * `chaos start` (inventory §6): the camera glides to the pod and it goes CrashLoopBackOff (red, shaking
 * while motion is allowed). Nothing waits: the pill and `get pods` follow the game's state.
 */
export const chaosSteps = (slug: string): Step[] => [
  { kind: 'select', selection: { kind: 'pod', name: slug } },
  { kind: 'phase', slug, phase: 'CrashLoopBackOff' },
];
