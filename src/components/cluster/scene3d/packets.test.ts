import { Mesh, Object3D, PerspectiveCamera, Scene } from 'three';
import { describe, expect, it, vi } from 'vitest';

import type { Vec3 } from '@/lib/scene/layout';
import { createClock } from '@/lib/scene/motion';
import type { PacketPlan } from '@/lib/scene/packets';

import { createPackets, viewBottom } from './packets';

const plan = (arrive?: string, ack?: PacketPlan['ack']): PacketPlan => ({
  hops: [
    { from: [0, 0, 10], to: [0, 1, 0], ms: 300 },
    { from: [0, 1, 0], to: [-2, 1, -1], ms: 200 },
  ],
  arrive,
  ack,
});
const quick = (arrive: string): PacketPlan => ({
  hops: [{ from: [0, 0, 0], to: [1, 0, 0], ms: 10 }],
  arrive,
  ack: undefined,
});

function setup() {
  const scene = new Scene();
  const clock = createClock({ reduced: () => false });
  const pod = new Object3D();
  const node = new Object3D();
  const roots = new Map<string, Object3D>([
    ['pod:a', pod],
    ['node:n', node],
  ]);
  const packets = createPackets(scene, clock, { color: '#5b8def', roots });
  const dots = () => scene.children.filter((child): child is Mesh => child instanceof Mesh);
  return { scene, clock, pod, node, packets, dots };
}

describe('createPackets', () => {
  it('flies one packet along its hops, then removes it and pulses the target once', () => {
    const { clock, pod, packets, dots } = setup();
    packets.send(plan('pod:a'));
    expect(packets.count()).toMatchObject({ sent: 1, flying: 1 });
    expect(dots()).toHaveLength(1);
    clock.step(0);
    expect(dots()[0]?.position.toArray()).toEqual([0, 0, 10]);
    clock.step(300);
    expect(dots()[0]?.position.toArray()).toEqual([0, 1, 0]);
    expect(clock.step(500)).toBe(true); // the pulse starts on the next frame
    expect(dots()).toHaveLength(0);
    expect(packets.count()).toMatchObject({ sent: 1, flying: 0, pulses: 1 });
    clock.step(510);
    clock.step(660);
    expect(pod.scale.x).toBeCloseTo(1.12, 2);
    expect(clock.step(810)).toBe(false);
    expect(pod.scale.x).toBe(1);
    expect(packets.count().pulses).toBe(0);
  });

  it('keeps at most 4 in flight: a fifth finishes the oldest at once (with its pulse)', () => {
    const { clock, node, packets, dots } = setup();
    packets.send(plan('node:n'));
    for (let i = 0; i < 3; i++) packets.send(plan());
    clock.step(0);
    packets.send(plan());
    expect(packets.count()).toMatchObject({ sent: 5, flying: 4, pulses: 1 });
    expect(dots()).toHaveLength(4);
    clock.step(10);
    clock.step(160);
    expect(node.scale.x).toBeGreaterThan(1.1);
  });

  it("has the target's kubelet send an ack heartbeat when the answer lands", () => {
    const { clock, packets, dots } = setup();
    packets.send(plan('pod:a', { from: [5, 0.6, 5], to: [0, 1, 0] }));
    clock.step(0);
    clock.step(499);
    expect(packets.count().heartbeats).toBe(0);
    clock.step(500);
    expect(packets.count()).toMatchObject({ flying: 0, heartbeats: 1, pulses: 1 });
    clock.step(510);
    expect(dots()[0]?.position.toArray()).toEqual([5, 0.6, 5]);
    clock.step(1300);
    expect(packets.count().heartbeats).toBe(0);
  });

  it('pulses nothing for a get or a target the scene lacks', () => {
    const { clock, packets } = setup();
    packets.send(plan());
    packets.send(plan('pod:missing'));
    clock.step(0);
    clock.step(500);
    expect(packets.count()).toMatchObject({ flying: 0, pulses: 0 });
  });

  it("lands a pulse on the adapter's newer scale when the selection changes mid-pulse", () => {
    const { clock, pod, packets } = setup();
    packets.send(quick('pod:a'));
    clock.step(0);
    clock.step(10);
    clock.step(20);
    clock.step(100);
    pod.scale.setScalar(1.15); // the adapter grows the newly selected pod
    clock.step(200);
    clock.step(320);
    expect(pod.scale.x).toBe(1.15);
  });

  it('sends heartbeat dots hidden until their start, not counted as packets', () => {
    const { clock, packets, dots } = setup();
    const to: Vec3 = [0, 1, 0];
    packets.beat([
      { from: [5, 0.6, 5], to, delay: 0 },
      { from: [-5, 0.6, -5], to, delay: 300 },
    ]);
    expect(packets.count()).toMatchObject({ flying: 0, heartbeats: 2 });
    clock.step(0);
    clock.step(100);
    expect(dots().map((dot) => dot.visible)).toEqual([true, false]);
    clock.step(400);
    expect(dots().every((dot) => dot.visible)).toBe(true);
    expect(clock.step(1000)).toBe(false);
    expect(dots()).toHaveLength(0);
    expect(packets.count().heartbeats).toBe(0);
  });

  it('clear drops every packet, dot, and pulse at once (reduced motion turned on)', () => {
    const { clock, pod, packets, dots } = setup();
    packets.send(quick('pod:a'));
    clock.step(0);
    clock.step(10);
    clock.step(20);
    clock.step(170);
    packets.send(plan('pod:a'));
    packets.beat([{ from: [5, 0.6, 5], to: [0, 1, 0], delay: 0 }]);
    packets.clear();
    expect(dots()).toHaveLength(0);
    expect(pod.scale.x).toBe(1);
    expect(packets.count()).toMatchObject({ flying: 0, heartbeats: 0, pulses: 0 });
    expect(clock.active()).toBe(false);
  });

  it('shares one geometry and its materials, freed by dispose', () => {
    const { packets, dots } = setup();
    packets.send(plan());
    packets.send(plan());
    packets.beat([{ from: [5, 0.6, 5], to: [0, 1, 0], delay: 0 }]);
    const [a, b, beat] = dots();
    if (!a || !b || !beat) throw new Error('dots');
    expect(a.geometry).toBe(b.geometry);
    expect(beat.geometry).toBe(a.geometry);
    expect(a.material).toBe(b.material);
    const freed = [a.geometry, a.material, beat.material].map((resource) =>
      vi.spyOn(resource as { dispose: () => void }, 'dispose'),
    );
    packets.dispose();
    expect(dots()).toHaveLength(0);
    for (const spy of freed) expect(spy).toHaveBeenCalledOnce();
  });
});

describe('viewBottom', () => {
  const camera = (y: number, z: number, lookAt: [number, number, number]) => {
    const view = new PerspectiveCamera(38, 1.6, 0.1, 500);
    view.position.set(0, y, z);
    view.lookAt(...lookAt);
    view.updateMatrixWorld();
    return view;
  };

  it('finds the ground under the bottom middle of the view, toward the terminal', () => {
    const at = viewBottom(camera(27, 35, [0, 0, 0]));
    if (!at) throw new Error('no point');
    expect(at[0]).toBeCloseTo(0, 5);
    expect(at[1]).toBeCloseTo(0.6, 5);
    // Nearer the camera than what it looks at, still in front of it.
    expect(at[2]).toBeGreaterThan(0);
    expect(at[2]).toBeLessThan(35);
  });

  it('follows the camera: a view of a far node starts there, not at the front edge', () => {
    const at = viewBottom(camera(15, -10, [8, 0, -25]));
    if (!at) throw new Error('no point');
    expect(at[2]).toBeLessThan(-10);
    expect(at[0]).toBeGreaterThan(0);
  });

  it('gives up when the bottom of the view never meets the ground', () => {
    expect(viewBottom(camera(1, 10, [0, 20, -10]))).toBeUndefined();
  });
});
