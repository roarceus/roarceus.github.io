import { atom, map } from 'nanostores';

import type { CommandResult, Line } from '@/lib/commands/types';

/** Terminal output and history (design doc stage-3 §5.3). History lasts for the session only. */

/**
 * Where a run came from, for Stage 6 analytics; `'page'` is the entry shown with the page. Stage 4 adds `'map'`.
 * `'form'` is what the contact form printed: no command ran.
 */
export type RunSource = 'page' | 'input' | 'chip' | 'link' | 'deep-link' | 'form' | 'game';

export interface Entry {
  id: number;
  /** The trimmed input, echoed after the prompt; empty for a bare prompt. */
  input: string;
  source: RunSource;
  result: CommandResult;
  /**
   * The badge unlock lines this run printed (Stage 6), also in `result.after`: the phone window shows
   * them above the view the run opened, since it shows the view, not the output.
   */
  unlocked?: Line[];
}

/** Output keeps the last 50 entries, so the DOM stays small. */
export const MAX_ENTRIES = 50;

export const $terminal = map<{ entries: Entry[]; history: string[]; announcement: string }>({
  entries: [],
  history: [],
  /** The `aria-live` text: a short summary of the newest result only. */
  announcement: '',
});

/** Whether the terminal's output shows on the desk. It starts folded; the prompt and the buttons always show. */
export const $terminalOpen = atom(false);

/** The terminal was open when the buttons went (#359), so it comes back with them. */
let again = false;

/** Folds the terminal for something that needs its room. With `back`, `unfoldTerminal` opens it again if it was open. */
export function foldTerminal(back = false): void {
  again = back && $terminalOpen.get();
  $terminalOpen.set(false);
}

export function unfoldTerminal(): void {
  if (again) $terminalOpen.set(true);
}

let nextId = 1;

/** A new entry's id: unique for the page, so the output keys stay stable. */
export function newEntryId(): number {
  return nextId++;
}

/** Adds an entry to the output, keeping the last `MAX_ENTRIES`. */
export function appendEntry(entry: Entry): void {
  $terminal.setKey('entries', [...$terminal.get().entries, entry].slice(-MAX_ENTRIES));
}

/**
 * Says `text` through the live region, for news that isn't a command result (the 2D fallback). The
 * same text twice is no change to the region, so it clears first and says it again a moment later.
 */
let repeat: ReturnType<typeof setTimeout> | undefined;

export function announce(text: string): void {
  cancelAnnounce();
  if ($terminal.get().announcement !== text) {
    $terminal.setKey('announcement', text);
    return;
  }
  $terminal.setKey('announcement', '');
  repeat = setTimeout(() => {
    $terminal.setKey('announcement', text);
  }, 100);
}

/** Drops an announcement still waiting to repeat (the game resets on leaving `/`). */
export function cancelAnnounce(): void {
  clearTimeout(repeat);
  repeat = undefined;
}

const plural = (count: number, word: string) => `${String(count)} ${word}${count === 1 ? '' : 's'}`;

function linesSummary(lines: readonly { text: string }[] = []): string {
  const [first, ...rest] = lines;
  if (!first) return '';
  return rest.length === 0 ? first.text : `${first.text}, and ${plural(rest.length, 'more line')}`;
}

/**
 * The live-region text for an entry: one short sentence, never the whole output, then any line printed
 * under it (`get badges`' footer, a badge unlock: stage-6 design §6.1).
 */
export function summarize(entry: Entry): string {
  const after = (entry.result.after ?? []).map((line) => line.text);
  return [mainSummary(entry), ...after].filter((text) => text !== '').join('. ');
}

function mainSummary({ result }: Entry): string {
  switch (result.kind) {
    case 'table':
      return `${result.caption}: ${plural(result.rows.length, 'row')}`;
    case 'detail':
      return result.target.kind === 'contact'
        ? 'Showing the contact form'
        : `Showing ${result.target.kind} ${result.target.name}`;
    case 'yaml':
      return `YAML output, ${plural(result.text.trimEnd().split('\n').length, 'line')}`;
    case 'lines':
      return linesSummary(result.lines);
    case 'error':
      return result.suggestion === undefined
        ? result.message
        : `${result.message} Did you mean this? ${result.suggestion}`;
    case 'action':
      return linesSummary(result.lines);
  }
}

/**
 * Result lines per page in a paged output box `height` px tall (inventory §8): the box less one line,
 * which holds `-- more (i/n) -- Space for next page`, and never under three. A bad line height counts
 * as the concept's 20px.
 */
export function pageRows(height: number, line: number): number {
  const step = Number.isFinite(line) && line > 0 ? line : 20;
  return Math.max(3, Math.floor(height / step) - 1);
}

/** The page Space turns to: the next one, wrapping to the first after the last, as the concept does. */
export function nextPage(page: number, pages: number): number {
  return pages > 1 ? (page + 1) % pages : 0;
}
