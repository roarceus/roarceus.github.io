import {
  Box3,
  BoxGeometry,
  DataTexture,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Points,
  Sprite,
} from 'three';
import { describe, expect, it } from 'vitest';

import type { SceneLayout } from '@/lib/scene/layout';
import { HULL } from '@/lib/scene/places';

import { TOKENS, type Palette } from './palette';
import { buildShip } from './ship';

const palette = Object.fromEntries(Object.keys(TOKENS).map((key) => [key, '#808080'])) as Palette;
/** One island to the right, with its pier toward us, and the lighthouse behind the berth. */
const layout = {
  ship: [0, 0, 25],
  pods: [],
  docks: { acme: [40, 0, 20] },
  controlPlane: { position: [0, 0, 0] },
  nodes: [
    { name: 'acme', position: [40, 0, 0], radius: 9.5, pier: { angle: 0, at: [40, 0, 14], length: 6.8 } },
  ],
} as unknown as SceneLayout;

const FRAME = 1000 / 60;

function build(shadows = true) {
  const owned = new Set<unknown>();
  const kit = { painted: new MeshStandardMaterial(), glow: new DataTexture() };
  const ship = buildShip(layout, kit, new BoxGeometry(1, 1, 1), palette, shadows, (resource) => {
    owned.add(resource);
    return resource;
  });
  const hull = ship.group.children[0];
  if (!hull) throw new Error('no hull');
  const body = hull.children.filter((child): child is Mesh => child instanceof Mesh);
  return { ship, hull, body, owned, wake: ship.wake };
}
/** How strong the wake is: each patch's fade. */
const foam = (wake: Mesh) => [...(wake.geometry.getAttribute('fade').array as Float32Array)];

describe('buildShip (#310)', () => {
  it('is as long and as wide as the path keeps free, everything on it included', () => {
    const { hull } = build();
    const box = new Box3().setFromObject(
      new Group().add(...hull.children.filter((child) => child instanceof Mesh)),
    );
    expect(box.max.x).toBeCloseTo(HULL.bow, 0);
    expect(-box.min.x).toBeCloseTo(HULL.stern, 0);
    expect(box.max.z - box.min.z).toBeLessThan(HULL.beam * 1.05);
    expect(box.max.z - box.min.z).toBeCloseTo(HULL.beam, 0);
  });

  it("carries two containers the bridge sees over, and the cabin's light", () => {
    const { hull } = build();
    const crates = hull.children.find((child) => child instanceof InstancedMesh);
    expect(crates?.count).toBe(2);
    const top = new Box3().setFromObject(crates ?? new Group()).max.y;
    expect(top).toBeGreaterThan(2);
    expect(top).toBeLessThan(3.7);
    expect(hull.children.some((child) => child instanceof Sprite)).toBe(true);
  });

  it('shows its lights: port, starboard, and on the mast', () => {
    const lights = build().hull.children.find((child): child is Points => child instanceof Points);
    if (!lights) throw new Error('no lights');
    const at = lights.geometry.getAttribute('position');
    const [port, starboard, mast] = [0, 1, 2].map((i) => [at.getX(i), at.getY(i), at.getZ(i)] as const);
    expect(port?.[2]).toBeLessThan(0);
    expect(starboard?.[2]).toBeGreaterThan(0);
    expect(mast?.[1]).toBeGreaterThan(port?.[1] ?? Infinity);
  });

  it('shows its sides from outside, and a bow higher than its stern', () => {
    const [body] = build().body;
    const [at, normal] = ['position', 'normal'].map((name) => body?.geometry.getAttribute(name));
    if (!at || !normal) throw new Error('no hull');
    let sides = 0;
    let [bow, stern] = [0, 0];
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      if (x > 5.5) bow = Math.max(bow, y);
      // Under the rail's rim, and outside of what's on deck.
      if (x < -4.9 && y < 2) stern = Math.max(stern, y);
      // The hull below its rim, ahead of the tires and anchors: only its own faces.
      if (x < 5.2 || y > 1.5 || Math.abs(z) < 0.05) continue;
      sides++;
      expect(normal.getZ(i) * z).toBeGreaterThan(0);
    }
    expect(sides).toBeGreaterThan(0);
    expect(bow).toBeGreaterThan(stern + 1);
  });

  it('casts shadows only where the scene has them', () => {
    expect(build(true).body.every((mesh) => mesh.castShadow)).toBe(true);
    expect(build(false).body.some((mesh) => mesh.castShadow)).toBe(false);
  });

  it('lies at its berth, then sails to a dock and stops drawing once its wake is gone', () => {
    const { ship } = build();
    expect(ship.group.position.toArray()).toEqual(layout.ship);
    expect(ship.step(FRAME, false)).toBe(false);
    ship.go('acme');
    let frames = 0;
    while (ship.step(FRAME, false) && frames < 1000) frames++;
    expect(ship.group.position.toArray()).toEqual(layout.docks.acme);
    expect(ship.at()).toEqual(layout.docks.acme);
    expect(frames * FRAME).toBeGreaterThan(900);
    expect(frames).toBeLessThan(1000);
  });

  it('leaves a wake behind it that fades', () => {
    const { ship, wake } = build();
    expect(wake.visible).toBe(false);
    ship.go('acme');
    for (let i = 0; i < 60; i++) ship.step(FRAME, false);
    expect(wake.visible).toBe(true);
    expect(foam(wake).filter((fade) => fade > 0).length).toBeGreaterThan(5);
    expect(Math.max(...foam(wake))).toBeLessThanOrEqual(0.42);
    while (ship.step(FRAME, false));
    expect(wake.visible).toBe(false);
    expect(Math.max(...foam(wake))).toBe(0);
  });

  it('leaves a stronger wake while it boosts', () => {
    const { ship, wake } = build();
    ship.go('acme');
    ship.rush(true);
    for (let i = 0; i < 60; i++) ship.step(FRAME, false);
    expect(Math.max(...foam(wake))).toBeGreaterThan(0.5);
    ship.rush(false);
    ship.go(undefined);
    for (let i = 0; i < 100; i++) ship.step(FRAME, false);
    expect(wake.visible).toBe(true);
    expect(Math.max(...foam(wake))).toBeLessThanOrEqual(0.42);
  });

  it('puffs smoke and lifts its bow while it boosts, and neither under reduced motion', () => {
    const { ship, hull } = build();
    const sail = (reduced: boolean) => {
      ship.put({ at: [ship.at()[0] + 0.5, 0, 30], heading: 0 }, () => undefined);
      return ship.step(FRAME, reduced);
    };
    for (let i = 0; i < 60; i++) sail(false);
    expect(ship.smoke.visible).toBe(false);
    expect(hull.rotation.z).toBeCloseTo(0);
    ship.rush(true);
    for (let i = 0; i < 60; i++) sail(false);
    expect(ship.smoke.visible).toBe(true);
    expect(hull.rotation.z).toBeGreaterThan(0.03);
    ship.rush(false);
    let frames = 0;
    while (ship.step(FRAME, false) && frames < 1000) frames++;
    expect(frames).toBeLessThan(300);
    expect(ship.smoke.visible).toBe(false);
    expect(hull.rotation.z).toBeCloseTo(0);
    ship.rush(true);
    for (let i = 0; i < 60; i++) sail(true);
    expect(ship.smoke.visible).toBe(false);
    expect(hull.rotation.z).toBeCloseTo(0);
  });

  it('is there at once, with no wake, under reduced motion and in a rebuilt scene', () => {
    const { ship, wake } = build();
    ship.go('acme');
    for (let i = 0; i < 60; i++) ship.step(FRAME, false);
    expect(ship.step(FRAME, true)).toBe(false);
    expect(ship.group.position.toArray()).toEqual(layout.docks.acme);
    expect(wake.visible).toBe(false);

    const rebuilt = build().ship;
    rebuilt.go('acme', true);
    expect(rebuilt.group.position.toArray()).toEqual(layout.docks.acme);
  });

  it('rocks on the water without going anywhere', () => {
    const { ship, hull } = build();
    ship.ambient(1);
    expect(hull.position.y).not.toBe(0);
    expect(Math.abs(hull.position.y)).toBeLessThanOrEqual(0.12);
    expect(ship.group.position.toArray()).toEqual(layout.ship);
  });
});

describe('steered by hand (#329)', () => {
  it('is drawn where it is put, with foam behind it only while it moves', () => {
    const { ship } = build();
    ship.put({ at: [3, 0, 30], heading: 1 }, () => undefined);
    expect(ship.step(100, false)).toBe(true);
    expect(ship.group.position.toArray()).toEqual([3, 0, 30]);
    expect(ship.group.rotation.y).toBe(1);
    expect(ship.wake.visible).toBe(true);
    // Not put anywhere again: only the foam is left, and it fades.
    for (let i = 0; i < 20; i++) ship.step(100, false);
    expect(ship.wake.visible).toBe(false);
    expect(ship.step(100, false)).toBe(false);
  });

  it('leaves no foam under reduced motion', () => {
    const { ship } = build();
    ship.put({ at: [3, 0, 30], heading: 1 }, () => undefined);
    ship.step(100, true);
    expect(ship.at()).toEqual([3, 0, 30]);
    expect(ship.wake.visible).toBe(false);
  });
});
