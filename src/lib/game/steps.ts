import type { Line, Step } from '@/lib/commands/types';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { NODE_PODS } from '@/lib/scene/clones';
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
/** The same for a new replica (the concept's). */
const SCALE_MS = 700;
/** How long a replica scaled away takes to shrink before it goes (#257): the scene eases most of it. */
const SHRINK_MS = 600;

/** One packet through `stops`, then a wait until it lands, as the concept awaits each `send`. */
const hop = (...stops: Route['dots'][number]['stops']): Step[] => [
  { kind: 'route', route: { dots: [{ stops, after: 0 }], pulses: [] } },
  { kind: 'wait', ms: (stops.length - 1) * HOP_MS },
];

/** The concept's `request()`: kubectl to the apiserver, which writes to etcd. */
const request = () => hop('kubectl', 'apiserver', 'etcd', 'apiserver');

/**
 * What delete and restart share: select `slug`; `pods` go Terminating and shrink; the packets; they grow
 * back as ContainerCreating and are Running `ms` later (even if they were Completed).
 */
function recreate(slug: string, pods: string[], packets: Step[], ms: number): Step[] {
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
  ];
}

/** `delete pod`'s steps for one pod, without its final lines. */
function recreatePod(snapshot: ClusterSnapshot, slug: string): Step[] {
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
  );
}

/** A recreated pod's summary line. */
const recovered = (slug: string): Line => ({
  text: `${slug}   Terminating > ContainerCreating > Running`,
  tone: 'ok',
});

/**
 * `delete pod <slug>` (inventory §6): the pod goes Terminating and shrinks; a request reaches the
 * apiserver, which asks the controller-manager, then the scheduler, then the pod's kubelet; the pod grows
 * back as ContainerCreating and is Running 900 ms later. The command checked that the pod is on a Ready
 * node.
 */
export const deleteSteps = (snapshot: ClusterSnapshot, slug: string): Step[] => [
  ...recreatePod(snapshot, slug),
  {
    kind: 'print',
    lines: [
      { text: `pod "${slug}" deleted`, tone: 'warn' },
      recovered(slug),
      { text: 'the controller recreated it: self-healing', tone: 'muted' },
    ],
  },
];

/**
 * Several pods deleted at once (#256: Self-heal's field selector, `delete pod a b c`): each pod's
 * `delete pod` steps, one pod after another in the order given, then one summary line per pod. The
 * command checked that each pod is on a Ready node.
 */
export const healSteps = (snapshot: ClusterSnapshot, slugs: readonly string[]): Step[] => [
  ...slugs.flatMap((slug) => recreatePod(snapshot, slug)),
  {
    kind: 'print',
    lines: [
      ...slugs.map(recovered),
      { text: `the controller recreated ${slugs.length === 1 ? 'it' : 'them'}: self-healing`, tone: 'muted' },
    ],
  },
];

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
  return [
    ...recreate(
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
    ),
    {
      kind: 'print',
      lines: [
        { text: `deployment.apps/${slug} restarted`, tone: 'ok' },
        { text: `${slug}   1/1   Running`, tone: 'ok' },
        { text: 'badge unlocked: survived chaos', tone: 'warn' },
      ],
    },
  ];
}

/**
 * `scale deploy/<slug> --replicas=<n>` (inventory §6): one request, then each new clone gets a packet
 * apiserver, scheduler, apiserver, kubelet and appears on the next free slot as ContainerCreating,
 * Running 700 ms later; the concept starts the next packet meanwhile, so that wait splits the packet's.
 * A node full at `NODE_PODS` adds nothing more, after the packet that found it full, and prints a
 * FailedScheduling line for each replica left out (#274). Then the node is
 * selected (the camera glides). Going down (#257) selects the node first, then takes the newest clones
 * down one at a time as `delete pod` does: Terminating, a shrink, then gone, with a line each. `snapshot`
 * is the live one, and the command checked that the pod is an original on a Ready node.
 */
export function scaleSteps(snapshot: ClusterSnapshot, slug: string, count: number): Step[] {
  const node = snapshot.projects.find((project) => project.slug === slug)?.node ?? '';
  const have = 1 + snapshot.projects.filter((project) => project.cloneOf === slug).length;
  let room = NODE_PODS - (snapshot.nodes.find((each) => each.name === node)?.pods.length ?? NODE_PODS);
  const steps: Step[] = [...request()];
  const packet = hop('apiserver', 'scheduler', 'apiserver', `kubelet/${node}`);
  let creating: string | undefined;
  for (let i = have + 1; i <= count; i++) {
    const [route, landed] = packet;
    if (route) steps.push(route);
    if (creating !== undefined && landed?.kind === 'wait') {
      steps.push(
        { kind: 'wait', ms: SCALE_MS },
        { kind: 'phase', slug: creating, phase: 'Running' },
        { kind: 'wait', ms: landed.ms - SCALE_MS },
      );
    } else if (landed) steps.push(landed);
    creating = undefined;
    if (room <= 0) {
      // kubectl accepts the scale; each replica left out gets its FailedScheduling event (#274).
      // The scheduler checks a cordoned node first (unschedulable), then the replica's node affinity.
      const others = snapshot.nodes.filter((each) => each.name !== node);
      const cordoned = others.filter((each) => each.cordoned).length;
      const reasons = [
        '1 Too many pods',
        ...(others.length > cordoned
          ? [`${String(others.length - cordoned)} node(s) didn't match Pod's node affinity/selector`]
          : []),
        ...(cordoned > 0 ? [`${String(cordoned)} node(s) were unschedulable`] : []),
      ].join(', ');
      for (let left = i; left <= count; left++) {
        const text = `Warning  FailedScheduling  pod/${slug}-r${String(left)}  0/${String(snapshot.nodes.length)} nodes are available: ${reasons}.`;
        steps.push({ kind: 'print', lines: [{ text, tone: 'warn' }], join: true });
      }
      break;
    }
    room -= 1;
    creating = `${slug}-r${String(i)}`;
    // The phase first, so the clone shows up ContainerCreating, never its original's phase.
    steps.push(
      { kind: 'phase', slug: creating, phase: 'ContainerCreating' },
      { kind: 'replicas', slug, count: i },
    );
  }
  const select: Step = { kind: 'select', selection: { kind: 'node', name: node } };
  if (count < have) {
    steps.push(select);
    for (let i = have; i > count; i--) {
      const clone = `${slug}-r${String(i)}`;
      steps.push(
        { kind: 'phase', slug: clone, phase: 'Terminating' },
        { kind: 'size', slug: clone, size: GONE },
        { kind: 'wait', ms: SHRINK_MS },
        { kind: 'replicas', slug, count: i - 1 },
        { kind: 'print', lines: [{ text: `pod "${clone}" deleted`, tone: 'warn' }], join: true },
      );
    }
    return steps;
  }
  steps.push(select);
  if (creating !== undefined) {
    steps.push({ kind: 'wait', ms: SCALE_MS }, { kind: 'phase', slug: creating, phase: 'Running' });
  }
  return steps;
}
