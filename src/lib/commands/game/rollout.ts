import { restartSteps } from '@/lib/game/steps';
import type { ParsedCommand } from '@/lib/parser/parse';

import type { CommandResult, DataContext } from '../types';

/** The type names kubectl takes for a deployment, as `<type>/<name>`. */
export const DEPLOYMENT = /^(deploy|deployment|deployments)\//;

const error = (message: string, suggestion?: string): CommandResult =>
  suggestion === undefined ? { kind: 'error', message } : { kind: 'error', message, suggestion };

/**
 * `rollout restart deploy/<slug>`, or the bare `<slug>` (inventory §6): restarts a pod and its clones,
 * the fix `chaos start`'s hint names. Only originals with a node are deployments here: a clone, an
 * unscheduled pod, or an unknown name is not found (design §4). A cordoned node's pods restart, as in
 * the concept.
 */
export function rollout(cmd: ParsedCommand, { snapshot }: DataContext): CommandResult {
  const [sub, target] = cmd.args;
  if (sub !== 'restart') {
    return error(`error: unknown command "${[cmd.verb, ...cmd.args].join(' ')}"`, 'kubectl help');
  }
  const name = (target ?? '').replace(DEPLOYMENT, '');
  if (name === '') return error('error: required resource not specified');
  const pod = snapshot.projects.find((project) => project.slug === name);
  if (!pod || pod.cloneOf !== undefined || pod.node === undefined) {
    return error(`Error from server (NotFound): deployments.apps "${name}" not found`);
  }
  return {
    kind: 'lines',
    lines: [{ text: `deployment.apps/${name} restarted`, tone: 'ok' }],
    game: restartSteps(snapshot, name),
  };
}
