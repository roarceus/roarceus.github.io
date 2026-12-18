import { cleanStores } from 'nanostores';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import type { Step } from '@/lib/commands/types';
import { emptyGame, withGame } from '@/lib/game/overlay';
import { scaleSteps } from '@/lib/game/steps';

import { $game, $gameRoute, $liveSnapshot, play, resetGame, sequenceDone } from './game';
import { $reducedMotion } from './motion';
import { $panel, $panelOpen } from './panel';
import { $selection } from './selection';
import { $snapshot } from './snapshot-loader';
import { $terminal } from './terminal';

/** A `matchMedia` whose reduced-motion answer we flip, telling its listeners like a browser. */
function stubMedia(matches: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal('matchMedia', () => query);
  return (value: boolean) => {
    query.matches = value;
    listeners.forEach((fn) => {
      fn();
    });
  };
}

const phaseOf = (slug: string) => $game.get().pods[slug]?.phase;
const flush = () => vi.advanceTimersByTimeAsync(0);

const crash: Step[] = [
  { kind: 'phase', slug: 'asktrace', phase: 'Terminating' },
  { kind: 'wait', ms: 900 },
  { kind: 'phase', slug: 'asktrace', phase: 'Running' },
];

beforeEach(() => {
  vi.useFakeTimers();
  $terminal.set({ entries: [], history: [], announcement: '' });
  $selection.set(undefined);
  $panel.set(undefined);
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
});

afterEach(() => {
  resetGame();
  cleanStores($reducedMotion);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('play', () => {
  it('sets the next phase only once the wait is over', async () => {
    const done = play(crash);
    expect(phaseOf('asktrace')).toBe('Terminating');
    await vi.advanceTimersByTimeAsync(899);
    expect(phaseOf('asktrace')).toBe('Terminating');
    await vi.advanceTimersByTimeAsync(1);
    expect(phaseOf('asktrace')).toBe('Running');
    await done;
  });

  it('keeps a pod size and its phase apart', async () => {
    await play([
      { kind: 'size', slug: 'asktrace', size: 0.05 },
      { kind: 'phase', slug: 'asktrace', phase: 'Terminating' },
    ]);
    expect($game.get().pods.asktrace).toEqual({ phase: 'Terminating', size: 0.05 });
  });

  it('starts a pod with no size step at full size and its own phase', async () => {
    await play([{ kind: 'size', slug: 'asktrace', size: 0.05 }]);
    expect($game.get().pods.asktrace).toEqual({ phase: 'Completed', size: 0.05 });
  });

  it('sets replicas', async () => {
    await play([{ kind: 'replicas', slug: 'asktrace', count: 3 }]);
    expect($game.get().replicas).toEqual({ asktrace: 3 });
  });

  it('forgets the clones that scaling down removes, so a new one starts fresh', async () => {
    await play([
      { kind: 'replicas', slug: 'asktrace', count: 3 },
      { kind: 'phase', slug: 'asktrace-r2', phase: 'Running' },
      { kind: 'phase', slug: 'asktrace-r3', phase: 'CrashLoopBackOff' },
      { kind: 'phase', slug: 'asktrace', phase: 'Running' },
      { kind: 'replicas', slug: 'asktrace', count: 2 },
    ]);
    expect(Object.keys($game.get().pods)).toEqual(['asktrace-r2', 'asktrace']);
  });

  it('queues a replica and takes it off the queue, oldest first (#280)', async () => {
    await play([
      { kind: 'queue', slug: 'asktrace-r3', waiting: true },
      { kind: 'queue', slug: 'asktrace-r4', waiting: true },
      { kind: 'replicas', slug: 'asktrace', count: 4 },
    ]);
    expect($game.get().waiting).toEqual(['asktrace-r3', 'asktrace-r4']);
    await play([{ kind: 'queue', slug: 'asktrace-r3', waiting: false }]);
    expect($game.get().waiting).toEqual(['asktrace-r4']);
  });

  it('takes a replica scaled away off the queue (#280)', async () => {
    await play([
      { kind: 'queue', slug: 'asktrace-r2', waiting: true },
      { kind: 'queue', slug: 'asktrace-r3', waiting: true },
      { kind: 'replicas', slug: 'asktrace', count: 3 },
      { kind: 'replicas', slug: 'asktrace', count: 2 },
    ]);
    expect($game.get().waiting).toEqual(['asktrace-r2']);
  });

  it('sends routes to the scene', async () => {
    const route = { dots: [], pulses: [{ key: 'pod:asktrace', after: 0 }] };
    await play([{ kind: 'route', route }]);
    expect($gameRoute.get()?.route).toBe(route);
  });

  it('prints its lines as a new entry with no echo, announced once', async () => {
    await play([{ kind: 'print', lines: [{ text: 'pod/asktrace created', tone: 'ok' }] }]);
    const [entry] = $terminal.get().entries;
    expect(entry).toMatchObject({
      input: '',
      source: 'game',
      result: { kind: 'lines', lines: [{ text: 'pod/asktrace created', tone: 'ok' }] },
    });
    expect($terminal.get().announcement).toBe('pod/asktrace created');
  });

  it('selects when the selection is still the one it started with', async () => {
    $selection.set({ kind: 'pod', name: 'asktrace' });
    const done = play([
      { kind: 'wait', ms: 100 },
      { kind: 'select', selection: { kind: 'node', name: 'northeastern' } },
    ]);
    await vi.advanceTimersByTimeAsync(100);
    await done;
    expect($selection.get()).toEqual({ kind: 'node', name: 'northeastern' });
  });

  it("opens a select step's panel for the command's entry, as the concept's select does (scale)", async () => {
    const node = { kind: 'node', name: 'northeastern' } as const;
    const done = play(
      [
        { kind: 'wait', ms: 100 },
        { kind: 'select', selection: node },
      ],
      7,
    );
    $panelOpen.set(false);
    await vi.advanceTimersByTimeAsync(100);
    await done;
    expect($panel.get()).toEqual({ target: node, id: 7 });
    expect($panelOpen.get()).toBe(true);
  });

  it('leaves a closed window closed on phones when a select step sets its panel', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.stubGlobal('window', { matchMedia });
    $panelOpen.set(false);
    await play([{ kind: 'select', selection: { kind: 'node', name: 'northeastern' } }], 7);
    expect($panelOpen.get()).toBe(false);
  });

  it('skips a late select step once another run opened a panel, with nothing selected', async () => {
    const done = play(
      [
        { kind: 'wait', ms: 100 },
        { kind: 'select', selection: { kind: 'node', name: 'northeastern' } },
      ],
      7,
    );
    $panel.set({ target: { kind: 'contact', name: 'contact' }, id: 8 });
    await vi.advanceTimersByTimeAsync(100);
    await done;
    expect($panel.get()).toEqual({ target: { kind: 'contact', name: 'contact' }, id: 8 });
    expect($selection.get()).toBeUndefined();
  });

  it('leaves a panel already on the selection alone (the run opened it)', async () => {
    const pod = { kind: 'pod', name: 'asktrace' } as const;
    $panel.set({ target: pod, id: 3 });
    $selection.set(pod);
    await play([{ kind: 'select', selection: pod }], 7);
    expect($panel.get()).toEqual({ target: pod, id: 3 });
  });

  it("keeps applying select steps after the sequence's own select", async () => {
    const done = play([
      { kind: 'select', selection: { kind: 'pod', name: 'asktrace' } },
      { kind: 'wait', ms: 100 },
      { kind: 'select', selection: { kind: 'node', name: 'northeastern' } },
    ]);
    expect($selection.get()).toEqual({ kind: 'pod', name: 'asktrace' });
    await vi.advanceTimersByTimeAsync(100);
    await done;
    expect($selection.get()).toEqual({ kind: 'node', name: 'northeastern' });
  });

  it('skips a select step once the visitor opened something else', async () => {
    $selection.set({ kind: 'pod', name: 'asktrace' });
    const done = play([
      { kind: 'wait', ms: 100 },
      { kind: 'select', selection: { kind: 'node', name: 'northeastern' } },
    ]);
    $selection.set({ kind: 'certificate', name: 'cka' });
    await vi.advanceTimersByTimeAsync(100);
    await done;
    expect($selection.get()).toEqual({ kind: 'certificate', name: 'cka' });
  });
});

describe('a print step that joins (#257)', () => {
  it("adds its lines to the command's entry, announcing only them", async () => {
    $terminal.setKey('entries', [
      { id: 3, input: 'x', source: 'input', result: { kind: 'lines', lines: [{ text: 'a' }] } },
    ]);
    await play([{ kind: 'print', lines: [{ text: 'b' }], join: true }], 3);
    expect($terminal.get().entries).toHaveLength(1);
    expect($terminal.get().entries[0]?.result).toEqual({
      kind: 'lines',
      lines: [{ text: 'a' }, { text: 'b' }],
    });
    expect($terminal.get().announcement).toBe('b');
  });

  it('prints its own entry once the command entry is gone (cleared)', async () => {
    $terminal.setKey('entries', []);
    await play([{ kind: 'print', lines: [{ text: 'b' }], join: true }], 3);
    expect($terminal.get().entries.map((entry) => entry.result)).toEqual([
      { kind: 'lines', lines: [{ text: 'b' }] },
    ]);
  });
});

describe('play with reduced motion', () => {
  it('lands every step at once and sends no route', async () => {
    stubMedia(true);
    const route = { dots: [], pulses: [{ key: 'pod:asktrace', after: 0 }] };
    const done = play([...crash, { kind: 'route', route }]);
    await flush();
    expect(phaseOf('asktrace')).toBe('Running');
    expect($gameRoute.get()).toBeUndefined();
    await done;
  });

  it('scales down with the same lines and final state, all at once (#257)', async () => {
    stubMedia(true);
    $game.set({ ...emptyGame(), replicas: { asktrace: 3 } });
    const scaled = {
      kind: 'lines',
      lines: [{ text: 'deployment.apps/asktrace scaled to 1', tone: 'ok' }],
    } as const;
    $terminal.setKey('entries', [
      { id: 7, input: 'scale', source: 'input', result: { ...scaled, lines: [...scaled.lines] } },
    ]);
    const done = play(scaleSteps(withGame(SNAPSHOT, $game.get()), 'asktrace', 1), 7);
    await flush();
    expect($game.get()).toEqual({ pods: {}, replicas: { asktrace: 1 } });
    expect($terminal.get().entries.map((entry) => entry.result)).toEqual([
      {
        kind: 'lines',
        lines: [
          ...scaled.lines,
          { text: 'pod "asktrace-r3" deleted', tone: 'warn' },
          { text: 'pod "asktrace-r2" deleted', tone: 'warn' },
        ],
      },
    ]);
    await done;
  });

  it('finishes at once when reduced motion turns on mid-play', async () => {
    const flip = stubMedia(false);
    const done = play(crash);
    await vi.advanceTimersByTimeAsync(100);
    expect(phaseOf('asktrace')).toBe('Terminating');
    flip(true);
    await flush();
    expect(phaseOf('asktrace')).toBe('Running');
    await done;
  });
});

describe('resetGame', () => {
  it('empties the game mid-play and fires nothing later', async () => {
    const done = play(crash);
    resetGame();
    expect($game.get()).toEqual(emptyGame());
    await vi.advanceTimersByTimeAsync(2000);
    expect($game.get()).toEqual(emptyGame());
    await done;
    await sequenceDone();
  });

  it('cancels an announcement still waiting to repeat', async () => {
    const lines = [{ text: 'pod/asktrace created' }];
    await play([{ kind: 'print', lines }]);
    await play([{ kind: 'print', lines }]);
    expect($terminal.get().announcement).toBe('');
    resetGame();
    await vi.advanceTimersByTimeAsync(200);
    expect($terminal.get().announcement).toBe('');
  });
});

describe('sequenceDone', () => {
  it('resolves at once when nothing plays', async () => {
    await expect(sequenceDone()).resolves.toBeUndefined();
  });

  it('resolves only once the sequence is over', async () => {
    void play(crash);
    let over = false;
    void sequenceDone().then(() => {
      over = true;
    });
    await vi.advanceTimersByTimeAsync(899);
    expect(over).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(over).toBe(true);
  });
});

describe('$liveSnapshot', () => {
  it('is the snapshot with the game on it', async () => {
    const stop = $liveSnapshot.listen(() => undefined);
    expect($liveSnapshot.get()).toBe(SNAPSHOT);
    await play([{ kind: 'phase', slug: 'asktrace', phase: 'CrashLoopBackOff' }]);
    expect($liveSnapshot.get()?.projects[0]?.phase).toBe('CrashLoopBackOff');
    stop();
  });

  it('is undefined before the snapshot loads', () => {
    $snapshot.set({ status: 'loading' });
    expect($liveSnapshot.get()).toBeUndefined();
  });
});

describe('play when a step fails', () => {
  afterEach(() => {
    resetGame();
    vi.restoreAllMocks();
  });

  it('reports the error instead of swallowing it, and still resolves', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const boom = new Error('a listener broke');
    const stop = $game.listen(() => {
      throw boom;
    });
    await expect(play([{ kind: 'phase', slug: 'asktrace', phase: 'Terminating' }])).resolves.toBeUndefined();
    stop();
    expect(error).toHaveBeenCalledWith(boom);
  });
});
