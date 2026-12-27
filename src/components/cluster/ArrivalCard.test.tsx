// @vitest-environment happy-dom
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import { cardSeen } from '@/lib/state/intro';
import { $panel, $panelOpen, closePanel } from '@/lib/state/panel';
import { setRunContext } from '@/lib/state/run';
import { $intro, $sceneMode } from '@/lib/state/scene';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminal, $terminalOpen } from '@/lib/state/terminal';

import { greet } from './ArrivalCard';

const root = document.documentElement;
const card = () => screen.queryByRole('region', { name: 'Arrival card' });
const answer = (name: RegExp | string) => screen.getByRole('button', { name });
/** Lets the stamp, the card's way out, and what follows run. */
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
let desk = true;
let stop: () => void = () => undefined;
const show = async () => {
  act(() => {
    stop = greet();
  });
  await pass(0);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 26));
  desk = true;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: !query.includes('reduce') && desk,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  sessionStorage.clear();
  setRunContext({ build: SNAPSHOT.build, base: '/' });
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  $terminal.set({ entries: [], history: [], announcement: '' });
  $terminalOpen.set(false);
  $sceneMode.set({ mode: '3d' });
  $intro.set(undefined);
  closePanel();
  document.body.replaceChildren(
    document
      .createRange()
      .createContextualFragment(
        '<h1 id="cluster-heading" tabindex="-1">Me</h1><div data-card-slot></div><div data-dock><input></div><p>sea</p>',
      ),
  );
});
afterEach(() => {
  act(() => {
    stop();
  });
  root.removeAttribute('data-hold3d');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the arrival card (#362)', () => {
  it('says what this is, and counts what is in the harbor', async () => {
    await show();
    expect(card()?.textContent).toContain('PORT OF SOHAN PATIL');
    expect(screen.getByRole('heading', { name: SNAPSHOT.intro.title })).toBeTruthy();
    expect(screen.getByText(SNAPSHOT.intro.text)).toBeTruthy();
    const details = [...document.querySelectorAll('dl > div')].map((row) => row.textContent);
    expect(details).toEqual(['Vesselkubectl', 'Berthnortheastern', 'In port2 islands', 'Cargo2 containers']);
    expect($intro.get()).toBe('card');
  });

  it('leaves the focus where it is, and is announced', async () => {
    await show();
    expect(document.activeElement).toBe(document.body);
    await pass(2000);
    expect($terminal.get().announcement).toMatch(/^Arrival card\b/);
  });

  it('waits for the harbor, and for its words', async () => {
    root.setAttribute('data-hold3d', '');
    $snapshot.set({ status: 'loading' });
    await show();
    expect(card()).toBeNull();
    act(() => {
      $snapshot.set({ status: 'ready', data: SNAPSHOT });
    });
    await pass(0);
    expect(card()).toBeNull();
    root.removeAttribute('data-hold3d');
    await pass(50);
    expect(card()).toBeTruthy();
  });

  it('stays away when something is open already, and comes back next time', async () => {
    $terminalOpen.set(true);
    await show();
    expect(card()).toBeNull();
    expect(cardSeen()).toBe(false);
  });

  it.each([
    ['Hiring', 'WELCOME ABOARD'],
    ['Looking around', 'ALL ASHORE'],
    ['Here for the kubectl', 'ACCESS GRANTED'],
  ])('stamps %s with %s and the day', async (name, stamp) => {
    await show();
    fireEvent.click(answer(new RegExp(`^${name}`)));
    await pass(100);
    expect(document.querySelector('[data-stamp]')?.textContent).toBe(`${stamp}26 DEC 2026`);
    expect(cardSeen()).toBe(true);
    await pass(3000);
    expect(card()).toBeNull();
  });

  it('closes where nothing can be stored too', async () => {
    const denied = () => {
      throw new Error('denied');
    };
    await show();
    vi.stubGlobal('sessionStorage', { getItem: denied, setItem: denied, clear: vi.fn() });
    fireEvent.click(answer('Close'));
    await pass(3000);
    expect(card()).toBeNull();
    expect(cardSeen()).toBe(false);
  });

  it('opens my experience for Hiring', async () => {
    await show();
    fireEvent.click(answer(/^Hiring/));
    await pass(3000);
    expect($panel.get()?.target.kind).toBe('experience');
    expect($panelOpen.get()).toBe(true);
    expect($intro.get()).toBeUndefined();
  });

  it('starts the turn for Looking around, and only goes on the 2D map', async () => {
    await show();
    fireEvent.click(answer(/^Looking around/));
    await pass(3000);
    expect($intro.get()).toBe('turn');
    act(() => {
      stop();
    });
    $sceneMode.set({ mode: '2d' });
    await show();
    fireEvent.click(answer(/^Looking around/));
    await pass(3000);
    expect($intro.get()).toBeUndefined();
  });

  it('opens the terminal for the kubectl, ready to type', async () => {
    await show();
    fireEvent.click(answer(/^Here for the kubectl/));
    await pass(3000);
    expect($terminalOpen.get()).toBe(true);
    expect(document.activeElement?.tagName).toBe('INPUT');
  });

  it('lists the pods for it on phones, which have no terminal', async () => {
    desk = false;
    await show();
    fireEvent.click(answer('Here for the kubectl list the pods'));
    await pass(3000);
    expect($terminalOpen.get()).toBe(false);
    expect($panel.get()?.target.kind).toBe('projects');
  });

  it('takes one answer', async () => {
    await show();
    fireEvent.click(answer(/^Hiring/));
    fireEvent.click(answer(/^Looking around/));
    await pass(3000);
    expect($intro.get()).toBeUndefined();
  });

  it.each([
    [
      'Close',
      () => {
        fireEvent.click(answer('Close'));
      },
    ],
    [
      'Esc',
      () => {
        fireEvent.keyDown(document.body, { key: 'Escape' });
      },
    ],
    [
      'a press beside it',
      () => {
        fireEvent.pointerDown(screen.getByText('sea'));
      },
    ],
    [
      'something else that opens',
      () => {
        $panelOpen.set(true);
      },
    ],
  ])('goes with %s, for good', async (_, close) => {
    await show();
    act(close);
    await pass(1000);
    expect(card()).toBeNull();
    expect($intro.get()).toBeUndefined();
    expect(cardSeen()).toBe(true);
  });

  it('keeps what else opened when that ends an answer', async () => {
    await show();
    fireEvent.click(answer(/^Looking around/));
    await pass(300);
    act(() => {
      $panelOpen.set(true);
    });
    await pass(3000);
    expect($intro.get()).toBeUndefined();
    expect($panelOpen.get()).toBe(true);
  });

  it('goes with the page', async () => {
    await show();
    fireEvent.click(answer(/^Hiring/));
    act(() => {
      stop();
    });
    await pass(3000);
    expect(card()).toBeNull();
    expect($panel.get()).toBeUndefined();
  });
});
