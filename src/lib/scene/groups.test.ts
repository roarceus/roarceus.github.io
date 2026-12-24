import { describe, expect, it } from 'vitest';

import { groupLines, type GroupLine } from './groups';
import { sceneLayout } from './layout';
import { SNAPSHOT, snapshotOf } from './test-harbor';

const layout = sceneLayout(SNAPSHOT);
const groups = groupLines(layout, SNAPSHOT.nodes);
/** How far inside a line that goes one way round a spot is; less than 0 outside. */
const inside = (edge: GroupLine['edge'], x: number, z: number) =>
  Math.min(
    ...edge.map((a, i) => {
      const b = edge[(i + 1) % edge.length] ?? a;
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) / long;
    }),
  );

describe('groupLines (#343)', () => {
  it('names each kind of work and how many islands it has, past ones too', () => {
    expect(groups.map(({ key, text }) => [key, text])).toEqual([
      ['group:education', 'role=education  2 nodes'],
      ['group:work', 'role=work  3 nodes'],
      ['group:personal', 'role=personal  1 node'],
    ]);
  });

  it('goes around its own islands with room, and around no other one', () => {
    for (const { key, edge } of groups) {
      for (const { name, position, radius } of layout.nodes) {
        const role = SNAPSHOT.nodes.find((node) => node.name === name)?.role ?? '';
        const room = inside(edge, position[0], position[2]);
        if (key === `group:${role}`) expect(room, `${name} in ${key}`).toBeGreaterThan(radius * 1.48 + 6);
        else expect(room, `${name} in ${key}`).toBeLessThan(-radius * 1.48);
      }
      const [x, , z] = layout.controlPlane.position;
      expect(inside(edge, x, z), `the lighthouse in ${key}`).toBeLessThan(-13);
    }
  });

  it('is dashed evenly all around, where it closes too', () => {
    for (const { edge, dashes } of groups) {
      const ends = dashes.map(([from, to]) => Math.hypot(to[0] - from[0], to[1] - from[1]));
      const long = edge.reduce((sum, a, i) => {
        const b = edge[(i + 1) % edge.length] ?? a;
        return sum + Math.hypot(b[0] - a[0], b[1] - a[1]);
      }, 0);
      const drawn = ends.reduce((sum, dash) => sum + dash, 0);
      expect(Math.max(...ends)).toBeLessThanOrEqual(4.2 + 1e-6);
      // One without a length has no direction, and its corners are NaN.
      expect(Math.min(...ends)).toBeGreaterThan(1e-3);
      expect(drawn / long).toBeGreaterThan(0.53);
      expect(drawn / long).toBeLessThan(0.63);
    }
  });

  it('has its tag on the line, on the side of the lighthouse', () => {
    const [cx, , cz] = layout.controlPlane.position;
    for (const { edge, spots } of groups) {
      const off = edge.map(([x, z]) => Math.hypot(x - cx, z - cz));
      const [first] = spots;
      expect(Math.hypot((first?.[0] ?? 0) - cx, (first?.[2] ?? 0) - cz)).toBeCloseTo(Math.min(...off));
      expect(spots.length).toBeGreaterThan(3);
    }
  });

  it('counts a teaching job with the schools it stands by', () => {
    const nodes = snapshotOf([
      { name: 'school', role: 'education', cordoned: false, count: 1 },
      { name: 'ta', role: 'teaching', cordoned: false, count: 1 },
    ]);
    expect(groupLines(sceneLayout(nodes), nodes.nodes).map(({ text }) => text)).toEqual([
      'role=education  2 nodes',
    ]);
  });
});
