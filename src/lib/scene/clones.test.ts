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

  it('places nothing without clones, and no clone of a pod waiting for a node', () => {
    expect(cloneSlots(live([pod('a'), pod('b')])).size).toBe(0);
    expect(cloneSlots(live([pod('a')], [pod('h'), pod('h-r2', 'h')])).size).toBe(0);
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
