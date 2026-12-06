import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import { CLOSING, WATCH, watchFrame, watchLines } from '@/lib/scene/boot';
import { sceneLayout } from '@/lib/scene/layout';

import { $boot, bootSeen, skipBoot, startBoot } from './boot';
import { clearTerminal, echoCancel, printToTerminal, runCommand, setRunContext } from './run';
import { $snapshot } from './snapshot-loader';
import { $terminal, summarize } from './terminal';

const lines = watchLines(sceneLayout(SNAPSHOT));
const entries = () => $terminal.get().entries;
const last = () => entries().at(-1);
const shown = () => {
  const result = last()?.result;
  return result?.kind === 'lines' ? result.lines : undefined;
};

function fakeStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => {
      items.clear();
    },
    getItem: (key) => items.get(key) ?? null,
    key: () => null,
    removeItem: (key) => {
      items.delete(key);
    },
    setItem: (key, value) => {
      items.set(key, value);
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('sessionStorage', fakeStorage());
  setRunContext({ build: { version: '0.4.0', commit: 'abc1234' }, base: '/' });
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  $terminal.set({ entries: [], history: [], announcement: '' });
  $boot.set('off');
});

afterEach(() => {
  skipBoot({ closing: false });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the watch', () => {
  it('prints its first line at once, as one entry', () => {
    startBoot({ lines, print: true });
    expect($boot.get()).toBe('watching');
    expect(entries()).toHaveLength(1);
    expect(last()?.input).toBe(WATCH.input);
    expect(shown()).toEqual(watchFrame(lines, 0));
  });

  it('adds a line every 400ms to the same entry, keeping the last five', () => {
    startBoot({ lines, print: true });
    const id = last()?.id;
    vi.advanceTimersByTime(WATCH.every);
    expect(shown()).toEqual(watchFrame(lines, 1));
    vi.advanceTimersByTime(WATCH.every * (lines.length - 2));
    expect(shown()).toEqual(watchFrame(lines, lines.length - 1));
    expect(entries()).toHaveLength(1);
    expect(last()?.id).toBe(id);
  });

  it('says nothing to screen readers while it watches', () => {
    startBoot({ lines, print: true });
    vi.advanceTimersByTime(WATCH.every * (lines.length - 1));
    expect($terminal.get().announcement).toBe('');
  });

  it('ends 400ms after the last line with the closing lines, said once', () => {
    startBoot({ lines, print: true });
    vi.advanceTimersByTime(WATCH.every * lines.length);
    expect($boot.get()).toBe('ended');
    expect(entries()).toHaveLength(2);
    expect(last()?.input).toBe(CLOSING.input);
    expect(shown()).toEqual(CLOSING.lines);
    const closing = last();
    if (!closing) throw new Error('closing');
    expect($terminal.get().announcement).toBe(summarize(closing));
  });

  it('prints nothing on phones, and still ends when the watch would', () => {
    startBoot({ lines, print: false });
    vi.advanceTimersByTime(WATCH.every * lines.length - 1);
    expect($boot.get()).toBe('watching');
    vi.advanceTimersByTime(1);
    expect($boot.get()).toBe('ended');
    expect(entries()).toHaveLength(0);
    expect($terminal.get().announcement).toBe('');
  });
});

describe('skipping', () => {
  it('prints the closing lines and stops the watch', () => {
    startBoot({ lines, print: true });
    vi.advanceTimersByTime(WATCH.every);
    skipBoot({ closing: true });
    expect($boot.get()).toBe('skipped');
    expect(shown()).toEqual(CLOSING.lines);
    vi.advanceTimersByTime(WATCH.every * lines.length);
    expect(entries()).toHaveLength(2);
  });

  it('prints nothing when a command skips it', () => {
    startBoot({ lines, print: true });
    skipBoot({ closing: false });
    expect($boot.get()).toBe('skipped');
    expect(entries()).toHaveLength(1);
  });

  it('prints nothing on phones', () => {
    startBoot({ lines, print: false });
    skipBoot({ closing: true });
    expect(entries()).toHaveLength(0);
  });

  it('does nothing once the boot has ended', () => {
    startBoot({ lines, print: true });
    vi.advanceTimersByTime(WATCH.every * lines.length);
    skipBoot({ closing: true });
    expect($boot.get()).toBe('ended');
    expect(entries()).toHaveLength(2);
  });

  it('happens when any command runs, and the command shows instead of the closing lines', async () => {
    startBoot({ lines, print: true });
    await runCommand('kubectl nope', 'input');
    expect($boot.get()).toBe('skipped');
    expect(entries()).toHaveLength(2);
    expect(last()?.input).toBe('kubectl nope');
    vi.advanceTimersByTime(WATCH.every * lines.length);
    expect(entries()).toHaveLength(2);
  });
});

describe('other output during the watch', () => {
  it('is skipped when the contact form prints, keeping one watch entry', () => {
    startBoot({ lines, print: true });
    printToTerminal('kubectl apply -f contact.yaml', [{ text: 'contactmessage.v1/sohan created' }]);
    expect($boot.get()).toBe('skipped');
    vi.advanceTimersByTime(WATCH.every * lines.length);
    expect(entries().map((entry) => entry.input)).toEqual([WATCH.input, 'kubectl apply -f contact.yaml']);
  });

  it('is skipped on phones too, where it prints nothing', async () => {
    startBoot({ lines, print: false });
    await runCommand('kubectl get nodes', 'chip');
    expect($boot.get()).toBe('skipped');
  });

  it('is skipped by Ctrl+L, and stays cleared', () => {
    startBoot({ lines, print: true });
    clearTerminal();
    expect($boot.get()).toBe('skipped');
    vi.advanceTimersByTime(WATCH.every * lines.length);
    expect(entries()).toHaveLength(0);
  });

  it('is skipped by Ctrl+C, with no closing lines', () => {
    startBoot({ lines, print: true });
    echoCancel('kubectl get');
    expect($boot.get()).toBe('skipped');
    vi.advanceTimersByTime(WATCH.every * lines.length);
    expect(entries().map((entry) => entry.input)).toEqual([WATCH.input, 'kubectl get^C']);
  });

  it('starts once, however often it is asked', () => {
    startBoot({ lines, print: true });
    startBoot({ lines, print: true });
    vi.advanceTimersByTime(WATCH.every * lines.length);
    expect(entries().map((entry) => entry.input)).toEqual([WATCH.input, CLOSING.input]);
  });
});

describe('once per session', () => {
  it('is unseen until a boot starts', () => {
    expect(bootSeen()).toBe(false);
    startBoot({ lines, print: false });
    expect(bootSeen()).toBe(true);
  });

  it('counts as unseen, and still boots, when storage throws', () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    expect(bootSeen()).toBe(false);
    expect(() => {
      startBoot({ lines, print: true });
    }).not.toThrow();
    expect($boot.get()).toBe('watching');
  });
});
