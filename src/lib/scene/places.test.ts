import { describe, expect, it } from 'vitest';

import type { ClusterNode } from '@/lib/content/cluster';

import { bayOf } from './bay';
import { sceneLayout } from './layout';
import { BARGE, ISLAND, PAST_ISLAND, placesOf, REACH } from './places';
import { apart, boxes, off, snapshotOf } from './test-harbor';

type Role = ClusterNode['role'];
const at = (name: string, role: Role, cordoned = false, radius = cordoned ? PAST_ISLAND : ISLAND) => ({
  name,
  role,
  cordoned,
  radius,
});
/** Shaped like today's content, newest first. */
const TODAY = [
  at('northeastern', 'education'),
  at('mastercontrol', 'work'),
  at('capgemini', 'work'),
  at('personal', 'personal'),
  at('mumbai', 'education', true),
  at('sparks-foundation', 'work', true),
];
/** From the lighthouse: how far, and how far clockwise of the sunset. */
const from = ([x, z]: readonly [number, number]) => {
  const turn = Math.atan2(x, -6 - z) + 0.5;
  return { far: Math.hypot(x, z + 6), turn: Math.atan2(Math.sin(turn), Math.cos(turn)) };
};
const around = (nodes: Parameters<typeof placesOf>[0]) =>
  new Map([...placesOf(nodes)].map(([name, place]) => [name, from(place.at)]));

/** Today's nodes and one or two more, wherever they come in the order. */
const MORE: [string, typeof TODAY][] = [
  ['today', TODAY],
  ['a new job', [at('new', 'work'), ...TODAY]],
  ['a new degree', [at('new', 'education'), ...TODAY]],
  ['a new teaching job', [at('new', 'teaching'), ...TODAY]],
  ['another past job', [...TODAY, at('older', 'work', true)]],
  ['another past degree', [...TODAY, at('older', 'education', true)]],
  ['three new jobs', [at('a', 'work'), at('b', 'work'), at('c', 'work'), ...TODAY]],
  ['a big island', TODAY.map((node) => (node.name === 'mastercontrol' ? { ...node, radius: 32 } : node))],
];

describe('placesOf (#343)', () => {
  it('stands jobs to the left of the sunset, education to its right, and my own things behind home', () => {
    const places = around(TODAY);
    for (const name of ['mastercontrol', 'capgemini', 'sparks-foundation'])
      expect(places.get(name)?.turn, name).toBeLessThan(0);
    for (const name of ['northeastern', 'mumbai']) expect(places.get(name)?.turn, name).toBeGreaterThan(0);
    expect(Math.abs(places.get('personal')?.turn ?? 0)).toBeGreaterThan(Math.PI / 2);
  });

  it('puts every past place further out than every live one', () => {
    const places = around(TODAY);
    const far = (cordoned: boolean) =>
      TODAY.filter((node) => node.cordoned === cordoned).map((node) => places.get(node.name)?.far ?? 0);
    expect(Math.min(...far(true))).toBeGreaterThan(Math.max(...far(false)));
  });

  it('puts every past place near the sunset, with more of them too', () => {
    for (const [name, nodes] of MORE) {
      const places = around(nodes);
      for (const node of nodes.filter(({ cordoned }) => cordoned))
        expect(Math.abs(places.get(node.name)?.turn ?? 9), `${name}: ${node.name}`).toBeLessThan(1);
    }
  });

  it('is balanced, never mirrored: no two distances or turns are the same', () => {
    const places = [...around(TODAY).values()];
    places.forEach((a, i) => {
      for (const b of places.slice(i + 1)) {
        expect(Math.abs(a.far - b.far)).toBeGreaterThan(3);
        expect(Math.abs(Math.abs(a.turn) - Math.abs(b.turn))).toBeGreaterThan(0.015);
      }
    });
  });

  it('goes by role and age, never by name', () => {
    const renamed = TODAY.map((node, i) => ({ ...node, name: `n${String(i)}` }));
    expect([...placesOf(renamed).values()]).toEqual([...placesOf(TODAY).values()]);
  });

  it('gives a new job the newest place of its kind, and leaves the other kinds where they are', () => {
    const [before, after] = [placesOf(TODAY), placesOf([at('new', 'work'), ...TODAY])];
    expect(after.get('new')).toEqual(before.get('mastercontrol'));
    expect(after.get('mastercontrol')).toEqual(before.get('capgemini'));
    for (const name of ['northeastern', 'personal', 'mumbai', 'sparks-foundation'])
      expect(after.get(name), name).toEqual(before.get(name));
  });

  it.each(MORE)(
    'keeps the whole of each island, with its pier, dock, and barge, off every other: %s',
    (_, nodes) => {
      const places = [...placesOf(nodes).values()];
      expect(places).toHaveLength(nodes.length);
      const reach = ({ radius, pier }: (typeof places)[number]) =>
        pier === undefined ? REACH.pastDock(radius) + 6 : REACH.barge(radius) + BARGE.width / 3;
      places.forEach((a, i) => {
        expect(from(a.at).far - reach(a)).toBeGreaterThan(31 + 6);
        for (const b of places.slice(i + 1))
          expect(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1])).toBeGreaterThan(reach(a) + reach(b));
      });
    },
  );

  it('has a pier and a barge on every live island, on opposite ends of its front, and none on a past one', () => {
    for (const { pier, barge, front, side } of [...placesOf(TODAY).values()].slice(0, 4)) {
      if (pier === undefined || barge === undefined) throw new Error('no pier or barge');
      expect(Math.sign(pier - front)).toBe(side);
      expect(Math.sign(barge - front)).toBe(side);
      expect(Math.abs(barge - pier)).toBeGreaterThan(1.2);
    }
    for (const name of ['mumbai', 'sparks-foundation'])
      expect(placesOf(TODAY).get(name)).toMatchObject({ pier: undefined, barge: undefined });
  });
});

describe.each(MORE)('the harbor in its bay: %s', (_, nodes) => {
  const layout = sceneLayout(
    snapshotOf(nodes.map((node) => ({ ...node, count: node.radius > 30 ? 40 : 2 }))),
  );

  it('keeps piers, barges, docks, and the raft apart', () => {
    const all = boxes(layout);
    for (const box of all) {
      for (const node of layout.nodes) {
        if (box.name.startsWith(`${node.name}'s`)) continue;
        expect(off(box, node.position), `${box.name} / ${node.name}`).toBeGreaterThan(node.radius * 1.25 + 4);
      }
      for (const [name, dock] of Object.entries(layout.docks))
        if (!box.name.startsWith(`${name}'s`))
          expect(off(box, dock), `${box.name} / ${name}`).toBeGreaterThan(6);
    }
  });

  it('is all in water, with room to sail around it', () => {
    const bay = bayOf(layout);
    for (const { name, position, radius } of layout.nodes)
      expect(bay.room(position[0], position[2]) - radius, name).toBeGreaterThan(40);
    for (const [name, dock] of Object.entries(layout.docks))
      expect(bay.room(dock[0], dock[2]), name).toBeGreaterThan(25);
    for (const { x, z, r } of bay.solids)
      for (const { name, position, radius } of layout.nodes)
        expect(apart(position, [x, 0, z]) - radius - r, name).toBeGreaterThan(8);
  });
});
