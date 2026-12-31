// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { commandChips } from '@/config/chips';
import { SNAPSHOT } from '@/lib/commands/fixtures';
import { game } from '@/lib/commands/registry';
import { closeExplore } from '@/lib/state/controls';
import { play, resetGame } from '@/lib/state/game';
import { runCommand } from '@/lib/state/run';
import { $insidePod } from '@/lib/state/scene';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminal, $terminalOpen } from '@/lib/state/terminal';

import { $line } from './line';
import { loadSuggestions } from './load-suggestions';
import { Terminal } from './Terminal';
import { actAsync } from './test-utils';

vi.mock('@/lib/analytics/goatcounter', () => ({ count: vi.fn() }));

const [first] = SNAPSHOT.projects;
if (!first) throw new Error('the fixture has no projects');
/** Twelve projects on an island, so their names don't fit at once. */
const MANY = {
  ...SNAPSHOT,
  projects: Array.from({ length: 12 }, (_, i) => ({
    ...first,
    slug: `a-project-with-a-long-name-${String(i + 1)}`,
  })),
};

beforeEach(async () => {
  history.replaceState(null, '', '/');
  $terminal.set({ entries: [], history: [], announcement: '' });
  $line.set({ text: '', quiet: false });
  closeExplore();
  $terminalOpen.set(true);
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  await loadSuggestions();
  // `scale` waits for its chunk: on a busy computer that took over a second, and the run it held up landed in later tests.
  await game();
});

afterEach(() => {
  cleanup();
  resetGame();
  $insidePod.set(undefined);
  vi.unstubAllGlobals();
});

function setup() {
  render(
    <Terminal
      snapshotHref="/cluster.abc.json"
      build={{ version: '0.4.0', commit: 'abc1234' }}
      base="/"
      initial={{ input: 'kubectl cluster-info', result: { kind: 'lines', lines: [{ text: 'up' }] } }}
      chips={commandChips()}
    />,
  );
  const input = screen.getByRole<HTMLInputElement>('combobox', { name: 'Command' });
  input.focus();
  return input;
}

const typed = (input: HTMLInputElement, value: string) => {
  fireEvent.change(input, { target: { value } });
};
const press = (input: HTMLInputElement, ...keys: string[]) => {
  let passed = true;
  for (const key of keys) passed = fireEvent.keyDown(input, { key });
  return passed;
};
const list = () => screen.queryByRole('listbox', { name: 'Suggestions' });
const options = () => screen.queryAllByRole('option').map((option) => option.textContent);
const picked = () => screen.queryByRole('option', { selected: true })?.textContent;
const ran = () =>
  $terminal
    .get()
    .entries.filter(({ source }) => source !== 'page')
    .map(({ input }) => input);

describe('the list while you type (#361)', () => {
  it('shows whole commands with a plain name, five at most, and says so to a screen reader', () => {
    const input = setup();
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(list()).toBeNull();
    typed(input, 'k');
    expect(options()).toHaveLength(5);
    expect(options()[1]).toBe('kubectl get nodesExperience');
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(input.getAttribute('aria-controls')).toBe(list()?.id);
    // Nothing is picked until an arrow is pressed.
    expect(input.hasAttribute('aria-activedescendant')).toBe(false);
    expect(picked()).toBeUndefined();
  });

  it('goes away with the line, and with Esc, which goes no further', () => {
    const input = setup();
    typed(input, 'k sc');
    expect(list()).toBeTruthy();
    typed(input, '');
    expect(list()).toBeNull();
    typed(input, 'k sc');
    expect(press(input, 'Escape')).toBe(false);
    expect(list()).toBeNull();
    expect(input.value).toBe('k sc');
    expect(press(input, 'Escape')).toBe(true);
    // Typing on brings it back.
    typed(input, 'k sca');
    expect(list()).toBeTruthy();
  });

  it('fills in what is picked, one word at a time, and runs only a line that stands', async () => {
    const input = setup();
    typed(input, 'k sca');
    press(input, 'ArrowDown');
    expect(picked()).toContain('kubectl scale');
    expect(input.getAttribute('aria-activedescendant')).toBe(
      screen.getByRole('option', { selected: true }).id,
    );
    press(input, 'Enter');
    expect(input.value).toBe('k scale ');
    expect(options()).toEqual(['deploy/asktrace', 'deploy/deployment-gating-bot']);
    expect(picked()).toBeUndefined();
    press(input, 'ArrowDown', 'Enter');
    expect(input.value).toBe('k scale deploy/asktrace ');
    expect(options()).toEqual([1, 2, 3, 4].map((count) => `--replicas=${String(count)}`));
    press(input, 'ArrowDown', 'ArrowDown', 'Enter');
    expect(input.value).toBe('k scale deploy/asktrace --replicas=2 ');
    expect(list()).toBeNull();
    expect(ran()).toEqual([]);
    await actAsync(() => {
      press(input, 'Enter');
    });
    await vi.waitFor(() => {
      expect(ran()).toEqual(['k scale deploy/asktrace --replicas=2']);
    });
    expect(input.value).toBe('');
  });

  it('runs exactly what was typed when nothing is picked', async () => {
    const input = setup();
    typed(input, 'k top');
    expect(list()).toBeTruthy();
    await actAsync(() => {
      press(input, 'Enter');
    });
    expect(ran()).toEqual(['k top']);
    expect(list()).toBeNull();
  });

  it('goes round with the arrows, through the line itself', () => {
    const input = setup();
    typed(input, 'k scale ');
    press(input, 'ArrowUp');
    expect(picked()).toBe('deploy/deployment-gating-bot');
    press(input, 'ArrowDown');
    expect(picked()).toBeUndefined();
    press(input, 'ArrowDown');
    expect(picked()).toBe('deploy/asktrace');
    press(input, 'ArrowUp');
    expect(picked()).toBeUndefined();
  });

  it('fills in what is clicked and keeps the focus in the prompt', () => {
    const input = setup();
    typed(input, 'k scale ');
    const option = screen.getByRole('option', { name: 'deploy/deployment-gating-bot' });
    expect(fireEvent.mouseDown(option)).toBe(false);
    fireEvent.click(option);
    expect(input.value).toBe('k scale deploy/deployment-gating-bot ');
    expect(options()).toHaveLength(4);
    expect(ran()).toEqual([]);
  });

  it('leaves the arrows to the history while the prompt is empty, and through it', async () => {
    const input = setup();
    for (const line of ['help', 'k top skills', 'k get pods -n projects'])
      await actAsync(() => {
        typed(input, line);
        press(input, 'Enter');
      });
    press(input, 'ArrowUp');
    expect(input.value).toBe('k get pods -n projects');
    expect(list()).toBeNull();
    press(input, 'ArrowUp', 'ArrowUp');
    expect(input.value).toBe('help');
    // Editing it is typing again.
    typed(input, 'hel');
    expect(options()).toEqual(['helpThe main commands']);
  });

  it('closes when the prompt loses the focus, so the output is there to read', () => {
    const input = setup();
    typed(input, 'k sc');
    fireEvent.blur(input);
    expect(list()).toBeNull();
    expect(input.value).toBe('k sc');
  });

  it('says how many there are when they do not fit, and gets to all of them with the arrows', async () => {
    $snapshot.set({ status: 'ready', data: MANY });
    const input = setup();
    typed(input, 'k describe pod ');
    expect(options()).toHaveLength(10);
    expect(screen.getByText('1 to 10 of 12')).toBeTruthy();
    const status = () => screen.getAllByRole('status').map((region) => region.textContent);
    expect(status()).toContain('12 suggestions');
    press(input, ...Array.from({ length: 11 }, () => 'ArrowDown'));
    expect(options()).toEqual(['a-project-with-a-long-name-11', 'a-project-with-a-long-name-12']);
    expect(picked()).toBe('a-project-with-a-long-name-11');
    expect(screen.getByText('11 to 12 of 12')).toBeTruthy();
    const option = screen.getByRole('option', { selected: true });
    expect(option.getAttribute('aria-posinset')).toBe('11');
    expect(option.getAttribute('aria-setsize')).toBe('12');
    typed(input, 'k describe pod name-12');
    expect(options()).toEqual(['a-project-with-a-long-name-12']);
    expect(status()).toContain('1 suggestion');
    expect(screen.queryByText(/of 12/)).toBeNull();
    await actAsync(() => undefined);
  });

  it('shows the rest page by page with More and Back, and keeps the focus in the prompt', () => {
    $snapshot.set({ status: 'ready', data: MANY });
    const input = setup();
    typed(input, 'k describe pod ');
    const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
    expect(button('Back').disabled).toBe(true);
    // The box takes no focus either, so a press beside a button leaves the list open.
    expect(fireEvent.mouseDown(button('More'))).toBe(false);
    expect(fireEvent.mouseDown(screen.getByText('1 to 10 of 12'))).toBe(false);
    fireEvent.click(button('More'));
    expect(options()).toEqual(['a-project-with-a-long-name-11', 'a-project-with-a-long-name-12']);
    expect(screen.getByText('11 to 12 of 12')).toBeTruthy();
    expect(picked()).toBeUndefined();
    expect(button('More').disabled).toBe(true);
    // The arrows go on from what shows.
    press(input, 'ArrowDown');
    expect(picked()).toBe('a-project-with-a-long-name-11');
    // A pick goes along, so Enter never runs half a line.
    fireEvent.click(button('Back'));
    expect(options()).toHaveLength(10);
    expect(picked()).toBe('a-project-with-a-long-name-1');
    press(input, 'ArrowUp');
    expect(picked()).toBeUndefined();
    fireEvent.click(button('More'));
    press(input, 'ArrowUp');
    expect(picked()).toBe('a-project-with-a-long-name-10');
    // Typing starts over.
    typed(input, 'k describe pod a');
    expect(screen.getByText('1 to 10 of 12')).toBeTruthy();
    expect(document.activeElement).toBe(input);
  });

  it('says so when nothing matches, and shows what the line could have instead', async () => {
    const input = setup();
    typed(input, 'k scale zzz');
    expect(screen.getByText('Nothing matches "zzz". After k scale you can use:')).toBeTruthy();
    expect(options()).toEqual(['deploy/asktrace', 'deploy/deployment-gating-bot']);
    expect(screen.getAllByRole('status').map((region) => region.textContent)).toContain(
      'Nothing matches "zzz". 2 suggestions',
    );
    press(input, 'ArrowDown', 'Enter');
    expect(input.value).toBe('k scale deploy/asktrace ');
    typed(input, 'zzz');
    expect(screen.getByText('Nothing matches "zzz". You can use:')).toBeTruthy();
    // It only suggests: the line runs as typed.
    await actAsync(() => {
      press(input, 'Enter');
    });
    expect(ran()).toEqual(['zzz']);
  });

  it('keeps what is picked while the cluster changes, so Enter never runs half a line', async () => {
    const input = setup();
    typed(input, 'k delete pod ');
    press(input, 'ArrowDown', 'ArrowDown');
    expect(picked()).toBe('deployment-gating-bot');
    await actAsync(() => {
      void play([{ kind: 'replicas', slug: 'asktrace', count: 2 }]);
    });
    expect(picked()).toBe('deployment-gating-bot');
    press(input, 'Enter');
    expect(input.value).toBe('k delete pod deployment-gating-bot ');
    expect(ran()).toEqual([]);
  });

  it('comes back with the focus, so the arrows stay with it, but not after Esc', () => {
    const input = setup();
    typed(input, 'k scale ');
    fireEvent.blur(input);
    fireEvent.focus(input);
    expect(list()).toBeTruthy();
    press(input, 'Escape');
    fireEvent.blur(input);
    fireEvent.focus(input);
    expect(list()).toBeNull();
  });

  it('is no list while the terminal is folded', async () => {
    const input = setup();
    typed(input, 'k scale ');
    await actAsync(() => {
      $terminalOpen.set(false);
    });
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(input.hasAttribute('aria-controls')).toBe(false);
  });

  it('leaves the keys to an input method while it composes', () => {
    const input = setup();
    typed(input, 'k scale ');
    for (const key of ['ArrowDown', 'Enter'])
      expect(fireEvent.keyDown(input, { key, isComposing: true })).toBe(true);
    expect(picked()).toBeUndefined();
    expect(input.value).toBe('k scale ');
  });

  it('follows the game: a copy that comes up is in the list', async () => {
    const input = setup();
    typed(input, 'k delete pod ask');
    expect(options()).toEqual(['asktrace']);
    await actAsync(() => {
      void play([{ kind: 'replicas', slug: 'asktrace', count: 2 }]);
    });
    expect(options()).toEqual(['asktrace', 'asktrace-r2']);
  });
});

describe('Tab with the list (#361)', () => {
  it('goes on to the common part, waits once, and then moves on, so nobody is stuck', () => {
    const input = setup();
    typed(input, 'k get p');
    expect(press(input, 'Tab')).toBe(false);
    expect(input.value).toBe('k get p');
    expect(press(input, 'Tab')).toBe(true);
  });

  it('waits again on a line that was changed and typed again', () => {
    const input = setup();
    typed(input, 'k get p');
    press(input, 'Tab');
    typed(input, 'k get po');
    typed(input, 'k get p');
    press(input, 'Escape');
    expect(press(input, 'Tab')).toBe(false);
    expect(list()).toBeTruthy();
    expect(press(input, 'Tab')).toBe(true);
  });

  it('fills in what is picked', () => {
    const input = setup();
    typed(input, 'k scale ');
    press(input, 'ArrowDown');
    expect(press(input, 'Tab')).toBe(false);
    expect(input.value).toBe('k scale deploy/asktrace ');
  });
});

describe('Next (#361)', () => {
  const next = () => {
    const row = screen.getByText('Next').closest('div');
    if (!row) throw new Error('Next has no row');
    return within(row);
  };
  const labels = () =>
    next()
      .getAllByRole('link')
      .map((link) => link.textContent);

  it('has up to three steps that fit the last result, and each runs', async () => {
    setup();
    expect(labels()).toEqual(['Projects', 'Step inside a pod', 'Break something']);
    await actAsync(() => {
      fireEvent.click(next().getByRole('link', { name: 'Projects' }));
    });
    expect(ran()).toEqual(['kubectl get pods -n projects']);
    expect(labels()).toEqual(['Look at askTRACE', 'Step inside a pod', 'Break something']);
    expect(next().getByRole('link', { name: 'Look at askTRACE' }).title).toBe(
      'kubectl describe pod asktrace',
    );
  });

  it('goes round the room inside a pod, by the details that are open', async () => {
    setup();
    for (const [line, ...expected] of [
      ['exec -it asktrace -- sh', 'ConfigMap', 'Read the secret'],
      ['describe svc', 'Events', 'Container'],
      ['get pods', 'ConfigMap', 'Read the secret'],
    ] as const) {
      void runCommand(line, 'link');
      await waitFor(() => {
        expect(labels()).toEqual([...expected, 'Break something', 'Leave']);
      });
    }
  });

  it('does not go by a line cancelled with Ctrl+C', () => {
    const input = setup();
    typed(input, 'k top skills');
    fireEvent.keyDown(input, { key: 'c', ctrlKey: true });
    expect(labels()).toEqual(['Projects', 'Step inside a pod', 'Break something']);
  });

  it("goes by the last command, not by a sequence's own lines", async () => {
    const input = setup();
    await actAsync(() => {
      typed(input, 'top skills');
      press(input, 'Enter');
    });
    const before = labels();
    await actAsync(() => {
      void play([{ kind: 'print', lines: [{ text: 'pod/asktrace created' }] }]);
    });
    expect(labels()).toEqual(before);
  });
});
