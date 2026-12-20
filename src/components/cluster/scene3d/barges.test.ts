import { BoxGeometry, Mesh, MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';

import { BARGE, POD } from '@/lib/scene/places';

import { bargeKit, SURFACE_MS, type Barge } from './barges';
import { TOKENS, type Palette } from './palette';

const palette = Object.fromEntries(Object.keys(TOKENS).map((key) => [key, '#101010'])) as Palette;
const build = () => {
  const owned: { dispose: () => void }[] = [];
  const kit = bargeKit(palette, { value: 0 }, (resource) => {
    owned.push(resource);
    return resource;
  });
  const hull = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  return { barge: kit([30, 0, 4], 0.5, hull), hull, kit, owned };
};
/** Frames of 16 ms for this long; what the last one returned. */
const run = (barge: Barge, ms: number, each?: () => void) => {
  let moving = false;
  for (let t = 0; t < ms; t += 16) {
    moving = barge.step(16, false);
    each?.();
  }
  return moving;
};
const foam = (barge: Barge) => barge.group.children[1];

describe('bargeKit', () => {
  it('lies hidden at its place until something waits', () => {
    const { barge } = build();
    expect([barge.group.position.toArray(), barge.group.rotation.y]).toEqual([[30, 0, 4], 0.5]);
    expect([barge.group.visible, barge.up()]).toEqual([false, false]);
    expect(barge.step(16, false)).toBe(false);
  });

  it('comes up from under the water, with what stands on it, and stops there', () => {
    const { barge, hull } = build();
    // Deep enough that no container shows over the highest wave (about half a unit over the sea).
    expect(barge.y() + BARGE.deck + POD.size).toBeLessThan(-1.1);
    barge.call(true);
    let last = barge.y();
    run(barge, SURFACE_MS + 16, () => {
      expect(barge.y()).toBeGreaterThanOrEqual(last);
      // No jump: the fastest frame is a small part of the way.
      expect(barge.y() - last).toBeLessThan(0.3);
      last = barge.y();
      expect(hull.position.y).toBe(barge.y());
    });
    expect([barge.y(), barge.group.visible, barge.up()]).toEqual([0, true, true]);
  });

  it('sinks once it is empty, and goes when the water is calm', () => {
    const { barge, hull } = build();
    barge.call(true, true);
    barge.call(false);
    run(barge, SURFACE_MS + 16);
    expect([hull.visible, foam(barge)?.visible]).toEqual([false, true]);
    expect(barge.up()).toBe(false);
    expect(run(barge, 2000)).toBe(false);
    expect([barge.group.visible, foam(barge)?.visible]).toEqual([false, false]);
  });

  it('turns back from where it is when something waits again', () => {
    const { barge } = build();
    barge.call(true, true);
    barge.call(false);
    run(barge, SURFACE_MS / 2);
    const half = barge.y();
    expect(half).toBeLessThan(-1);
    barge.call(true);
    barge.step(16, false);
    expect(Math.abs(barge.y() - half)).toBeLessThan(0.3);
    run(barge, SURFACE_MS);
    expect(barge.y()).toBe(0);
  });

  it('stirs the water only while it moves, and a little after', () => {
    const { barge } = build();
    barge.call(true);
    barge.step(16, false);
    expect(foam(barge)?.visible).toBe(true);
    run(barge, SURFACE_MS + 2000);
    expect(foam(barge)?.visible).toBe(false);
    expect(barge.step(16, false)).toBe(false);
  });

  it('is up or gone at once under reduced motion, with still water', () => {
    const { barge } = build();
    barge.call(true);
    expect(barge.step(16, true)).toBe(false);
    expect([barge.y(), barge.up(), foam(barge)?.visible]).toEqual([0, true, false]);
    barge.call(false);
    run(barge, 200);
    expect(barge.step(16, true)).toBe(false);
    expect(barge.group.visible).toBe(false);
  });

  it('shares its foam, and owns what it draws with', () => {
    const { barge, kit, owned } = build();
    const before = owned.length;
    const other = kit([0, 0, 0], 0, new Mesh());
    expect((foam(other) as Mesh).geometry).toBe((foam(barge) as Mesh).geometry);
    // Each stirs on its own, so each has its own material.
    expect(owned).toHaveLength(before + 1);
  });
});
