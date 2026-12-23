// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import { ARRIVAL, CLOSING, PATIENCE_MS, TURN_MS } from '@/lib/scene/arrival';

import { $arrival, arrivalEvent, endArrival, startArrival } from './arrival';
import { $motionPaused } from './motion';
import { clearTerminal, printToTerminal, runCommand, setRunContext } from './run';
import { $snapshot } from './snapshot-loader';
import { $terminal, summarize } from './terminal';

const root = document.documentElement;
/** What the head script does when it's asked to end. */
const headScript = () => {
  if (!root.hasAttribute('data-arrival')) return;
  root.removeAttribute('data-arrival');
  document.dispatchEvent(new Event(ARRIVAL.ended));
};
const rows = () => [...document.querySelectorAll('li')].map((li) => li.textContent);
const inputs = () => $terminal.get().entries.map((entry) => entry.input);
let desk = true;

beforeEach(() => {
  vi.useFakeTimers();
  desk = true;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: !query.includes('reduce') && desk,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  document.body.replaceChildren(
    document.createRange().createContextualFragment('<ul data-arrival-events></ul>'),
  );
  document.addEventListener(ARRIVAL.end, headScript);
  root.setAttribute('data-arrival', 'loading');
  setRunContext({ build: { version: '0.4.0', commit: 'abc1234' }, base: '/' });
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  $terminal.set({ entries: [], history: [], announcement: '' });
  $arrival.set('off');
});

afterEach(() => {
  endArrival({ closing: false });
  document.removeEventListener(ARRIVAL.end, headScript);
  root.removeAttribute('data-arrival');
  root.removeAttribute('data-locks');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Every loading step at once, as on a page whose files are all cached. */
function loadAtOnce() {
  arrivalEvent('Pulling', 'image "harbor"');
  arrivalEvent('Pulled', 'image "harbor" in 90ms');
  arrivalEvent('Created', '6 islands, 18 containers');
  arrivalEvent('Started', 'opening the doors');
}

describe('startArrival', () => {
  it('follows the head script: nothing starts on a page without an arrival', () => {
    root.removeAttribute('data-arrival');
    startArrival();
    expect($arrival.get()).toBe('off');
    loadAtOnce();
    expect(rows()).toEqual([]);
  });

  it('starts once, however often it is asked', () => {
    startArrival();
    startArrival();
    endArrival();
    expect(inputs()).toEqual([CLOSING.input]);
  });
});

describe('the events', () => {
  it('print once each, in order, and a lock opens for each step that finished', () => {
    startArrival();
    vi.advanceTimersByTime(TURN_MS);
    arrivalEvent('Pulling', 'image "harbor"');
    expect(rows()).toEqual(['Normal Pulling image "harbor"']);
    expect(root.dataset.locks).toBeUndefined();
    arrivalEvent('Pulled', 'image "harbor" in 90ms');
    arrivalEvent('Pulled', 'image "harbor" in 90ms');
    expect(rows()).toHaveLength(2);
    expect(root.dataset.locks).toBe('2');
  });

  it('open one lock after another, even when everything is ready at once', () => {
    startArrival();
    loadAtOnce();
    const locks: (string | undefined)[] = [];
    for (let i = 0; i < 4; i++) {
      vi.advanceTimersByTime(TURN_MS);
      locks.push(root.dataset.locks);
    }
    expect(locks).toEqual(['2', '3', '4', '4']);
    expect(rows()).toHaveLength(4);
  });

  it('keep their order and their pace on a busy page, whose timers run late', () => {
    startArrival();
    arrivalEvent('Pulled', 'image "harbor" in 90ms');
    arrivalEvent('Created', '6 islands, 18 containers');
    // Building the scene holds the page for a second: its clock goes on, but no timer runs.
    const now = performance.now.bind(performance);
    const late = vi.spyOn(performance, 'now').mockImplementation(() => now() + 1000);
    arrivalEvent('Started', 'opening the doors');
    expect(root.dataset.locks).toBeUndefined();
    const locks: (string | undefined)[] = [];
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(TURN_MS);
      locks.push(root.dataset.locks);
    }
    late.mockRestore();
    expect(locks).toEqual(['2', '3', '4']);
    expect(rows().map((row) => row.split(' ')[1])).toEqual(['Pulled', 'Created', 'Started']);
  });

  it('add no wait after a step that took longer than a lock', () => {
    startArrival();
    vi.advanceTimersByTime(5000);
    arrivalEvent('Pulled', 'image "harbor" in 5000ms');
    expect(root.dataset.locks).toBe('2');
  });

  it('open the doors once the last lock has turned', () => {
    startArrival();
    loadAtOnce();
    vi.advanceTimersByTime(TURN_MS * 4 - 1);
    expect($arrival.get()).toBe('loading');
    vi.advanceTimersByTime(1);
    expect($arrival.get()).toBe('opening');
    expect(root.dataset.arrival).toBe('opening');
  });

  it('say a slow download is still going after 6 seconds, and not once it is done', () => {
    startArrival();
    arrivalEvent('Pulling', 'image "harbor"');
    vi.advanceTimersByTime(PATIENCE_MS - 1);
    expect(rows()).toEqual(['Normal Pulling image "harbor"']);
    vi.advanceTimersByTime(1);
    expect(rows()).toEqual(['Normal Pulling still pulling image "harbor"']);
  });

  it('leave a finished download as it was', () => {
    startArrival();
    arrivalEvent('Pulling', 'image "harbor"');
    arrivalEvent('Pulled', 'image "harbor" in 90ms');
    vi.advanceTimersByTime(PATIENCE_MS);
    expect(rows()[0]).toBe('Normal Pulling image "harbor"');
  });
});

describe('the end', () => {
  it('leaves the closing lines in the terminal, said once', () => {
    startArrival();
    endArrival();
    endArrival();
    expect($arrival.get()).toBe('done');
    const [entry, ...more] = $terminal.get().entries;
    if (!entry) throw new Error('no entry');
    expect(more).toEqual([]);
    expect(entry.result).toMatchObject({ kind: 'lines', lines: CLOSING.lines });
    expect($terminal.get().announcement).toBe(summarize(entry));
  });

  it('prints nothing on phones, where the terminal is a row of buttons', () => {
    desk = false;
    startArrival();
    endArrival();
    expect(inputs()).toEqual([]);
  });

  it('prints nothing when the harbor failed: the notice says what happened', () => {
    startArrival();
    endArrival({ closing: false });
    expect($arrival.get()).toBe('done');
    expect(inputs()).toEqual([]);
  });

  it('opens nothing afterwards, whatever still arrives', () => {
    startArrival();
    loadAtOnce();
    endArrival();
    vi.advanceTimersByTime(PATIENCE_MS);
    arrivalEvent('Started', 'opening the doors');
    expect($arrival.get()).toBe('done');
    expect(root.dataset.arrival).toBeUndefined();
  });

  it('comes with any command, whose output shows instead of the closing lines', async () => {
    startArrival();
    await runCommand('kubectl get nodes', 'chip');
    expect($arrival.get()).toBe('done');
    expect(inputs()).toEqual(['kubectl get nodes']);
  });

  it('comes with a command in the middle of the flight too', async () => {
    startArrival();
    loadAtOnce();
    vi.advanceTimersByTime(TURN_MS * 4);
    await runCommand('kubectl get nodes', 'chip');
    expect($arrival.get()).toBe('done');
  });

  it('comes with the contact form and with clear', () => {
    startArrival();
    printToTerminal('kubectl apply -f contact.yaml', [{ text: 'created' }]);
    expect($arrival.get()).toBe('done');
    $arrival.set('off');
    root.setAttribute('data-arrival', 'loading');
    startArrival();
    clearTerminal();
    expect($arrival.get()).toBe('done');
    expect(inputs()).toEqual([]);
  });

  it('comes when motion is turned off, before the scene is even here', () => {
    startArrival();
    $motionPaused.set(true);
    expect($arrival.get()).toBe('done');
    $motionPaused.set(false);
  });

  it('is noticed when the head script ends it by itself (Skip, Esc, 15 seconds)', () => {
    startArrival();
    headScript();
    expect($arrival.get()).toBe('done');
    expect(inputs()).toEqual([CLOSING.input]);
  });
});
