import { BoxGeometry, Group, Mesh, Vector3 } from 'three';

import { craneReach, PARKED, type CranePose } from '@/lib/scene/crane';
import type { SceneLayout } from '@/lib/scene/layout';
import { CRANE } from '@/lib/scene/places';

import { merged } from './geometry';

import type { Palette } from './palette';
import type { Material } from 'three';

/**
 * The part of an island's crane that moves (stage-8 #308): the jib turns on the mast, and the hook runs along
 * it and up and down. `lib/scene/crane.ts` says where it goes and when; the mast is part of the island's
 * scenery.
 */

export interface Crane {
  /** In the island's group, so a click on it is a click on the island. */
  group: Group;
  /** Where the hook is now, and puts it somewhere else. */
  pose: () => CranePose;
  set: (pose: CranePose) => void;
  /** Aims at a spot in the scene. */
  aim: (x: number, z: number) => Pick<CranePose, 'angle' | 'reach'>;
  /** The spot in the scene under the hook in a pose. */
  under: (pose: Pick<CranePose, 'angle' | 'reach'>) => { x: number; z: number };
  /** By the pier, where containers come and go. */
  yard: Pick<CranePose, 'angle' | 'reach'>;
  /** It reaches all of its island's barge, so it lifts containers from there. */
  overBarge: boolean;
}

/** How far out the containers come and go, as a share of the radius. */
const YARD = 0.8;
/** A cable never disappears into the jib. */
const SHORTEST = 0.1;

const box = (x: number, y: number, z: number) => new BoxGeometry(x, y, z);

export function craneKit(
  palette: Palette,
  material: Material,
  shadows: boolean,
  own: <T extends { dispose: () => void }>(resource: T) => T,
): (node: SceneLayout['nodes'][number]) => Crane {
  const jib = own(
    merged([
      { geometry: box(15.4, 0.42, 0.5), color: palette.crane, at: [6.2, 0, 0] },
      { geometry: box(1.4, 1.2, 1.4), color: palette.craneCab, at: [0, -0.9, 0] },
      { geometry: box(1.6, 1, 1), color: palette.craneWeight, at: [-1.6, -0.3, 0] },
    ]).scale(1.45, 1.2, 1.2),
  );
  const line = own(merged([{ geometry: box(0.07, 1, 0.07), color: palette.craneCable }]));
  const block = own(merged([{ geometry: box(1.4, 0.18, 0.9), color: palette.craneCable }]));
  const solid = (geometry: typeof jib) => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    return mesh;
  };

  return ({ radius, position, pier, barge, crane }) => {
    const [x, , z] = crane?.at ?? position;
    const mast = { x, z };
    const group = new Group();
    group.position.set(x - position[0], CRANE.jib, z - position[2]);
    const [cable, hook] = [solid(line), solid(block)];
    group.add(solid(jib), cable, hook);

    const aim = (x: number, z: number) => craneReach(mast, x, z);
    let now: CranePose = { ...PARKED, angle: crane?.angle ?? 0 };
    const set = (pose: CranePose) => {
      now = { angle: pose.angle, reach: pose.reach, height: pose.height };
      const length = Math.max(SHORTEST, CRANE.jib - pose.height);
      group.rotation.y = pose.angle;
      cable.scale.y = length;
      cable.position.set(pose.reach, -length / 2, 0);
      hook.position.set(pose.reach, -length, 0);
    };
    set(now);
    const out = new Vector3(0, 0, radius * YARD).applyAxisAngle(group.up, pier?.angle ?? 0);
    return {
      group,
      pose: () => now,
      set,
      aim,
      under: ({ angle, reach }) => ({
        x: mast.x + Math.cos(angle) * reach,
        z: mast.z - Math.sin(angle) * reach,
      }),
      yard: aim(position[0] + out.x, position[2] + out.z),
      overBarge: barge?.inReach ?? false,
    };
  };
}
