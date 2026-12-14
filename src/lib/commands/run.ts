import { wordsOf, type ParsedCommand } from '@/lib/parser/parse';

import { CONTACT_FILE } from './apply';
import { error } from './format';
import { skillNames } from './get';
import { KUBE_SYSTEM } from './kube-system';
import { podObject } from './pod-objects';
import { game, interior, registry } from './registry';

import type { Command, CommandContext, CommandResult, DataContext } from './types';

/**
 * Runs a parsed command against the registry (design doc stage-3 §5.2). Pure apart from the lazy
 * YAML import: the store in Task 5 is the only caller, and the only place results reach the screen.
 */

const VERBS = [...registry.keys()];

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
const EGG_VERBS = new Set(['sudo', 'rm', 'vim', 'vi', 'nano', 'k9s', 'whoami', 'auth']);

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

const PROGRAMS = ['kubectl', 'clear', 'help'];
const FLAG_VALUES: Record<string, string[]> = {
  '-n': ['projects', KUBE_SYSTEM],
  '--namespace': ['projects', KUBE_SYSTEM],
  '-l': [],
  '--selector': [],
  '-o': ['wide', 'yaml', 'name'],
  '--output': ['wide', 'yaml', 'name'],
  '--replicas': ['1', '2', '3', '4'],
};

/** A flag's name without its dashes or value: `--replicas=3` and `-all` give `replicas` and `all`. */
const flagName = (token: string): string => (token.replace(/^-+/, '').split('=')[0] ?? '').toLowerCase();

function candidates(parts: string[], ctx: CommandContext): string[] {
  const [program = '', verb = '', ...rest] = parts;
  if (parts.length === 1) return [...new Set([...PROGRAMS, ...VERBS])];
  // `kubectl` is optional (concept L458): without it, the words start one place earlier.
  if (program.toLowerCase() !== 'kubectl' && program.toLowerCase() !== 'k') {
    return candidates(['kubectl', ...parts], ctx);
  }
  if (parts.length === 2) return VERBS;
  const command = registry.get(verb.toLowerCase());
  if (!command) return [];

  const previous = parts[parts.length - 2] ?? '';
  if (command.verb === 'apply' && (previous === '-f' || previous === '--filename')) return [CONTACT_FILE];
  if (previous === '-l' || previous === '--selector') {
    return ctx.snapshot
      ? skillNames({ ...ctx, snapshot: ctx.snapshot }).map((skill) => `skill=${skill}`)
      : [];
  }
  const flagValues = FLAG_VALUES[previous];
  if (flagValues) return flagValues;
  const word = rest[rest.length - 1] ?? '';
  // A flag a command offers as a word (`--all`, Self-heal's selector) completes from its first dash.
  if (word.startsWith('-')) {
    return candidates([...parts.slice(0, -1), ''], ctx).filter((candidate) => candidate.startsWith('-'));
  }
  // kubectl takes no names with a field selector (Self-heal's, #256), so nothing follows one.
  if (rest.some((token) => token.startsWith('--field-selector'))) return [];
  const positional = rest.filter((token, i) => !token.startsWith('-') && !FLAG_VALUES[rest[i - 1] ?? '']);
  const flag = rest.findIndex((token) => token === '-n' || token === '--namespace');
  const namespace = flag === -1 ? undefined : rest[flag + 1];
  // A flag already on the line is never offered again (#277): `--all`, `--replicas`.
  const typed = new Set(rest.filter((token) => token.startsWith('-')).map(flagName));
  return command
    .complete(positional, ctx, namespace)
    .filter((candidate) => !candidate.startsWith('-') || !typed.has(flagName(candidate)));
}

/** Whole-line completions for Tab: the input with its last word completed, one entry per match. */
export function completions(input: string, ctx: CommandContext): string[] {
  const trimmed = input.trimStart();
  if (trimmed === '') return [];
  const parts = trimmed.split(/\s+/);
  const word = (parts[parts.length - 1] ?? '').toLowerCase();
  const head = parts.slice(0, -1).join(' ');
  const prefix = head === '' ? '' : `${head} `;
  return candidates(parts, ctx)
    .filter((candidate) => candidate.toLowerCase().startsWith(word))
    .map((candidate) => prefix + candidate);
}
