import { Box3, Color, Matrix4, Mesh, Sprite, Texture, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { POD } from '@/lib/scene/places';

import { containerKit } from './containers';
import { TOKENS, type Palette } from './palette';

import type { InstancedMesh, MeshStandardMaterial } from 'three';

const palette = Object.fromEntries(
  Object.keys(TOKENS).map((key, i) => [key, `#${(0x202020 + i * 0x010305).toString(16)}`]),
) as Palette;

const build = (paint = palette) => {
  const owned: { dispose: () => void }[] = [];
  const kit = containerKit(paint, new Texture(), (resource) => {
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

  describe('as a pod breaks (#367)', () => {
    const crash = () => {
      // Colors as far apart as the real ones.
      const { smoke, container, material } = build({
        ...palette,
        running: '#20d060',
        failed: '#e03030',
        lamp: '#ffc080',
      });
      const pod = container();
      const healthy = material('Running', false);
      const red = material('CrashLoopBackOff', false);
      pod.material = healthy;
      smoke.show([]);
      smoke.show([pod]);
      // The adapter paints it right after.
      pod.material = red;
      const puff = () => {
        const matrix = new Matrix4();
        puffsOf(smoke).getMatrixAt(3, matrix);
        return new Vector3().setFromMatrixScale(matrix).x;
      };
      const color = () => (pod.material as MeshStandardMaterial).color.clone();
      const off = (from: MeshStandardMaterial) => {
        const [a, b] = [color(), from.color];
        return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
      };
      return { smoke, pod, healthy, red, puff, off, material };
    };
    /** Goes on for this many seconds, frame by frame. */
    const go = (
      smoke: ReturnType<typeof build>['smoke'],
      seconds: number,
      each = () => undefined as unknown,
    ) => {
      for (let i = 0; i < Math.round(seconds * 60); i++) {
        smoke.step(1 / 60);
        each();
      }
    };

    it('shakes, flashes, and turns red over about a second, never all at once', () => {
      const { smoke, pod, healthy, red, off } = crash();
      smoke.step(1 / 60);
      expect(off(healthy)).toBeLessThan(off(red));
      let [leans, jump] = [0, 0];
      go(smoke, 0.3, () => {
        leans = Math.max(leans, Math.abs(pod.rotation.z));
      });
      expect(leans).toBeGreaterThan(0.03);
      expect(off(red)).toBeGreaterThan(0.05);
      let last = off(red);
      go(smoke, 1.4, () => {
        jump = Math.max(jump, Math.abs(off(red) - last));
        last = off(red);
      });
      expect(jump).toBeLessThan(0.3);
      // Then it's the same red as any other, and stands as it stood.
      expect(pod.material).toBe(red);
      expect([pod.rotation.x, pod.rotation.z]).toEqual([0, 0]);
    });

    it('has smoke that grows from nothing', () => {
      const { smoke, puff } = crash();
      smoke.step(1 / 60);
      const first = puff();
      go(smoke, 0.5);
      const half = puff();
      go(smoke, 1.5);
      expect(first).toBeLessThan(0.3);
      expect(half).toBeGreaterThan(first * 2);
      expect(puff()).toBeGreaterThan(1);
    });

    it('is just broken with motion off', () => {
      const { smoke, pod, red, puff } = crash();
      smoke.step(0);
      expect(pod.material).toBe(red);
      expect(pod.rotation.z).toBe(0);
      expect(puff()).toBeGreaterThan(1);
    });

    it('ends when it heals halfway, whatever it is painted next', () => {
      const { smoke, pod, material } = crash();
      go(smoke, 0.2);
      smoke.show([]);
      const next = material('ContainerCreating', false);
      pod.material = next;
      go(smoke, 1);
      expect(pod.material).toBe(next);
      expect([pod.rotation.x, pod.rotation.z]).toEqual([0, 0]);
    });

    it('does not play again for one that failed before the scene was there, or as another breaks', () => {
      const { smoke, container, material } = build();
      const [a, b] = [container(), container(30)];
      const red = material('CrashLoopBackOff', false);
      a.material = b.material = red;
      smoke.show([a]);
      smoke.step(1 / 60);
      expect(a.material).toBe(red);
      smoke.show([a, b]);
      smoke.step(1 / 60);
      expect(a.material).toBe(red);
      expect(b.material).not.toBe(red);
    });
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
