// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';

import { $arrival } from './arrival';
import { cardSeen, onOther, otherOpen, seeCard, startIntro } from './intro';
import { $panelOpen, closePanel } from './panel';
import { $insidePod, $steering } from './scene';
import { $selection } from './selection';
import { $snapshot } from './snapshot-loader';
import { $terminalOpen } from './terminal';

const greeted = vi.fn();
const left = vi.fn();
const load = vi.fn(() =>
  Promise.resolve({
    greet: () => {
      greeted();
      return left;
    },
  }),
);
const settle = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => {
  localStorage.clear();
  history.replaceState(null, '', '/');
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  $arrival.set('off');
  $insidePod.set(undefined);
  $steering.set(false);
  $terminalOpen.set(false);
  closePanel();
  vi.clearAllMocks();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the arrival card, once per browser (#362)', () => {
  it('loads where there is no arrival', async () => {
    startIntro(load);
    await settle();
    expect(greeted).toHaveBeenCalledOnce();
  });

  it('waits for the arrival to end, and loads once', async () => {
    $arrival.set('loading');
    startIntro(load);
    $arrival.set('opening');
    expect(load).not.toHaveBeenCalled();
    $arrival.set('done');
    $arrival.set('off');
    await settle();
    expect(load).toHaveBeenCalledOnce();
    expect(greeted).toHaveBeenCalledOnce();
  });

  it('never comes back once it was answered or closed', () => {
    seeCard();
    expect(cardSeen()).toBe(true);
    startIntro(load);
    expect(load).not.toHaveBeenCalled();
  });

  it('stays away from a link that runs a command', () => {
    history.replaceState(null, '', '/?run=get+pods');
    startIntro(load);
    expect(load).not.toHaveBeenCalled();
  });

  it('shows on each visit where nothing can be stored', () => {
    const denied = () => {
      throw new Error('denied');
    };
    vi.stubGlobal('localStorage', { getItem: denied, setItem: denied, clear: vi.fn() });
    expect(() => {
      seeCard();
    }).not.toThrow();
    startIntro(load);
    expect(load).toHaveBeenCalledOnce();
  });

  it('goes with the page, loaded or not', async () => {
    startIntro(load)();
    await settle();
    expect(greeted).not.toHaveBeenCalled();
    const stop = startIntro(load);
    await settle();
    stop();
    expect(left).toHaveBeenCalledOnce();
  });

  it('does without its code, offline or after a deploy', async () => {
    startIntro(() => Promise.reject(new Error('404')));
    await settle();
    expect(greeted).not.toHaveBeenCalled();
  });
});

describe('what else opens', () => {
  it.each([
    [
      'a selection',
      () => {
        $selection.set({ kind: 'node', name: 'personal' });
      },
    ],
    [
      'the details',
      () => {
        $panelOpen.set(true);
      },
    ],
    [
      'the terminal',
      () => {
        $terminalOpen.set(true);
      },
    ],
    [
      'the helm',
      () => {
        $steering.set(true);
      },
    ],
    [
      'a pod',
      () => {
        $insidePod.set('asktrace');
      },
    ],
  ])('says so for %s', (_, open) => {
    const close = vi.fn();
    const stop = onOther(close);
    open();
    expect(close).toHaveBeenCalled();
    stop();
    close.mockClear();
    $terminalOpen.set(true);
    $steering.set(true);
    expect(close).not.toHaveBeenCalled();
  });

  it('knows what is open already', () => {
    expect(otherOpen()).toBe(false);
    $terminalOpen.set(true);
    expect(otherOpen()).toBe(true);
  });

  it('says nothing for what folds', () => {
    $terminalOpen.set(true);
    const close = vi.fn();
    const stop = onOther(close);
    close.mockClear();
    $terminalOpen.set(false);
    expect(close).not.toHaveBeenCalled();
    stop();
  });
});
