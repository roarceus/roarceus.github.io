import { describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import type { Pod } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';

import {
  cloneSlots,
  GROUND_PLACES,
  NODE_PODS,
  placeUnder,
  stacks,
  waitingOn,
  type ClonePlaces,
} from './clones';

const pod = (slug: string, cloneOf?: string): Pod => ({
  slug,
  name: slug,
  phase: 'Running',
  ...(cloneOf === undefined ? {} : { cloneOf }),
});
const node = (name: string, pods: Pod[]): ClusterSnapshot['nodes'][number] => ({
  name,
  label: name,
  role: 'work',
  cordoned: false,
  pods,
});
const live = (
  pods: Pod[],
  unscheduled: Pod[] = [],
  more: ClusterSnapshot['nodes'] = [],
): ClusterSnapshot => ({
  ...SNAPSHOT,
  nodes: [node('work', pods), ...more],
  unscheduled,
});
/** `a` and its clones `a-r<from>` to `a-r<to>`, without the ones in `gone`. */
const clones = (from: number, to: number, gone: number[] = []) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i)
    .filter((n) => !gone.includes(n))
    .map((n) => pod(`a-r${String(n)}`, 'a'));
const slotOf = (places: ClonePlaces, n: number) => places.get(`a-r${String(n)}`)?.slot;

describe('placeUnder', () => {
  it('has nothing under the ground, and slots 1, 2, 3, 4, and 0 under the second level', () => {
    const under = Array.from({ length: NODE_PODS }, (_, slot) => placeUnder(slot, GROUND_PLACES));
    expect(under).toEqual([...Array.from({ length: 7 }, () => undefined), 1, 2, 3, 4, 0]);
  });

  it('starts later on an island that grew', () => {
    expect([8, 9, 11].map((slot) => placeUnder(slot, 9))).toEqual([undefined, 1, 3]);
  });
});

describe('cloneSlots', () => {
  it('puts each clone on the next free place of its node, after the pods there', () => {
    const slots = cloneSlots(
      live([pod('a'), pod('a-r2', 'a'), pod('a-r3', 'a'), pod('b'), pod('b-r2', 'b')]),
    );
    expect([...slots]).toEqual([
      ['a-r2', { node: 'work', slot: 2, waiting: false, cloneOf: 'a' }],
      ['a-r3', { node: 'work', slot: 3, waiting: false, cloneOf: 'a' }],
      ['b-r2', { node: 'work', slot: 4, waiting: false, cloneOf: 'b' }],
    ]);
  });

  it('places nothing without clones', () => {
    expect(cloneSlots(live([pod('a'), pod('b')], [pod('h')])).size).toBe(0);
  });

  it('keeps a placed clone on its place, and gives a new one the lowest free one', () => {
    // Scale b first, then a: b-r2 stays where it was, so nothing on the node moves.
    const first = cloneSlots(live([pod('a'), pod('b'), pod('b-r2', 'b')]));
    const then = cloneSlots(live([pod('a'), pod('a-r2', 'a'), pod('b'), pod('b-r2', 'b')]), first);
    expect(then.get('b-r2')?.slot).toBe(2);
    expect(then.get('a-r2')?.slot).toBe(3);
    // Once b-r2 goes, its place is free again for the next clone.
    const after = cloneSlots(live([pod('a'), pod('a-r2', 'a'), pod('a-r3', 'a'), pod('b')]), then);
    expect([after.get('a-r2')?.slot, after.get('a-r3')?.slot]).toEqual([3, 2]);
  });

  it('moves the clone on top down when the one under it goes, and nothing else', () => {
    const first = cloneSlots(live([pod('a'), ...clones(2, 12)]));
    expect(slotOf(first, 3)).toBe(2);
    expect(slotOf(first, 9)).toBe(8);
    // a-r3 goes from place 2, so a-r9, on top of it, comes down.
    const then = cloneSlots(live([pod('a'), ...clones(2, 12, [3])]), first);
    expect(slotOf(then, 9)).toBe(2);
    for (const n of [2, 4, 5, 6, 7, 8, 10, 11, 12]) expect(slotOf(then, n), String(n)).toBe(slotOf(first, n));
  });

  it('moves the last clone down when nothing stood on the one that went', () => {
    const first = cloneSlots(live([pod('a'), ...clones(2, 12)]));
    // Nothing ever stands on place 6, where a-r7 was.
    const then = cloneSlots(live([pod('a'), ...clones(2, 12, [7])]), first);
    expect(slotOf(then, 12)).toBe(6);
    for (const n of [2, 3, 4, 5, 6, 8, 9, 10, 11]) expect(slotOf(then, n), String(n)).toBe(slotOf(first, n));
  });

  it('never leaves a clone over an empty place, whichever ones go', () => {
    const own = [pod('a'), pod('b')];
    const first = cloneSlots(live([...own, ...clones(2, 11)]));
    for (let mask = 0; mask < 2 ** 10; mask++) {
      const gone = Array.from({ length: 10 }, (_, i) => i + 2).filter((n) => mask & (1 << (n - 2)));
      const then = cloneSlots(live([...own, ...clones(2, 11, gone)]), first);
      const taken = [0, 1, ...[...then.values()].map(({ slot }) => slot)];
      expect(new Set(taken).size).toBe(12 - gone.length);
      for (const slot of taken) {
        const under = placeUnder(slot, GROUND_PLACES);
        if (under !== undefined) expect(taken, `without ${gone.join(', ')}`).toContain(under);
      }
      // Ground first: nobody is upstairs while a ground place is free.
      if (taken.some((slot) => slot >= 7)) expect(taken.filter((slot) => slot < 7)).toHaveLength(7);
    }
  });

  it("queues each node's waiting clones on its own barge, oldest first (#280)", () => {
    const queue = [pod('h'), pod('a-r3', 'a'), pod('z-r2', 'z'), pod('a-r4', 'a')];
    const slots = cloneSlots(live([pod('a')], queue, [node('other', [pod('z')])]));
    expect([...slots]).toEqual([
      ['a-r3', { node: 'work', slot: 0, waiting: true, cloneOf: 'a' }],
      ['a-r4', { node: 'work', slot: 1, waiting: true, cloneOf: 'a' }],
      ['z-r2', { node: 'other', slot: 0, waiting: true, cloneOf: 'z' }],
    ]);
  });

  it('shows only the first 8 that wait on a barge, and counts them all', () => {
    const snapshot = live([pod('a')], clones(2, 10));
    expect(cloneSlots(snapshot).size).toBe(8);
    expect(cloneSlots(snapshot).has('a-r10')).toBe(false);
    expect(waitingOn(snapshot)).toEqual(new Map([['work', 9]]));
  });

  it('moves the queue up, and a placed clone to the free place on its node (#280)', () => {
    const queue = [pod('a-r2', 'a'), pod('a-r3', 'a')];
    const first = cloneSlots(live([pod('a')], queue));
    const then = cloneSlots(live([pod('a'), pod('a-r2', 'a')], queue.slice(1)), first);
    expect(then.get('a-r2')).toEqual({ node: 'work', slot: 1, waiting: false, cloneOf: 'a' });
    expect(then.get('a-r3')).toEqual({ node: 'work', slot: 0, waiting: true, cloneOf: 'a' });
  });
});

describe('stacks', () => {
  it('says which pod each second-level clone stands on, its own pods included', () => {
    const snapshot = live([pod('a'), pod('b'), ...clones(2, 11)]);
    // Places 7 to 11 are a-r7 to a-r11, over places 1 (b), 2, 3, 4 (a-r2 to a-r4), and 0 (a).
    expect(stacks(snapshot, cloneSlots(snapshot))).toEqual(
      new Map([
        ['a-r7', 'b'],
        ['a-r8', 'a-r2'],
        ['a-r9', 'a-r3'],
        ['a-r10', 'a-r4'],
        ['a-r11', 'a'],
      ]),
    );
  });

  it('is empty while everyone stands on the ground', () => {
    const snapshot = live([pod('a'), ...clones(2, 4)], clones(5, 6));
    expect(stacks(snapshot, cloneSlots(snapshot)).size).toBe(0);
  });
});
