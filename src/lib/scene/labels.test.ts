import { describe, expect, it } from 'vitest';

import { labelItems, labelSpots, partsShown } from './labels';

import type { SceneLayout } from './layout';

const label = (id: string, text: string, priority: 1 | 2 | 3) => ({
  id,
  text,
  priority,
  anchor: [0, 0, 0] as [number, number, number],
});

const layout: Pick<SceneLayout, 'nodes' | 'pods' | 'labels'> = {
  nodes: [
    {
      name: 'mumbai',
      position: [0, 0, 0],
      radius: 2.6,
      cordoned: true,
      kubelet: [0, 0, 0],
      slots: [],
      ground: 7,
      pier: undefined,
      crane: undefined,
      trees: [],
      barge: undefined,
    },
  ],
  pods: [{ slug: 'asktrace', node: 'x', position: [0, 0, 0], size: 1, phase: 'Running', faded: false }],
  labels: [
    label('node/control-plane', 'control-plane', 1),
    label('node/mumbai', 'mumbai', 1),
    label('unscheduled', 'unscheduled', 1),
    label('barge/northeastern', 'unscheduled', 1),
    label('pod/asktrace', 'asktrace', 2),
    label('component/etcd-control-plane', 'etcd', 3),
    label('certificate/cka', 'CKA in-progress', 3),
    label('achievement/star', 'star', 3),
  ],
};

const item = (key: string) => labelItems(layout).find((one) => one.key === key);

describe('labelItems', () => {
  it("gives each kind the concept's text and tone", () => {
    expect(labelItems(layout).map(({ key, text, tone }) => [key, text, tone])).toEqual([
      ['node:control-plane', 'control-plane', 'node'],
      ['node:mumbai', 'mumbai  SchedulingDisabled', 'cordoned'],
      ['unscheduled', 'unscheduled', 'cordoned'],
      ['barge:northeastern', 'unscheduled', 'cordoned'],
      ['pod:asktrace', 'asktrace', 'pod'],
      ['component:etcd-control-plane', 'etcd', 'component'],
      ['certificate:cka', 'CKA in-progress', 'certificate'],
      ['achievement:star', 'star', 'achievement'],
    ]);
  });

  it('names the ship `you` when asked to, last in line for room (#310)', () => {
    expect(labelItems(layout).some(({ key }) => key === 'you')).toBe(false);
    for (const phone of [false, true]) {
      const items = labelItems(layout, { phone, you: true });
      expect(items.at(-1)).toEqual({ key: 'you', text: 'you', tone: 'you', rank: 4, phase: undefined });
    }
  });

  it('leaves SchedulingDisabled off on phones, which have no room for it', () => {
    const past = labelItems(layout, { phone: true }).find((one) => one.key === 'node:mumbai');
    expect(past).toMatchObject({ text: 'mumbai', tone: 'cordoned' });
  });

  it('always shows nodes, components, and certificates, nodes first when room is short', () => {
    expect(item('node:mumbai')?.rank).toBe(1);
    expect(item('component:etcd-control-plane')?.rank).toBe(2);
    expect(item('certificate:cka')?.rank).toBe(3);
  });

  it("keeps the control plane's part names for the selection on phones, unless the control plane is chosen", () => {
    const phone = (parts?: boolean) =>
      labelItems(layout, { phone: true, parts }).find((one) => one.key === 'component:etcd-control-plane');
    expect(phone()?.rank).toBeUndefined();
    expect(phone(true)?.rank).toBe(2);
    expect(item('certificate:cka')?.rank).toBe(3);
  });

  it('keeps pod and achievement names for hover, focus, and the selection', () => {
    expect(item('pod:asktrace')?.rank).toBeUndefined();
    expect(item('achievement:star')?.rank).toBeUndefined();
  });

  it("carries a pod's phase for the floating label", () => {
    expect(item('pod:asktrace')?.phase).toBe('Running');
    expect(item('node:mumbai')?.phase).toBeUndefined();
  });
});

describe('labelSpots', () => {
  const at = (key: string) =>
    labelSpots({
      nodes: [
        {
          name: 'live',
          position: [10, 0, 0],
          radius: 4,
          cordoned: false,
          kubelet: [0, 0, 0],
          slots: [],
          ground: 7,
          pier: undefined,
          crane: undefined,
          trees: [],
          barge: undefined,
        },
        {
          name: 'past',
          position: [-10, 0, 0],
          radius: 2,
          cordoned: true,
          kubelet: [0, 0, 0],
          slots: [],
          ground: 7,
          pier: undefined,
          crane: undefined,
          trees: [],
          barge: undefined,
        },
      ],
      labels: [
        { ...label('node/live', 'live', 1), anchor: [10, 1.2, 4.4] },
        { ...label('node/past', 'past', 1), anchor: [-10, 1.2, 2.4] },
        { ...label('certificate/cka', 'CKA', 3), anchor: [3, 1.9, 2] },
        { ...label('component/etcd', 'etcd', 3), anchor: [-2, 3, 0] },
        { ...label('component/apiserver', 'apiserver', 3), anchor: [0, 21, 0], fallbacks: [[0, 15, 1]] },
        { ...label('pod/asktrace', 'asktrace', 2), anchor: [1, 1, 1] },
        { ...label('barge/live', 'unscheduled', 1), anchor: [20, 5, 3] },
      ],
    }).get(key);

  it('puts a live node name under its platform, else a little outward, else over its middle, else past its far edge', () => {
    expect(at('node:live')).toEqual([
      [10, 1.2, 4.4],
      // Two names side by side on a narrow phone: the second one moves over, not onto its pods (#306).
      [16, 1.2, 4.4],
      [10, 1.2, 0],
      [10, 1.2, -4.4],
    ]);
  });

  it('puts a cordoned one past its far edge first and over its pods, so its long label stays off them', () => {
    expect(at('node:past')?.[0]).toEqual([-10, 6, -2.4]);
    expect(at('node:past')).toHaveLength(3);
  });

  it("puts a barge's name over it, else in front of it, off a neighbor's name (#306)", () => {
    expect(at('barge:live')).toEqual([
      [20, 5, 3],
      [20, 0, 12],
    ]);
  });

  it('gives components and certificates a spot outward from the control plane, certificates two', () => {
    expect(at('certificate:cka')).toEqual([
      [3, 1.9, 2],
      [8.8, 1.9, 2],
      [12.2, 1.9, 2],
    ]);
    expect(at('component:etcd')?.[1]).toEqual([-7.8, 3, 0]);
    expect(at('pod:asktrace')).toHaveLength(1);
  });

  it("tries a label's own fallbacks in place of the outward spot (#309)", () => {
    expect(at('component:apiserver')).toEqual([
      [0, 21, 0],
      [0, 15, 1],
    ]);
  });
});

describe('partsShown (#309)', () => {
  it("shows the control plane's part names on a phone once it or one of its parts is selected", () => {
    expect(partsShown(undefined)).toBe(false);
    expect(partsShown({ kind: 'node', name: 'control-plane' })).toBe(true);
    expect(partsShown({ kind: 'component', name: 'etcd-control-plane' })).toBe(true);
    expect(partsShown({ kind: 'node', name: 'capgemini' })).toBe(false);
    expect(partsShown({ kind: 'certificate', name: 'cka' })).toBe(false);
  });
});
