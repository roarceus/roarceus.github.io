// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { actAsync } from '@/components/terminal/test-utils';
import { DESK_QUERY } from '@/components/ui/useDesk';
import type * as Features from '@/config/features';
import { SNAPSHOT } from '@/lib/commands/fixtures';
import { panelView, type PanelView } from '@/lib/commands/panel';
import { exploredKeys } from '@/lib/game/badges';
import { $panel, $panelOpen } from '@/lib/state/panel';
import { $progress } from '@/lib/state/progress';
import { runCommand, setRunContext } from '@/lib/state/run';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminal } from '@/lib/state/terminal';

import { DetailPanel } from './DetailPanel';

// Badges and the explored line show only with `chaosMode` (Stage 6), so this file turns it on.
vi.mock('@/config/features', async (load) => {
  const actual = await load<typeof Features>();
  return { ...actual, isEnabled: (flag: string) => flag === 'chaosMode' };
});

const BASE = '/pr-preview/pr-9/';
const view = panelView(SNAPSHOT, undefined);
if (!view) throw new Error('no about view');
const INITIAL: PanelView = view;
const KEYS = exploredKeys(SNAPSHOT);

beforeEach(() => {
  setRunContext({ build: { version: '0.4.0', commit: 'abc1234' }, base: BASE });
  $terminal.set({ entries: [], history: [], announcement: '' });
  $panel.set(undefined);
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  $panelOpen.set(false);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === DESK_QUERY,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Renders the panel, then sets what this visitor explored. */
function showAbout(seen: string[]) {
  render(<DetailPanel initial={INITIAL} base={BASE} />);
  act(() => {
    $progress.set({ badges: [], seen });
  });
}

const explored = () => screen.getByText(/^cluster explored:/).closest('p');

describe('DetailPanel explored line (design §6.2)', () => {
  it('ends the about view with the explored percent and a get badges link', async () => {
    showAbout(KEYS.slice(0, 2));
    const percent = Math.floor(200 / KEYS.length);
    expect(explored()?.textContent).toBe(`cluster explored: ${String(percent)}%  get badges`);
    // The last block of the view.
    expect(explored()?.parentElement?.lastElementChild).toBe(explored());
    const link = screen.getByRole('link', { name: 'get badges' });
    await actAsync(() => {
      fireEvent.click(link);
    });
    expect($terminal.get().history.at(-1)).toBe('kubectl get badges');
  });

  it('reads 100% alone at the end', () => {
    showAbout(KEYS);
    expect(explored()?.textContent).toBe('cluster explored: 100%');
    expect(screen.queryByRole('link', { name: 'get badges' })).toBeNull();
  });

  it('shows the badges list view', () => {
    render(<DetailPanel initial={INITIAL} base={BASE} />);
    act(() => {
      $progress.set({ badges: ['first-command'], seen: KEYS });
      $panel.set({ target: { kind: 'badges' }, id: 0 });
    });
    expect(screen.getByRole('heading', { name: 'Badges' })).toBeTruthy();
    expect(document.body.textContent).toContain('get badges');
    expect(screen.getByText('first-command').nextElementSibling?.textContent).toBe('Unlocked');
    expect(screen.getByText('all-nodes').nextElementSibling?.textContent).toBe('Locked');
    expect(screen.getByText('not every command is kubectl')).toBeTruthy();
    expect(screen.getByText('cluster explored: 100%')).toBeTruthy();
  });
});

describe('DetailPanel phone window and badges (design §6.1)', () => {
  it('puts the unlock line above the view a run opens, once', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    render(<DetailPanel initial={INITIAL} base={BASE} />);
    // A blank line waits for any run an earlier test left queued (runs go one at a time).
    await act(() => runCommand('', 'input'));
    act(() => {
      $progress.set({ badges: [], seen: [] });
    });
    await act(() => runCommand('kubectl cluster-info', 'chip'));
    const window = screen.getByRole('region', { name: 'Details' });
    expect(screen.getByText('badge unlocked: first command').className).toBe('text-status-pending');
    expect(screen.getByRole('heading', { name: 'Sohan Patil' })).toBeTruthy();
    await act(() => runCommand('kubectl cluster-info', 'chip'));
    expect(screen.getByRole('heading', { name: 'Sohan Patil' })).toBeTruthy();
    expect(window.textContent).not.toContain('badge unlocked');
  });
});
