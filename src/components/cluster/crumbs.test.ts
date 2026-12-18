// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import { play, resetGame } from '@/lib/state/game';
import { $insidePod, $sceneFilter } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { DESK_QUERY } from '@/lib/utils/screen';

import { crumbsFor, startCrumbs } from './crumbs';

// The header's crumbs (#305), as in the concept: where you are, each step back a link that runs its command.
describe('crumbsFor', () => {
  const home = { label: 'sohan-cluster', run: 'kubectl cluster-info' };

  it('gives nothing at home', () => {
    expect(crumbsFor(undefined, undefined, undefined, SNAPSHOT)).toEqual([]);
    expect(crumbsFor({ kind: 'home', name: '' }, undefined, undefined, SNAPSHOT)).toEqual([]);
  });

  it('gives nothing for the contact form, which clears the selection in the concept', () => {
    expect(crumbsFor({ kind: 'contact', name: 'visitor' }, undefined, undefined, SNAPSHOT)).toEqual([]);
  });

  it('names a node after the cluster, with no namespace: nodes are cluster-scoped', () => {
    expect(crumbsFor({ kind: 'node', name: 'northeastern' }, undefined, undefined, SNAPSHOT)).toEqual([
      home,
      { label: 'northeastern' },
    ]);
  });

  it('names a control plane part after the cluster', () => {
    expect(
      crumbsFor({ kind: 'component', name: 'etcd-control-plane' }, undefined, undefined, SNAPSHOT),
    ).toEqual([home, { label: 'etcd-control-plane' }]);
  });

  it("puts a pod's node between, as a link that describes it", () => {
    expect(crumbsFor({ kind: 'pod', name: 'asktrace' }, undefined, undefined, SNAPSHOT)).toEqual([
      home,
      { label: 'northeastern', run: 'kubectl describe node northeastern' },
      { label: 'pod/asktrace' },
    ]);
  });

  it('skips the node of a pod that has none', () => {
    expect(crumbsFor({ kind: 'pod', name: 'roarceus-github-io' }, undefined, undefined, SNAPSHOT)).toEqual([
      home,
      { label: 'pod/roarceus-github-io' },
    ]);
  });

  it('skips the node when the snapshot is not there yet', () => {
    expect(crumbsFor({ kind: 'pod', name: 'asktrace' }, undefined, undefined, undefined)).toEqual([
      home,
      { label: 'pod/asktrace' },
    ]);
  });

  it('ends inside a pod with the pod, whatever is selected', () => {
    expect(crumbsFor({ kind: 'node', name: 'mastercontrol' }, 'asktrace', 'AWS', SNAPSHOT)).toEqual([
      home,
      { label: 'northeastern', run: 'kubectl describe node northeastern' },
      { label: 'pod/asktrace' },
    ]);
  });

  it('names a skill filter over the selection', () => {
    expect(crumbsFor({ kind: 'pod', name: 'asktrace' }, undefined, 'AWS', SNAPSHOT)).toEqual([
      home,
      { label: 'skill=AWS' },
    ]);
  });
});

/** An element with data attributes and children (text or elements). */
function el(tag: string, data: Record<string, string>, ...children: (Node | string)[]): HTMLElement {
  const element = document.createElement(tag);
  Object.assign(element.dataset, data);
  element.append(...children);
  return element;
}

function header(): HTMLElement {
  const h1 = Object.assign(el('h1', {}, 'Sohan Patil'), { id: 'cluster-heading', tabIndex: -1 });
  const nav = Object.assign(el('nav', { crumbs: '' }), { hidden: true });
  const leave = Object.assign(
    el('button', { leavePod: '', phone: '' }, 'Leave pod/', el('span', { crumbPod: '' })),
    { hidden: true },
  );
  const root = el('header', {}, h1, el('div', { intro: '' }, 'tagline'), nav, leave);
  document.body.append(root);
  return root;
}

const get = (root: Element, selector: string) => {
  const found = root.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`no ${selector}`);
  return found;
};
// The crumbs are flex items, spaced by the gap: join their parts as they read.
const text = (element: Element) => [...element.children].map((child) => child.textContent).join(' ');

let stop: () => void = () => undefined;
// Desk unless a test says phone: the crumbs show on desk only.
let desk = true;

beforeEach(() => {
  desk = true;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: desk && query === DESK_QUERY,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  document.body.replaceChildren();
  $insidePod.set(undefined);
  $selection.set(undefined);
  $sceneFilter.set(undefined);
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
});

afterEach(() => {
  stop();
  resetGame();
  vi.unstubAllGlobals();
});

describe('startCrumbs', () => {
  it('shows the intro and no crumbs at home', () => {
    const root = header();
    stop = startCrumbs(root);
    expect(get(root, '[data-intro]').hidden).toBe(false);
    expect(get(root, '[data-crumbs]').hidden).toBe(true);
  });

  it('swaps the intro for the crumbs, links as buttons that run their commands', () => {
    const root = header();
    stop = startCrumbs(root);
    $selection.set({ kind: 'pod', name: 'asktrace' });
    const nav = get(root, '[data-crumbs]');
    expect(get(root, '[data-intro]').hidden).toBe(true);
    expect(nav.hidden).toBe(false);
    expect(text(nav)).toBe('sohan-cluster / northeastern / pod/asktrace');
    const buttons = [...nav.querySelectorAll('button')];
    expect(buttons.map((button) => [button.textContent, button.dataset.run])).toEqual([
      ['sohan-cluster', 'kubectl cluster-info'],
      ['northeastern', 'kubectl describe node northeastern'],
    ]);
    // Crumbs are navigation: they leave a pod the terminal is in (#259).
    expect(buttons.every((button) => button.dataset.leave === '')).toBe(true);
    expect(get(nav, 'b').textContent).toBe('pod/asktrace');
  });

  it('keeps Open to work on a phone, where the crumbs never show, so the header keeps its height', () => {
    desk = false;
    const root = header();
    stop = startCrumbs(root);
    $selection.set({ kind: 'pod', name: 'asktrace' });
    expect(get(root, '[data-intro]').hidden).toBe(false);
  });

  it('adds exit inside a pod, which leaves it, and shows the Leave button', () => {
    const root = header();
    stop = startCrumbs(root);
    $insidePod.set('asktrace');
    const nav = get(root, '[data-crumbs]');
    expect(text(nav)).toBe('sohan-cluster / northeastern / pod/asktrace exit');
    expect(get(nav, '[data-leave-pod]').textContent).toBe('exit');
    expect(get(root, '[data-phone]').hidden).toBe(false);
    expect(get(root, '[data-phone]').textContent).toBe('Leave pod/asktrace');
    $insidePod.set(undefined);
    expect(get(root, '[data-phone]').hidden).toBe(true);
    expect(nav.hidden).toBe(true);
  });

  it("gives a game replica its pod's node", async () => {
    const root = header();
    stop = startCrumbs(root);
    await play([{ kind: 'replicas', slug: 'asktrace', count: 2 }]);
    $insidePod.set('asktrace-r2');
    expect(text(get(root, '[data-crumbs]'))).toBe('sohan-cluster / northeastern / pod/asktrace-r2 exit');
  });

  it('follows a skill filter', () => {
    const root = header();
    stop = startCrumbs(root);
    $sceneFilter.set({ skill: 'AWS' });
    expect(text(get(root, '[data-crumbs]'))).toBe('sohan-cluster / skill=AWS');
  });

  it('moves focus to my name when the focused crumb goes', () => {
    const root = header();
    stop = startCrumbs(root);
    $insidePod.set('asktrace');
    get(root, '[data-crumbs] button').focus();
    $insidePod.set(undefined);
    expect(document.activeElement).toBe(get(root, 'h1'));
  });

  it('keeps focus on a crumb that stays', () => {
    const root = header();
    stop = startCrumbs(root);
    $selection.set({ kind: 'pod', name: 'asktrace' });
    get(root, '[data-crumbs] button').focus();
    $selection.set({ kind: 'node', name: 'northeastern' });
    expect(document.activeElement).toBe(get(root, '[data-crumbs] button'));
  });

  it('stops following the stores when stopped', () => {
    const root = header();
    startCrumbs(root)();
    $selection.set({ kind: 'node', name: 'northeastern' });
    expect(get(root, '[data-crumbs]').hidden).toBe(true);
  });
});
