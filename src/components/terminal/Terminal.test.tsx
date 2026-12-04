// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DESK_QUERY } from '@/components/ui/useDesk';
import { SNAPSHOT } from '@/lib/commands/fixtures';
import type { CommandResult } from '@/lib/commands/types';
import { $selection } from '@/lib/state/selection';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminal } from '@/lib/state/terminal';

import { Terminal } from './Terminal';
import { actAsync } from './test-utils';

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
        { label: 'Projects', command: 'get pods -n projects' },
        { label: 'Skills', command: 'top skills' },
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

  it('keeps the plain-view links of the buttons on phones, until their details window (#179)', () => {
    setup();
    expect(fireEvent.click(screen.getByRole('link', { name: 'Skills kubectl top skills' }))).toBe(true);
    expect(entries()).toHaveLength(1);
  });

  it('runs a chip instead of following its plain-view link', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === DESK_QUERY,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    setup();
    const chip = screen.getByRole('link', { name: 'Skills kubectl top skills' });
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
      'kubectl exec -it asktrace -- sh',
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

  describe('following the output', () => {
    it('scrolls to the newest result when already at the bottom', async () => {
      const input = setup();
      const log = screen.getByRole('log');
      size(log, 500);
      log.scrollTop = 400;
      fireEvent.scroll(log);
      size(log, 900);
      await type(input, 'kubectl get nodes');
      expect(log.scrollTop).toBe(900);
      expect(screen.queryByRole('button', { name: 'Jump to latest' })).toBeNull();
    });

    it('stays put when scrolled up to read, and offers a jump to the latest', async () => {
      const input = setup();
      const log = screen.getByRole('log');
      size(log, 500);
      log.scrollTop = 120;
      fireEvent.scroll(log);
      size(log, 900);
      await type(input, 'kubectl get nodes');
      expect(log.scrollTop).toBe(120);
      fireEvent.click(screen.getByRole('button', { name: 'Jump to latest' }));
      expect(log.scrollTop).toBe(900);
      fireEvent.scroll(log);
      expect(screen.queryByRole('button', { name: 'Jump to latest' })).toBeNull();
    });

    it('stays put when output lands before the scroll event of scrolling up', async () => {
      const input = setup();
      const log = screen.getByRole('log');
      size(log, 500);
      log.scrollTop = 400;
      fireEvent.scroll(log);
      // Browsers send the scroll event a frame after the box moved: here the output comes first.
      log.scrollTop = 120;
      size(log, 900);
      await type(input, 'kubectl get nodes');
      expect(log.scrollTop).toBe(120);
      fireEvent.scroll(log);
      expect(screen.getByRole('button', { name: 'Jump to latest' })).toBeTruthy();
    });

    it('keeps following after the output shrinks', async () => {
      const input = setup();
      const log = screen.getByRole('log');
      size(log, 500);
      log.scrollTop = 400;
      fireEvent.scroll(log);
      // `clear` empties the box and the browser clamps it to the top, also a frame before its event.
      log.scrollTop = 0;
      size(log, 100);
      await type(input, 'clear');
      size(log, 900);
      await type(input, 'kubectl get nodes');
      expect(log.scrollTop).toBe(900);
    });

    it('offers no jump while scrolled up if nothing new arrived', () => {
      setup();
      const log = screen.getByRole('log');
      size(log, 500);
      log.scrollTop = 0;
      fireEvent.scroll(log);
      expect(screen.queryByRole('button', { name: 'Jump to latest' })).toBeNull();
    });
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

    it('sizes the output to whole pages plus the paging line', () => {
      setup();
      const log = screen.getByRole('log');
      const frame = log.parentElement;
      expect(frame?.className).toContain('desk:h-30');
      expect(log.className).toContain('desk:h-25');
    });
  });
});
