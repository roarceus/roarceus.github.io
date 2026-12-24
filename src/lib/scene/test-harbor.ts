import { BOOTH_NODE } from '@/lib/commands/booth';
import type { ClusterNode } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';

import { boothPlace } from './booth-place';
import { sceneLayout, type SceneLayout, type Vec3 } from './layout';
import { BARGE, HULL } from './places';
import { roomIn, waysIn } from './swimmers';

/** A harbor shaped like ours, and what the ship may not touch in it, for the tests of `sail.ts` and `helm.ts`. */

const node = (name: string, role: ClusterNode['role'], count: number, cordoned = false): ClusterNode => ({
  name,
  label: name,
  role,
  cordoned,
  pods: Array.from({ length: count }, (_, i) => ({
    slug: `${name}-${String(i)}`,
    name,
    phase: 'Completed' as const,
  })),
});
/** Shaped like today's content, newest first, so every stand of `places.ts` is taken. */
export const SNAPSHOT = {
  nodes: [
    node('northeastern', 'education', 5),
    node('mastercontrol', 'work', 2),
    node('capgemini', 'work', 2),
    node('personal', 'personal', 2),
    node('mumbai', 'education', 6, true),
    node('sparks-foundation', 'work', 1, true),
  ],
  unscheduled: [],
  certifications: [],
  achievements: [
    { id: 'star', title: 'star', node: 'capgemini', date: '2020-01', summary: '' },
    { id: 'elsewhere', title: 'elsewhere', date: '2020-01', summary: '' },
  ],
} as unknown as ClusterSnapshot;
export const LAYOUTS: [string, SceneLayout][] = [['today', sceneLayout(SNAPSHOT)]];
/** A harbor of these nodes alone, each with `count` pods. */
export const snapshotOf = (
  nodes: readonly { name: string; role: ClusterNode['role']; cordoned: boolean; count: number }[],
): ClusterSnapshot => ({
  ...SNAPSHOT,
  nodes: nodes.map(({ name, role, cordoned, count }) => node(name, role, count, cordoned)),
});
/** A planned project waits on the raft behind the lighthouse. */
const PLANNED = {
  ...SNAPSHOT,
  unscheduled: [{ slug: 'planned', name: 'planned', phase: 'Pending' }],
} as unknown as ClusterSnapshot;
export const WITH_RAFT: [string, SceneLayout][] = [['with a raft', sceneLayout(PLANNED)]];
export const HOME = 'berth';
export const ports = (layout: SceneLayout) => [undefined, ...layout.nodes.map(({ name }) => name)];
export const spot = (layout: SceneLayout, port: string | undefined): Vec3 =>
  (port === undefined ? undefined : layout.docks[port]) ?? layout.ship;
export const pairs = (layout: SceneLayout) =>
  ports(layout).flatMap((from) =>
    ports(layout)
      .filter((to) => to !== from)
      .map((to) => ({ from, to, name: `${from ?? HOME} to ${to ?? HOME}` })),
  );
export const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Where my booth's deck is (#344). */
const decks = (layout: Pick<SceneLayout, 'nodes'>) => {
  const deck = boothPlace(layout)?.deck;
  return deck
    ? [{ name: `${BOOTH_NODE}'s booth`, ...deck, across: deck.width / 2, along: deck.length / 2 }]
    : [];
};
/** Piers, barges, and the booth as boxes: the middle, the angle they point at, and half their width and length. */
export const boxes = ({ nodes, pods, raft }: SceneLayout) => [
  ...decks({ nodes }),
  ...(pods.some((pod) => pod.node === undefined)
    ? [{ name: 'the raft', at: raft, angle: 0, across: BARGE.width / 2, along: BARGE.depth / 2 }]
    : []),
  ...nodes.flatMap(({ name, pier, barge }) => [
    ...(pier ? [{ name: `${name}'s pier`, ...pier, across: 1.05, along: pier.length / 2 }] : []),
    ...(barge
      ? [{ name: `${name}'s barge`, ...barge, across: BARGE.width / 2, along: BARGE.depth / 2 }]
      : []),
  ]),
];
/** How far a spot is from a box; 0 inside it. */
export const off = (box: ReturnType<typeof boxes>[number], [x, , z]: Vec3) => {
  const [dx, dz] = [x - box.at[0], z - box.at[2]];
  const across = Math.abs(dx * Math.cos(box.angle) - dz * Math.sin(box.angle)) - box.across;
  const along = Math.abs(dx * Math.sin(box.angle) + dz * Math.cos(box.angle)) - box.along;
  return Math.hypot(Math.max(0, across), Math.max(0, along));
};
/** The bow, the middle of each side, and the corners of the stern. */
export const hull = (at: Vec3, heading: number): Vec3[] =>
  [
    [HULL.bow, 0],
    [HULL.bow / 2, HULL.beam / 2],
    [HULL.bow / 2, -HULL.beam / 2],
    [0, HULL.beam / 2],
    [0, -HULL.beam / 2],
    [-HULL.stern, HULL.beam / 2],
    [-HULL.stern, -HULL.beam / 2],
  ].map(([x = 0, z = 0]) => [
    at[0] + x * Math.cos(heading) + z * Math.sin(heading),
    0,
    at[2] - x * Math.sin(heading) + z * Math.cos(heading),
  ]);
/** How far a spot is from the hull as it's drawn, with its pointed bow; less than 0 in it. */
export const offOutline = ({ at, heading }: { at: Vec3; heading: number }, [x, , z]: Vec3) => {
  const [dx, dz] = [x - at[0], z - at[2]];
  const along = dx * Math.cos(heading) - dz * Math.sin(heading);
  const across = Math.abs(dx * Math.sin(heading) + dz * Math.cos(heading));
  const corners = [
    [-HULL.stern, 0],
    [-HULL.stern, HULL.beam / 2],
    [HULL.bow / 2, HULL.beam / 2],
    [HULL.bow, 0],
  ] as const;
  let [least, inside] = [Infinity, true];
  corners.slice(1).forEach(([bx, bz], i) => {
    const [ax, az] = corners[i] ?? [bx, bz];
    const [wayX, wayZ] = [bx - ax, bz - az];
    const t = ((along - ax) * wayX + (across - az) * wayZ) / (wayX ** 2 + wayZ ** 2);
    const share = Math.min(1, Math.max(0, t));
    least = Math.min(least, Math.hypot(along - ax - wayX * share, across - az - wayZ * share));
    if (wayX * (across - az) - wayZ * (along - ax) > 0) inside = false;
  });
  return inside ? -least : least;
};
/** All the parts of something at once. */
export const finish = <T>(parts: Generator<undefined, T>): T => {
  for (;;) {
    const part = parts.next();
    if (part.done) return part.value;
  }
};
const ways = new WeakMap<SceneLayout, Parameters<typeof roomIn>[2]>();
/** As `roomIn`, with the ship's ways worked out once for all of a file's tests. */
export const roomOf = (layout: SceneLayout, bay: Parameters<typeof roomIn>[1]) => {
  const all = ways.get(layout) ?? finish(waysIn(layout));
  ways.set(layout, all);
  return roomIn(layout, bay, all);
};
