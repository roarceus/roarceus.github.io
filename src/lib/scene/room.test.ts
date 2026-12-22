import { describe, expect, it } from 'vitest';

import { linkAt, linkCurve, roomLabels, roomObjects, roomParts, ROOM_VIEW } from './room';

describe('roomParts', () => {
  it("puts the app box in the middle and the board, safe, ring, and barrel at the concept's spots", () => {
    expect(roomParts('asktrace').map(({ part, at }) => [part, at])).toEqual([
      ['container', [0, 1.4, 0]],
      ['configmap', [-4.3, 1.6, -2]],
      ['secret', [4.2, 1.15, -3.4]],
      ['service', [0, 4.4, -6]],
      ['events', [4.4, 0.8, 2.4]],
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
  it('always shows every label, just over its object', () => {
    const { items, spots } = roomLabels('asktrace');
    expect(items.map(({ key, rank }) => [key, rank])).toEqual([
      ['room:container', 1],
      ['room:configmap', 1],
      ['room:secret', 1],
      ['room:service', 1],
      ['room:events', 1],
    ]);
    expect([...spots].map(([key, [first]]) => [key, first])).toEqual([
      ['room:container', [0, 3.3, 0]],
      ['room:configmap', [-4.3, 4.2, -2]],
      ['room:secret', [4.2, 3.15, -3.4]],
      ['room:service', [0, 6.5, -6]],
      ['room:events', [4.4, 2.6, 2.4]],
    ]);
  });

  it("moves a crowded one outward or to the floor in front, and the ring's into the ring", () => {
    const { spots } = roomLabels('asktrace');
    expect(spots.get('room:container')).toHaveLength(1);
    expect(spots.get('room:secret')).toEqual([
      [4.2, 3.15, -3.4],
      [5.46, 2.85, -3.4],
      [4.2, 0, -2],
      [2.1, 3.15, -1.7],
    ]);
    // On the floor its name would read as the app box's.
    expect(spots.get('room:service')).toEqual([
      [0, 6.5, -6],
      [0, 4, -6],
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
  it('bends from just over the resource, up through half way, to the top of the app box', () => {
    expect(linkCurve([-4.3, 1.6, -2])).toEqual([
      [-4.3, 2.2, -2],
      [-2.15, 3.6, -1],
      [0, 2, 0],
    ]);
  });
});

describe('linkAt', () => {
  it('follows the curve: the resource at 0, the app box at 1, and over the middle half way', () => {
    expect(linkAt([-4.3, 1.6, -2], 0)).toEqual([-4.3, 2.2, -2]);
    expect(linkAt([-4.3, 1.6, -2], 1)).toEqual([0, 2, 0]);
    const [x, y, z] = linkAt([-4, 1.6, -2], 0.5);
    expect(x).toBeCloseTo(-2);
    expect(y).toBeCloseTo(0.25 * 2.2 + 0.5 * 3.6 + 0.25 * 2);
    expect(z).toBeCloseTo(-1);
  });
});

describe('ROOM_VIEW', () => {
  it("glides in to 7.2, then back from inside the room to the concept's angle (0.3), a tenth further out", () => {
    expect(ROOM_VIEW).toEqual({
      approach: { distance: 7.2, ms: 700 },
      from: [0, 3, 7],
      to: [0, 6.6, 11.56],
      target: [0, 2.7, -1],
      ms: 1100,
    });
    const { to, target } = ROOM_VIEW;
    expect(Math.atan2(to[1] - target[1], to[2] - target[2])).toBeCloseTo(0.3, 2);
  });
});
