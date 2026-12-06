import { atom } from 'nanostores';

import type { Line } from '@/lib/commands/types';
import { CLOSING, WATCH, watchFrame } from '@/lib/scene/boot';

import { $terminal, appendEntry, newEntryId, summarize, type Entry } from './terminal';

/**
 * The boot's progress (SPEC §9): `watching` while the terminal watches the nodes come up, then `ended`
 * when the watch finished by itself or `skipped` when the Skip boot button, a press on the scene, or a
 * command cut it short. The scene reads it: it rises at real time while watching, 8x faster once
 * ended, and at once when skipped; heartbeats wait until it is not watching.
 */
export type BootPhase = 'off' | 'watching' | 'ended' | 'skipped';

export const $boot = atom<BootPhase>('off');

/** Written when a boot starts, so a reload mid-boot does not boot again (ADR 0007). */
const SEEN_KEY = 'boot-seen';

/** Whether the boot already ran in this session. Storage that throws counts as not seen. */
export function bootSeen(): boolean {
  try {
    return sessionStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function markSeen(): void {
  try {
    sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Private modes may refuse storage: the boot then runs again on the next load, which is harmless.
  }
}

let timer: ReturnType<typeof setInterval> | undefined;
let unlisten: (() => void) | undefined;
let printing = false;

function stop(phase: 'ended' | 'skipped'): void {
  clearInterval(timer);
  timer = undefined;
  unlisten?.();
  unlisten = undefined;
  $boot.set(phase);
}

/**
 * Anything else in the terminal skips the boot, with no closing lines: a command, `clear` and Ctrl+L,
 * Ctrl+C, the contact form. Watching the store keeps the boot out of `run.ts`, so it loads with the
 * 3D scene and not with the terminal (the island budget).
 */
function skipOnOutput(after: number, own: number | undefined): () => void {
  let count = $terminal.get().entries.length;
  return $terminal.listen(({ entries }) => {
    const cleared = entries.length < count;
    count = entries.length;
    if (cleared || entries.some((entry) => entry.id > after && entry.id !== own)) {
      skipBoot({ closing: false });
    }
  });
}

/** Prints a new entry, or updates the one with `id` where it is. */
function show(input: string, lines: Line[], id = newEntryId()): number {
  const entry: Entry = { id, input, source: 'page', result: { kind: 'lines', lines } };
  const { entries } = $terminal.get();
  if (entries.some((shown) => shown.id === id)) {
    $terminal.setKey(
      'entries',
      entries.map((shown) => (shown.id === id ? entry : shown)),
    );
  } else appendEntry(entry);
  return id;
}

/** The closing lines, said once through the live region. */
function close(): void {
  if (!printing) return;
  const id = show(CLOSING.input, CLOSING.lines);
  const entry = $terminal.get().entries.at(-1);
  if (entry?.id === id) $terminal.setKey('announcement', summarize(entry));
}

/**
 * Starts the watch: one of `lines` every 400ms, then the closing lines. Phones pass `print: false`: the
 * scene still rises for as long as the watch would take, and the terminal shows nothing.
 */
export function startBoot({ lines, print }: { lines: Line[]; print: boolean }): void {
  if ($boot.get() === 'watching') return;
  markSeen();
  printing = print;
  $boot.set('watching');
  let index = 0;
  // Entries after this one are someone else's.
  const after = newEntryId();
  const id = print ? show(WATCH.input, watchFrame(lines, index)) : undefined;
  unlisten = skipOnOutput(after, id);
  timer = setInterval(() => {
    index += 1;
    if (index < lines.length) {
      if (id !== undefined) show(WATCH.input, watchFrame(lines, index), id);
      return;
    }
    stop('ended');
    close();
  }, WATCH.every);
}

/**
 * Cuts the watch short. The button and a press on the scene print the closing lines; other output skips
 * it with `closing: false`, since that output shows instead.
 */
export function skipBoot({ closing }: { closing: boolean }): void {
  if ($boot.get() !== 'watching') return;
  stop('skipped');
  if (closing) close();
}
