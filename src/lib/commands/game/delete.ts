import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { inCrashOrder } from '@/lib/game/crashes';
import { deleteSteps, healSteps } from '@/lib/game/steps';
import type { ParsedCommand } from '@/lib/parser/parse';

import { deleteBadges, isBadges } from './badges';

import type { CommandResult, DataContext, Line } from '../types';

/** The one refusal the concept has (inventory §1): a pod with no node, or on a cordoned one. */
const READY_ONLY = 'error: only pods on Ready nodes can be recreated here';
/** Self-heal's selector (#256, ADR 0012): the pods the game marks failing. */
const FAILED = 'status.phase=Failed';
const CHAOS = 'kubectl chaos start';

const error = (message: string): CommandResult => ({ kind: 'error', message });

const POD_TYPES: ReadonlySet<string> = new Set(['pod', 'pods', 'po']);

/**
 * `pod/<name> ...`, or the type and the names apart (`pod <name> ...`, `po <name> ...`), each name once.
 * A `<type>/<name>` that isn't a pod keeps its whole word, so it is refused like `delete node`.
 */
function target(args: string[]): { type: string; names: string[] } {
  const [first = '', ...rest] = args;
  const at = first.indexOf('/');
  const names =
    at === -1
      ? rest
      : args.map((arg) =>
          POD_TYPES.has(arg.slice(0, arg.indexOf('/'))) ? arg.slice(arg.indexOf('/') + 1) : arg,
        );
  return { type: at === -1 ? first : first.slice(0, at), names: [...new Set(names)] };
}

/** Why `name` can't be recreated, or undefined when it can. */
function refusal(snapshot: ClusterSnapshot, name: string): string | undefined {
  if (name.includes('/')) return READY_ONLY;
  const pod = snapshot.projects.find((project) => project.slug === name);
  if (!pod) return `Error from server (NotFound): pods "${name}" not found`;
  const node = snapshot.nodes.find((item) => item.name === pod.node);
  return !node || node.cordoned ? READY_ONLY : undefined;
}

/**
 * The game's failing pods (#256): `CrashLoopBackOff`, which only `chaos start` sets, replicas included
 * (the game has no `Error` phase). Real Kubernetes calls such a pod's phase Running; ADR 0012 accepts the
 * stretch. Pods mid-delete or mid-restart never match.
 */
const failing = (snapshot: ClusterSnapshot): string[] =>
  inCrashOrder(
    snapshot.projects
      .filter(
        (project) => project.phase === 'CrashLoopBackOff' && refusal(snapshot, project.slug) === undefined,
      )
      .map((project) => project.slug),
  );

/** `delete pod <slug>`'s first two lines and its sequence. */
const one = (snapshot: ClusterSnapshot, name: string): CommandResult => ({
  kind: 'lines',
  lines: [
    { text: `pod "${name}" deleted`, tone: 'warn' },
    { text: 'controller-manager: replicaset wants 1, has 0', tone: 'muted' },
  ],
  game: deleteSteps(snapshot, name),
});

/** Several pods: a line for each, as kubectl prints them, then the pods it could delete recreated in turn. */
function several(snapshot: ClusterSnapshot, names: readonly string[]): CommandResult {
  const lines: Line[] = [];
  const deleted: string[] = [];
  for (const name of names) {
    const refused = refusal(snapshot, name);
    if (refused === undefined) deleted.push(name);
    lines.push(
      refused === undefined
        ? { text: `pod "${name}" deleted`, tone: 'warn' }
        : { text: refused, tone: 'error' },
    );
  }
  return deleted.length === 0
    ? { kind: 'lines', lines }
    : { kind: 'lines', lines, game: healSteps(snapshot, deleted) };
}

/** Self-heal's chip (#256): every failing pod in crash order; with none, what kubectl says and a hint. */
function selfHeal(snapshot: ClusterSnapshot): CommandResult {
  const pods = failing(snapshot);
  const [first] = pods;
  if (first === undefined) {
    // A replica waiting for room isn't running, so it isn't healthy either (#280).
    const up = snapshot.projects.filter(({ phase }) => phase !== 'Pending').length;
    return {
      kind: 'lines',
      lines: [
        { text: 'No resources found in projects namespace.', tone: 'warn' },
        {
          text: `self-heal: all ${String(up)} pods healthy, nothing to heal`,
          tone: 'muted',
        },
        // A link, so phones (no command input) can break something too.
        { text: `hint: ${CHAOS}`, tone: 'warn', parts: ['hint: ', { text: CHAOS, run: CHAOS }] },
      ],
    };
  }
  return pods.length === 1 ? one(snapshot, first) : several(snapshot, pods);
}

/**
 * `delete pod <slug>` (inventory §6): prints the first two lines and hands the sequence to the game,
 * which takes the pod down and lets the controller bring it back. Clones go the same way. Several names
 * (`delete pod a b c`) and Self-heal's `--field-selector=status.phase=Failed` recreate each pod in turn
 * (#256).
 */
export function deletePod(cmd: ParsedCommand, ctx: DataContext): CommandResult {
  const { snapshot } = ctx;
  const { type, names } = target(cmd.args);
  if (isBadges(type)) return deleteBadges(cmd, ctx);
  if (type === '') return error('error: You must provide one or more resources by argument or filename.');
  if (!POD_TYPES.has(type)) return error(READY_ONLY);
  const selector = cmd.flags['field-selector'];
  if (selector !== undefined) {
    if (names.length > 0) return error('error: name cannot be provided when a selector is specified');
    if (selector !== FAILED) return error(`error: only --field-selector=${FAILED} works here`);
    return selfHeal(snapshot);
  }
  const [name = ''] = names;
  if (name === '') return error('error: resource(s) were provided, but no name was specified');
  if (names.length > 1) return several(snapshot, names);
  const refused = refusal(snapshot, name);
  return refused === undefined ? one(snapshot, name) : error(refused);
}
