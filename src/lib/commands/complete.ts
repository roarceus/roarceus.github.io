import { CONTACT_FILE } from './apply';
import { skillNames } from './get';
import { KUBE_SYSTEM } from './kube-system';
import { registry } from './registry';

import type { CommandContext } from './types';

/** What a line can go on with, for Tab and for the list while you type (#361). Pure, and only in the lazy chunk of both. */

const VERBS = [...registry.keys()];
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

/** Everything the last of `parts` can be, unfiltered. */
export function candidates(parts: string[], ctx: CommandContext): string[] {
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
