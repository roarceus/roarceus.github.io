import { describe, expect, it } from 'vitest';

import { exploredKeys } from '@/lib/game/badges';
import { parse } from '@/lib/parser/parse';

import { ctx, SNAPSHOT } from '../fixtures';
import { as, exec } from '../test-utils';
import { getBadges } from './badges';

import type { CommandContext } from '../types';

function run(input: string, progress: CommandContext['progress'] = { badges: [], seen: [] }) {
  const parsed = parse(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return getBadges(parsed.command, ctx({ progress }));
}

const COLUMNS = [
  { key: 'name', label: 'NAME' },
  { key: 'status', label: 'STATUS' },
  { key: 'hint', label: 'HINT' },
];
const locked = { text: 'Locked', tone: 'muted' };
const unlocked = { text: 'Unlocked', tone: 'ok' };

describe('get badges (design §6.1)', () => {
  it('is an unknown resource type without chaosMode (off in tests, as in production)', async () => {
    expect(await exec('kubectl get badges')).toMatchObject({
      kind: 'error',
      message: 'error: the server doesn\'t have a resource type "badges"',
    });
  });

  it('prints the table and the explored footer', () => {
    const seen = exploredKeys(SNAPSHOT).slice(0, 3);
    const result = as(run('kubectl get badges', { badges: ['first-command'], seen }), 'table');
    expect(result.caption).toBe('kubectl get badges');
    expect(result.columns).toEqual(COLUMNS);
    expect(result.rows).toEqual([
      { name: 'first-command', status: unlocked, hint: 'run any command' },
      { name: 'all-nodes', status: locked, hint: 'describe every node' },
      { name: 'survived-chaos', status: locked, hint: 'restart a deployment' },
      { name: 'easter-egg', status: locked, hint: 'not every command is kubectl' },
    ]);
    const percent = Math.floor(300 / exploredKeys(SNAPSHOT).length);
    expect(result.after).toEqual([{ text: `cluster explored: ${String(percent)}%` }]);
  });

  it.each(['kubectl get badge', 'kubectl get badges.game', 'get BADGES'])('takes %s', (input) => {
    expect(as(run(input), 'table').rows).toHaveLength(4);
  });

  it('shows every badge unlocked and 100% at the end', () => {
    const progress = {
      badges: ['easter-egg', 'first-command', 'all-nodes', 'survived-chaos'] as const,
      seen: exploredKeys(SNAPSHOT),
    };
    const result = as(
      run('kubectl get badges', { badges: [...progress.badges], seen: progress.seen }),
      'table',
    );
    expect(result.rows.map((row) => row.status)).toEqual([unlocked, unlocked, unlocked, unlocked]);
    expect(result.after).toEqual([{ text: 'cluster explored: 100%' }]);
  });

  it('counts nothing without stored progress', () => {
    const parsed = parse('kubectl get badges');
    if (!parsed.ok) throw new Error(parsed.error);
    const result = as(getBadges(parsed.command, ctx()), 'table');
    expect(result.rows.map((row) => row.status)).toEqual([locked, locked, locked, locked]);
    expect(result.after).toEqual([{ text: 'cluster explored: 0%' }]);
  });
});
