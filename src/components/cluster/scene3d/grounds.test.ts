import { Box3, Euler, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { LANDMARKS } from '@/lib/content/landmarks';
import { DECK, ISLAND, QUAY } from '@/lib/scene/places';

import { grounds, LANE_WIDTH, laneOf, PATH, PATH_WIDTH } from './grounds';
import { furnish } from './landmarks';

import type { Painted } from './landmark-kit';

/** Every island, with its quay on either side. */
const EVERY = LANDMARKS.flatMap((landmark) => [1, -1].map((side) => ({ landmark, side })));
const PAST = new Set(['college', 'shed']);
const WAYS = new Set(['ground-path', 'ground-past-path', 'ground-lane']);
const build = (landmark: (typeof LANDMARKS)[number], side: number) => {
  const { solid, lit } = grounds(landmark, PAST.has(landmark), side);
  return [...solid, ...lit];
};
/** The corners of a part and the middles of its faces, as if the quay were on the right. */
function points({ geometry, at = [0, 0, 0], turn = [0, 0, 0] }: Painted, side: number): Vector3[] {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = flat.getAttribute('position');
  const found: Vector3[] = [];
  for (let i = 0; i < position.count; i += 3) {
    const face = [0, 1, 2].map((j) =>
      new Vector3()
        .fromBufferAttribute(position, i + j)
        .applyEuler(new Euler(...turn))
        .add(new Vector3(...at)),
    );
    const middle = face.reduce((sum, corner) => sum.add(corner), new Vector3()).divideScalar(3);
    found.push(...face, middle);
  }
  return found.map((point) => point.setX(point.x * side));
}
/** How far a spot is from the middle of a way. */
const off = (way: typeof PATH, { x, z }: Vector3) =>
  Math.min(
    ...way.slice(1).map(([bx, bz], i) => {
      const [ax, az] = way[i] ?? [bx, bz];
      const [dx, dz] = [bx - ax, bz - az];
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      return Math.hypot(x - ax - dx * t, z - az - dz * t);
    }),
  );

describe('grounds (#343)', () => {
  it.each(EVERY)('keeps the path to $landmark clear, with its quay on side $side', ({ landmark, side }) => {
    if (landmark === 'gate') return;
    for (const part of build(landmark, side).filter(({ color }) => !WAYS.has(color)))
      for (const point of points(part, side))
        expect(off(PATH, point), `${part.color} at ${part.at?.join() ?? ''}`).toBeGreaterThan(PATH_WIDTH / 2);
  });

  it.each([1, -1])('has only what goes along it on the lane from the gate, on side %s', (side) => {
    const lane = laneOf(side);
    const on = build('gate', side).filter(
      (part) =>
        !WAYS.has(part.color) &&
        points(part, side).some((point) => off(lane, point) < LANE_WIDTH / 2 && point.y > DECK + 0.2),
    );
    // Three agents of six parts each, all in the middle of the lane.
    expect(on).toHaveLength(18);
    for (const { at = [0, 0, 0] } of on)
      expect(off(lane, new Vector3(at[0] * side, 0, at[2]))).toBeLessThan(0.4);
  });

  it.each(EVERY)('leaves the quay to the containers: $landmark, side $side', ({ landmark, side }) => {
    for (const part of build(landmark, side))
      for (const { x, z } of points(part, side)) {
        const [dx, dz] = [Math.abs(x - QUAY.x), Math.abs(z - QUAY.z)];
        // Inside all six of its sides.
        const inside = Math.max(dz, dx * Math.cos(Math.PI / 6) + dz / 2) < QUAY.out * Math.cos(Math.PI / 6);
        expect(inside, `${part.color} at ${part.at?.join() ?? ''}`).toBe(false);
      }
  });

  it.each(EVERY)('keeps everything out of the building of $landmark, on side $side', ({ landmark, side }) => {
    const { around, own } = furnish(landmark, PAST.has(landmark), side);
    const boxOf = (part: Painted) => new Box3().setFromPoints(points(part, 1));
    const building = own.solid.map(boxOf);
    // Up to where they stand against each other.
    for (const part of [...around.solid, ...around.lit].filter(({ color }) => !WAYS.has(color)))
      for (const wall of building) {
        const shared = boxOf(part).intersect(wall).getSize(new Vector3());
        expect(
          Math.min(shared.x, shared.y, shared.z),
          `${part.color} at ${part.at?.join() ?? ''}`,
        ).toBeLessThan(0.05);
      }
  });

  it.each(EVERY)('stands on the island, low in front of $landmark, side $side', ({ landmark, side }) => {
    for (const part of build(landmark, side))
      for (const { x, y, z } of points(part, side)) {
        expect(Math.hypot(x, z), `${part.color} at ${part.at?.join() ?? ''}`).toBeLessThan(ISLAND * 1.06);
        if (x < 0 && z > 3) expect(y - DECK).toBeLessThan(6);
      }
  });
});
