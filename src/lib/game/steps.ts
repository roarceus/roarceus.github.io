import type { Line, Step } from '@/lib/commands/types';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { NODE_PODS } from '@/lib/scene/clones';
import { LIFT_MS } from '@/lib/scene/lift';
import type { Route, Stop } from '@/lib/scene/route';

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
/** What a pod shrinks to on the 2D map while it goes (inventory §4); in 3D the crane takes it away. */
const GONE = 0.05;
/** From ContainerCreating to Running: the crane sets the pod down, then the concept's pause (#308). */
const CREATING_MS = LIFT_MS.in + 350;
/** The same for a replica that the crane lifts off the barge. */
const FROM_BARGE_MS = LIFT_MS.barge + 350;
/** How long a replica scaled away from the barge takes to go: the crane leaves it. */
const SHRINK_MS = 600;

/** One packet through `stops`, then a wait until it lands, as the concept awaits each `send`. */
const hop = (...stops: Route['dots'][number]['stops']): Step[] => [
  { kind: 'route', route: { dots: [{ stops, after: 0 }], pulses: [] } },
  { kind: 'wait', ms: (stops.length - 1) * HOP_MS },
];

/** The concept's `request()`: kubectl to the apiserver, which writes to etcd. */
const request = () => hop('kubectl', 'apiserver', 'etcd', 'apiserver');

/**
 * A pod goes Terminating and the crane lifts it out while `meanwhile` plays, which takes at least as long;
 * then it's back as ContainerCreating, and Running once the crane set it down (even if it was Completed).
 */
const replace = (slug: string, meanwhile: Step[]): Step[] => [
  { kind: 'phase', slug, phase: 'Terminating' },
  { kind: 'size', slug, size: GONE },
  ...meanwhile,
  { kind: 'size', slug, size: 1 },
  { kind: 'phase', slug, phase: 'ContainerCreating' },
  { kind: 'wait', ms: CREATING_MS },
  { kind: 'phase', slug, phase: 'Running' },
];

/** `delete pod`'s steps for one pod, without its final lines. */
function recreatePod(snapshot: ClusterSnapshot, slug: string): Step[] {
  const node = snapshot.projects.find((project) => project.slug === slug)?.node ?? '';
  return [
    { kind: 'select', selection: { kind: 'pod', name: slug } },
    ...replace(slug, [
      ...request(),
      ...hop('apiserver', 'controller-manager', 'apiserver'),
      ...hop('apiserver', 'scheduler', 'apiserver'),
      ...hop('apiserver', `kubelet/${node}`),
    ]),
  ];
}

/** A recreated pod's summary line. */
const recovered = (slug: string): Line => ({
  text: `${slug}   Terminating > ContainerCreating > Running`,
  tone: 'ok',
});

/**
 * `delete pod <slug>` (inventory §6): the pod goes Terminating and its island's crane lifts it out (#308); a
 * request reaches the apiserver, which asks the controller-manager, then the scheduler, then the pod's kubelet;
 * the crane sets it down again as ContainerCreating, then it's Running. The command checked that the pod is on a
 * Ready node.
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

/** The camera's glide (`GLIDE_MS` in `scene3d/motion.ts`, which only the scene loads), and a moment to see the pod well. */
export const LOOK_MS = 1350;

/**
 * `chaos start` (inventory §6): the camera glides to the pod and it goes CrashLoopBackOff (red, with
 * smoke). Nothing waits: the pill and `get pods` follow the game's state. With `lines` the visitor watches it break
 * (#367): it does so once the camera is there, and only then do they print.
 */
export const chaosSteps = (slug: string, lines?: Line[]): Step[] => [
  { kind: 'select', selection: { kind: 'pod', name: slug } },
  ...(lines ? [{ kind: 'wait', ms: LOOK_MS } as const] : []),
  { kind: 'phase', slug, phase: 'CrashLoopBackOff' },
  ...(lines ? [{ kind: 'print', lines, join: true } as const] : []),
];

/**
 * `rollout restart deploy/<slug>` (inventory §6): the request reaches the apiserver, then one packet runs
 * through the controller-manager and the scheduler to the pod's kubelet, while the pod is replaced as in
 * `delete pod`; then each clone of it is, one at a time, since an island has one crane (#308). The badge line
 * prints on every restart (design §4). `snapshot` is the live one, so it holds the clones; one that waits for
 * room has nothing to restart (#280).
 */
export function restartSteps(snapshot: ClusterSnapshot, slug: string): Step[] {
  const pods = snapshot.projects.filter(
    (project) => (project.slug === slug || project.cloneOf === slug) && project.node !== undefined,
  );
  const first = [
    ...request(),
    ...hop(
      'apiserver',
      'controller-manager',
      'apiserver',
      'scheduler',
      'apiserver',
      `kubelet/${pods[0]?.node ?? ''}`,
    ),
  ];
  return [
    { kind: 'select', selection: { kind: 'pod', name: slug } },
    ...pods.flatMap((pod, i) => replace(pod.slug, i === 0 ? first : [{ kind: 'wait', ms: LIFT_MS.out }])),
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
 * Why a replica pinned to `node` has none, as kubectl's FailedScheduling event says it (#274). The
 * scheduler checks a cordoned node first (unschedulable), then the replica's node affinity.
 */
export function noRoom(snapshot: ClusterSnapshot, node: string): string {
  const others = snapshot.nodes.filter((each) => each.name !== node);
  const cordoned = others.filter((each) => each.cordoned).length;
  const reasons = [
    '1 Too many pods',
    ...(others.length > cordoned
      ? [`${String(others.length - cordoned)} node(s) didn't match Pod's node affinity/selector`]
      : []),
    ...(cordoned > 0 ? [`${String(cordoned)} node(s) were unschedulable`] : []),
  ].join(', ');
  return `0/${String(snapshot.nodes.length)} nodes are available: ${reasons}.`;
}

/** A pod's event, under the command's output. */
const event = (text: string, tone: 'warn' | 'ok'): Step => ({
  kind: 'print',
  lines: [{ text, tone }],
  join: true,
});

/**
 * `scale deploy/<slug> --replicas=<n>` (inventory §6): one request, then each new clone gets a packet
 * apiserver, scheduler, apiserver, kubelet and the crane sets it on the next free slot as ContainerCreating,
 * then it's Running (#308); the next packet flies meanwhile.
 * On a node full at `NODE_PODS` the packet stops at the scheduler, and the clone waits in the queue as
 * Pending, with a FailedScheduling line (#274, #280). Then the node is selected (the camera glides).
 * Going down (#257) selects the node first, then takes the newest clones down one at a time as
 * `delete pod` does: Terminating, lifted out, then gone, with a line each. Waiting clones are always a
 * deployment's newest, so they go first, as a ReplicaSet deletes them. Each slot that frees goes to the
 * oldest clone waiting for the node, with a packet and a Scheduled line. `snapshot` is the live one, and
 * the command checked that the pod is an original on a Ready node.
 */
export function scaleSteps(snapshot: ClusterSnapshot, slug: string, count: number): Step[] {
  const nodeOf = (name: string | undefined) =>
    snapshot.projects.find((project) => project.slug === name)?.node ?? '';
  const node = nodeOf(slug);
  const have = 1 + snapshot.projects.filter((project) => project.cloneOf === slug).length;
  const select: Step = { kind: 'select', selection: { kind: 'node', name: node } };
  const steps: Step[] = [...request()];
  /** The clone that is ContainerCreating, until the crane set it down. */
  let creating: string | undefined;
  const running = (): Step[] =>
    creating === undefined
      ? []
      : [
          // Only going down frees room, for the ones on the barge.
          { kind: 'wait', ms: count < have ? FROM_BARGE_MS : LIFT_MS.in },
          { kind: 'phase', slug: creating, phase: 'Running' },
        ];
  /** A clone's packet; the one before it turns Running on the way. */
  const send = (...stops: Stop[]) => {
    const [route, landed] = hop('apiserver', 'scheduler', 'apiserver', ...stops);
    if (route) steps.push(route);
    if (landed?.kind === 'wait') {
      // A lift takes longer than the packet.
      steps.push(...(creating === undefined ? [landed] : running()));
    }
    creating = undefined;
  };

  if (count < have) {
    steps.push(select);
    const queue = snapshot.unscheduled.filter((pod) => pod.cloneOf !== undefined);
    let free = 0;
    for (let i = have; i > count; i--) {
      const clone = `${slug}-r${String(i)}`;
      const onBarge = queue.some((pod) => pod.slug === clone);
      if (!onBarge) free += 1;
      steps.push(
        { kind: 'phase', slug: clone, phase: 'Terminating' },
        { kind: 'size', slug: clone, size: GONE },
        { kind: 'wait', ms: onBarge ? SHRINK_MS : LIFT_MS.out },
        { kind: 'replicas', slug, count: i - 1 },
        event(`pod "${clone}" deleted`, 'warn'),
      );
    }
    const next = queue.filter((pod) => pod.cloneOf !== slug && nodeOf(pod.cloneOf) === node);
    for (const pod of next.slice(0, free)) {
      send(`kubelet/${node}`);
      creating = pod.slug;
      steps.push(
        { kind: 'phase', slug: creating, phase: 'ContainerCreating' },
        { kind: 'queue', slug: creating, waiting: false },
        event(
          `Normal  Scheduled  pod/${creating}  Successfully assigned projects/${creating} to ${node}`,
          'ok',
        ),
      );
    }
    return [...steps, ...running()];
  }

  let room = NODE_PODS - (snapshot.nodes.find((each) => each.name === node)?.pods.length ?? NODE_PODS);
  for (let i = have + 1; i <= count; i++) {
    const clone = `${slug}-r${String(i)}`;
    if (room <= 0) {
      send();
      // In the queue first, so the clone never shows on the full node.
      steps.push(
        { kind: 'queue', slug: clone, waiting: true },
        { kind: 'replicas', slug, count: i },
        event(`Warning  FailedScheduling  pod/${clone}  ${noRoom(snapshot, node)}`, 'warn'),
      );
      continue;
    }
    room -= 1;
    send(`kubelet/${node}`);
    creating = clone;
    // The phase first, so the clone shows up ContainerCreating, never its original's phase.
    steps.push(
      { kind: 'phase', slug: clone, phase: 'ContainerCreating' },
      { kind: 'replicas', slug, count: i },
    );
  }
  return [...steps, select, ...running()];
}
