// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import type { CommandResult } from '@/lib/commands/types';
import { setRunContext } from '@/lib/state/run';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminal } from '@/lib/state/terminal';

import { LiveRegion } from './LiveRegion';
import { ResultView } from './ResultView';
import { actAsync } from './test-utils';

const BASE = '/pr-preview/pr-9/';

function reducedMotion(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches, media: query }) as MediaQueryList);
}

beforeEach(() => {
  setRunContext({ build: { version: '0.4.0', commit: 'abc1234' }, base: BASE });
  $terminal.set({ entries: [], history: [], announcement: '' });
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  reducedMotion(false);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const show = (result: CommandResult) => render(<ResultView result={result} base={BASE} />);
const lastRun = () => $terminal.get().entries.at(-1);

describe('ResultView', () => {
  it('prints the after lines under the output, and colors a cell by its tone (get badges)', () => {
    show({
      kind: 'table',
      caption: 'kubectl get badges',
      columns: [
        { key: 'name', label: 'NAME' },
        { key: 'status', label: 'STATUS' },
      ],
      rows: [{ name: 'first-command', status: { text: 'Unlocked', tone: 'ok' } }],
      after: [{ text: 'cluster explored: 42%' }, { text: 'badge unlocked: first command', tone: 'warn' }],
    });
    expect(screen.getByText('Unlocked').className).toBe('text-status-running');
    const table = screen.getByRole('table');
    const footer = screen.getByText('cluster explored: 42%');
    expect(table.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('badge unlocked: first command').className).toContain('text-status-pending');
  });

  it('renders a table with kubectl headers, and names that run their command instead of navigating', async () => {
    show({
      kind: 'table',
      caption: 'kubectl get nodes',
      columns: [
        { key: 'name', label: 'NAME' },
        { key: 'status', label: 'STATUS' },
      ],
      rows: [
        { name: { text: 'mastercontrol', run: 'kubectl describe node mastercontrol' }, status: 'Ready' },
      ],
    });
    expect(screen.getByRole('table', { name: 'kubectl get nodes' })).toBeTruthy();
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['NAME', 'STATUS']);
    const link = screen.getByRole('link', { name: 'mastercontrol' });
    expect(link.getAttribute('href')).toBe('/pr-preview/pr-9/plain/#experience');
    await actAsync(() => {
      expect(fireEvent.click(link)).toBe(false);
    });
    expect(lastRun()).toMatchObject({ input: 'kubectl describe node mastercontrol', source: 'link' });
  });

  it('opens printed outside links in a new tab, and site links in this one', () => {
    show({
      kind: 'lines',
      lines: [
        { text: 'github', href: 'https://github.com/roarceus' },
        { text: 'plain', href: '/plain/' },
      ],
    });
    const github = screen.getByRole('link', { name: 'github' });
    expect(github.getAttribute('target')).toBe('_blank');
    expect(github.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByRole('link', { name: 'plain' }).getAttribute('target')).toBeNull();
  });

  it('does the same for links in a table', () => {
    show({
      kind: 'table',
      caption: 'kubectl get updates',
      columns: [
        { key: 'name', label: 'NAME' },
        { key: 'link', label: 'LINK' },
      ],
      rows: [
        {
          name: { text: 'update', href: '/updates/one/' },
          link: { text: 'github', href: 'https://github.com/roarceus' },
        },
      ],
    });
    expect(screen.getByRole('link', { name: 'github' }).getAttribute('target')).toBe('_blank');
    expect(screen.getByRole('link', { name: 'update' }).getAttribute('target')).toBeNull();
  });

  it('lets a modified click open the plain view in a new tab', () => {
    show({ kind: 'lines', lines: [{ text: 'help', run: 'help' }] });
    expect(fireEvent.click(screen.getByRole('link', { name: 'help' }), { ctrlKey: true })).toBe(true);
    expect($terminal.get().entries).toEqual([]);
  });

  it('keeps 120-character values whole', () => {
    const long = 'x'.repeat(120);
    show({ kind: 'table', caption: 'c', columns: [{ key: 'role', label: 'ROLE' }], rows: [{ role: long }] });
    expect(screen.getByRole('cell').textContent).toBe(long);
  });

  it('lets comma lists break after each comma and nowhere else', () => {
    show({
      kind: 'table',
      caption: 'c',
      columns: [{ key: 'tech', label: 'TECH' }],
      rows: [{ tech: 'Go,Python,GKE' }],
    });
    const cell = screen.getByRole('cell');
    expect(cell.textContent).toBe('Go,Python,GKE');
    expect(cell.querySelectorAll('wbr')).toHaveLength(2);
    const parts = [...cell.childNodes].map((node) => (node.nodeName === 'WBR' ? '|' : node.textContent));
    expect(parts.join('')).toBe('Go,|Python,|GKE');
  });

  it('renders links, toned lines, and YAML as text', () => {
    show({
      kind: 'lines',
      lines: [
        { text: 'update/stage-3', href: '/updates/stage-3/' },
        { text: 'boom', tone: 'error' },
        { text: 'created', tone: 'ok' },
        { text: 'deleted', tone: 'warn' },
        { text: 'echo', tone: 'muted' },
      ],
    });
    expect(screen.getByRole('link', { name: 'update/stage-3' }).getAttribute('href')).toBe(
      '/updates/stage-3/',
    );
    // The concept's output tones: bad red, ok green, warn amber, echo muted.
    expect(screen.getByText('boom').className).toContain('text-status-failed');
    expect(screen.getByText('created').className).toContain('text-status-running');
    expect(screen.getByText('deleted').className).toContain('text-status-pending');
    expect(screen.getByText('echo').className).toContain('text-text-muted');
    cleanup();
    show({ kind: 'yaml', text: 'kind: List\nitems: []\n' });
    expect(document.querySelector('pre')?.textContent).toBe('kind: List\nitems: []\n');
  });

  it('shows markup as text, never as elements', () => {
    show({ kind: 'lines', lines: [{ text: '<script>alert(1)</script><img src=x onerror=alert(1)>' }] });
    expect(document.querySelector('script, img')).toBeNull();
    expect(screen.getByText(/<script>alert/)).toBeTruthy();
  });

  it('prints errors with a suggestion to click, on one warn line (concept L518)', async () => {
    show({ kind: 'error', message: 'error: unknown command "getx"', suggestion: 'kubectl get nodes' });
    expect(screen.getByText('error: unknown command "getx"').className).toContain('text-status-failed');
    const line = screen.getByText(/^Did you mean this\?/);
    expect(line.textContent).toBe('Did you mean this? kubectl get nodes');
    expect(line.className).toContain('text-status-pending');
    await actAsync(() => {
      fireEvent.click(screen.getByRole('link', { name: 'kubectl get nodes' }));
    });
    expect(lastRun()).toMatchObject({ input: 'kubectl get nodes', source: 'link' });
  });

  it('renders a line of parts, the parts with a run as links', async () => {
    show({
      kind: 'lines',
      lines: [{ text: 'about | scale', parts: [{ text: 'about', run: 'kubectl about' }, ' | scale'] }],
    });
    expect(screen.getByText(/\| scale$/).textContent).toBe('about | scale');
    expect(screen.queryByRole('link', { name: 'scale' })).toBeNull();
    await actAsync(() => {
      fireEvent.click(screen.getByRole('link', { name: 'about' }));
    });
    expect(lastRun()).toMatchObject({ input: 'kubectl about', source: 'link' });
  });

  it('renders the lines of detail and action results', () => {
    show({ kind: 'detail', target: { kind: 'pod', name: 'asktrace' }, lines: [{ text: 'Name: asktrace' }] });
    expect(screen.getByText('Name: asktrace')).toBeTruthy();
    cleanup();
    show({
      kind: 'action',
      action: 'navigate',
      href: '/plain/',
      lines: [{ text: 'Switched to context "plain".' }],
    });
    expect(screen.getByText('Switched to context "plain".')).toBeTruthy();
  });

  it('reveals a stream line by line', () => {
    vi.useFakeTimers();
    show({ kind: 'lines', stream: true, lines: [{ text: 'one' }, { text: 'two' }, { text: 'three' }] });
    expect(screen.queryByText('one')).toBeTruthy();
    expect(screen.queryByText('three')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.queryByText('two')).toBeTruthy();
    expect(screen.queryByText('three')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.queryByText('three')).toBeTruthy();
  });

  it('shows a stream at once under reduced motion', () => {
    reducedMotion(true);
    show({ kind: 'lines', stream: true, lines: [{ text: 'one' }, { text: 'two' }] });
    expect(screen.queryByText('two')).toBeTruthy();
  });
});

describe('LiveRegion', () => {
  it('holds the announcement in a polite live region and follows it', () => {
    render(<LiveRegion />);
    const region = screen.getByRole('status');
    expect(region.getAttribute('aria-live')).toBe('polite');
    act(() => {
      $terminal.setKey('announcement', 'kubectl get nodes: 2 rows');
    });
    expect(region.textContent).toBe('kubectl get nodes: 2 rows');
    act(() => {
      $terminal.setKey('entries', []);
    });
    expect(region.textContent).toBe('kubectl get nodes: 2 rows');
  });
});
