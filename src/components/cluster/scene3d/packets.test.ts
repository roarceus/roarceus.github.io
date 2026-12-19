import { Mesh, PerspectiveCamera, Scene, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';

import { freeArea } from '@/lib/scene/insets';
import { createClock } from '@/lib/scene/motion';
import type { PacketPlan } from '@/lib/scene/packets';

import { createPackets, viewBottom } from './packets';

import type { MeshBasicMaterial } from 'three';

const COLORS = { packet: '#000001', heartbeat: '#000002', gold: '#000003' };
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
  const packets = createPackets(scene, { clock, idle }, COLORS);
  const meshes = () => scene.children.filter((child): child is Mesh => child instanceof Mesh);
  const material = (mesh: Mesh | undefined) => mesh?.material as MeshBasicMaterial;
  return { clock, idle, packets, meshes, material };
}

describe('createPackets', () => {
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

  it('flies a heartbeat in its own color, fainter from a cordoned node, not counted as a packet', () => {
    const { clock, idle, packets, meshes, material } = setup();
    packets.beat(BEAT);
    packets.beat({ ...BEAT, faint: true });
    // Idle motion, on its own clock: it never makes the loop draw every frame (#307).
    expect(clock.active()).toBe(false);
    expect(packets.count()).toMatchObject({ sent: 0, flying: 0, heartbeats: 2 });
    const [live, faint] = meshes();
    expect(material(live).color.getHexString()).toBe('000002');
    expect(material(faint).opacity).toBeLessThan(material(live).opacity);
    idle.step(0);
    expect(idle.step(900)).toBe(false);
    expect(packets.count().heartbeats).toBe(0);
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

describe('viewBottom', () => {
  const camera = (y: number, z: number, lookAt: [number, number, number]) => {
    const view = new PerspectiveCamera(38, 1.6, 0.1, 500);
    view.position.set(0, y, z);
    view.lookAt(...lookAt);
    view.updateMatrixWorld();
    return view;
  };

  const box = { width: 1600, height: 1000 };
  const whole = freeArea(box, { top: 0, right: 0, bottom: 0, left: 0 });

  it('stays clear of the open cards: left of the details, above the terminal', () => {
    const view = camera(27, 35, [0, 0, 0]);
    const at = viewBottom(view, box, freeArea(box, { top: 0, right: 400, bottom: 300, left: 0 }));
    if (!at) throw new Error('no point');
    const seen = new Vector3(...at).project(view);
    expect(((seen.x + 1) / 2) * box.width).toBeCloseTo(600, 3);
    expect(((1 - seen.y) / 2) * box.height).toBeCloseTo(700 * 0.925, 3);
  });

  it('finds the ground under the bottom middle of the view, toward the terminal', () => {
    const at = viewBottom(camera(27, 35, [0, 0, 0]), box, whole);
    if (!at) throw new Error('no point');
    expect(at[0]).toBeCloseTo(0, 5);
    expect(at[1]).toBeCloseTo(0.6, 5);
    // Nearer the camera than what it looks at, still in front of it.
    expect(at[2]).toBeGreaterThan(0);
    expect(at[2]).toBeLessThan(35);
  });

  it('follows the camera: a view of a far node starts there, not at the front edge', () => {
    const at = viewBottom(camera(15, -10, [8, 0, -25]), box, whole);
    if (!at) throw new Error('no point');
    expect(at[2]).toBeLessThan(-10);
    expect(at[0]).toBeGreaterThan(0);
  });

  it('gives up when the bottom of the view never meets the ground', () => {
    expect(viewBottom(camera(1, 10, [0, 20, -10]), box, whole)).toBeUndefined();
  });
});
