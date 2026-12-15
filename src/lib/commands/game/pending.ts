import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { noRoom } from '@/lib/game/steps';

import type { Line } from '../types';

/**
 * The event `describe pod` shows for a replica waiting for room (#280): why the scheduler found it no
 * node, as kubectl's Events table says it, without an AGE (the game keeps no times). None for any other
 * pod.
 */
export function pendingEvents(snapshot: ClusterSnapshot, slug: string): Line[] {
  const waiting = snapshot.unscheduled.find((pod) => pod.slug === slug)?.cloneOf;
  const node = snapshot.projects.find((project) => project.slug === waiting)?.node;
  if (node === undefined) return [];
  return [
    { text: 'Events:' },
    { text: `  Warning  FailedScheduling  default-scheduler  ${noRoom(snapshot, node)}`, tone: 'warn' },
  ];
}
