import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { suggest } from '@/lib/utils/suggest';
import { joinBase } from '@/lib/utils/url';

import type { CommandResult, Line } from './types';

/** Shared kubectl wording for command output (SPEC §5 "Accuracy matters"). */

/** The node examples name: my newest work role's (the snapshot lists roles newest first), else the first. */
export const exampleNode = (snapshot: ClusterSnapshot): string | undefined =>
  snapshot.experience.find((role) => role.type === 'work')?.node ?? snapshot.nodes[0]?.name;

/** An error result; `suggestion` is left out when there is none. */
export function error(message: string, suggestion?: string): CommandResult {
  return suggestion === undefined ? { kind: 'error', message } : { kind: 'error', message, suggestion };
}

/**
 * An error with "Did you mean this?" built from the closest candidate: `line(candidate)` is the
 * whole command to suggest.
 */
export function errorWithMatch(
  message: string,
  word: string,
  candidates: readonly string[],
  line: (match: string) => string,
): CommandResult {
  const match = suggest(word, candidates);
  return error(message, match === undefined ? undefined : line(match));
}

/** `Error from server (NotFound): <type> "<name>" not found`, with a suggestion. */
export function notFound(
  type: string,
  name: string,
  candidates: readonly string[],
  line: (match: string) => string,
): CommandResult {
  return errorWithMatch(`Error from server (NotFound): ${type} "${name}" not found`, name, candidates, line);
}

/** `error: the server doesn't have a resource type "<x>"`, with a suggestion. */
export function unknownType(type: string, candidates: readonly string[], line: (match: string) => string) {
  return errorWithMatch(`error: the server doesn't have a resource type "${type}"`, type, candidates, line);
}

/** Splits `TYPE/NAME` (`pod/asktrace`) into its parts; a bare word is a type. */
export function splitTypeName(args: readonly string[]): [string | undefined, string | undefined] {
  const [first, second] = args;
  if (first?.includes('/')) {
    const [type = '', ...rest] = first.split('/');
    return [type, rest.join('/')];
  }
  return [first, second];
}

type Update = ClusterSnapshot['updates'][number];

/** Updates newest first, ties in content order (`logs updates`, `get events`). */
export const newestFirst = (updates: readonly Update[]): Update[] =>
  [...updates].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

/** The concept's update line, `<YYYY-MM-DD>  <title>`, linked to its post. */
export const updateLine = (update: Update, base: string): Line => ({
  text: `${update.date}  ${update.title}`,
  href: joinBase(base, `updates/${update.slug}/`),
});

/** A count for a `describe` field: `<none>` for zero, as kubectl prints an empty field. */
export function countOrNone(count: number): string {
  return count === 0 ? '<none>' : String(count);
}
