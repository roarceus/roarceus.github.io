import { Box3, Color, Matrix4, Mesh, Sprite, Texture, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { POD } from '@/lib/scene/places';

import { containerKit } from './containers';
import { TOKENS, type Palette } from './palette';

import type { InstancedMesh } from 'three';

const palette = Object.fromEntries(
  Object.keys(TOKENS).map((key, i) => [key, `#${(0x202020 + i * 0x010305).toString(16)}`]),
) as Palette;

const build = () => {
  const owned: { dispose: () => void }[] = [];
  const kit = containerKit(palette, new Texture(), (resource) => {
    owned.push(resource);
    return resource;
  });
  const container = (x = 0) => {
    const mesh = new Mesh(kit.shape);
    mesh.scale.setScalar(POD.size);
    mesh.position.set(x, 10, 0);
    return mesh;
  };
  return { ...kit, owned, container };
};
const puffsOf = ({ group }: ReturnType<typeof build>['smoke']) => group.children[0] as InstancedMesh;

describe('containerKit', () => {
  // 1.2 times the concept's, as everything on a yard is (#343).
  it("is the concept's container at a pod's size, standing on the pod's bottom", () => {
    const { container } = build();
    const { min, max } = new Box3().setFromObject(container());
    expect(max.x - min.x).toBeCloseTo(3.11 * 1.12 * 1.2, 1);
    expect(max.z - min.z).toBeCloseTo(2 * 1.12 * 1.2);
    expect(min.y).toBeCloseTo(10 - POD.size / 2);
    // Lower than a level, so two high don't touch.
    expect(max.y - min.y).toBeLessThan(POD.size);
    expect(max.y - min.y).toBeGreaterThan(2);
  });

  it('paints a phase its status color, and a past one grayer', () => {
    const { material } = build();
    const color = (phase: 'Running' | 'Completed', past = false) => material(phase, past).color.getHex();
    expect(color('Running')).toBe(new Color(palette.running).getHex());
    expect(color('Completed', true)).toBe(
      new Color(palette.completed).lerp(new Color(palette.pastPod), 0.45).getHex(),
    );
    expect(material('Terminating', false)).toBe(material('CrashLoopBackOff', false));
    expect(material('Pending', false)).toBe(material('ContainerCreating', false));
  });

  it('frames the whole container for the focus outline', () => {
    const { edges, shape } = build();
    edges.computeBoundingBox();
    shape.computeBoundingBox();
    expect(edges.boundingBox?.containsBox(shape.boundingBox ?? new Box3())).toBe(true);
  });
});

describe('smoke', () => {
  it('rises from the containers that fail, and from no other', () => {
    const { smoke, container } = build();
    const puffs = puffsOf(smoke);
    expect(puffs.count).toBe(0);
    const [a, b] = [container(0), container(30)];
    smoke.show([a, b]);
    expect(puffs.count).toBe(14);
    const matrix = new Matrix4();
    for (let i = 0; i < 14; i++) {
      puffs.getMatrixAt(i, matrix);
      const at = new Vector3().setFromMatrixPosition(matrix);
      expect(at.y).toBeGreaterThan(10);
      expect(Math.abs(at.x - (i < 7 ? 0 : 30))).toBeLessThan(6);
    }
    const halos = smoke.group.children.filter((child) => child instanceof Sprite);
    expect(halos.map(({ visible, position }) => [visible, position.x])).toEqual([
      [true, 0],
      [true, 30],
    ]);
    smoke.show([b]);
    expect(puffs.count).toBe(7);
    expect(halos.map(({ visible }) => visible)).toEqual([true, false]);
    smoke.show([]);
    expect(puffs.count).toBe(0);
  });

  it('moves with time and with its container, and shows while time stands still', () => {
    const { smoke, container } = build();
    const a = container();
    smoke.show([a]);
    const puffs = puffsOf(smoke);
    const first = () => {
      const matrix = new Matrix4();
      puffs.getMatrixAt(3, matrix);
      return new Vector3().setFromMatrixPosition(matrix);
    };
    const start = first();
    expect(puffs.geometry.getAttribute('fade').getX(3)).toBeGreaterThan(0.3);
    smoke.step(0);
    expect(first()).toEqual(start);
    smoke.step(0.5);
    expect(first().y).toBeGreaterThan(start.y);
    a.position.y += 5;
    const before = first().y;
    smoke.step(0);
    expect(first().y).toBeCloseTo(before + 5);
  });
});
