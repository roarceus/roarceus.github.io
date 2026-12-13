import { deleteSteps } from '@/lib/game/steps';
import type { ParsedCommand } from '@/lib/parser/parse';

import { deleteBadges, isBadges } from './badges';

import type { CommandResult, DataContext } from '../types';

/** The one refusal the concept has (inventory §1): a pod with no node, or on a cordoned one. */
const READY_ONLY = 'error: only pods on Ready nodes can be recreated here';

const error = (message: string): CommandResult => ({ kind: 'error', message });

/** `pod/<name>`, or the type and the name apart (`pod <name>`, `po <name>`). */
function target([first = '', second]: string[]): { type: string; name: string | undefined } {
  const at = first.indexOf('/');
  return at === -1 ? { type: first, name: second } : { type: first.slice(0, at), name: first.slice(at + 1) };
}

/**
 * `delete pod <slug>` (inventory §6): prints the first two lines and hands the sequence to the game,
 * which takes the pod down and lets the controller bring it back. Clones go the same way.
 */
export function deletePod(cmd: ParsedCommand, ctx: DataContext): CommandResult {
  const { snapshot } = ctx;
  const { type, name } = target(cmd.args);
  if (isBadges(type)) return deleteBadges(cmd, ctx);
  if (type === '') return error('error: You must provide one or more resources by argument or filename.');
  if (!['pod', 'pods', 'po'].includes(type)) return error(READY_ONLY);
  if (name === undefined || name === '') {
    return error('error: resource(s) were provided, but no name was specified');
  }
  const pod = snapshot.projects.find((project) => project.slug === name);
  if (!pod) return error(`Error from server (NotFound): pods "${name}" not found`);
  const node = snapshot.nodes.find((item) => item.name === pod.node);
  if (!node || node.cordoned) return error(READY_ONLY);
  return {
    kind: 'lines',
    lines: [
      { text: `pod "${name}" deleted`, tone: 'warn' },
      { text: 'controller-manager: replicaset wants 1, has 0', tone: 'muted' },
    ],
    game: deleteSteps(snapshot, name),
  };
}
