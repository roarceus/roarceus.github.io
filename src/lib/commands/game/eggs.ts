import type { ParsedCommand } from '@/lib/parser/parse';

import type { CommandResult, Line } from '../types';

/**
 * The easter eggs (stage-6 design §7, lines approved 2026-12-12). `run.ts` asks here before an
 * unknown verb's error, and `get` before its unknown type, only with `chaosMode`; none is in the
 * registry, so `help` and Tab completion never show them. Undefined when the line isn't an egg.
 */

const lines = (...each: Line[]): CommandResult => ({ kind: 'lines', lines: each, egg: true });

const NOT_INSTALLED: Line = {
  text: 'vim: not installed in this image. You are safe, no :q! needed.',
  tone: 'warn',
};

const LINES: Record<string, CommandResult> = {
  sudo: lines({
    text: 'Error from server (Forbidden): sudo is not a verb here. RBAC already trusts you, try it without sudo.',
    tone: 'warn',
  }),
  rm: lines({
    text: 'Error from server (Forbidden): admission webhook "no-rm-rf.cluster.local" denied the request: nice try',
    tone: 'error',
  }),
  get: lines(
    {
      text: 'Error from server (Forbidden): secrets is forbidden: User "visitor" cannot list resource "secrets" in API group "" in the namespace "default"',
      tone: 'error',
    },
    { text: 'hint: step inside a pod, its secrets are open to you', tone: 'warn' },
  ),
  vim: lines(NOT_INSTALLED),
  vi: lines(NOT_INSTALLED),
  nano: lines(NOT_INSTALLED),
  k9s: lines({
    text: 'k9s: no TTY here. Click around the cluster instead, it is the same idea.',
    tone: 'warn',
  }),
};

const whoami = (caption: string): CommandResult => ({
  kind: 'table',
  caption,
  columns: [
    { key: 'attribute', label: 'ATTRIBUTE' },
    { key: 'value', label: 'VALUE' },
  ],
  rows: [
    { attribute: 'Username', value: 'visitor' },
    { attribute: 'Groups', value: '[system:authenticated curious-people]' },
  ],
  egg: true,
});

/** Whether the rest of the line fits the verb's egg: `rm` only as `rm -rf /` or `rm -rf /*`. */
function fits({ verb, args, flags }: ParsedCommand): boolean {
  const flagNames = Object.keys(flags);
  switch (verb) {
    case 'rm':
      return args.length === 0 && flagNames.length === 1 && (flags.rf === '/' || flags.rf === '/*');
    case 'get':
      return args.length === 1 && /^secrets?$/i.test(args[0] ?? '');
    case 'auth':
      return args.length === 1 && args[0]?.toLowerCase() === 'whoami';
    default:
      return true;
  }
}

export function egg(cmd: ParsedCommand): CommandResult | undefined {
  const verb = cmd.verb ?? '';
  if (!fits(cmd)) return undefined;
  if (verb === 'whoami' || verb === 'auth') return whoami(cmd.raw);
  return Object.hasOwn(LINES, verb) ? LINES[verb] : undefined;
}
