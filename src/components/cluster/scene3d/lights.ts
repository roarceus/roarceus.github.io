import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
  SphereGeometry,
} from 'three';

import type { SceneLayout } from '@/lib/scene/layout';

import type { Palette } from './palette';
import type { Texture } from 'three';

/**
 * The strings of lights from the lighthouse to each live island (stage-8 #310), as in the concept: one draw for all
 * the bulbs and one for their glow. They don't move.
 */

/** Places along a string, and the room around the lighthouse and, as a share of its radius, around an island. */
const STRING = { places: 24, lighthouse: 14.2, island: 1.5 };
/** A shorter string has every other light. */
const SHORT = 45;
const BULB = { size: 0.24, y: 0.55, bright: 1.5 };
const GLOW = { size: 2.8, y: 0.6, opacity: 0.6 };

export function buildLights(
  { nodes, controlPlane }: SceneLayout,
  glow: Texture,
  palette: Pick<Palette, 'bulb' | 'bulbGlow'>,
  own: <T extends { dispose: () => void }>(resource: T) => T,
): Group {
  const [cx, , cz] = controlPlane.position;
  const spots = nodes.flatMap(({ position: [x, , z], radius, pier }) => {
    if (!pier) return [];
    // It ends by the foot of the pier.
    const [side, out] = [1.5, radius * 1.3];
    const dx = x + side * Math.cos(pier.angle) + out * Math.sin(pier.angle) - cx;
    const dz = z + out * Math.cos(pier.angle) - side * Math.sin(pier.angle) - cz;
    const step = Math.hypot(dx, dz) < SHORT ? 2 : 1;
    const string: [number, number][] = [];
    for (let i = step; i < STRING.places; i += step) {
      const at: [number, number] = [cx + (dx * i) / STRING.places, cz + (dz * i) / STRING.places];
      if (Math.hypot(at[0] - cx, at[1] - cz) < STRING.lighthouse) continue;
      if (Math.hypot(at[0] - x, at[1] - z) >= radius * STRING.island) string.push(at);
    }
    return string;
  });

  const color = new Color(palette.bulb).multiplyScalar(BULB.bright);
  const bulbs = own(
    new InstancedMesh(
      own(new SphereGeometry(BULB.size, 6, 5)),
      own(new MeshBasicMaterial({ color })),
      spots.length,
    ),
  );
  const matrix = new Matrix4();
  spots.forEach(([x, z], i) => {
    bulbs.setMatrixAt(i, matrix.makeTranslation(x, BULB.y, z));
  });
  const places = new Float32BufferAttribute(
    spots.flatMap(([x, z]) => [x, GLOW.y, z]),
    3,
  );
  const shine = new Points(
    own(new BufferGeometry().setAttribute('position', places)),
    own(
      new PointsMaterial({
        map: glow,
        color: palette.bulbGlow,
        size: GLOW.size,
        transparent: true,
        opacity: GLOW.opacity,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    ),
  );
  const group = new Group();
  group.add(bulbs, shine);
  return group;
}
