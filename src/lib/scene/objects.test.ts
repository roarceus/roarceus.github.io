import { describe, expect, it } from 'vitest';

import { objectCommand, sceneObjects } from './objects';

import type { SceneLayout } from './layout';

const layout: SceneLayout = {
  nodes: [
    {
      name: 'mastercontrol',
      position: [0, 0, 0],
      radius: 4,
      cordoned: false,
      kubelet: [0, 0, 0],
      slots: [],
      ground: 7,
      pier: undefined,
      crane: undefined,
      front: 0,
      side: 1,
      trees: [],
      barge: undefined,
    },
    {
      name: 'oldjob',
      position: [9, 0, 0],
      radius: 3,
      cordoned: true,
      kubelet: [9, 0, 0],
      slots: [],
      ground: 7,
      pier: undefined,
      crane: undefined,
      front: 0,
      side: 1,
      trees: [],
      barge: undefined,
    },
  ],
  controlPlane: {
    position: [0, 0, 0],
    radius: 4.8,
    kubelet: [0, 0, 0],
    components: [{ name: 'kube-apiserver-control-plane', position: [0, 0, 0], height: 18.6, shape: 'prism' }],
  },
  pods: [
    { slug: 'asktrace', node: 'mastercontrol', position: [0, 0, 0], size: 1, phase: 'Running', faded: false },
    { slug: 'later', node: undefined, position: [0, 0, 0], size: 1, phase: 'Pending', faded: false },
  ],
  raft: [0, 0, 0],
  waiting: [],
  ship: [0, 0, 0],
  docks: {},
  markers: [{ kind: 'certificate', id: 'cka', position: [0, 0, 0], node: undefined, raised: 1 }],
  labels: [{ id: 'certificate/cka', text: 'CKA issued', anchor: [0, 0, 0], priority: 3 }],
};

describe('objectCommand', () => {
  it('describes my booth as the Service it is (#344)', () => {
    expect(objectCommand('service:sohan')).toBe('kubectl describe svc sohan');
  });

  it('describes a pod by its slug', () => {
    expect(objectCommand('pod:asktrace')).toBe('kubectl describe pod asktrace');
  });

  it('describes a node by its name', () => {
    expect(objectCommand('node:mastercontrol')).toBe('kubectl describe node mastercontrol');
  });

  it('describes a control plane component in kube-system', () => {
    expect(objectCommand('component:etcd-control-plane')).toBe(
      'kubectl describe pod etcd-control-plane -n kube-system',
    );
  });

  it('describes certificates and achievements by kind and id', () => {
    expect(objectCommand('certificate:cka')).toBe('kubectl describe certificate cka');
    expect(objectCommand('achievement:hackathon')).toBe('kubectl describe achievement hackathon');
  });

  it('has no command for an unknown kind or an empty id', () => {
    expect(objectCommand('ground:x')).toBeUndefined();
    expect(objectCommand('pod:')).toBeUndefined();
    expect(objectCommand('pod')).toBeUndefined();
  });
});

describe('sceneObjects', () => {
  it("lists nodes, components, markers, then pods, the map's order", () => {
    expect(sceneObjects(layout).map((object) => object.key)).toEqual([
      'node:mastercontrol',
      'node:oldjob',
      'node:control-plane',
      'component:kube-apiserver-control-plane',
      'certificate:cka',
      'pod:asktrace',
      'pod:later',
    ]);
  });

  it("gives each object the map's accessible label", () => {
    expect(sceneObjects(layout).map((object) => object.label)).toEqual([
      'node mastercontrol, 1 pods',
      'node oldjob, cordoned, 0 pods',
      'node control-plane, 1 pods',
      'control plane component kube-apiserver',
      'certificate CKA issued',
      'pod asktrace, Running, on mastercontrol',
      'pod later, Pending, unscheduled',
    ]);
  });

  it('gives each object the details its short name leaves out', () => {
    expect(sceneObjects(layout).map((object) => object.detail)).toEqual([
      '1 pods',
      'cordoned, 0 pods',
      '1 pods',
      'control plane component',
      undefined,
      'Running, on mastercontrol',
      'Pending, unscheduled',
    ]);
  });

  it('gives each object a short kubectl-style name and its command', () => {
    const [node, , controlPlane, component, , pod] = [...sceneObjects(layout)];
    // The lighthouse island (#309).
    expect(controlPlane).toMatchObject({
      name: 'node/control-plane',
      command: 'kubectl describe node control-plane',
    });
    expect(node).toMatchObject({
      name: 'node/mastercontrol',
      command: 'kubectl describe node mastercontrol',
    });
    expect(component?.name).toBe('pod/kube-apiserver');
    expect(pod).toMatchObject({ name: 'pod/asktrace', command: 'kubectl describe pod asktrace' });
  });
});
