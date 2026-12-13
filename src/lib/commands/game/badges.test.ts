import { describe, expect, it } from 'vitest';

import { exploredKeys } from '@/lib/game/badges';
import { parse } from '@/lib/parser/parse';

import { ctx, SNAPSHOT } from '../fixtures';
import { as, exec } from '../test-utils';
import { deleteBadges, getBadges } from './badges';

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
  it('runs through the registry, as in production', async () => {
    expect(await exec('kubectl get badges')).toMatchObject({ kind: 'table', caption: 'kubectl get badges' });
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

describe('delete badges (#258)', () => {
  const del = (input: string, badges: CommandContext['progress'] = { badges: [], seen: [] }) => {
    const parsed = parse(input);
    if (!parsed.ok) throw new Error(parsed.error);
    return deleteBadges(parsed.command, ctx({ progress: badges }));
  };

  it('prints one line per held badge, in catalog order, and asks for the reset', () => {
    expect(del('kubectl delete badges --all', { badges: ['easter-egg', 'first-command'], seen: [] })).toEqual(
      {
        kind: 'lines',
        lines: [
          { text: 'badge "first-command" deleted', tone: 'warn' },
          { text: 'badge "easter-egg" deleted', tone: 'warn' },
        ],
        reset: true,
      },
    );
  });

  it('prints No resources found when none are held, and still clears the explored list', () => {
    expect(del('kubectl delete badges --all', { badges: [], seen: ['node:northeastern'] })).toEqual({
      kind: 'lines',
      lines: [{ text: 'No resources found' }],
      reset: true,
    });
  });

  it('wants --all, as kubectl does with no name', () => {
    expect(del('kubectl delete badges')).toEqual({
      kind: 'error',
      message: 'error: resource(s) were provided, but no name was specified',
    });
  });

  it('turns down one badge by name, with the --all hint', () => {
    expect(del('kubectl delete badge first-command')).toEqual({
      kind: 'error',
      message: 'error: resource(s) were provided, but no name was specified',
      suggestion: 'kubectl delete badges --all',
    });
  });

  it('takes --all=true, and gives badge/<name> the hint too', () => {
    expect(del('kubectl delete badges --all=true')).toMatchObject({ kind: 'lines', reset: true });
    expect(del('kubectl delete badge/first-command')).toMatchObject({
      suggestion: 'kubectl delete badges --all',
    });
  });

  it('runs through the registry for badges, badge, and badges.game', async () => {
    for (const type of ['badges', 'badge', 'badges.game']) {
      expect(await exec(`kubectl delete ${type} --all`)).toMatchObject({ kind: 'lines', reset: true });
    }
    expect(await exec('kubectl delete --all badges')).toMatchObject({ kind: 'lines', reset: true });
  });
});
