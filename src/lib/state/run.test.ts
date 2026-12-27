import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import type { CommandResult } from '@/lib/commands/types';

import { play, resetGame } from './game';
import { $panel, $panelOpen } from './panel';
import {
  $lastRun,
  clearTerminal,
  echoCancel,
  escapeScene,
  leavePod,
  nextPod,
  printToTerminal,
  runCommand,
  seedTerminal,
  setRunContext,
} from './run';
import { $homeView, $sceneFilter } from './scene';
import { $selection } from './selection';
import { $snapshot, loadSnapshot } from './snapshot-loader';
import { $terminal, $terminalOpen, MAX_ENTRIES, summarize } from './terminal';

const OFFLINE_ERROR = 'Unable to connect to the server: failed to load cluster data';

beforeEach(() => {
  setRunContext({ build: { version: '0.4.0', commit: 'abc1234' }, base: '/' });
  $terminal.set({ entries: [], history: [], announcement: '' });
  $selection.set(undefined);
  $panel.set(undefined);
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
});

const entries = () => $terminal.get().entries;

describe('escapeScene', () => {
  it('clears the skill filter first, and leaves the panel and the camera', () => {
    $sceneFilter.set({ skill: 'go' });
    $panel.set({ target: { kind: 'skill', name: 'go' }, id: 1 });
    const home = $homeView.get();
    escapeScene();
    expect($sceneFilter.get()).toBeUndefined();
    expect($panel.get()?.target).toEqual({ kind: 'skill', name: 'go' });
    expect($homeView.get()).toBe(home);
  });

  it('goes to the about view and home without a filter, and runs no command', () => {
    $sceneFilter.set(undefined);
    $selection.set({ kind: 'pod', name: 'asktrace' });
    $panel.set({ target: { kind: 'pod', name: 'asktrace' }, id: 1 });
    const home = $homeView.get();
    escapeScene();
    expect($selection.get()).toBeUndefined();
    expect($panel.get()).toBeUndefined();
    expect($homeView.get()).toBe(home + 1);
    expect(entries()).toEqual([]);
  });
});

describe('what a run opens', () => {
  beforeEach(() => {
    $panelOpen.set(false);
    $terminalOpen.set(false);
    $sceneFilter.set(undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const open = () => ({ details: $panelOpen.get(), terminal: $terminalOpen.get() });

  it.each(['chip', 'link', 'deep-link'] as const)(
    'a view opens only the details, from a %s',
    async (source) => {
      await runCommand('kubectl describe pod asktrace', source);
      expect(open()).toEqual({ details: true, terminal: false });
    },
  );

  it('typing opens the terminal, and the details too when there is a view', async () => {
    await runCommand('kubectl version', 'input');
    expect(open()).toEqual({ details: false, terminal: true });
    $terminalOpen.set(false);
    await runCommand('kubectl get nodes', 'input');
    expect(open()).toEqual({ details: true, terminal: true });
  });

  it.each([
    ['version', 'kubectl version', 'chip'],
    ['Self-heal', 'kubectl delete pod --field-selector=status.phase!=Running', 'chip'],
    ['an error', 'kubectl describe pod nope', 'link'],
    ['a deep link to version', 'kubectl version', 'deep-link'],
  ] as const)('text alone opens the terminal and leaves the details: %s', async (_, line, source) => {
    await runCommand(line, source);
    expect(open()).toEqual({ details: false, terminal: true });
    $terminalOpen.set(false);
    $panelOpen.set(true);
    await runCommand(line, source);
    expect(open()).toEqual({ details: true, terminal: true });
  });

  it('a game command opens both: its pod, and the lines it prints nowhere else', async () => {
    await runCommand('kubectl delete pod asktrace', 'chip');
    expect(open()).toEqual({ details: true, terminal: true });
    resetGame();
  });

  it('clear opens nothing', async () => {
    await runCommand('clear', 'input');
    expect(open()).toEqual({ details: false, terminal: false });
  });

  it('leaving a pod with Esc or the Leave button keeps the terminal folded', async () => {
    await runCommand('kubectl exec -it asktrace -- sh', 'link');
    await leavePod();
    expect(entries().at(-1)?.input).toBe('exit');
    expect(open()).toEqual({ details: true, terminal: false });
  });

  it('on phones every run opens the window, which shows the output too', async () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    await runCommand('kubectl version', 'chip');
    expect($panelOpen.get()).toBe(true);
  });
});

describe('the details window', () => {
  beforeEach(() => {
    $panelOpen.set(false);
    $sceneFilter.set(undefined);
  });

  it.each(['kubectl describe pod asktrace', 'kubectl cluster-info', 'kubectl apply -f contact.yaml'])(
    'opens for %s',
    async (line) => {
      await runCommand(line, 'chip');
      expect($panelOpen.get()).toBe(true);
    },
  );

  it('stays closed for the page entry, Ctrl+C, and what the contact form prints', () => {
    seedTerminal('kubectl cluster-info', { kind: 'lines', lines: [] });
    echoCancel('kubectl get');
    printToTerminal('kubectl apply -f contact.yaml', [{ text: 'contactmessage.v1/sohan created' }]);
    expect($panelOpen.get()).toBe(false);
  });

  it.each([
    ['clear', clearTerminal],
    ['Esc', escapeScene],
  ])('closes on %s', async (_, close) => {
    await runCommand('kubectl cluster-info', 'chip');
    close();
    expect($panelOpen.get()).toBe(false);
  });
});

describe('the home view', () => {
  it('is asked for by cluster-info even with nothing selected, for a camera dragged away', async () => {
    const home = $homeView.get();
    await runCommand('kubectl cluster-info', 'chip');
    expect($homeView.get()).toBe(home + 1);
    await runCommand('kubectl top skills', 'chip');
    expect($homeView.get()).toBe(home + 1);
  });
});

describe('runCommand', () => {
  it('appends one entry, records the source, pushes history, and announces the result', async () => {
    await runCommand('kubectl get nodes', 'input');
    const [entry] = entries();
    expect(entries()).toHaveLength(1);
    expect(entry).toMatchObject({ input: 'kubectl get nodes', source: 'input' });
    expect(entry?.result.kind).toBe('table');
    expect($terminal.get().history).toEqual(['kubectl get nodes']);
    if (!entry) throw new Error('entry');
    expect($terminal.get().announcement).toBe(summarize(entry));
  });

  it(`keeps the last ${String(MAX_ENTRIES)} entries and announces only the newest`, async () => {
    for (let i = 0; i <= MAX_ENTRIES; i++)
      await runCommand(i === MAX_ENTRIES ? 'kubectl version' : 'help', 'chip');
    expect(entries()).toHaveLength(MAX_ENTRIES);
    const newest = entries().at(-1);
    if (!newest) throw new Error('entry');
    expect(newest.input).toBe('kubectl version');
    expect($terminal.get().announcement).toBe(summarize(newest));
    expect(new Set(entries().map((entry) => entry.id)).size).toBe(MAX_ENTRIES);
  });

  it('prints a bare prompt for blank input and announces nothing', async () => {
    await runCommand('kubectl version', 'input');
    await runCommand('   ', 'input');
    expect(entries()).toHaveLength(2);
    expect(entries()[1]).toMatchObject({ input: '', result: { kind: 'lines', lines: [] } });
    expect($terminal.get().announcement).toBe('');
  });

  it('skips blanks and consecutive duplicates in history', async () => {
    for (const input of ['help', 'help', '', 'kubectl version', 'help']) await runCommand(input, 'input');
    expect($terminal.get().history).toEqual(['help', 'kubectl version', 'help']);
  });

  it('prints parse errors as error results', async () => {
    await runCommand('get pod "ask', 'input');
    expect(entries()[0]?.result).toEqual({ kind: 'error', message: 'error: unterminated quoted string' });
  });

  it('sets the selection from a detail result', async () => {
    await runCommand('kubectl describe pod asktrace', 'link');
    expect($selection.get()).toEqual({ kind: 'pod', name: 'asktrace' });
  });

  it('opens the contact manifest in the panel', async () => {
    await runCommand('kubectl apply -f contact.yaml', 'chip');
    expect($selection.get()).toEqual({ kind: 'contact', name: 'sohan' });
  });

  it('cluster-info clears the selection and the skill filter, showing the about panel', async () => {
    await runCommand('kubectl describe pod asktrace', 'input');
    $sceneFilter.set({ skill: 'go' });
    await runCommand('kubectl cluster-info', 'chip');
    expect($selection.get()).toBeUndefined();
    expect($sceneFilter.get()).toBeUndefined();
  });

  it('clear empties the output, keeps history, and goes back to the about panel', async () => {
    await runCommand('kubectl describe pod asktrace', 'input');
    await runCommand('clear', 'input');
    expect(entries()).toEqual([]);
    expect($terminal.get().history).toEqual(['kubectl describe pod asktrace', 'clear']);
    expect($selection.get()).toBeUndefined();
    expect($terminal.get().announcement).toBe('');
  });

  it('opens a list in the panel and clears the selection, tagged with the run that opened it', async () => {
    await runCommand('kubectl describe pod asktrace', 'input');
    await runCommand('kubectl get nodes', 'chip');
    expect($selection.get()).toBeUndefined();
    expect($panel.get()).toEqual({ target: { kind: 'experience' }, id: entries().at(-1)?.id });
  });

  it('selects the first certificate while the panel shows the list', async () => {
    await runCommand('kubectl get certificates', 'chip');
    expect($selection.get()).toEqual({ kind: 'certificate', name: 'cka' });
    expect($panel.get()?.target).toEqual({ kind: 'certificates' });
  });

  it('shows what a describe names, and leaves the panel alone for output with no view', async () => {
    await runCommand('kubectl describe node mastercontrol', 'input');
    expect($panel.get()?.target).toEqual({ kind: 'node', name: 'mastercontrol' });
    await runCommand('kubectl version', 'input');
    await runCommand('kubectl get pods -o yaml', 'input');
    expect($panel.get()?.target).toEqual({ kind: 'node', name: 'mastercontrol' });
  });

  it('cluster-info and clear go back to the about view', async () => {
    await runCommand('kubectl top skills', 'input');
    await runCommand('kubectl cluster-info', 'input');
    expect($panel.get()).toBeUndefined();
    await runCommand('kubectl get achievements', 'input');
    await runCommand('clear', 'input');
    expect($panel.get()).toBeUndefined();
  });

  it('clearTerminal with no data leaves nothing selected', () => {
    $snapshot.set({ status: 'error' });
    $selection.set({ kind: 'pod', name: 'asktrace' });
    clearTerminal();
    expect($selection.get()).toBeUndefined();
  });
});

describe('runCommand and the snapshot', () => {
  it('waits for a load in progress', async () => {
    $snapshot.set({ status: 'idle' });
    let respond: (response: Response) => void = () => undefined;
    const fetcher = () => new Promise<Response>((resolve) => (respond = resolve));
    const loading = loadSnapshot('/cluster.abc.json', fetcher);
    const running = runCommand('kubectl get nodes', 'deep-link');
    expect(entries()).toHaveLength(0);
    respond(new Response(JSON.stringify(SNAPSHOT)));
    await Promise.all([loading, running]);
    expect(entries()[0]?.result.kind).toBe('table');
  });

  it('fails data commands after an error but still runs help, clear, and version', async () => {
    $snapshot.set({ status: 'error' });
    await runCommand('kubectl get nodes', 'input');
    expect(entries()[0]?.result).toEqual({ kind: 'error', message: OFFLINE_ERROR });
    await runCommand('help', 'input');
    expect(entries()[1]?.result.kind).toBe('lines');
    await runCommand('kubectl version', 'input');
    expect(entries()[2]?.result.kind).toBe('lines');
    await runCommand('clear', 'input');
    expect(entries()).toEqual([]);
  });
});

describe('summarize', () => {
  const entry = (result: Parameters<typeof summarize>[0]['result']) =>
    summarize({ id: 1, input: 'x', source: 'input', result });

  it('describes each result kind in one short sentence', () => {
    expect(
      entry({
        kind: 'table',
        caption: 'kubectl get nodes',
        columns: [],
        rows: [{ name: 'a' }, { name: 'b' }],
      }),
    ).toBe('kubectl get nodes: 2 rows');
    expect(entry({ kind: 'table', caption: 'kubectl get nodes', columns: [], rows: [{ name: 'a' }] })).toBe(
      'kubectl get nodes: 1 row',
    );
    expect(entry({ kind: 'detail', target: { kind: 'pod', name: 'asktrace' }, lines: [] })).toBe(
      'Showing pod asktrace',
    );
    expect(entry({ kind: 'detail', target: { kind: 'contact', name: 'sohan' }, lines: [] })).toBe(
      'Showing the contact form',
    );
    expect(entry({ kind: 'yaml', text: 'a: 1\nb: 2\n' })).toBe('YAML output, 2 lines');
    expect(entry({ kind: 'lines', lines: [{ text: 'one' }] })).toBe('one');
    expect(entry({ kind: 'lines', lines: [{ text: 'one' }, { text: 'two' }, { text: 'three' }] })).toBe(
      'one, and 2 more lines',
    );
    expect(entry({ kind: 'lines', lines: [] })).toBe('');
    expect(entry({ kind: 'error', message: 'error: nope' })).toBe('error: nope');
    expect(entry({ kind: 'error', message: 'error: nope', suggestion: 'kubectl get nodes' })).toBe(
      'error: nope Did you mean this? kubectl get nodes',
    );
    expect(entry({ kind: 'action', action: 'open', lines: [{ text: 'Opening github' }] })).toBe(
      'Opening github',
    );
    expect(entry({ kind: 'action', action: 'clear' })).toBe('');
  });
});

describe('seedTerminal', () => {
  it('shows the server-rendered entry once, before anything has run', async () => {
    const result: CommandResult = { kind: 'lines', lines: [{ text: 'seed' }] };
    seedTerminal('kubectl get experience', result);
    seedTerminal('kubectl get experience', result);
    expect(entries()).toHaveLength(1);
    expect(entries()[0]).toMatchObject({ input: 'kubectl get experience', source: 'page', result });
    expect($terminal.get().history).toEqual([]);
    expect($terminal.get().announcement).toBe('');
    await runCommand('clear', 'input');
    seedTerminal('kubectl get experience', result);
    expect(entries()).toEqual([]);
  });
});

describe('Esc and what the terminal starts with (#361)', () => {
  const START = 'kubectl cluster-info';
  const result: CommandResult = { kind: 'lines', about: true, lines: [{ text: 'seed' }] };
  const newest = () => entries().at(-1);
  beforeEach(() => {
    $sceneFilter.set(undefined);
    $terminalOpen.set(false);
    seedTerminal(START, result);
  });

  it('brings it back on the way home, folded or not, and says and remembers nothing', async () => {
    await runCommand('kubectl describe pod asktrace', 'link');
    const { history, announcement } = $terminal.get();
    escapeScene();
    expect(newest()).toMatchObject({ input: START, source: 'page', result });
    expect($terminalOpen.get()).toBe(false);
    expect($terminal.get()).toMatchObject({ history, announcement });
  });

  it('adds nothing when it shows already', async () => {
    escapeScene();
    expect(entries()).toHaveLength(1);
    await runCommand(START, 'input');
    escapeScene();
    escapeScene();
    expect(entries()).toHaveLength(2);
  });

  it('brings it back after clear too', () => {
    clearTerminal();
    escapeScene();
    expect(newest()).toMatchObject({ input: START });
  });

  it('waits for the press that goes home, after the one that clears the lit pods', async () => {
    await runCommand('kubectl get pods -l skill=go', 'link');
    escapeScene();
    expect(newest()?.input).toBe('kubectl get pods -l skill=go');
    escapeScene();
    expect(newest()?.input).toBe(START);
  });
});

describe('echoCancel', () => {
  it('prints the line with ^C, skipping history and the announcement', async () => {
    await runCommand('kubectl version', 'input');
    const announcement = $terminal.get().announcement;
    echoCancel('kubectl get no');
    expect(entries().at(-1)).toMatchObject({
      input: 'kubectl get no^C',
      result: { kind: 'lines', lines: [] },
    });
    expect($terminal.get().history).toEqual(['kubectl version']);
    expect($terminal.get().announcement).toBe(announcement);
  });
});

describe('runCommand and the skill filter', () => {
  beforeEach(() => {
    $sceneFilter.set(undefined);
  });

  it('sets the filter from a skill selector, and keeps it through commands that select nothing', async () => {
    await runCommand('kubectl get pods -l skill=Kafka -n projects', 'input');
    expect($sceneFilter.get()).toEqual({ skill: 'kafka' });
    await runCommand('kubectl get nodes', 'input');
    expect($sceneFilter.get()).toEqual({ skill: 'kafka' });
  });

  it('clears it when a command selects something, or on clear', async () => {
    await runCommand('kubectl get pods -l skill=go -n projects', 'input');
    await runCommand('kubectl describe node mastercontrol', 'input');
    expect($sceneFilter.get()).toBeUndefined();
    await runCommand('kubectl get pods -l skill=go -n projects', 'input');
    await runCommand('clear', 'input');
    expect($sceneFilter.get()).toBeUndefined();
  });
});

describe('$lastRun (4c packets)', () => {
  const runs: ReturnType<typeof $lastRun.get>[] = [];
  let stop: () => void = () => undefined;
  beforeEach(() => {
    runs.length = 0;
    stop();
    stop = $lastRun.listen((run) => {
      runs.push(run);
    });
  });

  it('fires once per command run, with the command and its result', async () => {
    await runCommand('kubectl get nodes', 'input');
    await runCommand('kubectl describe pod asktrace', 'link');
    expect(runs.map((run) => run?.request)).toMatchObject([
      { command: { verb: 'get' }, result: { kind: 'table' } },
      {
        command: { verb: 'describe' },
        result: { kind: 'detail', target: { kind: 'pod', name: 'asktrace' } },
      },
    ]);
    expect(runs.map((run) => run?.id)).toEqual(entries().map((entry) => entry.id));
  });

  it('fires again for the same command run twice', async () => {
    await runCommand('kubectl get nodes', 'chip');
    await runCommand('kubectl get nodes', 'chip');
    expect(runs).toHaveLength(2);
  });

  it('fires for a command the cluster refuses (it still reached the apiserver)', async () => {
    await runCommand('kubectl describe pod nope', 'input');
    expect(runs).toHaveLength(1);
  });

  it('does not fire for parse errors, unknown commands, blank lines, clear, the seeded result, or Ctrl+C', async () => {
    await runCommand('get pod "ask', 'input');
    // The concept sends no request for an unknown command (L518).
    await runCommand('ls -la', 'input');
    await runCommand('   ', 'input');
    await runCommand('clear', 'input');
    seedTerminal('kubectl get experience', { kind: 'lines', lines: [] });
    echoCancel('kubectl get no');
    expect(runs).toEqual([]);
  });
});

describe('printToTerminal', () => {
  const INPUT = 'kubectl apply -f contact.yaml';
  const lines = [{ text: 'contactmessage.v1/sohan created', tone: 'ok' as const }];

  it('prints under the echoed command and announces it', () => {
    printToTerminal(INPUT, lines);
    expect(entries()).toHaveLength(1);
    expect(entries()[0]).toMatchObject({ input: INPUT, source: 'form', result: { kind: 'lines', lines } });
    expect($terminal.get().announcement).toBe('contactmessage.v1/sohan created');
  });

  it('leaves history, the panel, the selection, and the skill filter alone', async () => {
    await runCommand(INPUT, 'chip');
    $sceneFilter.set({ skill: 'go' });
    const [panel, selection] = [$panel.get(), $selection.get()];
    printToTerminal('kubectl something else', lines);
    expect($terminal.get().history).toEqual([INPUT]);
    expect($panel.get()).toBe(panel);
    expect($selection.get()).toBe(selection);
    expect($sceneFilter.get()).toEqual({ skill: 'go' });
  });

  it('sends a packet only when asked', () => {
    const before = $lastRun.get();
    printToTerminal(INPUT, lines);
    expect($lastRun.get()).toBe(before);
    printToTerminal(INPUT, lines, { apply: 'rejected' });
    expect($lastRun.get()).toEqual({ id: entries().at(-1)?.id, request: { apply: 'rejected' } });
  });

  it('announces the same text again', () => {
    vi.useFakeTimers();
    printToTerminal(INPUT, lines);
    printToTerminal(INPUT, lines);
    expect($terminal.get().announcement).toBe('');
    vi.runAllTimers();
    expect($terminal.get().announcement).toBe('contactmessage.v1/sohan created');
    vi.useRealTimers();
  });
});

describe('runs during a game sequence', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    resetGame();
    vi.useRealTimers();
  });

  it('runs other commands at once', async () => {
    void play([{ kind: 'wait', ms: 900 }]);
    await runCommand('get nodes', 'input');
    expect(entries()).toHaveLength(1);
  });

  it('holds a game verb, and what comes after it, until the sequence ends', async () => {
    void play([{ kind: 'wait', ms: 900 }]);
    const deleting = runCommand('delete pod asktrace', 'input');
    const after = runCommand('get nodes', 'input');
    await vi.advanceTimersByTimeAsync(899);
    expect(entries()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all([deleting, after]);
    expect(entries().map((entry) => entry.input)).toEqual(['delete pod asktrace', 'get nodes']);
  });

  it('gives commands the cluster with the game on it', async () => {
    await play([{ kind: 'phase', slug: 'asktrace', phase: 'CrashLoopBackOff' }]);
    await runCommand('get pods', 'input');
    const [entry] = entries();
    expect(entry?.result).toMatchObject({ rows: [{ ready: '0/1', status: 'CrashLoopBackOff' }, {}, {}] });
  });
});

describe('nextPod (#259)', () => {
  const lines: CommandResult = { kind: 'lines', lines: [] };
  it('keeps the pod for any result that neither enters nor leaves one', () => {
    expect(nextPod('asktrace', lines)).toBe('asktrace');
    expect(nextPod('asktrace', { kind: 'error', message: 'error: unknown command "nope"' })).toBe('asktrace');
    expect(nextPod(undefined, lines)).toBeUndefined();
  });

  it('enters the pod a result names, and leaves on leave', () => {
    expect(nextPod(undefined, { ...lines, pod: 'safehaven' })).toBe('safehaven');
    expect(nextPod('asktrace', { ...lines, pod: 'safehaven' })).toBe('safehaven');
    expect(nextPod('asktrace', { ...lines, leave: true })).toBeUndefined();
  });
});
