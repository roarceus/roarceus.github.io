import { describe, expect, it } from 'vitest';

import type { ClusterNode, Pod } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';

import { flatHarbor, FLAT_POD, TARGET, type FlatHarbor } from './flat';

import type { Arrangement } from './places';

const pods = (prefix: string, count: number): Pod[] =>
  Array.from({ length: count }, (_, i) => ({
    slug: `${prefix}-${String(i)}`,
    name: prefix,
    phase: 'Completed',
  }));
const node = (name: string, count: number, role: ClusterNode['role'] = 'work', cordoned = false) => ({
  name,
  label: name,
  role,
  cordoned,
  pods: pods(name, count),
});
/** Shaped like my content: the newest first. */
const TODAY: ClusterNode[] = [
  node('school', 5, 'education'),
  node('new-job', 2),
  node('mine', 2, 'personal'),
  node('old-job', 2),
  node('college', 6, 'education', true),
  node('internship', 1, 'work', true),
];
const award = (id: string, on: string | undefined) => ({ id, title: id, node: on });
const snapshot = (nodes = TODAY, more: object = {}) =>
  ({
    nodes,
    unscheduled: [],
    certifications: [
      { id: 'cka', status: 'issued' },
      { id: 'ckad', status: 'in-progress' },
    ],
    achievements: [award('one', 'college'), award('two', 'college'), award('no-node', undefined)],
    ...more,
  }) as unknown as ClusterSnapshot;

const BOTH = ['wide', 'upright'] as const;
const harbor = (arrangement: Arrangement, nodes?: ClusterNode[], more?: object) =>
  flatHarbor(snapshot(nodes, more), arrangement);
const islandOf = (flat: FlatHarbor, name: string) => {
  const found = flat.islands.find((each) => each.name === name);
  if (!found) throw new Error(name);
  return found;
};

interface Point {
  x: number;
  y: number;
}
interface Box extends Point {
  width: number;
  height: number;
}
const around = ({ x, y }: Point, width: number, height = width): Box => ({
  x: x - width / 2,
  y: y - height / 2,
  width,
  height,
});
/** Spots are rounded to a hundredth, so neighbors that share an edge may lap that much. */
const cross = (a: Box, b: Box) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.02 &&
  Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.02;
/** How far inside a hexagon with a corner on top a point is (under 0: outside). */
const inside = ({ x, y }: Point, at: Point, radius: number) => {
  const [dx, dy] = [Math.abs(x - at.x), Math.abs(y - at.y)];
  const side = radius * Math.cos(Math.PI / 6);
  return side - Math.max(dx, dx / 2 + dy * Math.cos(Math.PI / 6));
};
const corners = ({ x, y, width, height }: Box): Point[] => [
  { x, y },
  { x: x + width, y },
  { x, y: y + height },
  { x: x + width, y: y + height },
];

const MANY: ClusterNode[] = [node('third-job', 1), node('second-school', 1, 'teaching'), ...TODAY];
const CASES = [
  ['wide', 'today', TODAY],
  ['upright', 'today', TODAY],
  ['wide', 'more nodes than places', MANY],
  ['upright', 'more nodes than places', MANY],
] as const;

describe('flatHarbor', () => {
  it.each(BOTH)('stands the islands as the 3D harbor does: by kind of work and age (%s)', (arrangement) => {
    const flat = harbor(arrangement);
    const [school, job, mine, old, college, internship] = TODAY.map(({ name }) => islandOf(flat, name).at);
    // Work on the left, the newest further up; education and my own on the right.
    for (const left of [job, old, internship]) expect(left?.x).toBeLessThan(flat.lighthouse.x);
    for (const right of [school, mine, college]) expect(right?.x).toBeGreaterThan(flat.lighthouse.x);
    for (const up of [job, school]) expect(up?.y).toBeLessThan(flat.lighthouse.y);
    for (const down of [old, mine]) expect(down?.y).toBeGreaterThan(flat.lighthouse.y);
    // Past places are the furthest out.
    const far = (at?: Point) =>
      Math.hypot((at?.x ?? 0) - flat.lighthouse.x, (at?.y ?? 0) - flat.lighthouse.y);
    for (const past of [college, internship])
      for (const live of [school, job, mine, old]) expect(far(past)).toBeGreaterThan(far(live));
  });

  it('never places an island by its name', () => {
    const renamed = TODAY.map((each, i) => ({ ...each, name: `n${String(i)}` }));
    expect(harbor('wide', renamed).islands.map(({ at }) => at)).toEqual(
      harbor('wide').islands.map(({ at }) => at),
    );
  });

  it.each(CASES)(
    'keeps the islands, the lighthouse, and the ship apart (%s, %s)',
    (arrangement, _, nodes) => {
      const flat = harbor(arrangement, nodes);
      expect(flat.islands).toHaveLength(nodes.length);
      // Side by side, not corner to corner: two hexagons touch at their sides first.
      const discs = [
        { name: 'lighthouse', at: flat.lighthouse, radius: 9 },
        ...flat.islands.map(({ name, at }) => ({ name, at, radius: 12.6 })),
      ];
      discs.forEach((a, i) => {
        for (const b of discs.slice(i + 1)) {
          const apart = Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y);
          expect(apart, `${a.name} / ${b.name}`).toBeGreaterThan((a.radius + b.radius) * 0.95);
        }
      });
      for (const [name, ship] of [
        ['home', flat.ship] as const,
        ...flat.islands.map(({ name, dock }) => [name, dock] as const),
      ])
        for (const disc of discs)
          for (const corner of corners({ x: ship.x - 1.5, y: ship.y - 3.5, width: 3, height: 7 }))
            expect(inside(corner, disc.at, disc.radius), `ship at ${name} / ${disc.name}`).toBeLessThan(0);
    },
  );

  it.each(BOTH)("moors the ship beside each island, on the lighthouse's side (%s)", (arrangement) => {
    const flat = harbor(arrangement);
    for (const { at, dock, cordoned } of flat.islands) {
      if (cordoned && arrangement === 'wide') {
        // A neighbor's barge comes up beside these, so the ship lies under their names.
        expect(Math.abs(dock.x - at.x)).toBeLessThan(3);
        expect(dock.y - at.y).toBeGreaterThan(20);
        expect(dock.y - at.y).toBeLessThan(26);
        continue;
      }
      expect(Math.abs(dock.x)).toBeLessThan(Math.abs(at.x));
      expect(Math.abs(dock.y - at.y)).toBeLessThan(3);
      expect(Math.abs(dock.x - at.x)).toBeLessThan(15);
    }
  });

  it('stands seven pods on the ground from back to front, and five over them', () => {
    const { at, slots } = islandOf(harbor('wide'), 'school');
    expect(slots).toHaveLength(12);
    const from = slots.map(({ x, y }) => [
      Math.round((x - at.x) * 100) / 100,
      Math.round((y - at.y) * 100) / 100,
    ]);
    expect(from.slice(0, 7)).toEqual([
      [-2.25, -4.4],
      [2.25, -4.4],
      [-4.5, 0],
      [0, 0],
      [4.5, 0],
      [-2.25, 4.4],
      [2.25, 4.4],
    ]);
    // Up by less than a pod, so the one under it still shows.
    for (const [slot, under] of [
      [7, 1],
      [8, 2],
      [9, 3],
      [10, 4],
      [11, 0],
    ] as const) {
      expect(slots[slot]?.x).toBe(slots[under]?.x);
      const up = (slots[under]?.y ?? 0) - (slots[slot]?.y ?? 0);
      expect(up).toBeGreaterThan(1);
      expect(up).toBeLessThan(FLAT_POD.height / 2);
    }
  });

  it('draws the pods smaller, not the island bigger, when a node has more of its own than places', () => {
    const flat = harbor('wide', [node('busy', 20), ...TODAY.slice(1)]);
    const busy = islandOf(flat, 'busy');
    expect(busy.slots).toHaveLength(20);
    expect(busy.size).toBeLessThan(1);
    for (const slot of busy.slots)
      for (const corner of corners(around(slot, FLAT_POD.width * busy.size, FLAT_POD.height * busy.size)))
        expect(inside(corner, busy.at, 9.3)).toBeGreaterThanOrEqual(-0.01);
    busy.slots.forEach((a, i) => {
      for (const b of busy.slots.slice(i + 1))
        expect(
          cross(
            around(a, TARGET.width * busy.size, TARGET.height * busy.size),
            around(b, TARGET.width * busy.size, TARGET.height * busy.size),
          ),
        ).toBe(false);
    });
    expect(islandOf(flat, 'new-job').size).toBe(1);
  });

  it.each(BOTH)('gives every pod, part, and flag a target that meets no other (%s)', (arrangement) => {
    const flat = harbor(arrangement, undefined, {
      achievements: [...['a', 'b', 'c', 'd', 'e'].map((id) => award(id, 'college')), award('f', 'new-job')],
    });
    const targets = [
      ...flat.islands.flatMap(({ name, slots }) =>
        slots.slice(0, 7).map((slot, i) => ({
          key: `${name} ${String(i)}`,
          box: around(slot, TARGET.width, TARGET.height),
        })),
      ),
      ...flat.parts.map(({ name, at }) => ({ key: name, box: around(at, TARGET.small) })),
      ...flat.flags.map(({ key, at }) => ({ key, box: around(at, TARGET.small) })),
    ];
    expect(flat.flags).toHaveLength(8);
    targets.forEach((a, i) => {
      for (const b of targets.slice(i + 1)) expect(cross(a.box, b.box), `${a.key} / ${b.key}`).toBe(false);
    });
    // 24px or more on a phone of 375x812, whose map box is 375x599 (WCAG 2.5.8).
    const [, , width, height] = harbor(arrangement).view;
    if (arrangement === 'upright')
      expect(
        Math.min(TARGET.width, TARGET.height, TARGET.small) * Math.min(375 / width, 599 / height),
      ).toBeGreaterThan(24);
  });

  it.each(BOTH)('finds more flags spots of their own, clear of everything there (%s)', (arrangement) => {
    const flat = harbor(arrangement, undefined, {
      certifications: Array.from({ length: 7 }, (_, i) => ({ id: `c${String(i)}`, status: 'issued' })),
      achievements: ['college', 'new-job'].flatMap((on) =>
        Array.from({ length: 7 }, (_, i) => award(`${on}-${String(i)}`, on)),
      ),
    });
    expect(flat.flags).toHaveLength(21);
    const targets = [
      ...flat.flags.map(({ key, at }) => ({ key, box: around(at, TARGET.small) })),
      ...flat.parts.map(({ name, at }) => ({ key: name, box: around(at, TARGET.small) })),
      ...flat.islands.flatMap(({ name, slots }) =>
        slots
          .slice(0, 7)
          .map((at, i) => ({ key: `${name} ${String(i)}`, box: around(at, TARGET.width, TARGET.height) })),
      ),
    ];
    const met = targets.flatMap((a, i) =>
      targets.slice(i + 1).flatMap((b) => (cross(a.box, b.box) ? [`${a.key} and ${b.key}`] : [])),
    );
    expect(met).toEqual([]);
  });

  it.each(BOTH)('floats the plunger beside the lighthouse, off everything there (%s)', (arrangement) => {
    const { plunger, lighthouse, islands, flags, ship } = harbor(arrangement);
    const off = ({ x, y }: { x: number; y: number }) => Math.hypot(x - plunger.x, y - plunger.y);
    expect(plunger.x).toBeLessThan(lighthouse.x);
    expect(off(lighthouse)).toBeGreaterThan(9 + TARGET.small / 2 - 0.5);
    for (const { at } of islands) expect(off(at)).toBeGreaterThan(12.6 + TARGET.small / 2);
    for (const { at } of flags) expect(off(at)).toBeGreaterThan(TARGET.small);
    expect(off(ship)).toBeGreaterThan(8);
  });

  it('says so when there is no room for one more flag', () => {
    const certifications = Array.from({ length: 60 }, (_, i) => ({ id: `c${String(i)}`, status: 'issued' }));
    expect(() => harbor('wide', undefined, { certifications })).toThrow(/no room/);
  });

  it.each(BOTH)(
    'flies every flag inside its island, one in progress at half the pole (%s)',
    (arrangement) => {
      const flat = harbor(arrangement);
      expect(flat.flags.map(({ key, half }) => [key, half])).toEqual([
        ['certificate:cka', false],
        ['certificate:ckad', true],
        ['achievement:one', false],
        ['achievement:two', false],
      ]);
      const college = islandOf(flat, 'college').at;
      for (const { key, at } of flat.flags.slice(2))
        for (const corner of corners(around(at, 2.4, 3.6)))
          expect(inside(corner, college, 12.6), key).toBeGreaterThan(0);
      const [cka, ckad] = flat.flags;
      expect(cka?.at.x).toBeLessThan(flat.lighthouse.x);
      expect(ckad?.at.x).toBeGreaterThan(flat.lighthouse.x);
    },
  );

  it('stands the parts where the concept has them', () => {
    const { lighthouse, parts } = harbor('wide');
    const from = Object.fromEntries(
      parts.map(({ name, at }) => [
        name.replace(/-control-plane$/, ''),
        [at.x - lighthouse.x, at.y - lighthouse.y],
      ]),
    );
    expect(Object.keys(from)).toEqual([
      'kube-apiserver',
      'etcd',
      'kube-scheduler',
      'kube-controller-manager',
    ]);
    expect(from.etcd?.[0]).toBeLessThan(0);
    expect(from['kube-scheduler']?.[0]).toBeGreaterThan(0);
    expect(from['kube-controller-manager']?.[1]).toBeGreaterThan(3);
  });

  it.each(BOTH)(
    'moors a barge for 8 in open water at each live island, and none at a past one (%s)',
    (arrangement) => {
      const flat = harbor(arrangement);
      const barges = flat.islands.flatMap(({ name, barge }) => (barge ? [{ name, barge }] : []));
      expect(barges.map(({ name }) => name)).toEqual(['school', 'new-job', 'mine', 'old-job']);
      for (const { name, barge } of barges) {
        expect(barge.slots).toHaveLength(8);
        const waiting = barge.slots.map((slot) => around(slot, FLAT_POD.width * 0.9, FLAT_POD.height * 0.9));
        waiting.forEach((pod, i) => {
          for (const corner of corners(pod)) {
            expect(corner.x).toBeGreaterThan(barge.x);
            expect(corner.x).toBeLessThan(barge.x + barge.width);
            expect(corner.y).toBeGreaterThan(barge.y);
            expect(corner.y).toBeLessThan(barge.y + barge.height);
          }
          for (const other of waiting.slice(i + 1)) expect(cross(pod, other)).toBe(false);
        });
        for (const corner of corners(barge)) {
          for (const each of flat.islands)
            expect(inside(corner, each.at, 12.6), `${name} / ${each.name}`).toBeLessThan(0);
          expect(inside(corner, flat.lighthouse, 9), name).toBeLessThan(0);
        }
        for (const other of barges) if (other.name !== name) expect(cross(barge, other.barge)).toBe(false);
        for (const { dock } of flat.islands)
          expect(cross(barge, { x: dock.x - 1.5, y: dock.y - 3.5, width: 3, height: 7 }), name).toBe(false);
      }
    },
  );

  it.each(CASES)('fits everything in its view (%s, %s)', (arrangement, _, nodes) => {
    const flat = harbor(arrangement, nodes, { unscheduled: pods('later', 2) });
    const [x, y, width, height] = flat.view;
    const boxes = [
      ...flat.islands.map(({ at }) => around(at, 21.8, 25.2)),
      ...(flat.raft ? [flat.raft] : []),
    ];
    expect(boxes).toHaveLength(nodes.length + 1);
    for (const box of boxes) {
      expect(box.x).toBeGreaterThan(x);
      expect(box.y).toBeGreaterThan(y);
      expect(box.x + box.width).toBeLessThan(x + width);
      expect(box.y + box.height).toBeLessThan(y + height);
    }
  });

  it.each(BOTH)('has a raft only while a project has no node, clear of every island (%s)', (arrangement) => {
    expect(harbor(arrangement).raft).toBeUndefined();
    const { raft, islands, lighthouse } = harbor(arrangement, undefined, { unscheduled: pods('later', 2) });
    if (!raft) throw new Error('no raft');
    expect(raft.slots).toHaveLength(8);
    for (const corner of corners(raft)) {
      for (const { at } of islands) expect(inside(corner, at, 12.6)).toBeLessThan(0);
      expect(inside(corner, lighthouse, 9)).toBeLessThan(0);
    }
  });
});
