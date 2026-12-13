import { BADGES, BADGE_TYPES, explored, resetsBadges } from '@/lib/game/badges';
import type { ParsedCommand } from '@/lib/parser/parse';

import type { CommandResult, DataContext } from '../types';

const NO_NAME = 'error: resource(s) were provided, but no name was specified';

/** Whether `delete <type>` means the badges, so `delete.ts` hands it here. */
export const isBadges = (type: string): boolean => BADGE_TYPES.has(type.toLowerCase());

/**
 * `delete badges --all` (#258): one `badge "<name>" deleted` line per badge held, in catalog order, or
 * kubectl's `No resources found`; `reset` has `run.ts` clear the badges and the explored list. Without
 * `--all` it's kubectl's error for no name; one badge by name isn't supported, so that gets the hint.
 */
export function deleteBadges(cmd: ParsedCommand, { progress }: DataContext): CommandResult {
  if (!resetsBadges(cmd)) {
    // A name, as `badge <name>` or `badge/<name>`.
    return cmd.args.length > 1 || (cmd.args[0] ?? '').includes('/')
      ? { kind: 'error', message: NO_NAME, suggestion: 'kubectl delete badges --all' }
      : { kind: 'error', message: NO_NAME };
  }
  const held = new Set<string>(progress?.badges);
  const lines = BADGES.filter(({ name }) => held.has(name)).map(({ name }) => ({
    text: `badge "${name}" deleted`,
    tone: 'warn' as const,
  }));
  return { kind: 'lines', lines: lines.length > 0 ? lines : [{ text: 'No resources found' }], reset: true };
}

/**
 * `get badges` (design §6.1): each badge, Unlocked (ok) or Locked (muted), its hint, and the explored
 * percent under the table. Its panel view is the `badges` list (`effects.ts`).
 */
export function getBadges(cmd: ParsedCommand, { snapshot, progress }: DataContext): CommandResult {
  const held = new Set<string>(progress?.badges);
  return {
    kind: 'table',
    caption: cmd.raw,
    columns: [
      { key: 'name', label: 'NAME' },
      { key: 'status', label: 'STATUS' },
      { key: 'hint', label: 'HINT' },
    ],
    rows: BADGES.map(({ name, hint }) => ({
      name,
      status: held.has(name) ? { text: 'Unlocked', tone: 'ok' } : { text: 'Locked', tone: 'muted' },
      hint,
    })),
    after: [{ text: `cluster explored: ${String(explored(new Set(progress?.seen), snapshot))}%` }],
  };
}
