import { describe, expect, it } from 'vitest';

import { crumbs } from './crumbs';

import type { SceneLayout } from './layout';

const layout: Pick<SceneLayout, 'pods' | 'markers'> = {
  pods: [
    { slug: 'asktrace', node: 'mastercontrol', position: [0, 0, 0], size: 1, phase: 'Running', faded: false },
    { slug: 'later', node: undefined, position: [0, 0, 0], size: 1, phase: 'Pending', faded: false },
  ],
  markers: [
    { kind: 'certificate', id: 'cka', position: [0, 0, 0], node: undefined },
    { kind: 'achievement', id: 'star-award', position: [0, 0, 0], node: 'capgemini' },
  ],
};

const root = { text: 'sohan-cluster', command: 'kubectl cluster-info', home: true };

describe('crumbs', () => {
  it('shows only the cluster with nothing selected, and for the contact form and home', () => {
    expect(crumbs(undefined, layout)).toEqual([root]);
    expect(crumbs({ kind: 'contact', name: 'hello' }, layout)).toEqual([root]);
    expect(crumbs({ kind: 'home', name: 'home' }, layout)).toEqual([root]);
  });

  it('adds a selected node', () => {
    expect(crumbs({ kind: 'node', name: 'mastercontrol' }, layout)).toEqual([
      root,
      { text: 'mastercontrol', command: 'kubectl describe node mastercontrol' },
    ]);
  });

  it('puts a pod under its node', () => {
    expect(crumbs({ kind: 'pod', name: 'asktrace' }, layout)).toEqual([
      root,
      { text: 'mastercontrol', command: 'kubectl describe node mastercontrol' },
      { text: 'pod/asktrace', command: 'kubectl describe pod asktrace' },
    ]);
  });

  it('puts an unscheduled pod straight under the cluster', () => {
    expect(crumbs({ kind: 'pod', name: 'later' }, layout)).toEqual([
      root,
      { text: 'pod/later', command: 'kubectl describe pod later' },
    ]);
  });

  it('puts a control plane component under kube-system, without the suffix', () => {
    expect(crumbs({ kind: 'component', name: 'kube-apiserver-control-plane' }, layout)).toEqual([
      root,
      { text: 'kube-system', command: 'kubectl get pods -n kube-system' },
      {
        text: 'pod/kube-apiserver',
        command: 'kubectl describe pod kube-apiserver-control-plane -n kube-system',
      },
    ]);
  });

  it('puts a certificate under the cluster and an achievement under its node', () => {
    expect(crumbs({ kind: 'certificate', name: 'cka' }, layout)).toEqual([
      root,
      { text: 'certificate/cka', command: 'kubectl describe certificate cka' },
    ]);
    expect(crumbs({ kind: 'achievement', name: 'star-award' }, layout)).toEqual([
      root,
      { text: 'capgemini', command: 'kubectl describe node capgemini' },
      { text: 'achievement/star-award', command: 'kubectl describe achievement star-award' },
    ]);
  });
});
