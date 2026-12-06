import { resourceOf } from '@/lib/commands/get';
import { findComponent, KUBE_SYSTEM } from '@/lib/commands/kube-system';
import type { CommandResult } from '@/lib/commands/types';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import type { ParsedCommand } from '@/lib/parser/parse';

import { arcAt, type SceneLayout, type Vec3 } from './layout';

/**
 * Packets, pulses, and heartbeats (ADR 0007, exceptions 6 and 7): where a command's packets go and when.
 * Pure: no three.js, no DOM, so every route is unit-tested.
 *
 * Each hop is a real API call. A read goes kubectl, apiserver, etcd, and back, and the object it names
 * pulses when the reply lands; `logs` and `exec` reach a kubelet; commands kubectl answers by itself send
 * nothing. The table with the reasons is in the concept gap audit, §8.
 */

type Component = 'apiserver' | 'etcd' | 'scheduler' | 'controller-manager';
type Stop = 'kubectl' | Component | `kubelet/${string}`;

/** What reached the scene: a command that ran, or the contact form's submit. */
export type SceneRequest =
  { command: ParsedCommand; result: CommandResult } | { apply: 'created' | 'rejected' };

/** Dots and pulses with when each starts, in milliseconds after the command. */
export interface Route {
  dots: { stops: Stop[]; after: number }[];
  /** An object's key (`pod:asktrace`), or `control-plane`. */
  pulses: { key: string; after: number }[];
}

export interface Hop {
  from: Vec3;
  to: Vec3;
  /** In milliseconds. */
  ms: number;
}

export interface PacketPlan {
  flights: { hops: Hop[]; after: number }[];
  pulses: { at: Vec3; after: number; tone: 'gold' | 'packet' }[];
}

/** The concept's pace: every hop takes the same time, however long. */
export const HOP_MS = 420;
/** At most this many commands' packets fly at once; a new one drops the oldest. */
export const MAX_IN_FLIGHT = 4;
/** One kubelet at a time reports in, so with today's nodes each does about every 13 s (Kubernetes: 10). */
export const HEARTBEAT = { every: 1800, ms: 900 } as const;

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
  if (message.startsWith('Error from server')) return single(READ);
  return /resource type "|Metrics API|host assigned/.test(message) ? single(APISERVER_ONLY) : NOTHING;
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

/**
 * Where kubectl sits when the view's bottom can't be found (the camera looking over the horizon): the
 * middle of the scene's front edge, a step past the nearest platform.
 */
export function kubectlPoint(layout: SceneLayout): Vec3 {
  const front = Math.max(
    layout.controlPlane.position[2] + layout.controlPlane.radius,
    ...layout.nodes.map((node) => node.position[2] + node.radius),
  );
  return [0, 0.6, front + 1];
}

/** How far above a component's center a packet stops (the concept's), so the dot never hides in it. */
const PORT: Record<Component, number> = {
  apiserver: 1.35,
  etcd: 0.7,
  scheduler: 0.9,
  'controller-manager': 0.4,
};
const KUBELET_PORT = 1;
const PULSE_HEIGHT = 0.5;

const above = ([x, , z]: Vec3, y: number): Vec3 => [x, y, z];

function stopAt(layout: SceneLayout, stop: Stop, kubectl: Vec3): Vec3 {
  if (stop === 'kubectl') return kubectl;
  const { controlPlane, nodes } = layout;
  if (stop.startsWith('kubelet/')) {
    const node = nodes.find(({ name }) => `kubelet/${name}` === stop);
    return above(node?.kubelet ?? controlPlane.kubelet, KUBELET_PORT);
  }
  const component = stop as Component;
  const at = controlPlane.components.find(({ name }) => name.replace('kube-', '').startsWith(component));
  const [x, y, z] = at?.position ?? controlPlane.position;
  return [x, Math.round((y + PORT[component]) * 100) / 100, z];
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

/** Puts a route in the scene. `kubectl` is the bottom of the current view. */
export function packetPlan(
  layout: SceneLayout,
  { dots, pulses }: Route,
  kubectl: Vec3 = kubectlPoint(layout),
): PacketPlan {
  return {
    flights: dots.map(({ stops, after }) => {
      const points = stops.map((stop) => stopAt(layout, stop, kubectl));
      return {
        after,
        hops: points.slice(1).map((to, i) => ({ from: points[i] ?? to, to, ms: HOP_MS })),
      };
    }),
    pulses: pulses.flatMap(({ key, after }) => {
      const at = pulseAt(layout, key);
      return at ? [{ at, after, tone: key === CONTROL_PLANE ? ('packet' as const) : ('gold' as const) }] : [];
    }),
  };
}

/** Where a packet is `elapsed` ms after it left: on its hop's arc, at the last stop once done. */
export function packetAt(hops: readonly Hop[], elapsed: number): Vec3 {
  let left = elapsed;
  for (const hop of hops) {
    if (left < hop.ms) return arcAt(hop.from, hop.to, left / hop.ms);
    left -= hop.ms;
  }
  return hops.at(-1)?.to ?? [0, 0, 0];
}

/** Every kubelet's report to the apiserver, in turn; a cordoned node's kubelet still reports, fainter. */
export function heartbeats(layout: SceneLayout): { hop: Hop; faint: boolean }[] {
  const to = stopAt(layout, 'apiserver', [0, 0, 0]);
  const beat = (kubelet: Vec3, faint: boolean) => ({
    hop: { from: above(kubelet, KUBELET_PORT), to, ms: HEARTBEAT.ms },
    faint,
  });
  return [
    beat(layout.controlPlane.kubelet, false),
    ...layout.nodes.map((node) => beat(node.kubelet, node.cordoned)),
  ];
}
