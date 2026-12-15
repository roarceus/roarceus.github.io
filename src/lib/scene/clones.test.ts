import { describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import type { Pod } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';

import { cloneSlots } from './clones';

describe('cloneSlots', () => {
  const live = (pods: Pod[], unscheduled: Pod[] = []): ClusterSnapshot => ({
    ...SNAPSHOT,
    nodes: [{ name: 'work', label: 'work', role: 'work', cordoned: false, pods }],
    unscheduled,
  });
  const pod = (slug: string, cloneOf?: string): Pod => ({
    slug,
    name: slug,
    phase: 'Running',
    ...(cloneOf === undefined ? {} : { cloneOf }),
  });

  it('puts each clone on the next free slot of its node, after the pods there', () => {
    const slots = cloneSlots(
      live([pod('a'), pod('a-r2', 'a'), pod('a-r3', 'a'), pod('b'), pod('b-r2', 'b')]),
    );
    expect([...slots]).toEqual([
      ['a-r2', { node: 'work', slot: 2, cloneOf: 'a' }],
      ['a-r3', { node: 'work', slot: 3, cloneOf: 'a' }],
      ['b-r2', { node: 'work', slot: 4, cloneOf: 'b' }],
    ]);
  });

  it('places nothing without clones', () => {
    expect(cloneSlots(live([pod('a'), pod('b')], [pod('h')])).size).toBe(0);
  });

  it('gives a waiting clone its place in the queue, after the projects with no node (#280)', () => {
    const slots = cloneSlots(live([pod('a')], [pod('h'), pod('a-r3', 'a'), pod('a-r4', 'a')]));
    expect([...slots]).toEqual([
      ['a-r3', { node: undefined, slot: 1, cloneOf: 'a' }],
      ['a-r4', { node: undefined, slot: 2, cloneOf: 'a' }],
    ]);
  });

  it('shows only the first 8 that wait (#280)', () => {
    const queue = Array.from({ length: 10 }, (_, i) => pod(`a-r${String(i + 2)}`, 'a'));
    const slots = cloneSlots(live([pod('a')], queue));
    expect(slots.size).toBe(8);
    expect(slots.has('a-r10')).toBe(false);
  });

  it('moves the queue up, and a placed clone to the free slot on its node (#280)', () => {
    const queue = [pod('a-r2', 'a'), pod('a-r3', 'a')];
    const first = cloneSlots(live([pod('a')], queue));
    const then = cloneSlots(live([pod('a'), pod('a-r2', 'a')], queue.slice(1)), first);
    expect(then.get('a-r2')).toEqual({ node: 'work', slot: 1, cloneOf: 'a' });
    expect(then.get('a-r3')).toEqual({ node: undefined, slot: 0, cloneOf: 'a' });
  });

  it('keeps a placed clone on its slot, and gives a new one the lowest free slot', () => {
    // Scale b first, then a: b-r2 stays where it was, so nothing on the node moves.
    const first = cloneSlots(live([pod('a'), pod('b'), pod('b-r2', 'b')]));
    const then = cloneSlots(live([pod('a'), pod('a-r2', 'a'), pod('b'), pod('b-r2', 'b')]), first);
    expect(then.get('b-r2')?.slot).toBe(2);
    expect(then.get('a-r2')?.slot).toBe(3);
    // Once b-r2 goes, its slot is free again for the next clone.
    const after = cloneSlots(live([pod('a'), pod('a-r2', 'a'), pod('a-r3', 'a'), pod('b')]), then);
    expect([after.get('a-r2')?.slot, after.get('a-r3')?.slot]).toEqual([3, 2]);
  });
});
