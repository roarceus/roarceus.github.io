// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import { panelView } from '@/lib/commands/panel';
import { $panel, $panelOpen } from '@/lib/state/panel';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { DESK_QUERY } from '@/lib/utils/screen';

import { DetailPanel } from './DetailPanel';

const actEnv = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined };

afterEach(() => {
  vi.unstubAllGlobals();
  actEnv.IS_REACT_ACT_ENVIRONMENT = undefined;
  $panel.set(undefined);
  document.body.replaceChildren();
});

/** Lets the browser's other tasks run (React's scheduler, resolved imports), but no timers. */
async function settle(): Promise<void> {
  for (let task = 0; task < 50; task++) {
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
  }
}

describe('DetailPanel contact form', () => {
  // #197: the form waited for React's Suspense retry, which commits on a timer (the fallback
  // throttle). WebKit fired that timer seconds late on a busy page, so the form missed the e2e
  // test's 5 s. With its chunk loaded, the form must show without any timer firing.
  it('shows the form once its chunk loads, without waiting for a timer', async () => {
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
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    actEnv.IS_REACT_ACT_ENVIRONMENT = true;
    await act(async () => {
      root.render(<DetailPanel initial={initial} base="/" />);
      await Promise.resolve();
    });

    // The chunk is in the module cache, so its import resolves at once.
    await import('./ContactManifest');

    // Outside act, as in the browser.
    actEnv.IS_REACT_ACT_ENVIRONMENT = false;
    $panel.set({ target: { kind: 'contact', name: 'sohan' }, id: 1 });
    await settle();

    expect(container.querySelector('form[aria-label="Contact manifest"]')).not.toBeNull();
    root.unmount();
  });
});
