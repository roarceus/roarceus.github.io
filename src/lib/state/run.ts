import { atom } from 'nanostores';

import { commandFor, execute } from '@/lib/commands/run';
import type { CommandContext, CommandResult, Selection } from '@/lib/commands/types';
import { parse } from '@/lib/parser/parse';

import { $sceneFilter } from './scene';
import { $selection } from './selection';
import { $snapshot, snapshotSettled } from './snapshot-loader';
import { $terminal, MAX_ENTRIES, summarize, type Entry, type RunSource } from './terminal';

/**
 * The one path for running a command (design doc stage-3 §5.3): typing, chips, table names, and `?run=`
 * all call `runCommand`, and nothing else runs commands.
 */

let context: Pick<CommandContext, 'build' | 'base'> = { build: { version: '', commit: '' }, base: '/' };

/** Set once by the page: the build info and base path every run uses. */
export function setRunContext(next: Pick<CommandContext, 'build' | 'base'>): void {
  context = next;
}

let nextId = 1;

/**
 * The newest command that reached the cluster (4c): the 3D scene sends one packet per change. Parse
 * errors, blank lines, `clear`, Ctrl+C, and the page's seeded result never set it. `target` is what a
 * describe selected, where the packet ends. A new object every run, so the same command twice fires twice.
 */
export const $lastRun = atom<{ id: number; target: Selection | undefined } | undefined>(undefined);

/** Empties the output (history stays, as in a shell) and goes back to the about panel. */
export function clearTerminal(): void {
  $terminal.setKey('entries', []);
  $terminal.setKey('announcement', '');
  $sceneFilter.set(undefined);
  $selection.set(undefined);
}

function pushHistory(input: string): void {
  const { history } = $terminal.get();
  if (input !== '' && history.at(-1) !== input) $terminal.setKey('history', [...history, input]);
}

/** The result, and whether the command reached the cluster (it parsed and names a known verb). */
async function resultFor(input: string): Promise<{ result: CommandResult; sent: boolean }> {
  if (input === '') return { result: { kind: 'lines', lines: [] }, sent: false };
  const parsed = parse(input);
  if (!parsed.ok) return { result: { kind: 'error', message: parsed.error }, sent: false };
  if ($snapshot.get().status === 'loading') await snapshotSettled();
  const result = await execute(parsed.command, {
    ...context,
    snapshot: $snapshot.get().data,
    now: new Date(),
  });
  return { result, sent: commandFor(parsed.command) !== undefined };
}

const append = (entry: Entry) => {
  $terminal.setKey('entries', [...$terminal.get().entries, entry].slice(-MAX_ENTRIES));
};

/**
 * Shows the server-rendered first result (`kubectl cluster-info`) as the first entry, so the
 * hydrated island matches the HTML. Only before anything has run, so a cleared terminal stays clear.
 */
export function seedTerminal(input: string, result: CommandResult): void {
  const { entries, history } = $terminal.get();
  if (entries.length > 0 || history.length > 0) return;
  append({ id: nextId++, input, source: 'page', result });
}

/** Ctrl+C: echoes the line with `^C` and runs nothing (no history, no announcement). */
export function echoCancel(input: string): void {
  append({ id: nextId++, input: `${input}^C`, source: 'input', result: { kind: 'lines', lines: [] } });
}

export async function runCommand(input: string, source: RunSource): Promise<void> {
  const trimmed = input.trim();
  pushHistory(trimmed);
  const { result, sent } = await resultFor(trimmed);
  // Stage 6 analytics hook: every run passes here once, with its source.
  if (result.kind === 'action' && result.action === 'clear') {
    clearTerminal();
    return;
  }
  if (result.kind === 'detail') {
    $selection.set(result.target);
    $sceneFilter.set(undefined);
  }
  if (result.kind === 'table' && result.filter) $sceneFilter.set(result.filter);
  // `cluster-info`: the about panel, with nothing selected or lit.
  if (result.kind === 'lines' && result.about) {
    $selection.set(undefined);
    $sceneFilter.set(undefined);
  }

  const entry: Entry = { id: nextId++, input: trimmed, source, result };
  append(entry);
  $terminal.setKey('announcement', summarize(entry));
  if (sent) $lastRun.set({ id: entry.id, target: result.kind === 'detail' ? result.target : undefined });
}
