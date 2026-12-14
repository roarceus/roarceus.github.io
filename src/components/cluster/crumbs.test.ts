// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';
import { play, resetGame } from '@/lib/state/game';
import { $insidePod } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';
import { $snapshot } from '@/lib/state/snapshot-loader';

import { startCrumbs } from './crumbs';

// The stage's corner (#107): the cluster line, or inside a pod the concept's crumbs (on phones a Leave button).
/** An element with data attributes and children (text or elements). */
function el(tag: string, data: Record<string, string>, ...children: (Node | string)[]): HTMLElement {
  const element = document.createElement(tag);
  Object.assign(element.dataset, data);
  element.append(...children);
  return element;
}

function stage(): HTMLElement {
  const section = el(
    'section',
    {},
    Object.assign(
      el('h2', { crumbsCluster: '' }, 'sohan-cluster', el('span', { crumbsNs: '' }, ' namespace: projects')),
      { tabIndex: -1 },
    ),
    el(
      'nav',
      { crumbsPod: '' },
      el('button', { run: 'kubectl cluster-info' }, 'sohan-cluster'),
      ' / ',
      el('span', { crumbNode: '' }, el('button', { run: '' }, 'node'), ' /'),
      ' ',
      el('b', {}, 'pod/', el('span', { crumbPod: '' })),
    ),
    el('button', { leavePod: '' }, 'Leave pod/', el('span', { crumbPod: '' })),
  );
  for (const hidden of section.querySelectorAll<HTMLElement>('[data-crumbs-pod], [data-leave-pod]')) {
    hidden.hidden = true;
  }
  document.body.append(section);
  return section;
}

const get = (root: Element, selector: string) => {
  const found = root.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`no ${selector}`);
  return found;
};

let stop: () => void = () => undefined;

beforeEach(() => {
  document.body.replaceChildren();
  $insidePod.set(undefined);
  $selection.set(undefined);
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
});

afterEach(() => {
  stop();
  resetGame();
});

describe('startCrumbs', () => {
  it('shows the cluster line outside a pod', () => {
    const root = stage();
    stop = startCrumbs(root);
    expect(get(root, '[data-crumbs-cluster]').hidden).toBe(false);
    expect(get(root, '[data-crumbs-pod]').hidden).toBe(true);
    expect(get(root, '[data-leave-pod]').hidden).toBe(true);
  });

  it("shows the pod's crumbs inside it, the node's running its describe", () => {
    const root = stage();
    stop = startCrumbs(root);
    $insidePod.set('asktrace');
    expect(get(root, '[data-crumbs-cluster]').hidden).toBe(true);
    const crumbs = get(root, '[data-crumbs-pod]');
    expect(crumbs.hidden).toBe(false);
    expect(crumbs.textContent.replace(/\s+/g, ' ').trim()).toBe(
      'sohan-cluster / northeastern / pod/asktrace',
    );
    const node = get(root, '[data-crumb-node] button');
    expect(node.textContent).toBe('northeastern');
    expect(node.dataset.run).toBe('kubectl describe node northeastern');
    const leave = get(root, '[data-leave-pod]');
    expect(leave.hidden).toBe(false);
    expect(leave.textContent).toBe('Leave pod/asktrace');
  });

  it("gives a game replica its pod's node", async () => {
    const root = stage();
    stop = startCrumbs(root);
    await play([{ kind: 'replicas', slug: 'asktrace', count: 2 }]);
    $insidePod.set('asktrace-r2');
    expect(get(root, '[data-crumb-node] button').textContent).toBe('northeastern');
  });

  it('goes back to the cluster line on the way out', () => {
    const root = stage();
    stop = startCrumbs(root);
    $insidePod.set('asktrace');
    $insidePod.set(undefined);
    expect(get(root, '[data-crumbs-cluster]').hidden).toBe(false);
    expect(get(root, '[data-crumbs-pod]').hidden).toBe(true);
    expect(get(root, '[data-leave-pod]').hidden).toBe(true);
  });

  it('keeps focus when a crumb leaves the pod, on the cluster line', () => {
    const root = stage();
    stop = startCrumbs(root);
    $insidePod.set('asktrace');
    get(root, '[data-crumbs-pod] button').focus();
    $insidePod.set(undefined);
    expect(document.activeElement).toBe(get(root, '[data-crumbs-cluster]'));
  });

  it('names the projects namespace, the namespace of what is selected, and none for a node (#260)', () => {
    const root = stage();
    stop = startCrumbs(root);
    const line = get(root, '[data-crumbs-cluster]');
    // happy-dom's innerText keeps hidden elements, so drop them by hand.
    const text = () =>
      [...line.childNodes]
        .filter((node) => !(node instanceof HTMLElement && node.hidden))
        .map((node) => node.textContent)
        .join('')
        .trim();
    expect(text()).toBe('sohan-cluster namespace: projects');
    $selection.set({ kind: 'pod', name: 'asktrace' });
    expect(text()).toBe('sohan-cluster namespace: projects');
    // Nodes are cluster-scoped: no namespace.
    $selection.set({ kind: 'node', name: 'northeastern' });
    expect(text()).toBe('sohan-cluster');
    $selection.set({ kind: 'component', name: 'etcd-control-plane' });
    expect(text()).toBe('sohan-cluster namespace: kube-system');
    $selection.set(undefined);
    expect(text()).toBe('sohan-cluster namespace: projects');
  });

  it('stops following the pod when stopped', () => {
    const root = stage();
    startCrumbs(root)();
    $insidePod.set('asktrace');
    $selection.set({ kind: 'node', name: 'northeastern' });
    expect(get(root, '[data-crumbs-pod]').hidden).toBe(true);
    expect(get(root, '[data-crumbs-ns]').hidden).toBe(false);
  });
});
