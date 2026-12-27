import { wordsOf, type ParsedCommand } from '@/lib/parser/parse';

import { error } from './format';
import { podObject } from './pod-objects';
import { game, interior, registry } from './registry';

import type { Command, CommandContext, CommandResult, DataContext } from './types';

/**
 * Runs a parsed command against the registry (design doc stage-3 §5.2). Pure apart from the lazy
 * YAML import: the store in Task 5 is the only caller, and the only place results reach the screen.
 */

/**
 * What an unknown command suggests: the first of these its verb starts, else `help` (concept L518).
 * The concept's `exec -it asktrace -- sh` (the chip's pod) is there once `exec` is (#106).
 */
const SUGGESTIONS = [
  'get nodes',
  'get pods',
  'top skills',
  'exec -it asktrace -- sh',
  'logs updates',
  'help',
];

/** Verbs that may be an easter egg (design §7): the game chunk decides. */
export const EGG_VERBS: ReadonlySet<string> = new Set([
  'sudo',
  'rm',
  'vim',
  'vi',
  'nano',
  'k9s',
  'whoami',
  'auth',
]);

const verbOf = (cmd: ParsedCommand): string =>
  (cmd.program === 'kubectl' ? (cmd.flags.help === undefined ? cmd.verb : 'help') : cmd.program) ?? 'help';

/** The registry entry a parsed command runs, or undefined for an unknown verb. */
export const commandFor = (cmd: ParsedCommand): Command | undefined => registry.get(verbOf(cmd));

/** `get` or `describe` of a pod's ConfigMap, Secret, or Service, which the interior chunk answers (#275). */
const livesInPod = (cmd: ParsedCommand): boolean =>
  (cmd.verb === 'get' || cmd.verb === 'describe') &&
  podObject((cmd.args[0] ?? '').split('/')[0] ?? '') !== undefined;

export async function execute(cmd: ParsedCommand, ctx: CommandContext): Promise<CommandResult> {
  // Pipes, `get events --for`, and anything inside a pod ask the interior chunk first (#106); the cast
  // follows the snapshot check.
  const piped =
    ctx.snapshot &&
    (ctx.pod ?? cmd.flags.for ?? (cmd.raw.includes('|') || livesInPod(cmd))) &&
    (await interior()).first(cmd, ctx as DataContext);
  if (piped) return piped;
  const command = commandFor(cmd);
  if (!command) {
    const verb = verbOf(cmd);
    // A game chunk that fails to load leaves a typo its usual error.
    const egg = EGG_VERBS.has(verb) && (await game().catch(() => undefined))?.egg(cmd);
    if (egg) return egg;
    const match = SUGGESTIONS.find((suggestion) => suggestion.startsWith(verb)) ?? 'help';
    return error(`error: unknown command "${wordsOf(cmd.raw)}"`, `kubectl ${match}`);
  }
  if (!command.needsData) return command.run(cmd, ctx);
  const { snapshot } = ctx;
  if (!snapshot) return error('Unable to connect to the server: failed to load cluster data');
  return command.run(cmd, { ...ctx, snapshot });
}
