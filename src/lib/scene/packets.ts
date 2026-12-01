import type { Selection } from '@/lib/commands/types';

import { arcAt, type SceneLayout, type Vec3 } from './layout';

/**
 * Packets and heartbeats (stage-4 design doc §9, 4c): where a command's packet goes and how long each
 * hop takes. Pure: no three.js, no DOM, so the routes and timing are unit-tested.
 *
 * A packet leaves kubectl (the scene's front edge, toward the terminal), visits the apiserver and etcd,
 * comes back to the apiserver, and for a describe of something on a node goes on to that node's kubelet.
 * Control plane objects stay there. The target pulses once on arrival.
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
}

/** At most this many packets fly at once; a new one finishes the oldest at once. */
export const MAX_IN_FLIGHT = 4;

/** Each live kubelet's dot to the apiserver: every 5 s, 700 ms, starts spread over 300 ms. */
export const HEARTBEAT = { every: 5000, ms: 700, spread: 300 } as const;

/** Hop timing: 180 to 400 ms by length, so a describe takes about 1.2 to 1.6 s. */
const HOP = { min: 180, max: 400, base: 150, perUnit: 30 };
/** The pulse on arrival: how much the target grows at its peak. */
const PULSE = 0.12;

const distance = (a: Vec3, b: Vec3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

export function hopMs(from: Vec3, to: Vec3): number {
  return Math.round(Math.min(HOP.max, Math.max(HOP.min, HOP.base + HOP.perUnit * distance(from, to))));
}

export const totalMs = (hops: readonly Hop[]): number => hops.reduce((sum, hop) => sum + hop.ms, 0);

/** Where kubectl sits: the middle of the scene's front edge, a step past the nearest platform. */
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

/** The target's key if the scene has it, and the node whose kubelet it reaches through. */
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

export function packetPlan(layout: SceneLayout, target: Selection | undefined): PacketPlan {
  const apiserver = componentAt(layout, 'kube-apiserver');
  const stops: Vec3[] = [kubectlPoint(layout), apiserver, componentAt(layout, 'etcd'), apiserver];
  const found = target === undefined ? undefined : find(layout, target);
  const kubelet = layout.nodes.find((node) => node.name === found?.node)?.kubelet;
  if (kubelet) stops.push(kubelet);
  const hops = stops.slice(1).map((to, i) => {
    const from = stops[i] ?? to;
    return { from, to, ms: hopMs(from, to) };
  });
  return { hops, arrive: found?.key };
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
