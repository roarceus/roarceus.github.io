import { describe, expect, it } from 'vitest';

import { linkAt, linkCurve, roomLabels, roomObjects, roomParts, ROOM_VIEW } from './room';

describe('roomParts', () => {
  it("puts the container in the middle and the four resources at the concept's spots", () => {
    expect(roomParts('asktrace').map(({ part, at }) => [part, at])).toEqual([
      ['container', [0, 1.3, 0]],
      ['configmap', [-4.6, 0.4, -1.6]],
      ['secret', [4.4, 0.9, -1.8]],
      ['service', [3.4, 1.1, 3.6]],
      ['events', [-3.6, 0.5, 3.6]],
    ]);
  });

  it('runs the same commands as the 2D tiles, with the pod in them', () => {
    expect(roomParts('asktrace').map(({ command }) => command)).toEqual([
      'kubectl describe pod asktrace',
      'kubectl get configmap asktrace-config -o yaml',
      'kubectl get secret asktrace-story -o yaml',
      'kubectl describe svc asktrace',
      'kubectl get events --for pod/asktrace',
    ]);
  });

  it('labels each object as the concept does', () => {
    expect(roomParts('asktrace').map(({ label, tone }) => [label, tone])).toEqual([
      ['container: main', 'component'],
      ['ConfigMap asktrace-config', 'cfg'],
      ['Secret asktrace-story', 'sec'],
      ['Service asktrace', 'svc'],
      ['Events', 'evt'],
    ]);
  });
});

describe('roomObjects', () => {
  it('lists the room for the keyboard, keyed room:<part>, with names a screen reader can tell apart', () => {
    expect(roomObjects('asktrace')).toEqual([
      {
        key: 'room:container',
        command: 'kubectl describe pod asktrace',
        label: 'container main',
        name: 'container/main',
        detail: undefined,
      },
      {
        key: 'room:configmap',
        command: 'kubectl get configmap asktrace-config -o yaml',
        label: 'ConfigMap asktrace-config',
        name: 'configmap/asktrace-config',
        detail: undefined,
      },
      {
        key: 'room:secret',
        command: 'kubectl get secret asktrace-story -o yaml',
        label: 'Secret asktrace-story',
        name: 'secret/asktrace-story',
        detail: undefined,
      },
      {
        key: 'room:service',
        command: 'kubectl describe svc asktrace',
        label: 'Service asktrace',
        name: 'svc/asktrace',
        detail: undefined,
      },
      {
        key: 'room:events',
        command: 'kubectl get events --for pod/asktrace',
        label: 'Events for pod/asktrace',
        name: 'events',
        detail: 'for pod/asktrace',
      },
    ]);
  });
});

describe('roomLabels', () => {
  it('shows every label 1.5 above its object (the container just over its top), else in front', () => {
    const { items, spots } = roomLabels('asktrace');
    expect(items.map(({ key, rank }) => [key, rank])).toEqual([
      ['room:container', 1],
      ['room:configmap', 1],
      ['room:secret', 1],
      ['room:service', 1],
      ['room:events', 1],
    ]);
    expect(spots.get('room:container')).toEqual([[0, 3.3, 0]]);
    // A crowded resource's tag goes in front of it instead, on the floor, or (past a phone's edge) half
    // way to the container.
    expect(spots.get('room:configmap')).toEqual([
      [-4.6, 1.9, -1.6],
      [-4.6, 0, -0.2],
      [-2.3, 1.9, -0.8],
    ]);
  });
});

describe('roomLabels on phones', () => {
  it("drops the pod's name from the resource tags, which the details window still shows", () => {
    expect(roomLabels('asktrace', { phone: true }).items.map(({ text }) => text)).toEqual([
      'container: main',
      'ConfigMap',
      'Secret',
      'Service',
      'Events',
    ]);
  });
});

describe('linkCurve', () => {
  it("bends from just over the resource, up through half way, to the container's middle", () => {
    expect(linkCurve([-4.6, 0.4, -1.6])).toEqual([
      [-4.6, 0.7, -1.6],
      [-2.3, 2.6, -0.8],
      [0, 1.3, 0],
    ]);
  });
});

describe('linkAt', () => {
  it('follows the curve: the resource at 0, the container at 1, and over the middle half way', () => {
    expect(linkAt([-4.6, 0.4, -1.6], 0)).toEqual([-4.6, 0.7, -1.6]);
    expect(linkAt([-4.6, 0.4, -1.6], 1)).toEqual([0, 1.3, 0]);
    const [x, y, z] = linkAt([-4, 0.4, -2], 0.5);
    expect(x).toBeCloseTo(-2);
    expect(y).toBeCloseTo(0.25 * 0.7 + 0.5 * 2.6 + 0.25 * 1.3);
    expect(z).toBeCloseTo(-1);
  });
});

describe('ROOM_VIEW', () => {
  it("keeps the concept's glides: 700 ms in to 3.2, then (0, 3, 4) back to (0, 10, 15) over 1100 ms", () => {
    expect(ROOM_VIEW).toEqual({
      approach: { distance: 3.2, ms: 700 },
      from: [0, 3, 4],
      to: [0, 10, 15],
      target: [0, 1.3, 0],
      ms: 1100,
    });
  });
});
