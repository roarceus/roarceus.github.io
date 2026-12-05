// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';

import { $sceneFilter } from '@/lib/state/scene';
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

beforeEach(() => {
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
});
