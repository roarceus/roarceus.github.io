import type { Selection } from '@/lib/commands/types';

import { arcAt, type SceneLayout, type Vec3 } from './layout';

/**
 * Packets and heartbeats (stage-4 design doc §9, 4c): where a command's packet goes and how long each
 * hop takes. Pure: no three.js, no DOM, so the routes and timing are unit-tested.
 *
 * A packet takes kubectl's real path: from kubectl (the bottom of the current view, toward the
 * terminal) to the apiserver, which reads etcd, and back to kubectl with the answer. A describe never
 * visits a kubelet (the apiserver answers it; kubelets are reached only for logs, exec, and
 * port-forward). When the answer lands the target pulses, and if it lives on a live node, that node's
 * kubelet sends the apiserver an extra heartbeat (an ack), so the node visibly takes part.
 */

export interface Hop {
  from: Vec3;
  to: Vec3;
  /** In milliseconds. */
  ms: number;
}

export interface PacketPlan {
  hops: Hop[];
  /** The object that pulses on arrival (`kind:name`, like the scene's keys), if the scene has it. */
  arrive: string | undefined;
  /** The extra heartbeat sent on arrival, from the target's node's kubelet, if that node is live. */
  ack: { from: Vec3; to: Vec3 } | undefined;
}

/** At most this many packets fly at once; a new one finishes the oldest at once. */
export const MAX_IN_FLIGHT = 4;

/** Each live kubelet's dot to the apiserver: every 5 s, 700 ms, starts spread over 300 ms. */
export const HEARTBEAT = { every: 5000, ms: 700, spread: 300 } as const;

/** Hop timing: 180 to 400 ms by length, so a round trip takes about 1.2 to 1.6 s. */
const HOP = { min: 180, max: 400, base: 150, perUnit: 30 };
/** The pulse on arrival: how much the target grows at its peak. */
const PULSE = 0.12;

const distance = (a: Vec3, b: Vec3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

export function hopMs(from: Vec3, to: Vec3): number {
  return Math.round(Math.min(HOP.max, Math.max(HOP.min, HOP.base + HOP.perUnit * distance(from, to))));
}

export const totalMs = (hops: readonly Hop[]): number => hops.reduce((sum, hop) => sum + hop.ms, 0);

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

/** How far above a component's center a packet stops, so the dot never hides inside its mesh. */
const PORT = 1.3;

function componentAt(layout: SceneLayout, prefix: string): Vec3 {
  const found = layout.controlPlane.components.find((component) => component.name.startsWith(prefix));
  const [x, y, z] = found?.position ?? layout.controlPlane.position;
  return [x, y + PORT, z];
}

/** The target's key if the scene has it, and the node it lives on. */
function find(layout: SceneLayout, target: Selection): { key: string; node: string | undefined } | undefined {
  const key = `${target.kind}:${target.name}`;
  switch (target.kind) {
    case 'node':
      return layout.nodes.some((node) => node.name === target.name) ? { key, node: target.name } : undefined;
    case 'pod': {
      const pod = layout.pods.find((p) => p.slug === target.name);
      return pod ? { key, node: pod.node } : undefined;
    }
    case 'component':
      return layout.controlPlane.components.some((c) => c.name === target.name)
        ? { key, node: undefined }
        : undefined;
    case 'certificate':
    case 'achievement': {
      const marker = layout.markers.find((m) => m.kind === target.kind && m.id === target.name);
      return marker ? { key, node: marker.node } : undefined;
    }
    default:
      return undefined;
  }
}

/** `kubectl` is where the packet leaves and returns: the scene passes the bottom of its view. */
export function packetPlan(
  layout: SceneLayout,
  target: Selection | undefined,
  kubectl: Vec3 = kubectlPoint(layout),
): PacketPlan {
  const apiserver = componentAt(layout, 'kube-apiserver');
  const stops: Vec3[] = [kubectl, apiserver, componentAt(layout, 'etcd'), apiserver, kubectl];
  const hops = stops.slice(1).map((to, i) => {
    const from = stops[i] ?? to;
    return { from, to, ms: hopMs(from, to) };
  });
  const found = target === undefined ? undefined : find(layout, target);
  const node = layout.nodes.find((n) => n.name === found?.node && !n.cordoned);
  return { hops, arrive: found?.key, ack: node ? { from: node.kubelet, to: apiserver } : undefined };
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

/** One heartbeat round: a dot from each live kubelet to the apiserver, starts spread evenly. */
export function heartbeats(layout: SceneLayout): { from: Vec3; to: Vec3; delay: number }[] {
  const apiserver = componentAt(layout, 'kube-apiserver');
  const live = layout.nodes.filter((node) => !node.cordoned);
  const step = live.length > 1 ? HEARTBEAT.spread / (live.length - 1) : 0;
  return live.map((node, i) => ({ from: node.kubelet, to: apiserver, delay: Math.round(i * step) }));
}

/** The arrival pulse's scale at progress `k` (0 to 1): up to 1.12 and back to exactly 1. */
export function pulseScale(k: number): number {
  return k <= 0 || k >= 1 ? 1 : 1 + PULSE * Math.sin(Math.PI * k);
}
