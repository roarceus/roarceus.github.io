import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three';

import type { Vec3 } from '@/lib/scene/layout';

import type { Material, Texture } from 'three';

/**
 * Static scenery in one geometry (stage-8 #307): one draw call for a whole island, colored per vertex, with
 * the concept's flat low-poly faces.
 */

export interface Part {
  geometry: BufferGeometry;
  color: string;
  at?: Vec3;
  /** Around x, y, and z, in radians. */
  turn?: Vec3;
  scale?: number;
}

/** Every part in one geometry; frees the parts'. */
export function merged(parts: readonly Part[]): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const matrix = new Matrix4();
  const color = new Color();
  for (const { geometry, color: paint, at = [0, 0, 0], turn = [0, 0, 0], scale = 1 } of parts) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    flat.applyMatrix4(
      matrix.compose(
        new Vector3(...at),
        new Quaternion().setFromEuler(new Euler(...turn)),
        new Vector3(scale, scale, scale),
      ),
    );
    color.set(paint);
    const position = flat.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      positions.push(position.getX(i), position.getY(i), position.getZ(i));
      colors.push(color.r, color.g, color.b);
    }
    flat.dispose();
    geometry.dispose();
  }
  const all = new BufferGeometry();
  all.setAttribute('position', new Float32BufferAttribute(positions, 3));
  all.setAttribute('color', new Float32BufferAttribute(colors, 3));
  // No shared vertices, so each face gets its own normal.
  all.computeVertexNormals();
  return all;
}

/** A ring of shore: a cylinder whose edge wanders, the same way for every ring with this `seed`. */
export const shore = (top: number, bottom: number, height: number, seed: number): BufferGeometry =>
  wander(new CylinderGeometry(top, bottom, height, 22), seed);

/** Moves a round shape's edge in and out as a shore's does. */
export function wander(geometry: BufferGeometry, seed: number): BufferGeometry {
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)];
    const angle = Math.atan2(x, z);
    const reach = 1 + 0.055 * Math.sin(angle * 3 + seed) + 0.035 * Math.sin(angle * 7 + seed * 2);
    position.setX(i, x * reach);
    position.setZ(i, z * reach);
  }
  return geometry;
}

/** Fades each instance by its own `fade`: three.js only fades a whole material. */
export function fading<T extends Material>(material: T): T {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float fade;\nvarying float ownFade;\n${shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nownFade = fade;',
    )}`;
    shader.fragmentShader = `varying float ownFade;\n${shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\ndiffuseColor.a *= ownFade;',
    )}`;
  };
  return material;
}

/** What every soft light is made of, for a sprite's or a point's material. */
export const shining = (map: Texture, color: string, opacity: number) => ({
  map,
  color,
  opacity,
  transparent: true,
  blending: AdditiveBlending,
  depthWrite: false,
});

/** Turns a spot around y, as three.js does. */
export const turned = ([x, y, z]: Vec3, angle: number): Vec3 => [
  x * Math.cos(angle) + z * Math.sin(angle),
  y,
  z * Math.cos(angle) - x * Math.sin(angle),
];
