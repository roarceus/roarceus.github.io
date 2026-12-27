import { useStore } from '@nanostores/react';
import { useId, useState, type KeyboardEvent } from 'react';

import { clearTerminal, echoCancel, runCommand } from '@/lib/state/run';
import { $terminal, $terminalOpen } from '@/lib/state/terminal';

import { $line, $listProps, setLine } from './line';
import { $suggestions, isLoading, loadSuggestions } from './load-suggestions';

/**
 * The prompt (design doc stage-3 §5.4): a real labeled input. Enter runs, Up/Down walk history, Ctrl+L
 * clears, Ctrl+C cancels the line. The suggestions' chunk (#361) gets each key first: Tab completes, and
 * the arrows, Enter, and Esc are the list's while it shows. Tab is only taken while it completes
 * something, and Shift+Tab never, so keyboard focus can always leave.
 */

export function TerminalInput() {
  const id = useId();
  const { text } = useStore($line);
  const listProps = useStore($listProps);
  /** Position while walking history; undefined at the live line. */
  const [cursor, setCursor] = useState<number | undefined>(undefined);

  function walk(step: -1 | 1) {
    const { history } = $terminal.get();
    if (history.length === 0) return;
    if (cursor === undefined) {
      if (step === 1) return;
      setCursor(history.length - 1);
      setLine(history.at(-1) ?? '', true);
      return;
    }
    const next = cursor + step;
    if (next >= history.length) {
      setCursor(undefined);
      setLine('');
      return;
    }
    const clamped = Math.max(0, next);
    setCursor(clamped);
    setLine(history[clamped] ?? '', true);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const { key, ctrlKey, shiftKey } = event;
    // The keys are an input method's while it composes.
    if (event.nativeEvent.isComposing) return;
    if ($suggestions.get()?.onKey(event)) {
      event.preventDefault();
      return;
    }
    // Pressed before the chunk is here: it completes once it is.
    if (key === 'Tab' && !shiftKey && text.trim() !== '' && isLoading()) {
      event.preventDefault();
      void loadSuggestions().then(() => $suggestions.get()?.completeLine());
      return;
    }
    if (key === 'Enter') {
      event.preventDefault();
      const line = text;
      setCursor(undefined);
      setLine('');
      void runCommand(line, 'input');
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      event.preventDefault();
      walk(key === 'ArrowUp' ? -1 : 1);
    } else if (ctrlKey && key.toLowerCase() === 'l') {
      event.preventDefault();
      clearTerminal();
    } else if (ctrlKey && key.toLowerCase() === 'c') {
      const input = event.currentTarget;
      if (input.selectionStart !== input.selectionEnd) return;
      event.preventDefault();
      echoCancel(text);
      setCursor(undefined);
      setLine('');
    }
  }

  return (
    <div className="@container relative flex min-w-0 flex-1 items-center gap-1.5 pl-3.25 font-mono pointer-coarse:text-base">
      <label htmlFor={id} className="sr-only">
        Command
      </label>
      <span aria-hidden="true" className="font-bold text-accent-soft">
        $
      </span>
      <input
        id={id}
        type="text"
        value={text}
        onChange={(event) => {
          setLine(event.target.value);
        }}
        onClick={() => {
          $terminalOpen.set(true);
        }}
        onFocus={() => {
          void loadSuggestions();
          if ($line.get().quiet === 'away') $line.set({ text, quiet: false });
        }}
        onBlur={() => {
          // The output comes back to be read.
          if (!$line.get().quiet) $line.set({ text, quiet: 'away' });
        }}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={false}
        aria-controls={undefined}
        {...listProps}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        maxLength={200}
        className="peer min-w-0 flex-1 self-stretch bg-transparent text-text outline-none placeholder:text-text-muted placeholder:transition-colors hover:placeholder:text-text"
        placeholder="kubectl get pods"
      />
      {/* The block after the words at rest, as a terminal waits. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-[calc(1.4375rem+17ch)] hidden h-3.75 w-1.75 bg-accent-soft @min-[10rem]:peer-placeholder-shown:peer-not-focus:block"
      />
    </div>
  );
}
