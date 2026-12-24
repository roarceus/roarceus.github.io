import type { ClusterNode } from '@/lib/content/cluster';

import type { SceneLayout, Vec3 } from './layout';

/**
 * From above, a dashed line on the water around the islands of one kind (stage-8 #343, ADR 0014 rule 15), with a tag as
 * a node selector would name them.
 */

type Spot = readonly [x: number, z: number];

export interface GroupLine {
  /** The label's key: `group:work`. */
  key: string;
  /** `role=work  3 nodes`. */
  text: string;
  /** Around the islands, one way round. */
  edge: Spot[];
  /** The ends of each dash along it. */
  dashes: [from: Spot, to: Spot][];
  /** Where the tag may go, best first: on the line, as near the lighthouse as it comes. */
  spots: Vec3[];
}

/** How far past an island's shore the line runs, and how many corners it takes to go around one. */
const ROOM = 7;
const SHORE = 1.48;
const CORNERS = 28;
const DASH = 4.2;
const GAP = 3;
/** How many spots the tag may try, and how many corners apart. */
const TAGS = { count: 8, apart: 3 };
/** How high over the water the tag's spot is. */
const TAG_Y = 1;

/** The smallest shape without dents around all of them (Andrew's monotone chain). */
function around(points: readonly Spot[]): Spot[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: readonly Spot[]) => {
    const kept: Spot[] = [];
    for (const point of list) {
      for (;;) {
        const [a, b] = [kept.at(-2), kept.at(-1)];
        if (!a || !b || (b[0] - a[0]) * (point[1] - a[1]) > (b[1] - a[1]) * (point[0] - a[0])) break;
        kept.pop();
      }
      kept.push(point);
    }
    return kept.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** Dashes all along a closed line: whole ones, so where it closes looks like the rest of it. */
function dashed(edge: readonly Spot[]): GroupLine['dashes'] {
  const legs = edge.map((from, i) => {
    const to = edge[(i + 1) % edge.length] ?? from;
    return { from, to, long: Math.hypot(to[0] - from[0], to[1] - from[1]) };
  });
  const long = legs.reduce((sum, leg) => sum + leg.long, 0);
  const step = long / Math.max(1, Math.round(long / (DASH + GAP)));
  const dashes: GroupLine['dashes'] = [];
  let along = 0;
  for (const { from, to, long: leg } of legs) {
    const at = (t: number): Spot => [
      from[0] + ((to[0] - from[0]) * t) / leg,
      from[1] + ((to[1] - from[1]) * t) / leg,
    ];
    // A dash that goes around a corner is in two parts.
    for (let start = -(along % step); start < leg; start += step) {
      const [a, b] = [Math.max(0, start), Math.min(leg, start + DASH)];
      // A sliver from rounding has no direction to be drawn in.
      if (b - a > 1e-3) dashes.push([at(a), at(b)]);
    }
    along += leg;
  }
  return dashes;
}

/** A TA stands with the schools (`places.ts`). */
const kindOf = (role: ClusterNode['role']) => (role === 'teaching' ? 'education' : role);

export function groupLines(
  layout: Pick<SceneLayout, 'nodes' | 'controlPlane'>,
  nodes: readonly Pick<ClusterNode, 'name' | 'role'>[],
): GroupLine[] {
  const [cx, , cz] = layout.controlPlane.position;
  const roles = new Map(nodes.map(({ name, role }) => [name, kindOf(role)]));
  const kinds = new Map<string, SceneLayout['nodes']>();
  for (const node of layout.nodes) {
    const kind = roles.get(node.name);
    if (kind !== undefined) kinds.set(kind, [...(kinds.get(kind) ?? []), node]);
  }
  return [...kinds].map(([kind, islands]) => {
    const edge = around(
      islands.flatMap(({ position: [x, , z], radius }) =>
        Array.from({ length: CORNERS }, (_, i): Spot => {
          const angle = (i * 2 * Math.PI) / CORNERS;
          const out = radius * SHORE + ROOM;
          return [x + Math.sin(angle) * out, z + Math.cos(angle) * out];
        }),
      ),
    );
    const off = ([x, z]: Spot) => Math.hypot(x - cx, z - cz);
    return {
      key: `group:${kind}`,
      text: `role=${kind}  ${String(islands.length)} node${islands.length === 1 ? '' : 's'}`,
      edge,
      dashes: dashed(edge),
      spots: [...edge]
        .sort((a, b) => off(a) - off(b))
        .filter((_, i) => i % TAGS.apart === 0)
        .slice(0, TAGS.count)
        .map(([x, z]): Vec3 => [x, TAG_Y, z]),
    };
  });
}
