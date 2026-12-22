import { resourceOf } from '@/lib/commands/get';
import { findComponent, KUBE_SYSTEM } from '@/lib/commands/kube-system';
import type { CommandResult } from '@/lib/commands/types';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import type { ParsedCommand } from '@/lib/parser/parse';

import { arcAt, type SceneLayout, type Vec3 } from './layout';
import { DECK } from './places';

import type { Component, Route, Stop } from './route';

export type { Route } from './route';

/**
 * Packets, pulses, and heartbeats (ADR 0007, exceptions 6 and 7): where a command's packets go and when.
 * Pure: no three.js, no DOM, so every route is unit-tested.
 *
 * Each hop is a real API call. A read goes kubectl, apiserver, etcd, and back, and the object it names
 * pulses when the reply lands; `logs` and `exec` reach a kubelet; commands kubectl answers by itself send
 * nothing. The table with the reasons is in the concept gap audit, §8.
 */

/** What reached the scene: a command that ran, or the contact form's submit. */
export type SceneRequest =
  { command: ParsedCommand; result: CommandResult } | { apply: 'created' | 'rejected' };

export interface Hop {
  from: Vec3;
  to: Vec3;
  /** In milliseconds. */
  ms: number;
  /** Ends at the ship, wherever that is by then (#310). */
  home?: boolean;
}

export interface PacketPlan {
  flights: { hops: Hop[]; after: number }[];
  pulses: { at: Vec3; after: number; tone: 'gold' | 'packet' }[];
}

/** The concept's pace: every hop takes the same time, however long. */
export const HOP_MS = 420;
/** At most this many commands' packets fly at once; a new one drops the oldest. */
export const MAX_IN_FLIGHT = 4;
/**
 * One kubelet at a time reports in, by gull, so with today's nodes each does about every 45 s (Kubernetes: 10). Slower
 * than the real ones on purpose: it never ends, so it must not distract (#311).
 */
export const HEARTBEAT = { every: 6500, ms: 4500 } as const;

/** Between pulses (the concept's), and between streamed log lines (as the terminal prints them). */
const STEP = { achievements: 350, updates: 300, lines: 120 };

const CONTROL_PLANE = 'control-plane';
const READ: Stop[] = ['kubectl', 'apiserver', 'etcd', 'apiserver', 'kubectl'];
const APISERVER_ONLY: Stop[] = ['kubectl', 'apiserver', 'kubectl'];
const through = (node: string): Stop[] => ['kubectl', 'apiserver', `kubelet/${node}`, 'apiserver', 'kubectl'];

const NOTHING: Route = { dots: [], pulses: [] };
const single = (stops: Stop[], keys: string[] = [], step = 0): Route => ({
  dots: [{ stops, after: 0 }],
  pulses: keys.map((key, i) => ({ key, after: (stops.length - 1) * HOP_MS + i * step })),
});

/** The apiserver health-checks the other three at once. */
const HEALTH_CHECKS: Route = {
  dots: [
    { stops: ['kubectl', 'apiserver'], after: 0 },
    ...(['scheduler', 'controller-manager', 'etcd'] as const).map((component) => ({
      stops: ['apiserver', component, 'apiserver'] satisfies Stop[],
      after: HOP_MS,
    })),
    { stops: ['apiserver', 'kubectl'], after: 3 * HOP_MS },
  ],
  pulses: [],
};

/** kubectl refuses most mistakes by itself; these got an answer from the cluster. */
function errorRoute(message: string): Route {
  if (/resource type "|Metrics API|host assigned/.test(message)) return single(APISERVER_ONLY);
  return message.startsWith('Error from server') ? single(READ) : NOTHING;
}

const updateKeys = ({ updates }: ClusterSnapshot) =>
  updates.map(({ node }) => (node === undefined ? CONTROL_PLANE : `node:${node}`));

/** The key of the object a `get` names. */
function keyOf(plural = '', name: string, inKubeSystem: boolean): string {
  if (plural === 'nodes' && name === CONTROL_PLANE) return CONTROL_PLANE;
  const kind = plural === 'projects' ? 'pod' : plural.replace(/s$/, '');
  const component = kind === 'pod' && inKubeSystem ? findComponent(name) : undefined;
  return component ? `component:${component.name}` : `${kind}:${name}`;
}

function getRoute({ args, flags }: ParsedCommand, snapshot: ClusterSnapshot): Route {
  const [type = '', name] = args;
  const plural = resourceOf(type);
  if (plural === 'componentstatuses') return HEALTH_CHECKS;
  if (name !== undefined) return single(READ, [keyOf(plural, name, flags.n === KUBE_SYSTEM)]);
  if (plural === 'achievements') {
    const earned = snapshot.achievements.filter(({ node }) => node !== undefined);
    return single(
      READ,
      earned.map(({ id }) => `achievement:${id}`),
      STEP.achievements,
    );
  }
  return plural === 'events' ? single(READ, updateKeys(snapshot), STEP.updates) : single(READ);
}

function logsRoute(result: CommandResult, snapshot: ClusterSnapshot): Route {
  const route = single(through(CONTROL_PLANE), updateKeys(snapshot), STEP.updates);
  if (result.kind !== 'lines' || !result.stream) return route;
  const lines = result.lines.map((_, i) => ({
    stops: [`kubelet/${CONTROL_PLANE}`, 'apiserver', 'kubectl'] satisfies Stop[],
    after: 4 * HOP_MS + i * STEP.lines,
  }));
  return { ...route, dots: [...route.dots, ...lines] };
}

function execRoute({ args, flags }: ParsedCommand, snapshot: ClusterSnapshot): Route {
  // `-it <pod>`: the parser gives the pod to the flag.
  const pod = (typeof flags.it === 'string' ? flags.it : (args[0] ?? '')).replace(/^pods?\//, '');
  const node = snapshot.projects.find(({ slug }) => slug === pod)?.node;
  return single(node === undefined ? APISERVER_ONLY : through(node));
}

export function routeOf(request: SceneRequest, snapshot: ClusterSnapshot): Route {
  if ('apply' in request) return single(request.apply === 'created' ? READ : APISERVER_ONLY);
  const { command, result } = request;
  if (command.program !== 'kubectl' || command.flags.help !== undefined) return NOTHING;
  // Inside a pod the cluster is out of sight: only `exec` (into the pod, or another) sends a packet.
  if (result.pod !== undefined && command.verb !== 'exec') return NOTHING;
  if (result.kind === 'error') return errorRoute(result.message);
  switch (command.verb) {
    case 'exec':
      return execRoute(command, snapshot);
    case 'get':
      return getRoute(command, snapshot);
    case 'describe':
      return single(READ, result.kind === 'detail' ? [`${result.target.kind}:${result.target.name}`] : []);
    case 'logs':
      return logsRoute(result, snapshot);
    case 'about':
    case 'cluster-info':
      return single(READ);
    case 'version':
    case 'top':
      return single(APISERVER_ONLY);
    default:
      return NOTHING;
  }
}

/** kubectl is the visitor's ship (#310): requests leave from this far over it, the concept's, and come back there. */
const OVER_SHIP = 5;
export const kubectlPoint = ([x, y, z]: Vec3): Vec3 => [x, y + OVER_SHIP, z];

/**
 * How high a packet stops at each part (#309), the concept's: the lighthouse's lamp room, over the tanks, the top
 * of the mast, and over the ring.
 */
const PORT: Record<Component, number> = {
  apiserver: 18,
  etcd: 7.6,
  scheduler: 7.8,
  'controller-manager': 5,
};
const PULSE_HEIGHT = DECK + 0.3;

const above = ([x, , z]: Vec3, y: number): Vec3 => [x, y, z];

function stopAt(layout: SceneLayout, stop: Stop, kubectl: Vec3): Vec3 {
  if (stop === 'kubectl') return kubectl;
  const { controlPlane, nodes } = layout;
  if (stop.startsWith('kubelet/')) {
    const node = nodes.find(({ name }) => `kubelet/${name}` === stop);
    return node?.kubelet ?? controlPlane.kubelet;
  }
  const component = stop as Component;
  const at = controlPlane.components.find(({ name }) => name.replace('kube-', '').startsWith(component));
  const [x, , z] = at?.position ?? controlPlane.position;
  return [x, PORT[component], z];
}

/** The ground under an object; an award pulses its whole node, as in the concept. */
function pulseAt({ nodes, pods, markers, controlPlane }: SceneLayout, key: string): Vec3 | undefined {
  const at = key.indexOf(':');
  const name = key.slice(at + 1);
  const nodeAt = (wanted: string | undefined) => nodes.find((node) => node.name === wanted)?.position;
  const find = (): Vec3 | undefined => {
    switch (key.slice(0, Math.max(0, at))) {
      case 'node':
        return nodeAt(name);
      case 'pod':
        return pods.find(({ slug }) => slug === name)?.position;
      case 'component':
        return controlPlane.components.find((component) => component.name === name)?.position;
      case 'certificate':
        return markers.find(({ id }) => id === name)?.position;
      case 'achievement':
        return nodeAt(markers.find(({ id }) => id === name)?.node);
      default:
        return key === CONTROL_PLANE ? controlPlane.position : undefined;
    }
  };
  const found = find();
  return found && above(found, PULSE_HEIGHT);
}

/** Puts a route in the scene. `kubectl` is where the ship is as the command runs. */
export function packetPlan(layout: SceneLayout, { dots, pulses }: Route, kubectl: Vec3): PacketPlan {
  return {
    flights: dots.map(({ stops, after }) => {
      const points = stops.map((stop) => stopAt(layout, stop, kubectl));
      return {
        after,
        hops: points.slice(1).map((to, i) => ({
          from: points[i] ?? to,
          to,
          ms: HOP_MS,
          ...(stops[i + 1] === 'kubectl' && { home: true }),
        })),
      };
    }),
    pulses: pulses.flatMap(({ key, after }) => {
      const at = pulseAt(layout, key);
      return at ? [{ at, after, tone: key === CONTROL_PLANE ? ('packet' as const) : ('gold' as const) }] : [];
    }),
  };
}

/** When a route's first dot reaches the scheduler, in ms, or undefined when none passes it: its arrow spins (#309). */
export function schedulerAt({ dots }: Route): number | undefined {
  const times = dots.flatMap(({ stops, after }) => {
    const at = stops.indexOf('scheduler');
    return at < 0 ? [] : [after + at * HOP_MS];
  });
  return times.length > 0 ? Math.min(...times) : undefined;
}

/** How long the scheduler's arrow turns: the concept's spin, which slows to a stop in about this long. */
export const SPIN_MS = 1250;

/**
 * The arrow's one turn, as a tween on the motion clock: still until the packet reaches it `delay` ms in, then once
 * around, slowing as it goes. `share` takes the tween's linear progress and says how much of the turn is done.
 */
export function schedulerSpin(delay: number): { duration: number; share: (k: number) => number } {
  const duration = delay + SPIN_MS;
  return {
    duration,
    share: (k) => {
      const t = Math.min(1, Math.max(0, (k * duration - delay) / SPIN_MS));
      return 1 - (1 - t) ** 2;
    },
  };
}

/**
 * Where a packet is `elapsed` ms after it left: on its hop's arc, at the last stop once done. `home` is where the ship
 * is now, which a reply follows.
 */
export function packetAt(hops: readonly Hop[], elapsed: number, home?: Vec3): Vec3 {
  let left = elapsed;
  let end: Vec3 = [0, 0, 0];
  for (const hop of hops) {
    end = (hop.home ? home : undefined) ?? hop.to;
    if (left < hop.ms) return arcAt(hop.from, end, left / hop.ms);
    left -= hop.ms;
  }
  return end;
}

/** Every kubelet's report to the apiserver, in turn (no `node` is the control plane's); a cordoned node's kubelet still reports, fainter. */
export function heartbeats(layout: SceneLayout): { node: string | undefined; hop: Hop; faint: boolean }[] {
  const to = stopAt(layout, 'apiserver', [0, 0, 0]);
  const beat = (node: string | undefined, faint: boolean) => ({
    node,
    hop: { from: stopAt(layout, `kubelet/${node ?? CONTROL_PLANE}`, [0, 0, 0]), to, ms: HEARTBEAT.ms },
    faint,
  });
  return [beat(undefined, false), ...layout.nodes.map((node) => beat(node.name, node.cordoned))];
}
