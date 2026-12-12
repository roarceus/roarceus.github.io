import { BADGES, explored } from '@/lib/game/badges';
import type { ParsedCommand } from '@/lib/parser/parse';

import type { CommandResult, DataContext } from '../types';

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
