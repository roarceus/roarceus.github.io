import {
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';

import type { SceneLayout } from '@/lib/scene/layout';
import { FLAG } from '@/lib/scene/places';

import { merged } from './geometry';

import type { Palette } from './palette';

/**
 * The gold flags (stage-8 #309): certificates on the lighthouse island, awards on the island where I earned them.
 * A pole, its gold ball, and a pennant flying to the right at the top, or at 0.56 of the pole while a certificate
 * is in progress. One mesh each, so a selection fills it orange. They wave as idle motion, so they cast no shadow.
 */

type Marker = SceneLayout['markers'][number];

interface Flags {
  /** A flag for `marker`, standing at its foot. */
  flag: (marker: Marker) => Mesh;
  /** Waves every flag on by this many seconds. */
  ambient: (seconds: number) => void;
}

/** How far a pennant swings each way, and how fast. */
const WAVE = { swing: 0.25, speed: 2 };

export function flagKit(palette: Palette, own: <T extends { dispose: () => void }>(resource: T) => T): Flags {
  const gold = own(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.35,
      metalness: 0.35,
      emissive: palette.goldGlow,
      side: DoubleSide,
    }),
  );
  const shapes = new Map<number, BufferGeometry>();
  const shapeOf = (raised: number) => {
    let found = shapes.get(raised);
    if (!found) {
      const { width, height, drop } = FLAG.pennant;
      // One triangle, built by hand: three.js's Shape would bring its curves and triangulation into the chunk.
      const pennant = new BufferGeometry();
      pennant.setAttribute(
        'position',
        new Float32BufferAttribute([0, 0, 0, width, height / 2, 0, 0, height, 0], 3),
      );
      found = own(
        merged([
          {
            geometry: new CylinderGeometry(0.07, 0.09, FLAG.pole, 6),
            color: palette.flagPole,
            at: [0, FLAG.pole / 2, 0],
          },
          { geometry: new SphereGeometry(0.16, 8, 6), color: palette.gold, at: [0, FLAG.pole, 0] },
          {
            geometry: pennant,
            color: palette.gold,
            at: [0, FLAG.pole * raised - drop, 0],
          },
        ]),
      );
      shapes.set(raised, found);
    }
    return found;
  };
  const waving: Mesh[] = [];
  let time = 0;
  return {
    flag: ({ position, raised }) => {
      const mesh = new Mesh(shapeOf(raised), gold);
      mesh.position.set(...position);
      waving.push(mesh);
      return mesh;
    },
    ambient: (seconds) => {
      if (seconds === 0) return;
      time += seconds;
      waving.forEach((mesh, i) => {
        mesh.rotation.y = Math.sin(time * WAVE.speed + i) * WAVE.swing;
      });
    },
  };
}
