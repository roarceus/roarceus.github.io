import type { ParsedCommand } from '@/lib/parser/parse';

import { count } from './goatcounter';

/**
 * Resource words an event may carry, by what a visitor can type: anything else after the verb (a pod
 * name, a flag, a value) is dropped, so an event never holds what was typed beyond verb and resource.
 */
const RESOURCES: Readonly<Record<string, string>> = {
  ...words('pods', ['pod', 'pods', 'po']),
  ...words('nodes', ['node', 'nodes', 'no']),
  ...words('experience', ['experience', 'experiences', 'exp']),
  ...words('projects', ['project', 'projects']),
  ...words('componentstatuses', ['componentstatus', 'componentstatuses', 'cs']),
  ...words('certificates', ['certificate', 'certificates', 'cert', 'certs', 'certifications']),
  ...words('achievements', ['achievement', 'achievements', 'awards']),
  ...words('events', ['event', 'events', 'ev']),
  ...words('badges', ['badge', 'badges']),
  ...words('secrets', ['secret', 'secrets']),
  ...words('deploy', ['deploy', 'deployment', 'deployments']),
  ...words('namespaces', ['namespace', 'namespaces', 'ns']),
  ...words('all', ['all']),
  ...words('skills', ['skills']),
  ...words('restart', ['restart']),
  ...words('start', ['start']),
  ...words('view', ['view']),
};

function words(canonical: string, aliases: string[]): Record<string, string> {
  return Object.fromEntries(aliases.map((alias) => [alias, canonical]));
}

/** Verbs that act on one object name it in the singular, as kubectl's own usage does (`delete pod`). */
const ONE: ReadonlySet<string> = new Set(['describe', 'delete']);
const SINGULAR: Readonly<Record<string, string>> = {
  pods: 'pod',
  nodes: 'node',
  certificates: 'certificate',
  achievements: 'achievement',
  namespaces: 'namespace',
};

/** `cmd/get-pods`, `cmd/logs`, or `cmd/unknown` for an unknown verb or a line that didn't parse. */
export function eventPath(cmd: ParsedCommand | undefined, known: boolean): string {
  if (!cmd || !known) return 'cmd/unknown';
  // Any verb with `--help` runs help (`commandFor`), so the typed verb may be anything.
  if (cmd.flags.help !== undefined) return 'cmd/help';
  const verb = cmd.program === 'kubectl' ? (cmd.verb ?? 'kubectl') : cmd.program;
  // `deploy/<name>` (scale, rollout) keeps only its type.
  const first = (cmd.args[0] ?? '').toLowerCase().split('/')[0] ?? '';
  const plural = Object.hasOwn(RESOURCES, first) ? RESOURCES[first] : undefined;
  if (!plural) return `cmd/${verb}`;
  const resource = ONE.has(verb) && Object.hasOwn(SINGULAR, plural) ? SINGULAR[plural] : plural;
  return `cmd/${verb}-${resource ?? plural}`;
}

/** Counts one run as a GoatCounter event (`run.ts` loads this on a run, only with `analytics`). */
export function countCommand(cmd: ParsedCommand | undefined, known: boolean): void {
  count(eventPath(cmd, known), { event: true });
}
