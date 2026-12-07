import { BufferGeometry, LineSegments, Material, Mesh, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { buildRoom, type RoomPalette } from './room';

import type { MeshStandardMaterial, Object3D } from 'three';

const palette: RoomPalette = {
  running: '#000001',
  completed: '#000002',
  pending: '#000003',
  cfg: '#000004',
  sec: '#000005',
  edgeSelected: '#000006',
  events: '#000007',
  link: '#000008',
  roomFloor: '#000009',
  roomWall: '#00000a',
  lock: '#00000b',
};

const colorOf = (object: Object3D | undefined) =>
  `#${((object as Mesh | undefined)?.material as MeshStandardMaterial).color.getHexString()}`;

/** The pick roots by key. */
const byKey = (keys: Map<Object3D, string>) => new Map([...keys].map(([object, key]) => [key, object]));

describe('buildRoom', () => {
  it('makes the container and four resources pickable, keyed room:<part>, at their spots', () => {
    const room = buildRoom('asktrace', 'Running', palette, false);
    const roots = byKey(room.keys);
    expect([...roots.keys()]).toEqual([
      'room:container',
      'room:configmap',
      'room:secret',
      'room:service',
      'room:events',
    ]);
    expect(roots.get('room:secret')?.position.toArray()).toEqual([4.4, 0.9, -1.8]);
    expect(roots.get('room:container')?.position.toArray()).toEqual([0, 1.3, 0]);
    for (const root of roots.values()) expect(root.parent).toBe(room.group);
  });

  it("colors the container by the pod's phase and each resource as the concept does", () => {
    const roots = byKey(buildRoom('asktrace', 'Completed', palette, false).keys);
    expect(colorOf(roots.get('room:container'))).toBe(palette.completed);
    expect(colorOf(roots.get('room:configmap'))).toBe(palette.cfg);
    expect(colorOf(roots.get('room:secret'))).toBe(palette.sec);
    expect(colorOf(roots.get('room:service'))).toBe(palette.edgeSelected);
    expect(colorOf(roots.get('room:events'))).toBe(palette.events);
    expect(colorOf(byKey(buildRoom('x', 'Running', palette, false).keys).get('room:container'))).toBe(
      palette.running,
    );
  });

  it('puts a padlock on the Secret', () => {
    const secret = byKey(buildRoom('asktrace', 'Running', palette, false).keys).get('room:secret');
    const lock = secret?.children.find((child) => child instanceof Mesh);
    expect(lock).toBeDefined();
    expect(colorOf(lock)).toBe(palette.lock);
  });

  it("takes a click in the Service ring's middle, which a finger or the pointer aims at", () => {
    const room = buildRoom('asktrace', 'Running', palette, false);
    room.group.updateMatrixWorld(true);
    const service = byKey(room.keys).get('room:service');
    // Straight down through the hole, as the camera's ray comes from above.
    const ray = new Raycaster(new Vector3(3.4, 20, 3.6), new Vector3(0, -1, 0));
    const hit = ray.intersectObjects([...room.keys.keys()], true)[0]?.object;
    let root = hit;
    while (root && !room.keys.has(root)) root = root.parent ?? undefined;
    expect(root).toBe(service);
  });

  it('casts shadows only when the scene has them', () => {
    const lit = byKey(buildRoom('a', 'Running', palette, true).keys).get('room:container') as Mesh;
    const flat = byKey(buildRoom('a', 'Running', palette, false).keys).get('room:container') as Mesh;
    expect(lit.castShadow).toBe(true);
    expect(flat.castShadow).toBe(false);
  });

  it('turns the Secret, spins the Service, and moves a dot along each link', () => {
    const room = buildRoom('asktrace', 'Running', palette, false);
    const roots = byKey(room.keys);
    const dots = room.dots.map((dot) => dot.position.clone());
    const secret = roots.get('room:secret')?.rotation.y ?? 0;
    const service = roots.get('room:service')?.rotation.z ?? 0;
    expect(room.step(0.5, false)).toBe(true);
    expect(roots.get('room:secret')?.rotation.y).toBeCloseTo(secret + 0.25);
    expect(roots.get('room:service')?.rotation.z).toBeCloseTo(service + 0.35);
    expect(room.dots).toHaveLength(4);
    room.dots.forEach((dot, i) => {
      expect(dot.visible).toBe(true);
      expect(dot.position.equals(dots[i] ?? new Vector3())).toBe(false);
    });
  });

  it('holds still with reduced motion: no turn, no spin, and no dots', () => {
    const room = buildRoom('asktrace', 'Running', palette, false);
    const roots = byKey(room.keys);
    expect(room.step(0.5, true)).toBe(false);
    expect(roots.get('room:secret')?.rotation.y).toBe(0);
    expect(roots.get('room:service')?.rotation.z).toBe(0);
    for (const dot of room.dots) expect(dot.visible).toBe(false);
  });

  it('has a hex floor of radius 8 and walls 6 tall', () => {
    const room = buildRoom('asktrace', 'Running', palette, false);
    const floor = room.group.children.find(
      (child) => child instanceof Mesh && colorOf(child) === palette.roomFloor,
    ) as Mesh;
    floor.geometry.computeBoundingBox();
    expect(floor.geometry.boundingBox?.max.z).toBeCloseTo(8);
    const walls = room.group.children.find(
      (child) => child instanceof LineSegments && colorOf(child) === palette.roomWall,
    ) as LineSegments;
    walls.geometry.computeBoundingBox();
    expect(walls.position.y + (walls.geometry.boundingBox?.max.y ?? 0)).toBeCloseTo(6);
    expect(walls.position.y + (walls.geometry.boundingBox?.min.y ?? 1)).toBeCloseTo(0);
  });

  it('frees every geometry and material on dispose', () => {
    const room = buildRoom('asktrace', 'Running', palette, true);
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
