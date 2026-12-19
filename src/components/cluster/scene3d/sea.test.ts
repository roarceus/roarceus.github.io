import { Color, Frustum, Matrix4, Mesh, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { TOKENS, type Palette } from './palette';
import { buildSea } from './sea';

import type { Group, MeshBasicMaterial, MeshLambertMaterial } from 'three';

const palette = Object.fromEntries(
  Object.keys(TOKENS).map((key, i) => [key, `#${(0x100000 + i * 0x010305).toString(16)}`]),
) as Palette;
const sea = (reach = 100) => buildSea(palette, reach, (resource) => resource);
const parts = (reach?: number) => {
  const { group } = sea(reach);
  const water = group.children[1] as Group;
  return {
    sky: group.children[0] as Mesh,
    water,
    tiles: water.children.filter((child): child is Mesh => child instanceof Mesh),
  };
};

describe('buildSea', () => {
  it('lays a round sea under the islands that reaches past the outermost one', () => {
    const reach = (asked: number) => {
      const far = parts(asked).tiles.flatMap(({ geometry }) => {
        const position = geometry.getAttribute('position');
        return [...new Set(geometry.index?.array ?? [])].map((i) =>
          Math.hypot(position.getX(i), position.getZ(i)),
        );
      });
      return far.reduce((most, each) => Math.max(most, each), 0);
    };
    expect(reach(100)).toBeGreaterThan(160);
    expect(reach(100)).toBeLessThan(172);
    expect(reach(400)).toBeGreaterThan(400);
    expect(parts().water.position.y).toBeLessThan(-0.49);
  });

  it('keeps its share of the triangles', () => {
    const all = parts().tiles.reduce((sum, { geometry }) => sum + (geometry.index?.count ?? 0) / 3, 0);
    expect(all).toBeGreaterThan(20_000);
    expect(all).toBeLessThan(30_000);
  });

  it('comes in tiles that know where they are, waves included, so those off screen are not drawn (#307)', () => {
    const { water, tiles } = parts();
    expect(tiles.length).toBeLessThanOrEqual(25);
    for (const { geometry } of tiles) {
      const { boundingSphere } = geometry;
      if (!boundingSphere) throw new Error('no bounds');
      const position = geometry.getAttribute('position');
      const corners = [...new Set(geometry.index?.array ?? [])].flatMap((i) =>
        [-0.5, 0.5].map((wave) => new Vector3(position.getX(i), wave, position.getZ(i))),
      );
      expect(corners.every((corner) => boundingSphere.containsPoint(corner))).toBe(true);
    }
    const camera = new PerspectiveCamera(35, 1.6, 1, 660);
    camera.position.set(0, 45, 90);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    water.updateMatrixWorld(true);
    const view = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    const shown = tiles.filter((tile) => view.intersectsObject(tile));
    expect(shown.length).toBeGreaterThan(3);
    expect(shown.length).toBeLessThan(tiles.length * 0.7);
  });

  it('moves the waves by its own time, without touching the geometry', () => {
    const { group, flow } = sea();
    const tile = group.children[1]?.children[0] as Mesh;
    const shader = {
      uniforms: {} as Record<string, { value: number }>,
      vertexShader: 'void main() {\n#include <begin_vertex>\n}',
      fragmentShader: '',
    };
    (tile.material as MeshLambertMaterial).onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain('uniform float tide;');
    expect(shader.vertexShader).not.toContain('#include <begin_vertex>');
    expect(shader.uniforms.tide?.value).toBe(0);
    flow(2);
    expect(shader.uniforms.tide?.value).toBeCloseTo(2.2);
  });

  it('puts the sunset low in the sky and the night on top, out of the haze', () => {
    const { sky } = parts();
    const material = sky.material as MeshBasicMaterial;
    expect([material.fog, material.toneMapped]).toEqual([false, false]);
    // Seen from inside, whichever way its faces wind.
    const look = new Raycaster(new Vector3(0, 20, 0), new Vector3(1, 0, 0.1).normalize());
    expect(look.intersectObject(sky)).toHaveLength(1);
    const position = sky.geometry.getAttribute('position');
    const color = sky.geometry.getAttribute('color');
    const rows = Array.from({ length: position.count }, (_, i) => ({
      y: new Vector3().fromBufferAttribute(position, i).y,
      color: new Color(color.getX(i), color.getY(i), color.getZ(i)).getHex(),
    }));
    const at = (wanted: string) => rows.find((row) => row.color === new Color(wanted).getHex())?.y;
    expect(Math.max(...rows.map((row) => row.y))).toBe(at(palette.skyTop));
    expect(at(palette.skyTop)).toBeGreaterThan(at(palette.skyLow) ?? Infinity);
    expect(at(palette.skyLow)).toBeGreaterThan(at(palette.skyGlow) ?? Infinity);
    expect(at(palette.skyGlow)).toBeGreaterThan(at(palette.haze) ?? Infinity);
  });
});
