import { scaleSteps } from '@/lib/game/steps';
import type { ParsedCommand } from '@/lib/parser/parse';

import { DEPLOYMENT } from './rollout';

import type { CommandResult, DataContext } from '../types';

/** The concept's one error for every bad target or count (inventory §6). */
const TRY: CommandResult = {
  kind: 'error',
  message: 'error: try scale deploy/<pod on a Ready node> --replicas=1..4',
};

/**
 * `scale deploy/<slug> --replicas=<n>`, or the bare `<slug>` (inventory §6): runs 1 to 4 copies of an
 * original pod on a Ready node, clones on the same node. A clone, an unscheduled or cordoned pod, an
 * unknown name, or a count outside 1..4 gets the concept's one error (design §4).
 */
export function scale({ args, flags }: ParsedCommand, { snapshot }: DataContext): CommandResult {
  const name = (args[0] ?? '').replace(DEPLOYMENT, '');
  const replicas = flags.replicas;
  const count = typeof replicas === 'string' && /^[1-4]$/.test(replicas) ? Number(replicas) : undefined;
  const pod = snapshot.projects.find((project) => project.slug === name);
  const node = snapshot.nodes.find((each) => each.name === pod?.node);
  if (count === undefined || !pod || pod.cloneOf !== undefined || !node || node.cordoned) return TRY;
  return {
    kind: 'lines',
    lines: [{ text: `deployment.apps/${name} scaled to ${String(count)}`, tone: 'ok' }],
    game: scaleSteps(snapshot, name, count),
  };
}
