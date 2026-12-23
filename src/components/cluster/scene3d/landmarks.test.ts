import { readFileSync } from 'node:fs';

import { Box3, Color, Mesh, PerspectiveCamera, Raycaster, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';

import { LANDMARKS, type Landmark } from '@/lib/content/landmarks';
import { sceneLayout } from '@/lib/scene/layout';
import { SNAPSHOT } from '@/lib/scene/test-harbor';

import { buildScene } from './build';
import { buildLandmarks, LANDMARK_COLORS, type LandmarkPaint } from './landmarks';
import { TOKENS, type Palette } from './palette';
import { pickable, targetBox } from './pick';

const css = readFileSync('src/styles/tokens.css', 'utf8');
const paint = Object.fromEntries(
  LANDMARK_COLORS.map((name) => [name, new RegExp(`--scene-${name}: (#[0-9a-f]{6});`).exec(css)?.[1] ?? '']),
) as LandmarkPaint;
const palette = Object.fromEntries(Object.keys(TOKENS).map((key) => [key, '#808080'])) as Palette;

/** The harbor with `landmark` on its first island, and the others as they come. */
const setup = (landmark?: Landmark) => {
  const layout = sceneLayout(SNAPSHOT);
  const objects = buildScene(layout, 'high', palette);
  const nodes = SNAPSHOT.nodes.map((node, i) => (i === 0 && landmark ? { ...node, landmark } : node));
  const landmarks = buildLandmarks(layout, nodes, objects, paint, true);
  return { layout, objects, landmarks };
};
const meshes = (root: Object3D | undefined) => {
  const found: Mesh[] = [];
  root?.traverse((part) => {
    if (part instanceof Mesh) found.push(part as Mesh);
  });
  return found;
};
const FIRST = SNAPSHOT.nodes[0]?.name ?? '';
const childrenOf = (objects: ReturnType<typeof setup>['objects'], name = FIRST) =>
  new Set(objects.nodes.get(name)?.children);

describe('the landmarks (#343)', () => {
  it('has a token for each of its colors, and none is red, which means failing', () => {
    for (const [name, value] of Object.entries(paint)) {
      expect(value, name).toMatch(/^#/);
      const { h, s } = new Color(value).getHSL({ h: 0, s: 0, l: 0 });
      // The lighthouse's own brick is on the bench's model of it.
      if (name !== 'lighthouse-brick') expect(s > 0.45 && (h < 0.03 || h > 0.95), name).toBe(false);
    }
  });

  it.each(LANDMARKS)('stands on its island, behind the yard and off the crane: %s', (landmark) => {
    const { layout, objects, landmarks } = setup(landmark);
    const before = childrenOf(objects);
    landmarks.show();
    const added = [...childrenOf(objects)].filter((child) => !before.has(child));
    expect(added).toHaveLength(1);
    const [group] = added;
    const node = layout.nodes[0];
    if (!group || !node) throw new Error('missing');
    objects.scene.updateMatrixWorld(true);
    const own = new Vector3();
    let [behind, high] = [0, 0];
    for (const mesh of meshes(group)) {
      const at = mesh.geometry.getAttribute('position');
      for (let i = 0; i < at.count; i++) {
        own.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld);
        const [x, z] = [own.x - node.position[0], own.z - node.position[2]];
        expect(Math.hypot(x, z)).toBeLessThan(node.radius * 1.12);
        // In the island's own directions: over the yard there's only the quay's things, at its edges.
        const ahead = x * Math.sin(node.front) + z * Math.cos(node.front);
        const across = x * Math.cos(node.front) - z * Math.sin(node.front);
        if (ahead > 0.2 && ahead < 8 && own.y > 2.5) expect(Math.abs(across)).toBeGreaterThan(9);
        if (ahead < 0) [behind, high] = [Math.min(behind, ahead), Math.max(high, own.y)];
      }
    }
    expect(behind).toBeLessThan(-6);
    expect(high).toBeGreaterThan(4);
  });

  it('draws the office for an island that picked none', () => {
    const size = (landmark?: Landmark) => {
      const { objects, landmarks } = setup(landmark);
      const before = childrenOf(objects);
      landmarks.show();
      const [group] = [...childrenOf(objects)].filter((child) => !before.has(child));
      return new Box3()
        .setFromObject(group ?? objects.scene)
        .getSize(new Vector3())
        .toArray();
    };
    expect(size()).toEqual(size('office'));
    expect(size()).not.toEqual(size('campus'));
  });

  it('picks as its island, and changes neither what an island nor the lighthouse is measured by', () => {
    const { layout, objects, landmarks } = setup('campus');
    const tower = objects.components.get('kube-apiserver-control-plane');
    if (!tower) throw new Error('no lighthouse');
    const measured = targetBox(tower);
    landmarks.show();
    objects.scene.updateMatrixWorld(true);
    expect(targetBox(tower)).toEqual(measured);
    const node = layout.nodes[0];
    if (!node) throw new Error('no island');
    // Down onto the hall's roof.
    const back = new Vector3(-Math.sin(node.front), 0, -Math.cos(node.front)).multiplyScalar(7);
    const from = new Vector3(...node.position).add(back).setY(60);
    const keys = pickable(objects);
    const caster = new Raycaster(from, new Vector3(0, -1, 0));
    // The lights are sprites, which need one.
    caster.camera = new PerspectiveCamera();
    const [hit] = caster.intersectObjects([...keys.keys()], true);
    let at: Object3D | null = hit?.object ?? null;
    while (at && !keys.has(at)) at = at.parent;
    expect(hit?.point.y).toBeGreaterThan(6);
    expect(at && keys.get(at)).toBe(`node:${node.name}`);
  });

  it('moves at most one small thing an island, slowly, and nothing while no time passes', () => {
    for (const landmark of LANDMARKS) {
      const { objects, landmarks } = setup(landmark);
      landmarks.show();
      const places = () => {
        objects.scene.updateMatrixWorld(true);
        return meshes(objects.nodes.get(FIRST)).map((mesh) => mesh.matrixWorld.toArray().join());
      };
      const [start, still] = [places(), (landmarks.step(0), places())];
      expect(still).toEqual(start);
      const moved = new Set<number>();
      for (let t = 0; t < 20; t += 0.5) {
        landmarks.step(0.5);
        places().forEach((place, i) => place !== start[i] && moved.add(i));
      }
      // The gate's bar and its lamp are two.
      expect(moved.size, landmark).toBeLessThanOrEqual(2);
      expect(moved.size > 0, landmark).toBe(landmark === 'gate' || landmark === 'lab');
    }
  });

  it('shows the lines around the kinds only from above, and lets clicks through', () => {
    const { objects, landmarks } = setup();
    landmarks.show();
    const { group, show } = landmarks.groups;
    expect(group.visible).toBe(false);
    show(0.5);
    expect(group.visible).toBe(true);
    objects.scene.updateMatrixWorld(true);
    expect(
      new Raycaster(new Vector3(-60, 90, -40), new Vector3(0, -1, 0)).intersectObject(group, true),
    ).toEqual([]);
    show(0);
    expect(group.visible).toBe(false);
  });

  it('is gone after `dispose`', () => {
    const { objects, landmarks } = setup();
    const count = () => meshes(objects.scene).length;
    const before = count();
    landmarks.show();
    expect(count()).toBeGreaterThan(before);
    landmarks.dispose();
    expect(count()).toBe(before);
  });
});
