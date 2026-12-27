import { useStore } from '@nanostores/react';
import { atom, computed } from 'nanostores';
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';

import { focusRing } from '@/components/ui/recipes';
import { useKeepFocus } from '@/components/ui/useKeepFocus';
import type { CommandChip } from '@/config/chips';
import { completions } from '@/lib/commands/complete';
import { nextSteps } from '@/lib/commands/next-steps';
import { instead, suggest, type Instead } from '@/lib/commands/suggest';
import { $liveSnapshot } from '@/lib/state/game';
import { $panel } from '@/lib/state/panel';
import { runContext } from '@/lib/state/run';
import { $insidePod } from '@/lib/state/scene';
import { $terminal, $terminalOpen } from '@/lib/state/terminal';

import { ChipLink } from './ChipLink';
import { $line, $listProps, setLine } from './line';

/**
 * What the terminal suggests (#361), inside its box: `Next` under the output while the prompt is empty, and over both
 * a list of what the line can go on with. The focus stays in the prompt, which hands its keys to `onKey`.
 */

const $listed = computed(
  [$line, $terminalOpen, $liveSnapshot, $insidePod],
  ({ text, quiet }, open): Partial<Instead> & Pick<Instead, 'found'> => {
    if (quiet || !open) return { found: [] };
    const found = suggest(text, runContext());
    // No dead ends: a word that matches nothing gets what could be in its place.
    return found.length > 0 ? { found } : (instead(text, runContext()) ?? { found });
  },
);
const $found = computed($listed, ({ found }) => found);

/** The line with the picked one filled in; none until an arrow is pressed. */
const $pickedLine = atom<string | undefined>(undefined);
/** Where it is now: the cluster can change the list around it, and only typing drops it. */
const $picked = computed([$found, $pickedLine], (found, picked) => {
  const at = found.findIndex(({ line }) => line === picked);
  return at < 0 ? undefined : at;
});

/** The first one that shows while none is picked, which `More` and `Back` move. */
const $from = atom(0);

/** The line Tab waited on: a second press there moves on, so the keyboard is never stuck in the prompt. */
let waited: string | undefined;

$line.listen(({ text, quiet }) => {
  $pickedLine.set(undefined);
  $from.set(0);
  if (quiet || text !== waited) waited = undefined;
});

function commonPrefix(lines: string[]): string {
  const [first = '', ...rest] = lines;
  let end = first.length;
  for (const line of rest) {
    while (end > 0 && line.slice(0, end).toLowerCase() !== first.slice(0, end).toLowerCase()) end--;
  }
  return first.slice(0, end);
}

/** Tab goes on with what is typed, as a shell does. Returns whether it did. */
export function completeLine(): boolean {
  const { text } = $line.get();
  const matches = completions(text, runContext());
  const [only = ''] = matches;
  if (matches.length === 0) return false;
  if (matches.length === 1) {
    setLine(`${only} `);
    return true;
  }
  const prefix = commonPrefix(matches);
  if (prefix.length > text.length) {
    setLine(prefix);
    return true;
  }
  if (waited === text) return false;
  waited = text;
  // After Esc, the list says what there is.
  setLine(text);
  return true;
}

/** Fills in one suggestion, and what comes after it is listed next. Never runs it. */
function pick(index: number): void {
  const found = $found.get()[index];
  if (found) setLine(`${found.line} `);
}

/** The prompt's keys that are the list's. Returns whether it took this one. */
export function onKey({ key, ctrlKey, metaKey, altKey, shiftKey }: KeyboardEvent): boolean {
  if (ctrlKey || metaKey || altKey) return false;
  const picked = $picked.get();
  const count = $found.get().length;
  if (key === 'Tab') {
    if (shiftKey) return false;
    if (picked === undefined) return completeLine();
  }
  if ((key === 'Tab' || key === 'Enter') && picked !== undefined) {
    pick(picked);
    return true;
  }
  if (count === 0) return false;
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    // From the first one that shows. The line itself is one stop on the way round.
    const from = $from.get();
    const next = key === 'ArrowDown' ? (picked ?? from - 1) + 1 : (picked ?? (from || count)) - 1;
    $pickedLine.set($found.get()[next]?.line);
    $from.set(0);
    return true;
  }
  if (key === 'Escape') {
    setLine($line.get().text, true);
    return true;
  }
  return false;
}

/** Shows another page. A pick goes along to its first row, so Enter still never runs half a line. */
function show(start: number): void {
  $from.set(start);
  if ($picked.get() !== undefined) $pickedLine.set($found.get()[start]?.line);
}

/**
 * In rem: a row and the line of `More` and `Back`, on touch screens too (WCAG 2.5.8 and our 44px), the line that says
 * nothing matches, and what a name needs.
 */
const ROW = 1.7;
const PAGING = 1.5;
const TOUCH_ROW = 2.75;
const MISSED = 1.5;
const LETTER = 0.49;
const PADDING = 1.25;
const MOST_COLUMNS = 3;
/** The box before it is measured: 160px, as wide as it gets at 1280. */
const BOX = { width: 33, height: 10, touch: false };

function List({ id }: { id: string }) {
  const { found, missed, after } = useStore($listed);
  const from = useStore($from);
  const picked = useStore($picked);
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState(BOX);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const measure = () => {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const touch = window.matchMedia('(pointer: coarse)').matches;
      if (el.clientHeight > 0) setBox({ width: el.clientWidth / rem, height: el.clientHeight / rem, touch });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, []);

  const row = box.touch ? TOUCH_ROW : ROW;
  const paging = box.touch ? TOUCH_ROW : PAGING;
  const height = box.height - (missed === undefined ? 0 : MISSED);
  // A little less than a whole row still counts: sizes in rem are rounded to pixels.
  const fitting = (rest: number) => Math.max(1, Math.floor(rest / row + 0.02));
  const commands = found.some(({ name }) => name !== undefined);
  const longest = Math.max(...found.map(({ text }) => text.length));
  const columns = commands
    ? 1
    : Math.min(MOST_COLUMNS, Math.max(1, Math.floor(box.width / (longest * LETTER + PADDING))));
  // The line for the rest takes its room only when there is a rest.
  const all = found.length <= fitting(height) * columns;
  const rows = fitting(all ? height : height - paging);
  const size = rows * columns;
  const start = Math.floor(Math.min(picked ?? from, found.length - 1) / size) * size;
  const shown = found.slice(start, start + size);
  const total = String(found.length);
  const last = String(start + shown.length);

  useLayoutEffect(() => {
    $listProps.set({
      'aria-expanded': true,
      'aria-controls': id,
      ...(picked !== undefined && { 'aria-activedescendant': `${id}-${String(picked)}` }),
    });
    return () => {
      $listProps.set({});
    };
  }, [id, picked]);

  return (
    // A press anywhere on it leaves the focus in the prompt, or the list would close.
    // eslint-disable-next-line jsx-a11y-x/no-static-element-interactions
    <div
      ref={boxRef}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      className="absolute inset-0 flex flex-col font-mono text-[0.8125rem] print:hidden"
    >
      {missed !== undefined && (
        <p className="truncate px-2 leading-6 text-text-muted">
          {`Nothing matches "${missed}". ${after === undefined ? 'You' : `After ${after} you`} can use:`}
        </p>
      )}
      <div
        id={id}
        role="listbox"
        aria-label="Suggestions"
        className="grid grid-flow-col"
        style={{
          gridTemplateRows: `repeat(${String(rows)}, ${String(row)}rem)`,
          gridTemplateColumns: `repeat(${String(columns)}, minmax(0, 1fr))`,
        }}
      >
        {shown.map(({ text, name }, at) => {
          const index = start + at;
          return (
            // The prompt has the focus and the keys (`onKey`).
            // eslint-disable-next-line jsx-a11y-x/click-events-have-key-events
            <div
              key={text}
              id={`${id}-${String(index)}`}
              role="option"
              tabIndex={-1}
              aria-selected={index === picked}
              aria-posinset={index + 1}
              aria-setsize={found.length}
              data-cursor="hook"
              onClick={() => {
                pick(index);
              }}
              className="flex min-w-0 items-center gap-3 rounded-md px-2 text-text hover:bg-surface-2 aria-selected:bg-surface-2 aria-selected:text-accent aria-selected:outline aria-selected:-outline-offset-1 aria-selected:outline-accent-soft"
            >
              <span className="truncate">{text}</span>
              {name !== undefined && (
                <span className="ml-auto shrink-0 truncate font-sans text-text-muted">{name}</span>
              )}
            </div>
          );
        })}
      </div>
      {!all && (
        <div
          className="mt-auto flex gap-1 pl-2 font-sans text-xs text-text-muted"
          style={{ height: `${String(paging)}rem` }}
        >
          <p data-count className="mr-auto self-center font-mono">
            {`${String(start + 1)} to ${last} of ${total}`}
          </p>
          {(
            [
              ['Back', '‹ Back', 'astern', start - size],
              ['More', 'More ›', 'ahead', start + size],
            ] as const
          ).map(([label, text, cursor, to]) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              // The prompt keeps the focus, where the arrows do the same.
              tabIndex={-1}
              data-cursor={cursor}
              disabled={to < 0 || to >= found.length}
              onClick={() => {
                show(to);
              }}
              className="rounded-md px-2 font-medium text-text transition-colors duration-ui hover:text-accent disabled:text-text-muted disabled:opacity-50 pointer-coarse:px-4"
            >
              {text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface Props {
  base: string;
  chips: CommandChip[];
  /** Holds the prompt, which gets the focus of a step that goes. */
  root: RefObject<HTMLElement | null>;
}

function Next({ base, chips, root }: Props) {
  const keepFocus = useKeepFocus(root, 'input');
  useStore($liveSnapshot);
  useStore($insidePod);
  const { entries } = useStore($terminal, { keys: ['entries'] });
  const shown = useStore($panel)?.target;
  const open = shown?.kind === 'interior' ? shown.view.part : undefined;
  // A sequence's own lines, the contact form's, and a line cancelled with Ctrl+C aren't commands.
  const last = entries.findLast(
    ({ source, input }) => source !== 'game' && source !== 'form' && input !== '' && !input.endsWith('^C'),
  );
  return (
    <div data-next {...keepFocus} className="@container font-sans text-[0.8125rem] text-text-muted">
      <div className="flex items-center gap-2">
        <span className="@max-[28rem]:sr-only">Next</span>
        {nextSteps(last, runContext(), chips, open).map((step) => (
          <ChipLink
            key={step.command}
            chip={step}
            base={base}
            // All of them show at every width: a long name in one is cut short, and it's whole in the tooltip.
            className={`min-w-0 truncate rounded-md border border-border-strong px-2 leading-7 font-medium text-text transition-colors duration-ui hover:border-accent-soft hover:text-accent @min-[28rem]:px-2.5 pointer-coarse:leading-[2.625rem] ${focusRing}`}
          />
        ))}
      </div>
    </div>
  );
}

export function Suggestions(props: Props) {
  const id = useId();
  const { found, missed } = useStore($listed);
  const count = found.length;
  return (
    <>
      <Next {...props} />
      {count > 0 && <List id={id} />}
      <p role="status" className="sr-only">
        {missed !== undefined && `Nothing matches "${missed}". `}
        {count > 0 ? `${String(count)} ${count === 1 ? 'suggestion' : 'suggestions'}` : ''}
      </p>
    </>
  );
}
