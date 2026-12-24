import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial } from 'three';

import type { ClusterNode } from '@/lib/content/cluster';
import { groupLines, type GroupLine } from '@/lib/scene/groups';
import type { SceneLayout, Vec3 } from '@/lib/scene/layout';

/** Draws the lines around the kinds of islands (stage-8 #343), which show from above. Loads with the landmarks. */

/** How thick the line is, each side of its middle, how high over the water it lies, and the most each part shows. */
const LINE = { half: 0.55, y: 0.75, shows: 0.85 };
const FILL = { y: 0.7, shows: 0.07 };

export interface Groups {
  group: Group;
  lines: readonly GroupLine[];
  /** How much of them shows, from 0 near the water to 1 from above. */
  show: (share: number) => void;
}

export function buildGroups(
  layout: SceneLayout,
  nodes: readonly Pick<ClusterNode, 'name' | 'role'>[],
  paint: { line: string; fill: string },
  own: <T extends { dispose: () => void }>(resource: T) => T,
): Groups {
  const group = new Group();
  const flat = (color: string) =>
    own(
      new MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
        side: DoubleSide,
      }),
    );
  const [line, fill] = [flat(paint.line), flat(paint.fill)];
  const add = (corners: Vec3[], material: MeshBasicMaterial) => {
    const geometry = own(new BufferGeometry());
    geometry.setAttribute('position', new Float32BufferAttribute(corners.flat(), 3));
    const mesh = new Mesh(geometry, material);
    // A click goes through it, to the water or the island.
    mesh.raycast = () => undefined;
    group.add(mesh);
  };
  const lines = groupLines(layout, nodes);
  // All of them in two draws: they show together.
  add(
    lines.flatMap(({ edge }) =>
      edge.flatMap((a, i): Vec3[] =>
        [edge[0] ?? a, a, edge[(i + 1) % edge.length] ?? a].map(([x, z]): Vec3 => [x, FILL.y, z]),
      ),
    ),
    fill,
  );
  add(
    lines.flatMap(({ dashes }) =>
      dashes.flatMap(([[ax, az], [bx, bz]]) => {
        const long = Math.hypot(bx - ax, bz - az);
        const [ox, oz] = [((az - bz) / long) * LINE.half, ((bx - ax) / long) * LINE.half];
        const [p, q, r, s]: [Vec3, Vec3, Vec3, Vec3] = [
          [ax - ox, LINE.y, az - oz],
          [bx - ox, LINE.y, bz - oz],
          [bx + ox, LINE.y, bz + oz],
          [ax + ox, LINE.y, az + oz],
        ];
        return [p, q, r, p, r, s];
      }),
    ),
    line,
  );
  group.visible = false;
  return {
    group,
    lines,
    show: (share) => {
      group.visible = share > 0;
      line.opacity = LINE.shows * share;
      fill.opacity = FILL.shows * share;
    },
  };
}
