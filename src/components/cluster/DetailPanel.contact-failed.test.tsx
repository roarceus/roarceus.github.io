// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import { panelView } from '@/lib/commands/panel';
import { $panel, $panelOpen } from '@/lib/state/panel';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { DESK_QUERY } from '@/lib/utils/screen';

import { DetailPanel } from './DetailPanel';

// The form's chunk can't load: offline, or a deploy removed it since the page loaded.
let loads = 0;
vi.mock('./ContactManifest', () => {
  loads++;
  throw new Error('Failed to fetch dynamically imported module');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  $panel.set(undefined);
});

/** Lets the failed import settle and React render what it set. */
const settle = () =>
  act(async () => {
    for (let task = 0; task < 20; task++) await new Promise((resolve) => setImmediate(resolve));
  });

describe('DetailPanel when the contact form cannot load', () => {
  it('says so, and tries again the next time the form opens', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === DESK_QUERY,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    $snapshot.set({ status: 'ready', data: SNAPSHOT });
    $panelOpen.set(true);
    const initial = panelView(SNAPSHOT, undefined);
    if (!initial) throw new Error('no about view');
    render(<DetailPanel initial={initial} base="/" />);

    act(() => {
      $panel.set({ target: { kind: 'contact', name: 'sohan' }, id: 1 });
    });
    await settle();
    expect(
      screen.getByText('Unable to connect to the server. Run kubectl apply -f contact.yaml again.'),
    ).toBeTruthy();
    const first = loads;
    expect(first).toBeGreaterThan(0);

    act(() => {
      $panel.set({ target: { kind: 'contact', name: 'sohan' }, id: 2 });
    });
    expect(screen.getByText('Loading contact.yaml...')).toBeTruthy();
    await settle();
    expect(loads).toBeGreaterThan(first);
    expect(screen.queryByRole('form', { name: 'Contact manifest' })).toBeNull();
  });
});
