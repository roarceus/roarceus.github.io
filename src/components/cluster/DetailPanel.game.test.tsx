// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { actAsync } from '@/components/terminal/test-utils';
import { DESK_QUERY } from '@/components/ui/useDesk';
import type * as Features from '@/config/features';
import { SNAPSHOT } from '@/lib/commands/fixtures';
import { panelView, type PanelView } from '@/lib/commands/panel';
import { $game, resetGame } from '@/lib/state/game';
import { $panel, $panelOpen } from '@/lib/state/panel';
import { setRunContext } from '@/lib/state/run';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminal } from '@/lib/state/terminal';

import { DetailPanel } from './DetailPanel';

// The game's panel buttons show only with `chaosMode` (Stage 6), so this file turns it on.
vi.mock('@/config/features', async (load) => {
  const actual = await load<typeof Features>();
  return { ...actual, isEnabled: (flag: string) => flag === 'chaosMode' };
});

const BASE = '/pr-preview/pr-9/';
const view = panelView(SNAPSHOT, undefined);
if (!view) throw new Error('no about view');
const INITIAL: PanelView = view;
const BUTTONS = ['Step inside', 'delete pod', 'scale to 3'];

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
  resetGame();
  vi.unstubAllGlobals();
});

const showPod = (name: string) => {
  render(<DetailPanel initial={INITIAL} base={BASE} />);
  act(() => {
    $panel.set({ target: { kind: 'pod', name }, id: 0 });
  });
};
/** The game's row: every link named as one of the concept's three buttons, in order. */
const buttons = () =>
  screen
    .getAllByRole('link')
    .map((link) => link.textContent.trim())
    .filter((name) => BUTTONS.includes(name));

describe('DetailPanel game buttons (#249)', () => {
  it("puts scale to 3 after delete pod in a pod's row, as the concept does", async () => {
    showPod('asktrace');
    expect(buttons()).toEqual(BUTTONS);
    const scale = screen.getByRole('link', { name: 'scale to 3' });
    // A secondary button like delete pod: the shared 44px target and focus ring.
    const remove = screen.getByRole('link', { name: 'delete pod' });
    expect(scale.className).toBe(remove.className);
    await actAsync(() => {
      fireEvent.click(scale);
    });
    expect($terminal.get().history.at(-1)).toBe('kubectl scale deploy/asktrace --replicas=3');
  });

  it("gives a clone its pod's panel with none of the three buttons", () => {
    act(() => {
      $game.set({ pods: {}, replicas: { asktrace: 2 } });
    });
    showPod('asktrace-r2');
    expect(screen.getByRole('heading', { name: 'askTRACE' })).toBeTruthy();
    expect(document.body.textContent).toContain('describe pod/asktrace-r2');
    expect(buttons()).toEqual([]);
  });

  it('leaves a pod with no node without the row', () => {
    showPod('roarceus-github-io');
    expect(buttons()).toEqual([]);
  });
});
