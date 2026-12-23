import { atom } from 'nanostores';

import { ARRIVAL, CLOSING, LOCKS, PATIENCE_MS, TURN_MS, type EventReason } from '@/lib/scene/arrival';
import { onDesk } from '@/lib/utils/screen';

import { $reducedMotion } from './motion';
import { $terminal, appendEntry, newEntryId, summarize, type Entry } from './terminal';

/**
 * The arrival's progress (SPEC §9): `loading` in the closed container, `opening` once every lock is open, which is when
 * the scene opens the doors and flies out, and `done`. The head script decides whether there is one and ends it
 * (`hold.ts`); this follows it, prints the events, and leaves the closing lines in the terminal.
 */
export type ArrivalPhase = 'off' | 'loading' | 'opening' | 'done';

export const $arrival = atom<ArrivalPhase>('off');

const root = () => document.documentElement;
const under = (): boolean => $arrival.get() === 'loading' || $arrival.get() === 'opening';

let printed = new Set<EventReason>();
let timers: ReturnType<typeof setTimeout>[] = [];
/** Steps whose locks wait for the one before to turn. */
let waiting: (() => void)[] = [];
/** A lock is turning. */
let turning = false;
let closes = true;
let unlisten: (() => void)[] = [];

const later = (run: () => void, ms: number) => {
  timers.push(setTimeout(run, ms));
};

/** Adds an event to the overlay's log; returns its message, to change it later. */
function print(reason: EventReason, message: string): HTMLElement | undefined {
  const list = document.querySelector('[data-arrival-events]');
  if (!list) return undefined;
  const row = document.createElement('li');
  const cells = ['Normal', reason, message].map((text) => {
    const cell = document.createElement('span');
    cell.textContent = text;
    return cell;
  });
  // With spaces between, so it's read (and copied) as words.
  cells.forEach((cell, i) => {
    row.append(...(i === 0 ? [cell] : [' ', cell]));
  });
  list.append(row);
  return cells.at(-1);
}

/** The closing lines, said once through the live region. */
function close(): void {
  const entry: Entry = {
    id: newEntryId(),
    input: CLOSING.input,
    source: 'page',
    result: { kind: 'lines', lines: CLOSING.lines },
  };
  appendEntry(entry);
  $terminal.setKey('announcement', summarize(entry));
}

function finish(): void {
  for (const timer of timers) clearTimeout(timer);
  timers = [];
  waiting = [];
  for (const stop of unlisten) stop();
  unlisten = [];
  $arrival.set('done');
  if (closes && onDesk()) close();
}

/**
 * A lock turns; then the next in line opens. Counted from when it really opened, not from when it should have: building
 * the scene holds the page for a while, and two late timers would open two locks at once.
 */
function turn(): void {
  turning = true;
  later(() => {
    turning = false;
    waiting.shift()?.();
  }, TURN_MS);
}

/** Follows the arrival the head script started, if it did. Safe to call twice. */
export function startArrival(): void {
  if (under() || root().getAttribute(ARRIVAL.attribute) !== 'loading') return;
  printed = new Set();
  closes = true;
  waiting = [];
  // The first lock may have started to turn only now.
  turn();
  $arrival.set('loading');
  document.addEventListener(ARRIVAL.ended, finish, { once: true });
  // Whatever the terminal prints (a command, the contact form, clear) ends it, and shows instead of the closing lines.
  const count = $terminal.get().entries.length;
  unlisten = [
    $terminal.listen(({ entries }) => {
      if (entries.length !== count) endArrival({ closing: false });
    }),
    // Turned on on the way, the scene there or not.
    $reducedMotion.listen((reduced) => {
      if (reduced) endArrival();
    }),
  ];
}

/**
 * Prints a loading step that really happened, each once. One that finished opens its lock, after the one before it has
 * turned; after the last one the doors open.
 */
export function arrivalEvent(reason: EventReason, message: string): void {
  if ($arrival.get() !== 'loading' || printed.has(reason)) return;
  printed.add(reason);
  const lock = LOCKS[reason];
  if (lock === undefined) {
    const text = print(reason, message);
    later(() => {
      if (text && !printed.has('Pulled')) text.textContent = `still pulling ${message}`;
    }, PATIENCE_MS);
    return;
  }
  const open = () => {
    print(reason, message);
    root().setAttribute(ARRIVAL.locks, String(lock));
    turn();
    if (reason === 'Started')
      waiting.push(() => {
        root().setAttribute(ARRIVAL.attribute, 'opening');
        $arrival.set('opening');
      });
  };
  if (turning) waiting.push(open);
  else open();
}

/** Ends the arrival at any point; does nothing when there's none. `closing: false` leaves the terminal alone. */
export function endArrival({ closing = true } = {}): void {
  if (under()) closes &&= closing;
  document.dispatchEvent(new Event(ARRIVAL.end));
}
