import { DataTexture, InstancedMesh, Matrix4, Points, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import type { SceneLayout } from '@/lib/scene/layout';

import { buildLights } from './lights';
import { TOKENS, type Palette } from './palette';

const palette = Object.fromEntries(Object.keys(TOKENS).map((key) => [key, '#808080'])) as Palette;
const node = (name: string, x: number, z: number, angle: number | undefined) => ({
  name,
  position: [x, 0, z],
  radius: 9.5,
  pier: angle === undefined ? undefined : { angle, at: [0, 0, 0], length: 7 },
});
const layout = {
  controlPlane: { position: [0, 0, -6] },
  nodes: [node('near', -32, 8, 0.95), node('far', 29, -45, -0.5), node('past', -66, -84, undefined)],
} as unknown as SceneLayout;

function build(which = layout) {
  const group = buildLights(which, new DataTexture(), palette, (resource) => resource);
  const bulbs = group.children.find((child): child is InstancedMesh => child instanceof InstancedMesh);
  const glow = group.children.find((child): child is Points => child instanceof Points);
  if (!bulbs || !glow) throw new Error('no lights');
  const matrix = new Matrix4();
  const spots = Array.from({ length: bulbs.count }, (_, i) => {
    bulbs.getMatrixAt(i, matrix);
    return new Vector3().setFromMatrixPosition(matrix);
  });
  return { group, bulbs, glow, spots };
}

describe('buildLights (#310)', () => {
  it('strings lights from the lighthouse to each live island, in two draws, each bulb with its glow', () => {
    const { group, glow, spots } = build();
    expect(group.children).toHaveLength(2);
    expect(glow.geometry.getAttribute('position').count).toBe(spots.length);
    // To the left and in front, and to the right and behind; none toward the past island.
    expect(spots.filter(({ x }) => x < 0).length).toBeGreaterThan(3);
    expect(spots.filter(({ x }) => x > 0).length).toBeGreaterThan(3);
    expect(spots.some(({ x, z }) => x < 0 && z < -6)).toBe(false);
  });

  it('keeps them just over the water, off the lighthouse and the islands', () => {
    for (const { x, y, z } of build().spots) {
      expect(y).toBeCloseTo(0.55);
      expect(Math.hypot(x, z + 6)).toBeGreaterThanOrEqual(14.2);
      for (const { position, radius } of layout.nodes)
        expect(Math.hypot(x - position[0], z - position[2])).toBeGreaterThanOrEqual(radius * 1.5);
    }
  });

  it('draws nothing where every node is past', () => {
    expect(build({ ...layout, nodes: layout.nodes.slice(2) }).spots).toHaveLength(0);
  });
});
