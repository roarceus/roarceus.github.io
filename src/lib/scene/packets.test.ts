import { describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';

import { sceneLayout, type Vec3 } from './layout';
import {
  HEARTBEAT,
  heartbeats,
  hopMs,
  kubectlPoint,
  packetAt,
  packetPlan,
  pulseScale,
  totalMs,
} from './packets';

const layout = sceneLayout(SNAPSHOT);
/** Packets stop just above a component, so the dot never hides inside its mesh. */
const component = (name: string): Vec3 => {
  const found = layout.controlPlane.components.find((c) => c.name.startsWith(name));
  if (!found) throw new Error(name);
  const [x, y, z] = found.position;
  return [x, y + 1.3, z];
};
const apiserver = component('kube-apiserver');
const etcd = component('etcd');
const kubelet = (name: string) => {
  const found = layout.nodes.find((node) => node.name === name);
  if (!found) throw new Error(name);
  return found.kubelet;
};
const stops = (hops: { from: Vec3; to: Vec3 }[]) => [hops[0]?.from, ...hops.map((hop) => hop.to)];

describe('kubectlPoint', () => {
  it('sits on the front edge (toward the camera and the terminal), past every platform', () => {
    const [x, , z] = kubectlPoint(layout);
    expect(x).toBe(0);
    const front = Math.max(...layout.nodes.map((node) => node.position[2] + node.radius));
    expect(z).toBeGreaterThan(front);
  });
});

describe('hopMs', () => {
  it('takes 180 to 400 ms, longer for longer hops', () => {
    expect(hopMs([0, 0, 0], [0, 0, 0])).toBe(180);
    expect(hopMs([0, 0, 0], [100, 0, 0])).toBe(400);
    const short = hopMs(apiserver, etcd);
    const long = hopMs(apiserver, kubelet('mastercontrol'));
    expect(short).toBeGreaterThan(180);
    expect(long).toBeGreaterThan(short);
    expect(long).toBeLessThan(400);
  });
});

describe('packetPlan', () => {
  const kubectl = kubectlPoint(layout);
  const round = [kubectl, apiserver, etcd, apiserver, kubectl];

  it('goes kubectl, apiserver, etcd, apiserver, and back to kubectl for a get, pulsing nothing', () => {
    const plan = packetPlan(layout, undefined);
    expect(stops(plan.hops)).toEqual(round);
    expect(plan.arrive).toBeUndefined();
    expect(plan.ack).toBeUndefined();
  });

  it('starts and ends where it is told (the bottom of the current view)', () => {
    const origin: Vec3 = [3, 0.6, 4];
    const plan = packetPlan(layout, undefined, origin);
    expect(stops(plan.hops)).toEqual([origin, apiserver, etcd, apiserver, origin]);
  });

  it("never visits a kubelet (describe reads the apiserver), but the pod's kubelet acks on arrival", () => {
    const pod = layout.pods.find((p) => p.node === 'mastercontrol');
    if (!pod) throw new Error('pod');
    const plan = packetPlan(layout, { kind: 'pod', name: pod.slug });
    expect(stops(plan.hops)).toEqual(round);
    expect(plan.arrive).toBe(`pod:${pod.slug}`);
    expect(plan.ack).toEqual({ from: kubelet('mastercontrol'), to: apiserver });
  });

  it("has a node's own kubelet ack a describe of the node", () => {
    const plan = packetPlan(layout, { kind: 'node', name: 'northeastern' });
    expect(plan.arrive).toBe('node:northeastern');
    expect(plan.ack).toEqual({ from: kubelet('northeastern'), to: apiserver });
  });

  it("has the earning node's kubelet ack an achievement", () => {
    const earned = sceneLayout({
      ...SNAPSHOT,
      achievements: SNAPSHOT.achievements.map((award) => ({ ...award, node: 'northeastern' })),
    });
    const marker = earned.markers.find((m) => m.kind === 'achievement');
    if (!marker) throw new Error('achievement');
    const plan = packetPlan(earned, { kind: 'achievement', name: marker.id });
    expect(plan.arrive).toBe(`achievement:${marker.id}`);
    expect(plan.ack?.from).toEqual(kubelet('northeastern'));
  });

  it('sends no ack from a cordoned era (its kubelet sends no heartbeats either)', () => {
    const cordoned = sceneLayout({
      ...SNAPSHOT,
      nodes: SNAPSHOT.nodes.map((node) => ({ ...node, cordoned: true })),
    });
    const plan = packetPlan(cordoned, { kind: 'node', name: 'northeastern' });
    expect(plan.arrive).toBe('node:northeastern');
    expect(plan.ack).toBeUndefined();
  });

  it('pulses components, certificates, and unscheduled pods with no ack', () => {
    const unscheduled = layout.pods.find((p) => p.node === undefined);
    if (!unscheduled) throw new Error('unscheduled');
    for (const target of [
      { kind: 'component' as const, name: 'etcd-control-plane' },
      { kind: 'certificate' as const, name: 'cka' },
      { kind: 'pod' as const, name: unscheduled.slug },
    ]) {
      const plan = packetPlan(layout, target);
      expect(stops(plan.hops)).toEqual(round);
      expect(plan.arrive).toBe(`${target.kind}:${target.name}`);
      expect(plan.ack).toBeUndefined();
    }
  });

  it('pulses nothing for the contact form or an unknown name', () => {
    expect(packetPlan(layout, { kind: 'contact', name: 'sohan' }).arrive).toBeUndefined();
    const missing = packetPlan(layout, { kind: 'pod', name: 'nope' });
    expect(missing.arrive).toBeUndefined();
    expect(missing.ack).toBeUndefined();
  });

  it('times each hop by its length: a round trip takes about 1.2 to 1.6 s', () => {
    const plan = packetPlan(layout, { kind: 'node', name: 'mastercontrol' });
    for (const hop of plan.hops) expect(hop.ms).toBe(hopMs(hop.from, hop.to));
    expect(totalMs(plan.hops)).toBeGreaterThanOrEqual(1200);
    expect(totalMs(plan.hops)).toBeLessThanOrEqual(1600);
  });
});

describe('packetAt', () => {
  const plan = packetPlan(layout, { kind: 'node', name: 'mastercontrol' });

  it('starts at kubectl, ends back there, and passes each stop on time', () => {
    expect(packetAt(plan.hops, 0)).toEqual(kubectlPoint(layout));
    expect(packetAt(plan.hops, totalMs(plan.hops))).toEqual(kubectlPoint(layout));
    expect(packetAt(plan.hops, totalMs(plan.hops) + 50)).toEqual(kubectlPoint(layout));
    const first = plan.hops[0]?.ms ?? 0;
    expect(packetAt(plan.hops, first)).toEqual(apiserver);
  });

  it('rises above both ends mid-hop, higher on longer hops', () => {
    const [first, second] = plan.hops;
    if (!first || !second) throw new Error('hops');
    const longPeak = packetAt(plan.hops, first.ms / 2)[1];
    const shortPeak = packetAt(plan.hops, first.ms + second.ms / 2)[1];
    expect(longPeak).toBeGreaterThan(Math.max(first.from[1], first.to[1]));
    expect(shortPeak).toBeGreaterThan(Math.max(second.from[1], second.to[1]));
    expect(longPeak).toBeGreaterThan(shortPeak);
  });
});

describe('heartbeats', () => {
  it('sends one dot per live kubelet to the apiserver, starts spread over 300 ms', () => {
    const beats = heartbeats(layout);
    const live = layout.nodes.filter((node) => !node.cordoned);
    expect(beats.map((beat) => beat.from)).toEqual(live.map((node) => node.kubelet));
    for (const beat of beats) expect(beat.to).toEqual(apiserver);
    expect(beats[0]?.delay).toBe(0);
    expect(Math.max(...beats.map((beat) => beat.delay))).toBeLessThanOrEqual(HEARTBEAT.spread);
    expect(new Set(beats.map((beat) => beat.delay)).size).toBe(beats.length);
  });

  it('sends none from cordoned eras', () => {
    const cordoned = sceneLayout({
      ...SNAPSHOT,
      nodes: SNAPSHOT.nodes.map((node) => ({ ...node, cordoned: true })),
    });
    expect(heartbeats(cordoned)).toEqual([]);
  });

  it('beats every 5 s, each dot flying 700 ms', () => {
    expect(HEARTBEAT).toMatchObject({ every: 5000, ms: 700, spread: 300 });
  });
});

describe('pulseScale', () => {
  it('grows to 1.12 halfway and settles back to exactly 1', () => {
    expect(pulseScale(0)).toBe(1);
    expect(pulseScale(0.5)).toBeCloseTo(1.12);
    expect(pulseScale(1)).toBe(1);
  });
});
