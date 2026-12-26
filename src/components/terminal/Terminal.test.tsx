// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import type { CommandResult } from '@/lib/commands/types';
import { emptyGame } from '@/lib/game/overlay';
import { $controlsHidden, closeExplore, openExplore } from '@/lib/state/controls';
import { $game, play, resetGame } from '@/lib/state/game';
import { $insidePod, $steering } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminal, $terminalOpen } from '@/lib/state/terminal';
import { DESK_QUERY } from '@/lib/utils/screen';

import { Terminal } from './Terminal';
import { actAsync } from './test-utils';

const count = vi.fn();
vi.mock('@/lib/analytics/goatcounter', () => ({ count }));

const BASE = '/pr-preview/pr-9/';
const INITIAL: CommandResult = {
  kind: 'table',
  caption: 'kubectl get experience',
  columns: [{ key: 'name', label: 'NAME' }],
  rows: [{ name: { text: 'mastercontrol', run: 'kubectl describe node mastercontrol' } }],
};

beforeEach(() => {
  // Runs write ?run= into the URL (deep links); every test starts from a clean one.
  history.replaceState(null, '', BASE);
  $terminal.set({ entries: [], history: [], announcement: '' });
  // Open, as after a first typed command; the folding tests start folded.
  $steering.set(false);
  $controlsHidden.set(false);
  closeExplore();
  $terminalOpen.set(true);
  $selection.set(undefined);
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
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
      snapshotHref={`${BASE}cluster.abc.json`}
      build={{ version: '0.4.0', commit: 'abc1234' }}
      base={BASE}
      initial={{ input: 'kubectl get experience', result: INITIAL }}
      chips={[
        { label: 'Projects', command: 'get pods -n projects', group: 'section' },
        { label: 'Skills', command: 'top skills', group: 'section' },
        { label: 'Step inside a pod', command: 'exec -it asktrace -- sh', group: 'pod' },
        { label: 'Break something', command: 'chaos start', group: 'break' },
      ]}
    />,
  );
  return screen.getByRole<HTMLInputElement>('textbox', { name: 'Command' });
}

const entries = () => $terminal.get().entries;
const inputs = () => entries().map((entry) => entry.input);

/** happy-dom does no layout: give the log a fixed size and a content height. */
function size(log: HTMLElement, scrollHeight: number) {
  Object.defineProperty(log, 'clientHeight', { configurable: true, value: 100 });
  Object.defineProperty(log, 'scrollHeight', { configurable: true, value: scrollHeight });
}

async function type(input: HTMLInputElement, value: string, key = 'Enter', init: KeyboardEventInit = {}) {
  fireEvent.change(input, { target: { value } });
  await actAsync(() => {
    fireEvent.keyDown(input, { key, ...init });
  });
}

describe('Terminal', () => {
  it("sends the dashboard's page view once, as its path (#231)", async () => {
    count.mockClear();
    setup();
    await vi.waitFor(() => {
      expect(count).toHaveBeenCalledTimes(1);
    });
    expect(count).toHaveBeenCalledWith(BASE, { event: false });
  });

  it('starts with the server-rendered table in a log that does not announce itself', () => {
    setup();
    const log = screen.getByRole('log', { name: 'Terminal output' });
    expect(log.getAttribute('aria-live')).toBe('off');
    expect(screen.getAllByText('$ kubectl get experience').length).toBeGreaterThan(0);
    expect(screen.getByRole('table', { name: 'kubectl get experience' })).toBeTruthy();
  });

  it('echoes a line without kubectl as kubectl <words> (concept L458)', async () => {
    const input = setup();
    await type(input, 'k  get nodes');
    expect(screen.getAllByText('$ kubectl get nodes').length).toBeGreaterThan(0);
  });

  it("prints a game sequence's final lines with no echo line", async () => {
    setup();
    await actAsync(() => {
      void play([{ kind: 'print', lines: [{ text: 'pod/asktrace created', tone: 'ok' }] }]);
    });
    const log = screen.getByRole('log', { name: 'Terminal output' });
    expect(within(log).getAllByText('pod/asktrace created').length).toBeGreaterThan(0);
    // An empty input would echo as `$ kubectl`.
    expect(within(log).queryAllByText('$ kubectl')).toEqual([]);
  });

  it('resets the game when the page swaps out, and when it unmounts', async () => {
    setup();
    await actAsync(() => {
      void play([{ kind: 'phase', slug: 'asktrace', phase: 'CrashLoopBackOff' }]);
    });
    document.dispatchEvent(new Event('astro:before-swap'));
    expect($game.get()).toEqual(emptyGame());
    await actAsync(() => {
      void play([{ kind: 'phase', slug: 'asktrace', phase: 'CrashLoopBackOff' }]);
    });
    cleanup();
    expect($game.get()).toEqual(emptyGame());
  });

  describe('folding', () => {
    beforeEach(() => {
      $terminalOpen.set(false);
    });
    const output = () => screen.queryByRole('log', { name: 'Terminal output' });
    const toggle = (name: string) => screen.getByRole('button', { name });
    const box = (button: HTMLElement) => document.getElementById(button.getAttribute('aria-controls') ?? '');

    it('starts folded, hidden and not only out of sight', () => {
      setup();
      const button = toggle('Show terminal');
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(box(button)?.hidden).toBe(true);
      expect(output()).toBeNull();
    });

    it('unfolds and folds with its button, which keeps focus', () => {
      setup();
      const button = toggle('Show terminal');
      button.focus();
      fireEvent.click(button);
      expect(output()).toBeTruthy();
      expect(document.activeElement).toBe(toggle('Hide terminal'));
      expect(toggle('Hide terminal').getAttribute('aria-expanded')).toBe('true');
      fireEvent.click(toggle('Hide terminal'));
      expect(output()).toBeNull();
      expect(document.activeElement).toBe(toggle('Show terminal'));
    });

    it('opens for a click on the prompt and for its first letter, not for the focus alone (#359)', () => {
      const input = setup();
      input.focus();
      expect(output()).toBeNull();
      fireEvent.click(input);
      expect(output()).toBeTruthy();
      fireEvent.click(toggle('Hide terminal'));
      fireEvent.change(input, { target: { value: 'k' } });
      expect(output()).toBeTruthy();
    });

    it('offers what a visitor may try, on its last line (#359)', async () => {
      setup();
      expect(screen.queryByRole('link', { name: 'Break something' })).toBeNull();
      fireEvent.click(toggle('Show terminal'));
      expect(screen.getByRole('link', { name: 'Step inside a pod' })).toBeTruthy();
      screen.getByRole('link', { name: 'Break something' }).focus();
      await actAsync(() => {
        void play([
          { kind: 'phase', slug: 'asktrace', phase: 'CrashLoopBackOff' },
          { kind: 'phase', slug: 'deployment-gating-bot', phase: 'CrashLoopBackOff' },
        ]);
      });
      // Nothing is left to break: the focus goes to the prompt.
      expect(screen.queryByRole('link', { name: 'Break something' })).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Command' }));
    });

    it('opens for a typed command', async () => {
      await type(setup(), 'kubectl version');
      expect(output()).toBeTruthy();
    });

    it('stays folded for a chip with a view, and still says its result', async () => {
      setup();
      await actAsync(openExplore);
      await actAsync(() => {
        fireEvent.click(screen.getByRole('link', { name: 'Skills' }));
      });
      expect(output()).toBeNull();
      expect($terminal.get().announcement).not.toBe('');
      const live = screen.getAllByRole('status').map((region) => region.textContent);
      expect(live).toContain($terminal.get().announcement);
    });
  });

  it('runs a command on Enter and empties the line', async () => {
    const input = setup();
    await type(input, 'kubectl get nodes');
    expect(entries().at(-1)).toMatchObject({ input: 'kubectl get nodes', source: 'input' });
    expect(input.value).toBe('');
    expect(screen.getByRole('table', { name: 'kubectl get nodes' })).toBeTruthy();
  });

  it('walks history with Up and Down', async () => {
    const input = setup();
    await type(input, 'help');
    await type(input, 'kubectl version');
    await type(input, '', 'ArrowUp');
    expect(input.value).toBe('kubectl version');
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(input.value).toBe('help');
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(input.value).toBe('help');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input.value).toBe('kubectl version');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input.value).toBe('');
  });

  it('completes one match on Tab and lists several on the second Tab', async () => {
    const input = setup();
    await type(input, 'kubectl get no', 'Tab');
    expect(input.value).toBe('kubectl get nodes ');
    await type(input, 'kubectl get p', 'Tab');
    expect(input.value).toBe('kubectl get p');
    expect(screen.queryByText('pods projects')).toBeNull();
    await actAsync(() => {
      fireEvent.keyDown(input, { key: 'Tab' });
    });
    expect(screen.getByText('pods projects')).toBeTruthy();
    // Esc closes the list and goes no further (the scene's own Esc would go home).
    let passed = true;
    await actAsync(() => {
      passed = fireEvent.keyDown(input, { key: 'Escape' });
    });
    expect(passed).toBe(false);
    expect(screen.queryByText('pods projects')).toBeNull();
    expect(fireEvent.keyDown(input, { key: 'Escape' })).toBe(true);
  });

  it("completes a game replica's name", async () => {
    const input = setup();
    await actAsync(() => {
      void play([{ kind: 'replicas', slug: 'asktrace', count: 2 }]);
    });
    await type(input, 'exec asktrace-', 'Tab');
    expect(input.value).toBe('exec asktrace-r2 ');
  });

  it("completes what's inside the pod you stepped into (#279)", async () => {
    const input = setup();
    $insidePod.set('asktrace');
    await type(input, 'k get sec', 'Tab');
    expect(input.value).toBe('k get secrets ');
  });

  it('leaves Tab alone on an empty line or with nothing to complete, so focus can move on', () => {
    const input = setup();
    expect(fireEvent.keyDown(input, { key: 'Tab' })).toBe(true);
    fireEvent.change(input, { target: { value: 'kubectl get zzz' } });
    expect(fireEvent.keyDown(input, { key: 'Tab' })).toBe(true);
    expect(fireEvent.keyDown(input, { key: 'Tab', shiftKey: true })).toBe(true);
  });

  it('clears on Ctrl+L and cancels the line on Ctrl+C', async () => {
    const input = setup();
    await type(input, 'kubectl get no', 'c', { ctrlKey: true });
    expect(inputs().at(-1)).toBe('kubectl get no^C');
    expect(input.value).toBe('');
    await type(input, '', 'l', { ctrlKey: true });
    expect(entries()).toEqual([]);
  });

  it('lets Ctrl+C copy when text is selected', () => {
    const input = setup();
    fireEvent.change(input, { target: { value: 'kubectl' } });
    input.setSelectionRange(0, 7);
    expect(fireEvent.keyDown(input, { key: 'c', ctrlKey: true })).toBe(true);
    expect(input.value).toBe('kubectl');
  });

  it('runs a chip instead of following its plain-view link', async () => {
    setup();
    await actAsync(openExplore);
    // Its name only, the command as a tooltip (#305).
    const chip = screen.getByRole('link', { name: 'Skills' });
    expect(chip.getAttribute('title')).toBe('kubectl top skills');
    expect(chip.getAttribute('href')).toBe('/pr-preview/pr-9/plain/#skills');
    await actAsync(() => {
      expect(fireEvent.click(chip)).toBe(false);
    });
    expect(entries().at(-1)).toMatchObject({ input: 'kubectl top skills', source: 'chip' });
  });

  it('runs a table name and selects it', async () => {
    setup();
    await actAsync(() => {
      fireEvent.click(screen.getByRole('link', { name: 'mastercontrol' }));
    });
    expect(entries().at(-1)).toMatchObject({ input: 'kubectl describe node mastercontrol', source: 'link' });
    expect($selection.get()).toEqual({ kind: 'node', name: 'mastercontrol' });
  });

  it('shows the load error with a Retry that loads the data again', async () => {
    $snapshot.set({ status: 'error' });
    const fetcher = vi.fn(() => Promise.resolve(new Response(JSON.stringify(SNAPSHOT))));
    vi.stubGlobal('fetch', fetcher);
    setup();
    expect(screen.getByText('Unable to connect to the server: failed to load cluster data')).toBeTruthy();
    await actAsync(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    });
    expect(fetcher).toHaveBeenCalledWith(`${BASE}cluster.abc.json`);
    expect($snapshot.get().status).toBe('ready');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  const LOAD_ERROR = 'Unable to connect to the server: failed to load cluster data';
  /** The polite region the load error is announced in (the terminal's own live region is another). */
  const errorRegion = () => {
    const region = screen.getByText(LOAD_ERROR).closest('[role="status"]');
    if (!(region instanceof HTMLElement)) throw new Error('the load error is not in a status region');
    return region;
  };

  it('gives a phone the whole plate for the open sections (#359)', async () => {
    setup();
    const view = () =>
      document.querySelector('[data-slot="view"]')?.closest('[data-group]:not([data-plate])');
    expect(view()?.className).not.toContain('phone:hidden');
    await actAsync(openExplore);
    expect(view()?.className).toContain('phone:hidden');
  });

  it('hides nothing on a phone, which has no button to bring it back (#359)', async () => {
    setup();
    await actAsync(() => {
      $controlsHidden.set(true);
    });
    expect(screen.getByRole('button', { name: 'Explore' })).toBeTruthy();
  });

  it('keeps an empty status region for the load error, so the error is announced when it comes', () => {
    setup();
    expect(screen.queryByText(LOAD_ERROR)).toBeNull();
    const regions = screen.getAllByRole('status');
    expect(
      regions.some((region) => region.hasAttribute('data-load-error') && region.textContent === ''),
    ).toBe(true);
  });

  /** Phones have one plate, with every button in it. */
  const plate = () => document.querySelector('[data-plate]');

  it("on phones, puts the load error and Retry in the button row's place", () => {
    $snapshot.set({ status: 'error' });
    setup();
    const region = errorRegion();
    expect(within(region).getByText(LOAD_ERROR).className).toContain('text-status-failed');
    expect(within(region).getByRole('button', { name: 'Retry' })).toBeTruthy();
    // Phones show the row instead of the buttons, which would only print the same error.
    expect(plate()?.className).toContain('phone:hidden');
  });

  it('gives the buttons back on phones once the data loads', () => {
    setup();
    expect(plate()?.className).not.toContain('phone:hidden');
  });

  it('keeps the error row while it retries, with Retry held, and moves focus on once it loads', async () => {
    $snapshot.set({ status: 'error' });
    let respond: (response: Response) => void = () => undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((done) => {
            respond = done;
          }),
      ),
    );
    setup();
    const retry = screen.getByRole('button', { name: 'Retry' });
    retry.focus();
    await actAsync(() => {
      fireEvent.click(retry);
    });
    expect($snapshot.get().status).toBe('loading');
    expect(screen.getByText(LOAD_ERROR)).toBeTruthy();
    expect(retry.getAttribute('aria-disabled')).toBe('true');
    // A second press while it retries starts nothing new.
    fireEvent.click(retry);
    expect(fetch).toHaveBeenCalledOnce();
    await actAsync(() => {
      respond(new Response(JSON.stringify(SNAPSHOT)));
    });
    await actAsync(() => undefined);
    expect(screen.queryByText(LOAD_ERROR)).toBeNull();
    // Phones: the first button, where Retry was.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Explore' }));
  });

  it('shows Retry again, still focused, when the retry fails too', async () => {
    $snapshot.set({ status: 'error' });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('', { status: 500 }))),
    );
    setup();
    const retry = screen.getByRole('button', { name: 'Retry' });
    retry.focus();
    await actAsync(() => {
      fireEvent.click(retry);
    });
    await actAsync(() => undefined);
    expect($snapshot.get().status).toBe('error');
    expect(retry.getAttribute('aria-disabled')).toBeNull();
    expect(document.activeElement).toBe(retry);
  });

  it('runs a ?run= deep link on mount, under the page base path', async () => {
    history.replaceState(null, '', `${BASE}?run=kubectl+describe+pod+asktrace`);
    setup();
    await actAsync(() => undefined);
    expect(entries().at(-1)).toMatchObject({ input: 'kubectl describe pod asktrace', source: 'deep-link' });
    cleanup();
    history.replaceState(null, '', BASE);
  });

  it('loads the data on mount', async () => {
    $snapshot.set({ status: 'idle' });
    const fetcher = vi.fn(() => Promise.resolve(new Response(JSON.stringify(SNAPSHOT))));
    vi.stubGlobal('fetch', fetcher);
    setup();
    await actAsync(() => undefined);
    expect(fetcher).toHaveBeenCalledOnce();
    expect($snapshot.get().status).toBe('ready');
  });

  it('has only the input on the prompt row: no paging or collapse buttons', () => {
    setup();
    for (const name of ['Collapse', 'Expand', 'Previous page', 'Next page']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.getByRole('textbox', { name: 'Command' }).getAttribute('placeholder')).toBe(
      'kubectl get pods',
    );
  });

  it('echoes each command in the muted tone', () => {
    setup();
    expect(screen.getByText('$ kubectl get experience').className).toContain('text-text-muted');
  });

  it('keeps Up and Down for history, never for scrolling', () => {
    const input = setup();
    expect(fireEvent.keyDown(input, { key: 'ArrowUp' })).toBe(false);
    expect(fireEvent.keyDown(input, { key: 'ArrowDown' })).toBe(false);
  });

  it('keeps both maps in step with the selection: the wide one and the upright one', () => {
    const maps = ['wide', 'upright'].map((arrangement) => {
      const map = document.createElement('div');
      map.dataset.clusterMap = arrangement;
      const pod = document.createElement('a');
      pod.dataset.object = 'pod:asktrace';
      map.append(pod);
      document.body.append(map);
      return map;
    });
    setup();
    $selection.set({ kind: 'pod', name: 'asktrace' });
    for (const map of maps) expect(map.querySelector('[data-selected]')).not.toBeNull();
    for (const map of maps) map.remove();
    $selection.set(undefined);
  });

  it('opens port-forward targets in a new tab', async () => {
    const open = vi.fn();
    vi.stubGlobal('open', open);
    const input = setup();
    await type(input, 'kubectl port-forward github');
    expect(open).toHaveBeenCalledWith('https://github.com/roarceus', '_blank', 'noopener,noreferrer');
  });

  describe('on the one-screen desktop layout', () => {
    beforeEach(() => {
      // The `desk` media query (src/components/ui/useDesk.ts) matches.
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query === DESK_QUERY,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
    });

    it('moves focus from Retry to the prompt once the data loads', async () => {
      $snapshot.set({ status: 'error' });
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve(new Response(JSON.stringify(SNAPSHOT)))),
      );
      const input = setup();
      const retry = screen.getByRole('button', { name: 'Retry' });
      retry.focus();
      await actAsync(() => {
        fireEvent.click(retry);
      });
      await actAsync(() => undefined);
      expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
      expect(document.activeElement).toBe(input);
    });

    // The `desk:` classes do the hiding, so the server render and the hydrated page match; the e2e
    // tests check what is visible.
    it('marks every result but the latest as hidden on the one-screen layout', async () => {
      const input = setup();
      await type(input, 'kubectl get nodes');
      const earlier = screen.getByRole('table', { name: 'kubectl get experience' }).closest('.flex');
      const latest = screen.getByRole('table', { name: 'kubectl get nodes' }).closest('.flex');
      expect(earlier?.className).toContain('desk:hidden');
      expect(latest?.className).not.toContain('desk:hidden');
    });

    it('pages a long result with Space from outside the input, wrapping, and a new result starts on page 1', async () => {
      const input = setup();
      const log = screen.getByRole('log');
      size(log, 250);
      await type(input, 'help');
      expect(screen.getByText('-- more (1/3) -- Space for next page')).toBeTruthy();
      expect(fireEvent.keyDown(document.body, { key: ' ' })).toBe(false);
      expect(log.scrollTop).toBe(100);
      expect(screen.getByText('-- more (2/3) -- Space for next page')).toBeTruthy();
      fireEvent.keyDown(log, { key: ' ' });
      expect(log.scrollTop).toBe(200);
      expect(screen.getByText('-- more (3/3) -- Space for next page')).toBeTruthy();
      // After the last page Space goes back to the first, as the concept does.
      fireEvent.keyDown(document.body, { key: ' ' });
      expect(log.scrollTop).toBe(0);
      fireEvent.keyDown(log, { key: 'PageDown' });
      expect(screen.getByText('-- more (2/3) -- Space for next page')).toBeTruthy();
      fireEvent.keyDown(log, { key: 'PageUp' });
      expect(log.scrollTop).toBe(0);
      fireEvent.keyDown(document.body, { key: ' ' });
      await type(input, 'kubectl version');
      expect(log.scrollTop).toBe(0);
      expect(screen.getByText('-- more (1/3) -- Space for next page')).toBeTruthy();
    });

    it('shows no paging line when the result fits', async () => {
      const input = setup();
      size(screen.getByRole('log'), 100);
      await type(input, 'kubectl version');
      expect(screen.queryByText(/-- more/)).toBeNull();
      expect(fireEvent.keyDown(document.body, { key: ' ' })).toBe(true);
    });

    it('leaves Space to the input and to buttons and links, never paging there', async () => {
      const input = setup();
      size(screen.getByRole('log'), 250);
      await type(input, 'help');
      expect(fireEvent.keyDown(input, { key: ' ' })).toBe(true);
      const link = within(screen.getByRole('log')).getByRole('link', { name: 'top skills' });
      expect(fireEvent.keyDown(link, { key: ' ' })).toBe(true);
      expect(fireEvent.keyDown(document.body, { key: ' ', ctrlKey: true })).toBe(true);
      expect(screen.getByText('-- more (1/3) -- Space for next page')).toBeTruthy();
    });

    it('pages on a tap or click, for touch screens without a keyboard, but not on a link', async () => {
      const input = setup();
      const log = screen.getByRole('log');
      size(log, 250);
      await type(input, 'help');
      fireEvent.click(screen.getByRole('button', { name: '-- more (1/3) -- Space for next page' }));
      expect(screen.getByText('-- more (2/3) -- Space for next page')).toBeTruthy();
      fireEvent.click(log);
      expect(screen.getByText('-- more (3/3) -- Space for next page')).toBeTruthy();
      fireEvent.click(log);
      expect(log.scrollTop).toBe(0);
      const link = log.querySelector('a');
      expect(link).not.toBeNull();
      if (link) {
        link.addEventListener('click', (event) => {
          event.preventDefault();
        });
        fireEvent.click(link);
      }
      expect(screen.getByText('-- more (1/3) -- Space for next page')).toBeTruthy();
    });

    it('moves two pages for two quick presses of Space', async () => {
      const input = setup();
      size(screen.getByRole('log'), 250);
      await type(input, 'help');
      const before = screen.getByText('-- more (1/3) -- Space for next page');
      expect(before).toBeTruthy();
      fireEvent.keyDown(document.body, { key: ' ' });
      fireEvent.keyDown(document.body, { key: ' ' });
      expect(screen.getByText('-- more (3/3) -- Space for next page')).toBeTruthy();
    });

    it('hides everything but the way back, and an error (#359)', async () => {
      const input = setup();
      await actAsync(() => {
        $controlsHidden.set(true);
      });
      expect(input.closest('[hidden]')).not.toBeNull();
      expect(document.querySelector('[data-slot="view"]')?.closest('[hidden]')).not.toBeNull();
      expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Show buttons']);
      await actAsync(() => {
        $snapshot.set({ status: 'error' });
      });
      expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    });

    it('gives the prompt its place at the helm only while the terminal is open (#359)', async () => {
      const input = setup();
      await actAsync(() => {
        $steering.set(true);
      });
      expect(input.closest('[hidden]')).not.toBeNull();
      await actAsync(() => {
        $terminalOpen.set(true);
      });
      expect(input.closest('[hidden]')).toBeNull();
    });

    it('sizes the output to whole pages plus the paging line', () => {
      setup();
      const log = screen.getByRole('log');
      const frame = log.parentElement;
      expect(frame?.className).toContain('desk:h-31');
      expect(log.className).toContain('desk:h-25');
    });
  });
});
