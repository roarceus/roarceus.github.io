import { Color, DataTexture, Mesh, Scene, Sprite, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';

import type { Vec3 } from '@/lib/scene/layout';
import { createClock } from '@/lib/scene/motion';
import type { PacketPlan } from '@/lib/scene/packets';

import { createPackets } from './packets';

import type { MeshBasicMaterial, Object3D } from 'three';

const COLORS = {
  packet: '#000001',
  gold: '#000003',
  shipLight: '#000004',
  hutLight: '#000005',
  lighthouseIron: '#000006',
};
const HOPS: PacketPlan['flights'][number]['hops'] = [
  { from: [0, 0, 10], to: [0, 1, 0], ms: 300 },
  { from: [0, 1, 0], to: [-2, 1, -1], ms: 200 },
];
const plan = (more: Partial<PacketPlan> = {}): PacketPlan => ({
  flights: [{ hops: HOPS, after: 0 }],
  pulses: [],
  ...more,
});
const BEAT = { node: 'acme', hop: { from: [5, 1, 5], to: [0, 2.9, 0], ms: 900 }, faint: false } as const;

function setup() {
  const scene = new Scene();
  const clock = createClock({ reduced: () => false });
  const idle = createClock({ reduced: () => false });
  let ship: Vec3 = [0, 0, 10];
  const packets = createPackets(scene, { clock, idle }, COLORS, new DataTexture(), () => ship);
  const sail = (to: Vec3) => {
    ship = to;
  };
  const meshes = () => scene.children.filter((child): child is Mesh => child instanceof Mesh);
  const material = (mesh: Mesh | undefined) => mesh?.material as MeshBasicMaterial;
  return { scene, clock, idle, packets, meshes, material, sail };
}

describe('createPackets', () => {
  it('has all it will ever draw in the scene from the start, hidden, for its shaders to be made with the rest (#383)', () => {
    const { scene, packets, meshes } = setup();
    /** What three.js picks a program by, for these. */
    const kind = (part: Object3D) => {
      const { type, transparent, vertexColors, side } = (part as Object3D & { material: MeshBasicMaterial })
        .material;
      return [type, transparent, vertexColors, side, part.receiveShadow].join();
    };
    const ready = new Set<string>();
    scene.traverse((part) => {
      if (part instanceof Mesh || part instanceof Sprite) ready.add(kind(part));
    });
    expect(scene.children.every(({ visible }) => !visible)).toBe(true);
    packets.beat(BEAT);
    packets.beat({ ...BEAT, faint: true });
    packets.send(plan({ pulses: [{ at: [0, 0, 0], after: 0, tone: 'gold' }] }));
    expect(meshes()).toHaveLength(4);
    for (const mesh of meshes())
      mesh.traverse((part) => {
        expect(ready).toContain(kind(part));
      });
    packets.dispose();
    expect(scene.children).toEqual([]);
  });

  it('flies a dot along its hops, then removes it', () => {
    const { clock, packets, meshes } = setup();
    packets.send(plan());
    expect(packets.count()).toMatchObject({ sent: 1, flying: 1 });
    clock.step(0);
    expect(meshes()[0]?.position.toArray()).toEqual([0, 0, 10]);
    clock.step(300);
    expect(meshes()[0]?.position.toArray()).toEqual([0, 1, 0]);
    expect(clock.step(500)).toBe(false);
    expect(meshes()).toHaveLength(0);
    expect(packets.count()).toMatchObject({ sent: 1, flying: 0 });
  });

  it('brings a reply back to the ship where it is now, though it sailed since (#310)', () => {
    const { clock, packets, meshes, sail } = setup();
    const back = { from: [-2, 1, -1], to: [0, 0, 10], ms: 300, home: true } as const;
    packets.send(
      plan({ flights: [{ hops: [...HOPS, { ...back, from: [-2, 1, -1], to: [0, 0, 10] }], after: 0 }] }),
    );
    clock.step(0);
    sail([20, 0, 10]);
    clock.step(799.999);
    expect(meshes()[0]?.position.x).toBeCloseTo(20, 1);
    expect(meshes()[0]?.position.z).toBeCloseTo(10, 1);
  });

  it("gives a request the concept's soft glow, and a heartbeat's gull none (#310)", () => {
    const { packets, meshes } = setup();
    packets.send(plan());
    packets.beat(BEAT);
    const [request, beat] = meshes();
    expect(request?.children[0]).toBeInstanceOf(Sprite);
    expect(beat?.children.some((child) => child instanceof Sprite)).toBe(false);
  });

  it('keeps a later dot hidden until it leaves, and counts one command', () => {
    const { clock, packets, meshes } = setup();
    packets.send(
      plan({
        flights: [
          { hops: HOPS, after: 0 },
          { hops: HOPS, after: 400 },
        ],
      }),
    );
    expect(packets.count()).toMatchObject({ sent: 1, flying: 1 });
    clock.step(0);
    clock.step(399);
    expect(meshes().map((dot) => dot.visible)).toEqual([true, false]);
    clock.step(401);
    expect(meshes().map((dot) => dot.visible)).toEqual([true, true]);
    clock.step(900);
    expect(packets.count().flying).toBe(0);
  });

  it('pulses a hex ring on the ground that grows 6x a second and fades out over 1.2 s', () => {
    const { clock, packets, meshes, material } = setup();
    packets.send({ flights: [], pulses: [{ at: [3, 0.5, 4], after: 100, tone: 'gold' }] });
    const [ring] = meshes();
    clock.step(0);
    expect(ring?.visible).toBe(false);
    expect(packets.count()).toMatchObject({ flying: 0, pulses: 1 });
    clock.step(700);
    expect(ring?.visible).toBe(true);
    expect(ring?.position.toArray()).toEqual([3, 0.5, 4]);
    expect(ring?.scale.x).toBeCloseTo(4.6);
    expect(material(ring).opacity).toBeCloseTo(0.5);
    expect(material(ring).color.getHexString()).toBe('000003');
    expect(clock.step(1300)).toBe(false);
    expect(meshes()).toHaveLength(0);
    expect(packets.count().pulses).toBe(0);
  });

  it('keeps at most 4 commands in flight: a fifth drops the oldest', () => {
    const { packets, meshes } = setup();
    for (let i = 0; i < 5; i++) packets.send(plan());
    expect(packets.count()).toMatchObject({ sent: 5, flying: 4 });
    expect(meshes()).toHaveLength(4);
  });

  it('counts nothing for a command that sends nothing', () => {
    const { clock, packets } = setup();
    packets.send({ flights: [], pulses: [] });
    expect(packets.count()).toMatchObject({ sent: 0, flying: 0 });
    expect(clock.active()).toBe(false);
  });

  it('sends a heartbeat by gull, fainter from a cordoned node, not counted as a packet', () => {
    const { clock, idle, packets, meshes, material } = setup();
    packets.beat(BEAT);
    packets.beat({ ...BEAT, faint: true });
    // Idle motion, on its own clock: it never makes the loop draw every frame (#307).
    expect(clock.active()).toBe(false);
    expect(packets.count()).toMatchObject({ sent: 0, flying: 0, heartbeats: 2 });
    const [live, faint] = meshes();
    // Its message is green: the node is healthy.
    const paint = live?.geometry.getAttribute('color');
    const blues = Array.from({ length: paint?.count ?? 0 }, (_, i) => paint?.getZ(i));
    expect(blues).toContain(Math.fround(new Color(COLORS.hutLight).b));
    expect(material(faint).opacity).toBeLessThan(material(live).opacity);
    idle.step(0);
    expect(idle.step(900)).toBe(false);
    expect(packets.count().heartbeats).toBe(0);
  });

  it('flies the gull nose first, out of the hut and into the lamp (#311)', () => {
    const { idle, packets, meshes } = setup();
    packets.beat(BEAT);
    const [gull] = meshes();
    if (!gull) throw new Error('gull');
    idle.step(0);
    const small = gull.scale.x;
    idle.step(300);
    const from = gull.position.clone();
    const nose = gull.getWorldDirection(new Vector3());
    expect(gull.scale.x).toBe(1);
    expect(small).toBeLessThan(0.1);
    idle.step(400);
    expect(gull.position.clone().sub(from).normalize().dot(nose)).toBeGreaterThan(0.98);
    idle.step(899);
    expect(gull.scale.x).toBeLessThan(0.1);
  });

  it('flaps to climb, both wings alike, then glides', () => {
    const { idle, packets, meshes } = setup();
    packets.beat({ ...BEAT, hop: { ...BEAT.hop, ms: 4500 } });
    const wings: Object3D[] = meshes()[0]?.children ?? [];
    expect(wings).toHaveLength(2);
    const lifts = (from: number, to: number) => {
      const seen: number[] = [];
      for (let at = from; at < to; at += 50) {
        idle.step(at);
        expect(wings[0]?.rotation.z).toBe(wings[1]?.rotation.z);
        seen.push(wings[0]?.rotation.z ?? 0);
      }
      return Math.max(...seen) - Math.min(...seen);
    };
    expect(lifts(0, 1300)).toBeGreaterThan(0.8);
    expect(lifts(2300, 4400)).toBe(0);
  });

  it('clear drops every dot and ring at once (reduced motion turned on)', () => {
    const { clock, idle, packets, meshes } = setup();
    packets.send(plan({ pulses: [{ at: [0, 0.5, 0], after: 500, tone: 'packet' }] }));
    packets.beat(BEAT);
    packets.clear();
    expect(meshes()).toHaveLength(0);
    expect(packets.count()).toMatchObject({ flying: 0, heartbeats: 0, pulses: 0 });
    expect([clock.active(), idle.active()]).toEqual([false, false]);
  });

  it('frees its geometries and materials on dispose, and a ring its own material when it ends', () => {
    const { clock, packets, meshes, material } = setup();
    packets.send({ flights: [], pulses: [{ at: [0, 0.5, 0], after: 0, tone: 'gold' }] });
    const ended = vi.spyOn(material(meshes()[0]), 'dispose');
    clock.step(0);
    clock.step(1200);
    expect(ended).toHaveBeenCalledOnce();

    packets.send(plan({ pulses: [{ at: [0, 0.5, 0], after: 500, tone: 'gold' }] }));
    packets.beat(BEAT);
    const freed = meshes().flatMap((mesh) => [
      vi.spyOn(mesh.geometry, 'dispose'),
      vi.spyOn(material(mesh), 'dispose'),
    ]);
    packets.dispose();
    expect(meshes()).toHaveLength(0);
    for (const spy of freed) expect(spy).toHaveBeenCalled();
  });
});
