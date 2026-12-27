import { Box3, BufferGeometry, Color, Material, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import type { PodPhase } from '@/lib/content/cluster';
import { $game, resetGame } from '@/lib/state/game';
import { $snapshot } from '@/lib/state/snapshot-loader';

import { createPicker } from './pick';
import { buildRoom, type Room, type RoomPalette } from './room';

import type { BufferAttribute, MeshStandardMaterial, Object3D, Mesh } from 'three';

const palette: RoomPalette = {
  running: '#000010',
  completed: '#000011',
  pending: '#000012',
  failed: '#000025',
  cfg: '#000013',
  sec: '#000014',
  packet: '#000015',
  trunk: '#000016',
  shipLight: '#000017',
  lighthouseIron: '#000018',
  lock: '#000019',
  roomWall: '#00001a',
  roomFrame: '#00001b',
  roomPlank: '#00001c',
  roomPlankDark: '#00001d',
  roomPallet: '#00001e',
  roomBoard: '#00001f',
  roomChalk: '#000020',
  roomSafe: '#000021',
  roomSafeDoor: '#000022',
  roomBand: '#000023',
  roomLink: '#000024',
};

const colorOf = (object: Object3D | undefined) =>
  `#${((object as Mesh | undefined)?.material as MeshStandardMaterial).color.getHexString()}`;

/** The colors painted on a mesh made of several parts. */
const paintsOf = (object: Object3D | undefined) => {
  const colors = (object as Mesh | undefined)?.geometry.getAttribute('color');
  return new Set(
    Array.from(
      { length: colors?.count ?? 0 },
      (_, i) => `#${new Color().fromBufferAttribute(colors as BufferAttribute, i).getHexString()}`,
    ),
  );
};

/** The pick roots by key. */
const byKey = (keys: Map<Object3D, string>) => new Map([...keys].map(([object, key]) => [key, object]));

describe('buildRoom', () => {
  it('picks the Service by the middle of its ring, where nothing is drawn (#266)', () => {
    const room = buildRoom('asktrace', palette, false);
    const ring = byKey(room.keys).get('room:service');
    if (!ring) throw new Error('no ring');
    ring.updateWorldMatrix(true, true);
    const middle = ring.getWorldPosition(new Vector3());
    const camera = new PerspectiveCamera(45, 1);
    camera.position.copy(ring.localToWorld(new Vector3(0, 0, 4)));
    camera.lookAt(middle);
    camera.updateMatrixWorld();
    const box = { left: 0, top: 0, width: 400, height: 400 };
    expect(createPicker(camera, () => room.keys)(200, 200, box)).toBe('room:service');
  });

  it('makes the container and four resources pickable, keyed room:<part>, at their spots', () => {
    const room = buildRoom('asktrace', palette, false);
    const roots = byKey(room.keys);
    expect([...roots.keys()]).toEqual([
      'room:container',
      'room:configmap',
      'room:secret',
      'room:service',
      'room:events',
    ]);
    expect(roots.get('room:secret')?.position.toArray()).toEqual([4.2, 1.15, -3.4]);
    expect(roots.get('room:container')?.position.toArray()).toEqual([0, 1.4, 0]);
    for (const root of roots.values()) expect(root.parent).toBe(room.group);
  });

  describe('the app box', () => {
    const paint = (phase: PodPhase) => {
      $game.set({ ...$game.get(), pods: { asktrace: { phase, size: 1 } } });
    };
    const hue = (color: string) => `#${new Color(color).multiplyScalar(0.8).getHexString()}`;
    beforeEach(() => {
      $snapshot.set({ status: 'ready', data: SNAPSHOT });
    });
    afterEach(resetGame);

    it('has the color the pod has outside, and changes with it (#362)', () => {
      const room = buildRoom('asktrace', palette, false);
      const box = byKey(room.keys).get('room:container');
      expect(colorOf(box)).toBe(hue(palette.completed));
      for (const [phase, color] of [
        ['CrashLoopBackOff', palette.failed],
        ['Terminating', palette.failed],
        ['ContainerCreating', palette.pending],
        ['Running', palette.running],
      ] as const) {
        paint(phase);
        expect(colorOf(box), phase).toBe(hue(color));
        expect(colorOf(byKey(buildRoom('asktrace', palette, false).keys).get('room:container')), phase).toBe(
          hue(color),
        );
      }
      room.dispose();
      paint('CrashLoopBackOff');
      expect(colorOf(box)).toBe(hue(palette.running));
    });
  });

  it('draws a board, a safe, a life ring, and a barrel with its logbook', () => {
    const roots = byKey(buildRoom('asktrace', palette, false).keys);
    const { trunk, roomBoard, roomChalk, roomSafe, roomSafeDoor, lock, shipLight, roomBand } = palette;
    expect(paintsOf(roots.get('room:configmap'))).toEqual(new Set([trunk, roomBoard, roomChalk]));
    expect(paintsOf(roots.get('room:secret'))).toEqual(new Set([roomSafe, roomSafeDoor, lock]));
    expect(paintsOf(roots.get('room:service'))).toEqual(new Set([shipLight, roomBand]));
    expect(paintsOf(roots.get('room:events'))).toEqual(
      new Set([palette.roomPlankDark, palette.lighthouseIron, shipLight]),
    );
  });

  it("takes a click in the Service ring's middle, which a finger or the pointer aims at", () => {
    const room = buildRoom('asktrace', palette, false);
    room.group.updateMatrixWorld(true);
    const service = byKey(room.keys).get('room:service');
    // Straight through the hole, from where the camera stands.
    const ray = new Raycaster(new Vector3(0, 4.4, 20), new Vector3(0, 0, -1));
    const hit = ray.intersectObjects([...room.keys.keys()], true)[0]?.object;
    let root = hit;
    while (root && !room.keys.has(root)) root = root.parent ?? undefined;
    expect(root).toBe(service);
  });

  it('casts shadows only when the scene has them', () => {
    const lit = byKey(buildRoom('a', palette, true).keys).get('room:container') as Mesh;
    const flat = byKey(buildRoom('a', palette, false).keys).get('room:container') as Mesh;
    expect(lit.castShadow).toBe(true);
    expect(flat.castShadow).toBe(false);
  });

  it('turns the life ring slowly, moves a dot along each link, and leaves the safe where it stands', () => {
    const room = buildRoom('asktrace', palette, false);
    const roots = byKey(room.keys);
    const dots = room.dots.map((dot) => dot.position.clone());
    const safe = roots.get('room:secret')?.rotation.y;
    expect(room.step(0.5, false)).toBe(true);
    expect(roots.get('room:service')?.rotation.z).toBeCloseTo(0.15);
    expect(roots.get('room:secret')?.rotation.y).toBe(safe);
    expect(room.dots).toHaveLength(4);
    room.dots.forEach((dot, i) => {
      expect(dot.visible).toBe(true);
      expect(dot.position.equals(dots[i] ?? new Vector3())).toBe(false);
    });
  });

  it('holds still with reduced motion: no turn and no dots', () => {
    const room = buildRoom('asktrace', palette, false);
    const roots = byKey(room.keys);
    expect(room.step(0.5, true)).toBe(false);
    expect(roots.get('room:service')?.rotation.z).toBe(0);
    for (const dot of room.dots) expect(dot.visible).toBe(false);
  });

  /** The container itself: its walls, floor, door, and pallet. */
  const shellOf = (room: Room) => room.group.getObjectByName('shell') as Mesh | undefined;

  it('stands in a container: a plank floor, folded walls, and an orange door frame (#311)', () => {
    const shell = shellOf(buildRoom('asktrace', palette, false));
    expect(paintsOf(shell)).toEqual(
      new Set([
        palette.roomPlank,
        palette.roomPlankDark,
        palette.roomWall,
        palette.roomFrame,
        palette.roomPallet,
        palette.shipLight,
      ]),
    );
    shell?.geometry.computeBoundingBox();
    const { min, max } = shell?.geometry.boundingBox ?? {};
    expect(max?.y).toBeCloseTo(7.15);
    expect([min?.x, max?.x]).toEqual([expect.closeTo(-6.7), expect.closeTo(6.7)]);
    // Past what the opening view shows, in any window.
    expect(max?.z).toBeCloseTo(15.5);
  });

  it('has walls that only show from inside, so a turned camera looks through them', () => {
    const shell = shellOf(buildRoom('asktrace', palette, false));
    if (!shell) throw new Error('no shell');
    const hits = (x: number, way: number) =>
      new Raycaster(new Vector3(x, 5, 3), new Vector3(way, 0, 0)).intersectObject(shell).length;
    expect(hits(0, 1)).toBe(1);
    expect(hits(0, -1)).toBe(1);
    // From outside on the left, only the far wall, which faces us.
    expect(hits(-20, 1)).toBe(1);
    expect(hits(20, -1)).toBe(1);
  });

  it('has cargo along both walls, clear of the objects and not to pick (#311)', () => {
    const { group, keys } = buildRoom('asktrace', palette, true);
    const cargo = group.getObjectByName('cargo') as Mesh;
    expect([cargo.castShadow, keys.has(cargo)]).toEqual([true, false]);
    const position = cargo.geometry.getAttribute('position');
    const at = new Vector3();
    for (let i = 0; i < position.count; i++) {
      at.fromBufferAttribute(position, i);
      // The way down the middle stays free, and the walls hold it in.
      expect(Math.abs(at.x)).toBeGreaterThan(3);
      expect(Math.abs(at.x)).toBeLessThan(6.6);
      expect(at.z).toBeGreaterThan(3.4);
      expect(at.z).toBeLessThan(15.5);
    }
  });

  it('grows the object whose details show by 15%, and puts the last one back (the concept)', () => {
    const room = buildRoom('asktrace', palette, false);
    const roots = byKey(room.keys);
    const size = (key: string) => roots.get(key)?.scale.x;
    room.pick('secret');
    room.step(0.01, false);
    expect(size('room:secret')).toBeGreaterThan(1);
    expect(size('room:secret')).toBeLessThan(1.15);
    for (let i = 0; i < 60; i++) room.step(0.05, false);
    expect(size('room:secret')).toBeCloseTo(1.15);
    room.pick('events');
    for (let i = 0; i < 60; i++) room.step(0.05, false);
    expect([size('room:secret'), size('room:events')]).toEqual([expect.closeTo(1), expect.closeTo(1.15)]);
  });

  it.each(['container', 'configmap', 'secret', 'events'] as const)(
    'grows the %s up from the floor, not through it',
    (part) => {
      const room = buildRoom('asktrace', palette, false);
      const mesh = byKey(room.keys).get(`room:${part}`) as Mesh;
      const bottom = () => new Box3().setFromObject(mesh).min.y;
      const before = bottom();
      room.pick(part);
      room.step(0.1, false);
      expect(mesh.scale.x).toBeGreaterThan(1);
      expect(bottom()).toBeCloseTo(before);
      room.step(0.1, true);
      expect(mesh.scale.x).toBe(1.15);
      expect(bottom()).toBeCloseTo(before);
      room.pick(undefined);
      room.step(0.1, true);
      expect(bottom()).toBeCloseTo(before);
    },
  );

  it('grows the ring from its middle: it hangs in the doorway', () => {
    const room = buildRoom('asktrace', palette, false);
    const ring = byKey(room.keys).get('room:service');
    const height = ring?.position.y;
    room.pick('service');
    room.step(0.1, true);
    expect([ring?.scale.x, ring?.position.y]).toEqual([1.15, height]);
  });

  it('grows it at once with reduced motion', () => {
    const room = buildRoom('asktrace', palette, false);
    room.pick('container');
    expect(room.step(0.01, true)).toBe(false);
    expect(byKey(room.keys).get('room:container')?.scale.x).toBe(1.15);
    room.pick(undefined);
    room.step(0.01, true);
    expect(byKey(room.keys).get('room:container')?.scale.x).toBe(1);
  });

  it('frees every geometry and material on dispose', () => {
    const room = buildRoom('asktrace', palette, true);
    const resources = new Set<BufferGeometry | Material>();
    room.group.traverse((o) => {
      if ('geometry' in o && o.geometry instanceof BufferGeometry) resources.add(o.geometry);
      if ('material' in o && o.material instanceof Material) resources.add(o.material);
    });
    expect(resources.size).toBeGreaterThan(10);
    const freed = new Set<unknown>();
    for (const resource of resources) resource.addEventListener('dispose', () => freed.add(resource));
    room.dispose();
    expect(freed.size).toBe(resources.size);
    expect(room.group.children).toHaveLength(0);
  });
});
