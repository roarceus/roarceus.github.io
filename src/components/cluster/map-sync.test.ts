// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import type { InteriorView } from '@/lib/commands/types';
import { emptyGame, type GameState } from '@/lib/game/overlay';
import { $game } from '@/lib/state/game';
import { $panel } from '@/lib/state/panel';
import { $insidePod, $sceneFilter } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';
import { $snapshot } from '@/lib/state/snapshot-loader';

import { startMapSync } from './map-sync';

function map(): Element {
  const root = document.createElement('div');
  for (const [object, skills] of [
    ['node:mastercontrol', undefined],
    ['node:northeastern', undefined],
    ['pod:asktrace', 'go|kafka'],
    ['pod:deployment-gating-bot', 'typescript|probot|argo cd'],
    ['component:etcd-control-plane', undefined],
  ] as const) {
    const link = document.createElement('a');
    link.dataset.object = object;
    if (skills) link.dataset.skills = skills;
    root.append(link);
  }
  return root;
}

const flagged = (root: Element, attribute: string) =>
  [...root.querySelectorAll(`[${attribute}]`)].map((el) => el.getAttribute('data-object'));

/** A map with the room template that ClusterMap.astro writes (`%` stands for the pod's slug). */
function mapWithRoom(): Element {
  const root = map();
  const pod = root.querySelector<HTMLAnchorElement>('[data-object="pod:asktrace"]');
  pod?.setAttribute('href', '/plain/#asktrace');
  pod?.setAttribute('data-phase', 'running');
  root.setAttribute('viewBox', '0 0 40 30');
  root.setAttribute('data-view', '0 0 40 30');
  const room = document.createElement('div');
  room.dataset.room = '';
  room.dataset.view = '-9 -8 18 16';
  room.dataset.t = 'aria-label:Inside pod/%';
  for (const t of [
    'data-run:describe pod %|aria-label:container main in pod %',
    'data-run:get configmap %-config -o yaml|aria-label:ConfigMap %-config',
  ]) {
    const tile = document.createElement('a');
    tile.dataset.t = t;
    const name = document.createElement('span');
    name.dataset.t = 'text:%-config';
    tile.append(name);
    room.append(tile);
  }
  root.append(room);
  document.body.append(root);
  return root;
}

beforeEach(() => {
  document.body.replaceChildren();
  $insidePod.set(undefined);
  $selection.set(undefined);
  $sceneFilter.set(undefined);
});

describe('startMapSync', () => {
  it('clears the marks when nothing is selected (the about panel)', () => {
    const root = map();
    const stop = startMapSync(root);
    $selection.set({ kind: 'pod', name: 'asktrace' });
    $selection.set(undefined);
    expect(flagged(root, 'data-selected')).toEqual([]);
    expect(flagged(root, 'aria-current')).toEqual([]);
    stop();
  });

  it('marks the selected object, whatever selected it, with aria-current', () => {
    const root = map();
    const stop = startMapSync(root);
    $selection.set({ kind: 'pod', name: 'asktrace' });
    expect(flagged(root, 'data-selected')).toEqual(['pod:asktrace']);
    expect(flagged(root, 'aria-current')).toEqual(['pod:asktrace']);
    $selection.set({ kind: 'component', name: 'etcd-control-plane' });
    expect(flagged(root, 'data-selected')).toEqual(['component:etcd-control-plane']);
    stop();
  });

  it('dims the pods that did not use the filtered skill, and undims when it clears', () => {
    const section = document.createElement('section');
    const label = document.createElement('p');
    label.dataset.mapFilter = '';
    label.hidden = true;
    const name = document.createElement('span');
    name.dataset.mapFilterSkill = '';
    label.append('skill=', name);
    const root = map();
    section.append(label, root);
    const stop = startMapSync(root);
    $sceneFilter.set({ skill: 'kafka' });
    expect(flagged(root, 'data-dimmed')).toEqual(['pod:deployment-gating-bot']);
    expect(root.getAttribute('data-filter')).toBe('kafka');
    expect(label.textContent).toBe('skill=kafka');
    expect(label.hidden).toBe(false);
    $sceneFilter.set({ skill: 'argo cd' });
    expect(flagged(root, 'data-dimmed')).toEqual(['pod:asktrace']);
    $sceneFilter.set(undefined);
    expect(flagged(root, 'data-dimmed')).toEqual([]);
    expect(root.hasAttribute('data-filter')).toBe(false);
    expect(label.hidden).toBe(true);
    stop();
  });

  it("sends the ship to the selection's dock, home when it has none (#313), and nowhere with nothing selected (#386)", () => {
    const root = map();
    const dock = (key: string, at: string) =>
      root.querySelector<HTMLElement>(`[data-object="${key}"]`)?.setAttribute('data-berth', at);
    dock('node:northeastern', '10px -35px');
    dock('pod:asktrace', '10px -35px');
    dock('node:mastercontrol', '-10px -35px');
    const ship = document.createElement('div');
    ship.dataset.ship = '';
    root.append(ship);
    const stop = startMapSync(root);
    const at = () => ship.style.translate;
    // It fades at each trip: another value starts the animation again.
    const trip = () => ship.dataset.trip;
    expect([at(), trip()]).toEqual(['', undefined]);
    $selection.set({ kind: 'node', name: 'northeastern' });
    expect(at()).toBe('10px -35px');
    const first = trip();
    expect(first).toBeDefined();
    // The same island: it stays, and doesn't fade.
    $selection.set({ kind: 'pod', name: 'asktrace' });
    expect([at(), trip()]).toEqual(['10px -35px', first]);
    $selection.set({ kind: 'node', name: 'mastercontrol' });
    expect(at()).toBe('-10px -35px');
    const second = trip();
    expect(second).not.toBe(first);
    $selection.set(undefined);
    expect([at(), trip()]).toEqual(['-10px -35px', second]);
    $selection.set({ kind: 'contact', name: 'sohan' });
    expect([at(), trip()]).toEqual(['-10px -35px', second]);
    $selection.set({ kind: 'component', name: 'etcd-control-plane' });
    expect(at()).toBe('');
    stop();
  });

  it('stops following the stores when stopped', () => {
    const root = map();
    startMapSync(root)();
    $selection.set({ kind: 'pod', name: 'asktrace' });
    $sceneFilter.set({ skill: 'go' });
    expect(flagged(root, 'data-selected')).toEqual([]);
    expect(flagged(root, 'data-dimmed')).toEqual([]);
  });

  it('shows the room inside a pod, filled with its runs, names, links, and phase', () => {
    const root = mapWithRoom();
    const stop = startMapSync(root);
    expect(root.hasAttribute('data-inside')).toBe(false);
    $insidePod.set('asktrace');
    expect(root.hasAttribute('data-inside')).toBe(true);
    const room = root.querySelector<HTMLElement>('[data-room]');
    const tiles = [...root.querySelectorAll<HTMLElement>('[data-room] a')];
    expect(room?.getAttribute('aria-label')).toBe('Inside pod/asktrace');
    expect(room?.dataset.phase).toBe('running');
    expect(tiles.map((tile) => tile.dataset.run)).toEqual([
      'describe pod asktrace',
      'get configmap asktrace-config -o yaml',
    ]);
    expect(tiles[1]?.getAttribute('aria-label')).toBe('ConfigMap asktrace-config');
    expect(tiles[1]?.textContent).toBe('asktrace-config');
    expect(tiles.map((tile) => tile.getAttribute('href'))).toEqual(['/plain/#asktrace', '/plain/#asktrace']);
    // The room has its own view, so it fills the map's box whatever the cluster's shape.
    expect(root.getAttribute('viewBox')).toBe('-9 -8 18 16');
    $insidePod.set(undefined);
    expect(root.getAttribute('viewBox')).toBe('0 0 40 30');
    stop();
  });

  it("keeps the room's links and leaves its phase unset for a pod the map lacks", () => {
    const root = mapWithRoom();
    const stop = startMapSync(root);
    $insidePod.set('not-on-the-map');
    const room = root.querySelector<HTMLElement>('[data-room]');
    expect(room?.hasAttribute('data-phase')).toBe(false);
    expect(root.querySelector('[data-room] a')?.hasAttribute('href')).toBe(false);
    expect(root.getAttribute('viewBox')).toBe('-9 -8 18 16');
    stop();
  });

  it('fills the room again when the terminal moves to another pod', () => {
    const root = mapWithRoom();
    const stop = startMapSync(root);
    $insidePod.set('asktrace');
    $insidePod.set('deployment-gating-bot');
    expect(root.querySelector<HTMLElement>('[data-room] a')?.dataset.run).toBe(
      'describe pod deployment-gating-bot',
    );
    stop();
  });

  it('hides the room on leaving and moves focus from a tile to the pod', () => {
    const root = mapWithRoom();
    const stop = startMapSync(root);
    $insidePod.set('asktrace');
    const tile = root.querySelector<HTMLAnchorElement>('[data-room] a');
    tile?.setAttribute('tabindex', '0');
    tile?.focus();
    $insidePod.set(undefined);
    expect(root.hasAttribute('data-inside')).toBe(false);
    expect(document.activeElement?.getAttribute('data-object')).toBe('pod:asktrace');
    stop();
  });

  it('leaves focus alone on leaving when it is outside the room', () => {
    const root = mapWithRoom();
    const input = document.createElement('input');
    document.body.append(input);
    const stop = startMapSync(root);
    $insidePod.set('asktrace');
    input.focus();
    $insidePod.set(undefined);
    expect(document.activeElement).toBe(input);
    stop();
  });

  it('stops following the pod when stopped', () => {
    const root = mapWithRoom();
    startMapSync(root)();
    $insidePod.set('asktrace');
    expect(root.hasAttribute('data-inside')).toBe(false);
  });
});

/**
 * A map as ClusterMap.astro writes it for the game: asktrace (Completed, at 1,2 on northeastern, whose
 * free slots follow) with its live dot, run, name, slug line, and tech line; then asktrace-tools, a pod
 * whose slug starts like asktrace's.
 */
function gameMap(): Element {
  const root = map();
  root.querySelector('[data-object="node:northeastern"]')?.setAttribute('data-slots', '1,2 3,4 5,6');
  const pod = root.querySelector<HTMLAnchorElement>('[data-object="pod:asktrace"]');
  if (!pod) throw new Error('asktrace');
  pod.dataset.phase = 'completed';
  pod.dataset.at = '1,2';
  pod.dataset.run = 'kubectl describe pod asktrace';
  pod.setAttribute('href', '/plain/#asktrace');
  pod.setAttribute('aria-label', 'pod asktrace, go, asktrace-cli, Completed, on northeastern');
  for (const [className, text] of [
    ['slug', 'asktrace'],
    ['hint', 'go, asktrace-cli'],
  ] as const) {
    const line = document.createElement('span');
    line.className = className;
    line.textContent = text;
    pod.append(line);
  }
  const other = document.createElement('a');
  other.dataset.object = 'pod:asktrace-tools';
  pod.after(other);
  document.body.append(root);
  return root;
}

const game = (change: Partial<GameState>): GameState => ({ ...emptyGame(), ...change });
const pods = (root: Element) =>
  [...root.querySelectorAll<HTMLElement>('[data-object^="pod:"]')].map((el) => el.dataset.object);
const at = (root: Element, slug: string) =>
  root.querySelector(`[data-object="pod:${slug}"]`)?.getAttribute('transform');

describe('startMapSync game state (#238)', () => {
  beforeEach(() => {
    $snapshot.set({ status: 'ready', data: SNAPSHOT });
  });
  afterEach(() => {
    $game.set(emptyGame());
    $snapshot.set({ status: 'idle' });
  });

  it("shows a pod's game phase and size, and its own again once the game resets", () => {
    const root = gameMap();
    const stop = startMapSync(root);
    const pod = root.querySelector<HTMLElement>('[data-object="pod:asktrace"]');
    $game.set(game({ pods: { asktrace: { phase: 'CrashLoopBackOff', size: 0.05 } } }));
    expect(pod?.dataset.phase).toBe('crashloopbackoff');
    expect(pod?.style.getPropertyValue('--size')).toBe('0.05');
    // Color is never the only sign: the link's name says the phase.
    expect(pod?.getAttribute('aria-label')).toBe(
      'pod asktrace, go, asktrace-cli, CrashLoopBackOff, on northeastern',
    );
    $game.set(emptyGame());
    expect(pod?.dataset.phase).toBe('completed');
    expect(pod?.getAttribute('aria-label')).toBe(
      'pod asktrace, go, asktrace-cli, Completed, on northeastern',
    );
    expect(pod?.style.getPropertyValue('--size')).toBe('');
    stop();
  });

  it("adds each clone on its node's next free slot, right after its pod, as a pod of its own", () => {
    const root = gameMap();
    const stop = startMapSync(root);
    $selection.set({ kind: 'pod', name: 'asktrace' });
    $game.set(game({ replicas: { asktrace: 3 } }));
    expect(pods(root)).toEqual([
      'pod:asktrace',
      'pod:asktrace-r2',
      'pod:asktrace-r3',
      'pod:asktrace-tools',
      'pod:deployment-gating-bot',
    ]);
    expect([at(root, 'asktrace-r2'), at(root, 'asktrace-r3')]).toEqual(['translate(2 2)', 'translate(4 4)']);
    const clone = root.querySelector<HTMLElement>('[data-object="pod:asktrace-r2"]');
    expect(clone?.dataset.run).toBe('kubectl describe pod asktrace-r2');
    // Only the pod's own name changes, not the tech line that holds the same letters.
    expect(clone?.getAttribute('aria-label')).toBe(
      'pod asktrace-r2, go, asktrace-cli, Completed, on northeastern',
    );
    expect(clone?.querySelector('.slug')?.textContent).toBe('asktrace-r2');
    expect(clone?.querySelector('.hint')?.textContent).toBe('go, asktrace-cli');
    // A clone has no plain-view entry of its own: without JavaScript it links to its pod's.
    expect(clone?.getAttribute('href')).toBe('/plain/#asktrace');
    // The selection stays on the pod it was on.
    expect(flagged(root, 'data-selected')).toEqual(['pod:asktrace']);
    stop();
  });

  it('marks and dims clones like any pod, and takes them away as the replicas drop', () => {
    const root = gameMap();
    const stop = startMapSync(root);
    $sceneFilter.set({ skill: 'react' });
    $game.set(game({ replicas: { asktrace: 3 } }));
    expect(flagged(root, 'data-dimmed')).toEqual([
      'pod:asktrace',
      'pod:asktrace-r2',
      'pod:asktrace-r3',
      'pod:deployment-gating-bot',
    ]);
    $selection.set({ kind: 'pod', name: 'asktrace-r3' });
    expect(flagged(root, 'data-selected')).toEqual(['pod:asktrace-r3']);
    $game.set(game({ replicas: { asktrace: 2 } }));
    expect(pods(root)).toContain('pod:asktrace-r2');
    expect(pods(root)).not.toContain('pod:asktrace-r3');
    $game.set(emptyGame());
    expect(pods(root)).toEqual(['pod:asktrace', 'pod:asktrace-tools', 'pod:deployment-gating-bot']);
    stop();
  });

  it('counts the pods on a node as the game changes them, shown and in its name (#313)', () => {
    const root = gameMap();
    const node = root.querySelector<HTMLElement>('[data-object="node:northeastern"]');
    node?.setAttribute('aria-label', 'node northeastern, Ready, 1 pods');
    const count = document.createElement('span');
    count.dataset.pods = '';
    count.textContent = 'Ready, 1 pods';
    node?.append(count);
    const stop = startMapSync(root);
    const says = () => [count.textContent, node?.getAttribute('aria-label')];
    // One waits: it isn't on the node.
    $game.set(game({ replicas: { asktrace: 4 }, waiting: ['asktrace-r4'] }));
    expect(says()).toEqual(['Ready, 3 pods', 'node northeastern, Ready, 3 pods']);
    $game.set(emptyGame());
    expect(says()).toEqual(['Ready, 1 pods', 'node northeastern, Ready, 1 pods']);
    stop();
  });

  it('leaves a clone where it is when another clone comes, and skips one with no slot left', () => {
    const root = gameMap();
    const stop = startMapSync(root);
    $game.set(game({ replicas: { asktrace: 2 } }));
    expect(at(root, 'asktrace-r2')).toBe('translate(2 2)');
    // Three clones but two free slots: the third has nowhere to go, and the others stay put.
    $game.set(game({ replicas: { asktrace: 4 } }));
    expect([at(root, 'asktrace-r2'), at(root, 'asktrace-r3')]).toEqual(['translate(2 2)', 'translate(4 4)']);
    expect(pods(root)).not.toContain('pod:asktrace-r4');
    stop();
  });

  /** gameMap() with northeastern's barge (#306), its spots on the node as ClusterMap.astro writes them. */
  function bargeMap() {
    const root = gameMap();
    root.querySelector('[data-object="node:northeastern"]')?.setAttribute('data-waiting', '10,1 11,1 12,1');
    const barges = ['northeastern', 'mastercontrol'].map((node) => {
      const barge = document.createElement('div');
      barge.dataset.barge = node;
      const name = document.createElement('text');
      name.dataset.waitingLabel = '';
      barge.append(name);
      root.append(barge);
      return barge;
    });
    const clone = (slug: string) => root.querySelector<HTMLElement>(`[data-object="pod:${slug}"]`);
    return { root, barges, clone };
  }

  it("lines waiting clones up on their node's barge, then moves one to the node once it has room (#280)", () => {
    const { root, clone } = bargeMap();
    const stop = startMapSync(root);
    $game.set(game({ replicas: { asktrace: 3 }, waiting: ['asktrace-r2', 'asktrace-r3'] }));
    expect([at(root, 'asktrace-r2'), at(root, 'asktrace-r3')]).toEqual([
      'translate(9 -1)',
      'translate(10 -1)',
    ]);
    expect(clone('asktrace-r2')?.dataset.phase).toBe('pending');
    expect(clone('asktrace-r2')?.getAttribute('aria-label')).toBe(
      'pod asktrace-r2, go, asktrace-cli, Pending, unscheduled',
    );

    const first = clone('asktrace-r2');
    $game.set(
      game({
        replicas: { asktrace: 3 },
        waiting: ['asktrace-r3'],
        pods: { 'asktrace-r2': { phase: 'ContainerCreating', size: 1 } },
      }),
    );
    // The same link, so keyboard focus on it stays.
    expect(clone('asktrace-r2')).toBe(first);
    expect([at(root, 'asktrace-r2'), at(root, 'asktrace-r3')]).toEqual(['translate(2 2)', 'translate(9 -1)']);
    expect(first?.getAttribute('aria-label')).toBe(
      'pod asktrace-r2, go, asktrace-cli, ContainerCreating, on northeastern',
    );
    stop();
  });

  it('shows a barge only while something waits on it, with how many have no room there (#306)', () => {
    const { root, barges } = bargeMap();
    const stop = startMapSync(root);
    const shown = () => barges.map((barge) => [barge.hasAttribute('data-open'), barge.textContent]);
    const nothing = [false, ''];
    expect(shown()).toEqual([nothing, nothing]);
    const waiting = Array.from({ length: 9 }, (_, i) => `asktrace-r${String(i + 2)}`);
    $game.set(game({ replicas: { asktrace: 10 }, waiting }));
    expect(shown()).toEqual([[true, 'unscheduled  +1 pending'], nothing]);
    $game.set(emptyGame());
    expect(shown()).toEqual([nothing, nothing]);
    stop();
  });

  it('stands clones two high, the upper ones drawn over the rest and lowered as the one under them shrinks (#306)', () => {
    const { root, clone } = bargeMap();
    root
      .querySelector('[data-object="node:northeastern"]')
      ?.setAttribute('data-slots', Array.from({ length: 12 }, (_, i) => `${String(i)},0`).join(' '));
    const stop = startMapSync(root);
    $game.set(game({ replicas: { asktrace: 8 } }));
    // Seven on the ground, so the eighth stands on the second one's place.
    expect(clone('asktrace-r7')?.hasAttribute('data-top')).toBe(false);
    expect(clone('asktrace-r8')?.hasAttribute('data-top')).toBe(true);
    expect(pods(root).at(-1)).toBe('pod:asktrace-r8');
    const under = () => clone('asktrace-r8')?.style.getPropertyValue('--under');
    expect(under()).toBe('');
    $game.set(
      game({ replicas: { asktrace: 8 }, pods: { 'asktrace-r2': { phase: 'Terminating', size: 0.05 } } }),
    );
    expect(under()).toBe('0.05');
    $game.set(emptyGame());
    stop();
  });

  it('marks the tile whose details show, the Secret for its decoded story too (#311)', () => {
    const root = mapWithRoom();
    const tiles = [...root.querySelectorAll<HTMLElement>('[data-room] a')];
    const parts = ['container', 'secret'];
    for (const [i, tile] of tiles.entries()) tile.dataset.part = parts[i];
    const stop = startMapSync(root);
    const picked = () => tiles.filter((tile) => tile.hasAttribute('data-picked')).map((t) => t.dataset.part);
    const show = (part: InteriorView['part']) => {
      const view = { part, pod: 'asktrace', run: '', title: '', blocks: [] };
      $panel.set({ target: { kind: 'interior', view }, id: 1 });
    };
    expect(picked()).toEqual([]);
    show('container');
    expect(picked()).toEqual(['container']);
    show('decoded');
    expect(picked()).toEqual(['secret']);
    $panel.set(undefined);
    expect(picked()).toEqual([]);
    stop();
  });

  it('recolors the room when the pod it shows changes phase', () => {
    const root = mapWithRoom();
    const pod = root.querySelector<HTMLElement>('[data-object="pod:asktrace"]');
    if (pod) pod.dataset.at = '1,2';
    const stop = startMapSync(root);
    $insidePod.set('asktrace');
    const box = root.querySelector<HTMLElement>('[data-room]');
    $game.set(game({ pods: { asktrace: { phase: 'CrashLoopBackOff', size: 1 } } }));
    expect(box?.dataset.phase).toBe('crashloopbackoff');
    $game.set(emptyGame());
    expect(box?.dataset.phase).toBe('completed');
    stop();
  });

  it('puts the plunger down for a moment as it is pressed, and says when nothing is left (#367)', () => {
    vi.useFakeTimers();
    const root = map();
    const link = document.createElement('a');
    link.dataset.object = 'plunger';
    root.append(link);
    const stop = startMapSync(root);
    const pod = { phase: 'CrashLoopBackOff' as const, size: 1 };
    // Something broken elsewhere is none of its business.
    $game.set(game({ pods: { asktrace: pod } }));
    expect(link.dataset.down).toBeUndefined();
    link.click();
    expect(link.dataset.down).toBe('told');
    vi.advanceTimersByTime(3000);
    // Pressed again meanwhile, it stays down for that one.
    link.click();
    vi.advanceTimersByTime(3000);
    expect(link.dataset.down).toBe('told');
    vi.advanceTimersByTime(500);
    expect(link.dataset.down).toBe('warns');
    $game.set(game({ pods: Object.fromEntries(SNAPSHOT.projects.map(({ slug }) => [slug, pod])) }));
    link.click();
    expect(link.dataset.down).toBe('none');
    vi.advanceTimersByTime(3500);
    expect(link.dataset.down).toBe('warns');
    // Another tab isn't this map.
    link.dispatchEvent(new MouseEvent('click', { ctrlKey: true }));
    expect(link.dataset.down).toBe('warns');
    stop();
    link.click();
    expect(link.dataset.down).toBe('warns');
    vi.useRealTimers();
  });

  it('waits for the snapshot, and stops following the game when stopped', () => {
    $snapshot.set({ status: 'loading' });
    const root = gameMap();
    const stop = startMapSync(root);
    $game.set(game({ replicas: { asktrace: 2 } }));
    expect(pods(root)).not.toContain('pod:asktrace-r2');
    $snapshot.set({ status: 'ready', data: SNAPSHOT });
    expect(pods(root)).toContain('pod:asktrace-r2');
    stop();
    $game.set(emptyGame());
    expect(pods(root)).toContain('pod:asktrace-r2');
  });
});
