import { describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import { BOOT_DONE, nodeDelay, podDelay } from '@/lib/scene/boot';
import { sceneLayout } from '@/lib/scene/layout';

import { riseScene } from './boot';
import { buildScene } from './build';

import type { Palette } from './palette';

/** Every color black: the rise doesn't look at colors. */
const palette = new Proxy({}, { get: () => '#000000' }) as Palette;
const layout = sceneLayout(SNAPSHOT);

function setUp() {
  const objects = buildScene(layout, 'low', palette);
  return { objects, rise: riseScene(objects, layout) };
}

const [firstNode, secondNode] = layout.nodes;
const [firstPod] = layout.pods;
if (!firstNode || !secondNode || !firstPod) throw new Error('fixture');

describe('riseScene', () => {
  it('starts with everything flat', () => {
    const { objects, rise } = setUp();
    rise.apply(0);
    expect(objects.controlPlane.scale.y).toBeCloseTo(0.001);
    for (const group of objects.nodes.values()) expect(group.scale.y).toBeCloseTo(0.001);
    for (const mesh of objects.components.values()) expect(mesh.scale.y).toBeCloseTo(0.001);
    for (const mesh of objects.pods.values()) expect(mesh.scale.y).toBeLessThan(0.01);
    for (const mesh of objects.markers.values()) expect(mesh.scale.y).toBeLessThan(0.01);
  });

  it('raises the control plane first, then the nodes in order', () => {
    const { objects, rise } = setUp();
    rise.apply(nodeDelay(1));
    expect(objects.controlPlane.scale.y).toBe(1);
    expect(objects.nodes.get(firstNode.name)?.scale.y).toBeGreaterThan(0.1);
    expect(objects.nodes.get(secondNode.name)?.scale.y).toBeCloseTo(0.001);
  });

  it('raises the pods last', () => {
    const { objects, rise } = setUp();
    rise.apply(podDelay(firstPod.slug));
    expect(objects.nodes.get(firstNode.name)?.scale.y).toBe(1);
    expect(objects.pods.get(firstPod.slug)?.scale.y).toBeCloseTo(0.001 * firstPod.size);
  });

  it('ends with every object at its own size', () => {
    const { objects, rise } = setUp();
    rise.apply(0);
    rise.apply(BOOT_DONE);
    expect(objects.controlPlane.scale.toArray()).toEqual([1, 1, 1]);
    for (const pod of layout.pods) {
      expect(objects.pods.get(pod.slug)?.scale.toArray()).toEqual([pod.size, pod.size, pod.size]);
    }
    for (const mesh of objects.markers.values()) expect(mesh.scale.toArray()).toEqual([1, 1, 1]);
  });
});
