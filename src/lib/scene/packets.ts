import type { Selection } from '@/lib/commands/types';

import { arcAt, type SceneLayout, type Vec3 } from './layout';

/**
 * Packets and heartbeats (stage-4 design doc §9, 4c): where a command's packet goes and how long each
 * hop takes. Pure: no three.js, no DOM, so the routes and timing are unit-tested.
 *
 * A describe's packet leaves the object it names (a node, pod, component, or marker), checks in with
 * the apiserver, which reads etcd, and comes back to the object, which pulses as it lands. That reads
 * well on a portfolio: what you clicked visibly talks to the control plane. (A real describe starts
 * at kubectl and never reaches the object; we chose the look over the letter, 2026-12-01.) A command
 * with no target leaves from kubectl, the bottom of the view toward the terminal, and returns there.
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
 * Where kubectl sits for a command with no target when the view's bottom can't be found (the camera
 * looking over the horizon): the middle of the scene's front edge, a step past the nearest platform.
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

const sameAs = (a: Vec3, b: Vec3) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

/** Packets leave from just above an object, so the dot never starts inside its mesh. */
const LIFT = { node: 0.9, pod: 0.3, marker: 0.5 };

/** Where a packet leaves from and returns to for `target`, if the scene has it. */
function origin(layout: SceneLayout, target: Selection): Vec3 | undefined {
  switch (target.kind) {
    case 'node': {
      const node = layout.nodes.find((n) => n.name === target.name);
      return node && [node.position[0], LIFT.node, node.position[2]];
    }
    case 'pod': {
      const pod = layout.pods.find((p) => p.slug === target.name);
      return pod && [pod.position[0], pod.position[1] + pod.size / 2 + LIFT.pod, pod.position[2]];
    }
    case 'component':
      return layout.controlPlane.components.some((c) => c.name === target.name)
        ? componentAt(layout, target.name)
        : undefined;
    case 'certificate':
    case 'achievement': {
      const marker = layout.markers.find((m) => m.kind === target.kind && m.id === target.name);
      return marker && [marker.position[0], marker.position[1] + LIFT.marker, marker.position[2]];
    }
    default:
      return undefined;
  }
}

/** `kubectl` is where a packet with no target leaves and returns: the scene passes the view's bottom. */
export function packetPlan(
  layout: SceneLayout,
  target: Selection | undefined,
  kubectl: Vec3 = kubectlPoint(layout),
): PacketPlan {
  const apiserver = componentAt(layout, 'kube-apiserver');
  const etcd = componentAt(layout, 'etcd');
  const from = target === undefined ? undefined : origin(layout, target);
  const start = from ?? kubectl;
  // The apiserver and etcd talk to each other directly; nothing visits the same stop twice in a row.
  const stops: Vec3[] = sameAs(start, apiserver)
    ? [apiserver, etcd, apiserver]
    : sameAs(start, etcd)
      ? [etcd, apiserver, etcd]
      : [start, apiserver, etcd, apiserver, start];
  const hops = stops.slice(1).map((to, i) => {
    const prev = stops[i] ?? to;
    return { from: prev, to, ms: hopMs(prev, to) };
  });
  return { hops, arrive: from && target ? `${target.kind}:${target.name}` : undefined };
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
