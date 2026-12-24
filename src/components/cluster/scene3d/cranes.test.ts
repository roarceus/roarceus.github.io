import { Box3, Mesh, MeshStandardMaterial, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';

import { PARKED } from '@/lib/scene/crane';
import { CRANE } from '@/lib/scene/places';

import { craneKit } from './cranes';
import { TOKENS, type Palette } from './palette';

const palette = Object.fromEntries(Object.keys(TOKENS).map((key) => [key, '#101010'])) as Palette;
const node = {
  name: 'acme',
  position: [20, 0, 10] as [number, number, number],
  radius: 10,
  cordoned: false,
  kubelet: [30, 4, 10] as [number, number, number],
  slots: [],
  ground: 7,
  pier: { angle: Math.PI / 2, at: [30, 0, 10] as [number, number, number], length: 7 },
  barge: undefined,
  crane: { at: [12, 0, 6.6] as [number, number, number], angle: 0 },
  front: 0,
  side: 1,
  trees: [],
};
const build = (shadows = true) => {
  const owned: { dispose: () => void }[] = [];
  const kit = craneKit(palette, new MeshStandardMaterial(), shadows, (resource) => {
    owned.push(resource);
    return resource;
  });
  return { crane: kit(node), kit, owned };
};

const shapeOf = (child: Object3D | undefined) =>
  child instanceof Mesh ? (child.geometry as unknown) : undefined;

describe('craneKit', () => {
  it('parks as the island was drawn: the jib over the yard, the hook a bit down', () => {
    const { crane } = build();
    expect(crane.pose()).toEqual(PARKED);
    expect(crane.group.position.toArray()).toEqual([-8, CRANE.jib, expect.closeTo(-3.4)]);
  });

  it('parks the other way round on the other side of an island', () => {
    const { kit } = build();
    const crane = kit({ ...node, crane: { at: [28, 0, 6.6], angle: Math.PI } });
    expect(crane.pose()).toEqual({ ...PARKED, angle: Math.PI });
    expect(crane.group.position.toArray()).toEqual([8, CRANE.jib, expect.closeTo(-3.4)]);
    expect(crane.under(crane.pose()).x).toBeLessThan(28);
  });

  it('hangs the hook where its pose says, on a cable that reaches the jib', () => {
    const { crane } = build();
    const pose = { ...crane.aim(22, 12), height: 5 };
    crane.set(pose);
    expect(crane.pose()).toEqual(pose);
    crane.group.position.add(new Vector3(...node.position));
    crane.group.updateMatrixWorld(true);
    const [, cable, hook] = crane.group.children;
    if (!cable || !hook) throw new Error('no hook');
    const at = hook.getWorldPosition(new Vector3());
    expect(at.x).toBeCloseTo(22);
    expect(at.y).toBeCloseTo(5);
    expect(at.z).toBeCloseTo(12);
    const { min, max } = new Box3().setFromObject(cable);
    expect([min.y, max.y]).toEqual([expect.closeTo(5), expect.closeTo(CRANE.jib)]);
    expect(crane.under(pose)).toEqual({ x: expect.closeTo(22) as number, z: expect.closeTo(12) as number });
  });

  it('takes containers to the side of the yard by the pier', () => {
    const { crane } = build();
    expect(crane.under(crane.yard)).toEqual({
      // The jib ends before the pier does.
      x: expect.closeTo(12 + crane.yard.reach * Math.cos(crane.yard.angle)) as number,
      z: expect.closeTo(6.6 - crane.yard.reach * Math.sin(crane.yard.angle)) as number,
    });
    expect(crane.yard.angle).toBeCloseTo(Math.atan2(-3.4, 16));
  });

  it('casts shadows only when asked to, and shares its shapes', () => {
    const casts = (shadows: boolean) => build(shadows).crane.group.children.map((child) => child.castShadow);
    expect(casts(true)).toEqual([true, true, true]);
    expect(casts(false)).toEqual([false, false, false]);
    const { crane, kit, owned } = build();
    const other = kit(node);
    expect(owned).toHaveLength(3);
    crane.group.children.forEach((child, i) => {
      expect(shapeOf(other.group.children[i])).toBe(shapeOf(child));
    });
  });
});
