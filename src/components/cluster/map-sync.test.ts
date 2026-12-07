// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';

import { $insidePod, $sceneFilter } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';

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
