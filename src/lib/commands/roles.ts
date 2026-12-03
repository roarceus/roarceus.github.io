import type { ClusterSnapshot } from '@/lib/content/snapshot';

const ROLE_ORDER = ['education', 'work', 'teaching'];

/**
 * A node's roles, from what runs on it (the concept's `role=education,teaching`): `education` for a
 * degree, then each role's type. The personal node has neither and keeps its own role.
 */
export function nodeRoles(snapshot: ClusterSnapshot, node: ClusterSnapshot['nodes'][number]): string {
  const on = (entry: { node: string | undefined }) => entry.node === node.name;
  const roles = new Set([
    ...snapshot.education.filter(on).map(() => 'education'),
    ...snapshot.experience.filter(on).map((role) => role.type),
  ]);
  return roles.size === 0 ? node.role : ROLE_ORDER.filter((role) => roles.has(role)).join(',');
}
