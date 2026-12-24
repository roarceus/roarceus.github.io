// @vitest-environment happy-dom
import {
  BoxGeometry,
  Group,
  LineSegments,
  EdgesGeometry,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  type Object3D,
} from 'three';
import { describe, expect, it, vi } from 'vitest';

import { createPicker, doubleClicks, homesOf, pickable, startPicking, type PickSurface } from './pick';

import type { SceneObjects } from './build';

const box = new BoxGeometry(1, 1, 1);
const material = new MeshBasicMaterial();

/** A pod at the origin seen from straight above, filling the middle of a 100x100 box at (10, 20). */
function setup({ steering = false, ship = false } = {}) {
  const camera = new PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 10, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const pod = new Mesh(box, material);
  const node = new Group();
  // The node's platform sits far off to the side; its edges must never win a pick.
  const platform = new Mesh(box, material);
  platform.position.set(3, 0, 0);
  node.add(platform, new LineSegments(new EdgesGeometry(box)));
  for (const object of [pod, node, platform]) object.updateMatrixWorld();
  const objects: Pick<SceneObjects, 'nodes' | 'components' | 'pods' | 'markers'> = {
    nodes: new Map([['mastercontrol', node]]),
    components: new Map(),
    pods: new Map([['asktrace', pod]]),
    markers: new Map(),
  };
  const surface = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 100 }),
    dataset: {} as { cursor?: string },
  }) satisfies PickSurface;
  const onPick =
    vi.fn<(key: string | undefined, at: { x: number; y: number }, when: number, count: number) => void>();
  const onHover = vi.fn<(key: string | undefined) => void>();
  const targets = { keys: pickable(objects) };
  if (ship) targets.keys = new Map([[pod, 'ship']]);
  const helm = { steering };
  const steers = () => helm.steering;
  const { stop, showCursor } = startPicking(surface, camera, () => targets.keys, { onPick, onHover, steers });
  return { surface, onPick, onHover, stop, showCursor, helm, targets, pod, node };
}

const pointer = (type: string, clientX: number, clientY: number, button = 0, pointerId = 1) =>
  Object.assign(new Event(type), { clientX, clientY, button, pointerId });

function click(surface: EventTarget, from: [number, number], to = from) {
  surface.dispatchEvent(pointer('pointerdown', ...from));
  surface.dispatchEvent(pointer('pointerup', ...to));
}

describe('pickable', () => {
  it("has the visitor's ship when the scene has one (#329)", () => {
    const none = { nodes: new Map(), components: new Map(), pods: new Map(), markers: new Map() };
    const ship = { group: new Group() };
    expect([...pickable({ ...none, ship })]).toEqual([[ship.group, 'ship']]);
    expect(pickable(none).size).toBe(0);
  });
});

describe('startPicking', () => {
  it('picks from the objects that show now: inside a pod, only the room', () => {
    const { surface, onPick, targets, pod } = setup();
    const container = new Mesh(box, material);
    container.updateMatrixWorld();
    targets.keys = new Map([[container, 'room:container']]);
    click(surface, [60, 70]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(
      'room:container',
      expect.anything(),
      expect.any(Number),
      expect.any(Number),
    );
    expect(pod.parent).toBeNull();
  });

  it('says where the click was, in the page', () => {
    const { surface, onPick } = setup();
    click(surface, [60, 70]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(
      'pod:asktrace',
      { x: 60, y: 70 },
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("says when the click happened, not when it was handled, and the browser's count of clicks", () => {
    const { surface, onPick } = setup();
    surface.dispatchEvent(pointer('pointerdown', 60, 70));
    const up = pointer('pointerup', 60, 70);
    Object.defineProperty(up, 'timeStamp', { value: 1234 });
    Object.defineProperty(up, 'detail', { value: 2 });
    surface.dispatchEvent(up);
    expect(onPick).toHaveBeenCalledExactlyOnceWith('pod:asktrace', { x: 60, y: 70 }, 1234, 2);
  });

  it('picks the object under a click', () => {
    const { surface, onPick } = setup();
    click(surface, [60, 70]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(
      'pod:asktrace',
      expect.anything(),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it('counts a small wobble as a click', () => {
    const { surface, onPick } = setup();
    click(surface, [60, 70], [63, 73]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(
      'pod:asktrace',
      expect.anything(),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it('ignores a drag', () => {
    const { surface, onPick } = setup();
    click(surface, [60, 70], [80, 70]);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('reports a click on empty ground as no object', () => {
    const { surface, onPick } = setup();
    click(surface, [15, 25]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(
      undefined,
      expect.anything(),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it('finds the node from its platform mesh', () => {
    const { surface, onPick } = setup();
    // x = 3 at 10 units away with a 38 degree fov sits about 87% of the way to the right edge.
    click(surface, [10 + 50 + 0.87 * 50 * 0.99, 70]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(
      'node:mastercontrol',
      expect.anything(),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("picks the pod under an island's crane, not the island (#307)", () => {
    const { surface, onPick, node } = setup();
    const jib = new Mesh(box, material);
    jib.position.set(0, 4, 0);
    node.add(jib);
    node.updateMatrixWorld(true);
    click(surface, [60, 70]);
    expect(onPick.mock.calls[0]?.[0]).toBe('pod:asktrace');
  });

  it('lets a click through a pod the crane took away (#308)', () => {
    const { surface, onPick, pod } = setup();
    pod.visible = false;
    click(surface, [60, 70]);
    expect(onPick.mock.calls[0]?.[0]).toBeUndefined();
  });

  it('ignores other buttons and a pointer up without a pointer down', () => {
    const { surface, onPick } = setup();
    surface.dispatchEvent(pointer('pointerdown', 60, 70, 2));
    surface.dispatchEvent(pointer('pointerup', 60, 70, 2));
    surface.dispatchEvent(pointer('pointerup', 60, 70));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('shows the crane hook over what a click picks, and reports hover changes once (#333)', () => {
    const { surface, onHover } = setup();
    surface.dispatchEvent(pointer('pointermove', 60, 70));
    surface.dispatchEvent(pointer('pointermove', 61, 70));
    expect(surface.dataset.cursor).toBe('hook');
    surface.dispatchEvent(pointer('pointermove', 15, 25));
    expect(surface.dataset.cursor).toBeUndefined();
    expect(onHover.mock.calls).toEqual([['pod:asktrace'], [undefined]]);
  });

  describe('the harbor cursors (#333)', () => {
    const move = (surface: EventTarget, x: number, y: number, buttons = 0, button = -1) =>
      surface.dispatchEvent(Object.assign(pointer('pointermove', x, y, button), { buttons }));

    it("shows the captain's cap over the ship, whose click takes the helm", () => {
      const { surface } = setup({ ship: true });
      move(surface, 60, 70);
      expect(surface.dataset.cursor).toBe('cap');
    });

    it('shows the plain arrow over the ship once the visitor steers it: a click does nothing', () => {
      const { surface } = setup({ ship: true, steering: true });
      move(surface, 60, 70);
      expect(surface.dataset.cursor).toBeUndefined();
    });

    it('trades the cap for the arrow as the click takes the helm, and back, with the mouse still', () => {
      const { surface, helm, showCursor } = setup({ ship: true });
      move(surface, 60, 70);
      expect(surface.dataset.cursor).toBe('cap');
      helm.steering = true;
      showCursor();
      expect(surface.dataset.cursor).toBeUndefined();
      helm.steering = false;
      showCursor();
      expect(surface.dataset.cursor).toBe('cap');
    });

    it('shows the rope while a drag moves the view, and what is under the pointer after it', () => {
      const { surface } = setup();
      surface.dispatchEvent(pointer('pointerdown', 60, 70));
      move(surface, 62, 70, 1);
      // Still a click.
      expect(surface.dataset.cursor).toBe('hook');
      move(surface, 80, 70, 1);
      expect(surface.dataset.cursor).toBe('rope');
      move(surface, 60, 70, 1);
      expect(surface.dataset.cursor).toBe('rope');
      surface.dispatchEvent(pointer('pointerup', 60, 70));
      expect(surface.dataset.cursor).toBe('hook');
    });

    it('shows the rope for a drag with the right button too', () => {
      const { surface } = setup();
      surface.dispatchEvent(pointer('pointerdown', 15, 25, 2));
      move(surface, 40, 25, 2);
      expect(surface.dataset.cursor).toBe('rope');
      surface.dispatchEvent(pointer('pointerup', 15, 25, 2));
      expect(surface.dataset.cursor).toBeUndefined();
    });

    it('shows the spyglass while looking around at the helm, and never the rope there', () => {
      const { surface } = setup({ steering: true });
      surface.dispatchEvent(pointer('pointerdown', 15, 25, 2));
      move(surface, 40, 25, 2);
      expect(surface.dataset.cursor).toBe('spyglass');
      surface.dispatchEvent(pointer('pointerup', 40, 25, 2));
      expect(surface.dataset.cursor).toBeUndefined();
      // The left button steers: the searchlight takes the cursor's place.
      surface.dispatchEvent(pointer('pointerdown', 15, 25));
      move(surface, 40, 25, 1);
      expect(surface.dataset.cursor).toBeUndefined();
    });

    it('lets go of the rope when the browser takes the pointer away, and when picking stops', () => {
      for (const end of ['cancel', 'stop']) {
        const { surface, stop } = setup();
        surface.dispatchEvent(pointer('pointerdown', 15, 25));
        move(surface, 40, 25, 1);
        expect(surface.dataset.cursor).toBe('rope');
        if (end === 'stop') stop();
        else surface.dispatchEvent(pointer('pointercancel', 40, 25));
        expect(surface.dataset.cursor).toBeUndefined();
      }
    });
  });

  it('clears the hover when the pointer leaves', () => {
    const { surface, onHover } = setup();
    surface.dispatchEvent(pointer('pointermove', 60, 70));
    surface.dispatchEvent(new Event('pointerleave'));
    expect(onHover).toHaveBeenLastCalledWith(undefined);
    expect(surface.dataset.cursor).toBeUndefined();
  });

  it('picks nothing from a two-finger gesture, even when one finger stays still', () => {
    const { surface, onPick } = setup();
    surface.dispatchEvent(pointer('pointerdown', 60, 70, 0, 1));
    surface.dispatchEvent(pointer('pointerdown', 80, 70, 0, 2));
    surface.dispatchEvent(pointer('pointerup', 80, 70, 0, 2));
    surface.dispatchEvent(pointer('pointerup', 60, 70, 0, 1));
    expect(onPick).not.toHaveBeenCalled();
    // The next single tap picks again.
    click(surface, [60, 70]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(
      'pod:asktrace',
      expect.anything(),
      expect.any(Number),
      expect.any(Number),
    );
  });

  it('picks only on the pointer up of the pointer that went down', () => {
    const { surface, onPick } = setup();
    surface.dispatchEvent(pointer('pointerdown', 60, 70, 0, 1));
    surface.dispatchEvent(pointer('pointerup', 60, 70, 0, 7));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('picks nothing after a cancelled pointer', () => {
    const { surface, onPick } = setup();
    surface.dispatchEvent(pointer('pointerdown', 60, 70));
    surface.dispatchEvent(pointer('pointercancel', 60, 70));
    surface.dispatchEvent(pointer('pointerup', 60, 70));
    expect(onPick).not.toHaveBeenCalled();
  });

  // The pick opens the phone's details window under the finger, and the tap's own click would land on it.
  it("cancels a tap's click, which would land on what the pick opened (#266)", () => {
    const { surface, stop } = setup();
    const end = () => {
      const event = new Event('touchend', { cancelable: true });
      surface.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(end()).toBe(true);
    stop();
    expect(end()).toBe(false);
  });

  describe('a second click, on what the first one opened there (#343)', () => {
    /** A card's button under the pointer, clicked at a place and time after the scene was. */
    const later = (ms: number, { x = 60, y = 70, pressedAgain = true } = {}) => {
      const { surface, onPick, stop } = setup();
      const card = document.body.appendChild(document.createElement('button'));
      const pressed = vi.fn();
      card.addEventListener('click', pressed);
      click(surface, [60, 70]);
      const [, , when] = onPick.mock.calls[0] ?? [];
      const second = new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y });
      Object.defineProperty(second, 'timeStamp', { value: (when ?? NaN) + ms });
      if (pressedAgain) card.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      card.dispatchEvent(second);
      card.remove();
      stop();
      return { onPick, pressed };
    };

    it('is still a click on the scene, and presses nothing', () => {
      const { onPick, pressed } = later(120);
      expect(onPick).toHaveBeenCalledTimes(2);
      expect(onPick).toHaveBeenLastCalledWith(undefined, { x: 60, y: 70 }, expect.any(Number), 0);
      expect(pressed).not.toHaveBeenCalled();
    });

    it("isn't the first press's own click, when the card opened before that came", () => {
      expect(later(1, { pressedAgain: false }).onPick).toHaveBeenCalledTimes(1);
    });

    it('is the button when it comes later, or somewhere else', () => {
      for (const { onPick, pressed } of [later(400), later(120, { x: 90 })]) {
        expect(onPick).toHaveBeenCalledTimes(1);
        expect(pressed).toHaveBeenCalledTimes(1);
      }
    });
  });

  it('stops listening when stopped', () => {
    const { surface, onPick, stop } = setup();
    stop();
    click(surface, [60, 70]);
    expect(onPick).not.toHaveBeenCalled();
  });
});

describe('createPicker: the reach of small things (#309)', () => {
  /** From straight above, 14.5 pixels a unit: a flag 3 pixels wide in the middle of a 100x100 box, a pod left of it. */
  function scene() {
    const camera = new PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 10, 0);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const flag = new Mesh(new BoxGeometry(0.2, 0.2, 0.2), material);
    const other = new Mesh(new BoxGeometry(0.2, 0.2, 0.2), material);
    other.position.set(0, 0, 2.4);
    const pod = new Mesh(box, material);
    pod.position.set(-1.5, 0, 0);
    for (const object of [flag, other, pod]) object.updateMatrixWorld();
    const keys = new Map<Object3D, string>([
      [flag, 'certificate:cka'],
      [other, 'certificate:ckad'],
      [pod, 'pod:asktrace'],
    ]);
    const near = new Map<Object3D, string>([
      [flag, 'certificate:cka'],
      [other, 'certificate:ckad'],
    ]);
    const at = createPicker(
      camera,
      () => keys,
      () => near,
    );
    const page = { left: 10, top: 20, width: 100, height: 100 };
    return (x: number, y: number) => at(x, y, page);
  }

  it('picks a small thing from up to 24 pixels off what is drawn, when nothing is under the pointer', () => {
    const at = scene();
    expect(at(60, 70)).toBe('certificate:cka');
    expect(at(60 + 1.5 + 23, 70)).toBe('certificate:cka');
    expect(at(60 + 1.5 + 26, 70)).toBeUndefined();
  });

  it('gives the pointer to whatever is drawn under it first', () => {
    // The pod's right edge is 14.5 pixels left of the flag's middle.
    expect(scene()(60 - 16, 70)).toBe('pod:asktrace');
  });

  it('picks the nearer of two small things', () => {
    const at = scene();
    // The second flag is 35 pixels below the first.
    expect(at(60, 70 + 15)).toBe('certificate:cka');
    expect(at(60, 70 + 20)).toBe('certificate:ckad');
  });

  it("puts the control plane's parts and the certificates on the lighthouse island, but not the awards (#309)", () => {
    const ground = new Mesh(box, material);
    const homes = homesOf({
      controlPlaneGround: ground,
      components: new Map([['etcd-control-plane', new Mesh(box, material)]]),
      markers: new Map([
        ['certificate:cka', new Mesh(box, material)],
        ['achievement:star-award', new Mesh(box, material)],
      ]),
    });
    expect([...homes]).toEqual([
      ['component:etcd-control-plane', ground],
      ['certificate:cka', ground],
    ]);
  });

  it('gives a tap on a small island to the island, until it is drawn 150 pixels wide (#309)', () => {
    const page = { left: 0, top: 0, width: 100, height: 100 };
    const picker = (height: number) => {
      const camera = new PerspectiveCamera(38, 1, 0.1, 200);
      camera.position.set(0, height, 0);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      const ground = new Mesh(new BoxGeometry(6, 0.2, 6), material);
      const part = new Mesh(new BoxGeometry(1, 1, 1), material);
      part.position.set(0, 0.5, 0);
      for (const object of [ground, part]) object.updateMatrixWorld();
      const keys = new Map<Object3D, string>([
        [ground, 'node:control-plane'],
        [part, 'component:etcd'],
      ]);
      const near = new Map<Object3D, string>([[part, 'component:etcd']]);
      const homes = new Map([['component:etcd', ground]]);
      return createPicker(
        camera,
        () => keys,
        () => near,
        () => homes,
      );
    };
    // From 10 up the island is about 87 pixels across, from 3 up about 300.
    expect(picker(10)(50, 50, page)).toBe('node:control-plane');
    expect(picker(3)(50, 50, page)).toBe('component:etcd');
  });

  it('lets a flag pick within 12 pixels over a part drawn behind it, but never over a pod', () => {
    const camera = new PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 10, 0);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const flag = new Mesh(new BoxGeometry(0.2, 0.2, 0.2), material);
    flag.position.set(0, 1, 0);
    // A part under the flag and to its right, and a pod to its left, both lower down.
    const part = new Mesh(new BoxGeometry(4, 0.2, 4), material);
    part.position.set(2.2, 0, 0);
    const pod = new Mesh(box, material);
    pod.position.set(-0.9, 0, 0);
    for (const object of [flag, part, pod]) object.updateMatrixWorld();
    const keys = new Map<Object3D, string>([
      [flag, 'certificate:cka'],
      [part, 'component:etcd'],
      [pod, 'pod:asktrace'],
    ]);
    const near = new Map<Object3D, string>([
      [flag, 'certificate:cka'],
      [part, 'component:etcd'],
    ]);
    const page = { left: 0, top: 0, width: 100, height: 100 };
    const at = (x: number) =>
      createPicker(
        camera,
        () => keys,
        () => near,
      )(x, 50, page);
    // The flag is 3 pixels across at the middle; the part starts just right of it.
    expect(at(50 + 10)).toBe('certificate:cka');
    expect(at(50 + 16)).toBe('component:etcd');
    // The pod's right edge is about 8 pixels left of the flag's middle.
    expect(at(50 - 10)).toBe('pod:asktrace');
  });

  describe('around the lighthouse (#343)', () => {
    const page = { left: 0, top: 0, width: 100, height: 100 };
    const placed = (mesh: Mesh, x: number, y: number, z: number) => {
      mesh.position.set(x, y, z);
      mesh.updateMatrixWorld();
      return mesh;
    };
    /** From 10 up and 10 in front of the origin, looking level along -z. */
    function scene(small: [string, Mesh][], islands: [string, Mesh][], homes: [string, Object3D][] = []) {
      const camera = new PerspectiveCamera(38, 1, 0.1, 500);
      camera.position.set(0, 10, 10);
      camera.lookAt(0, 10, -100);
      camera.updateMatrixWorld();
      const near = new Map<Object3D, string>(small.map(([key, mesh]) => [mesh, key]));
      const keys = new Map<Object3D, string>([
        ...near,
        ...islands.map(([key, mesh]): [Object3D, string] => [mesh, key]),
      ]);
      const pick = createPicker(
        camera,
        () => keys,
        () => near,
        () => new Map(homes),
      );
      return (x: number, y: number) => pick(x, y, page);
    }

    it('never picks what is behind the camera, wherever the pointer is', () => {
      const tower = placed(new Mesh(new BoxGeometry(8, 20, 8), material), 0, 10, 40);
      const at = scene([['component:kube-apiserver', tower]], []);
      for (const x of [5, 50, 95]) for (const y of [5, 50, 95]) expect(at(x, y)).toBeUndefined();
    });

    it('never picks around a thing the camera stands beside, half of which is behind it', () => {
      const tower = placed(new Mesh(new BoxGeometry(2, 20, 40), material), 6, 10, 10);
      const at = scene([['component:kube-apiserver', tower]], []);
      expect(at(5, 50)).toBeUndefined();
    });

    it("gives an island's ground to that island, not to a flag on another one behind it", () => {
      const front = placed(new Mesh(new BoxGeometry(20, 10, 20), material), 0, 4.5, -30);
      const back = placed(new Mesh(new BoxGeometry(20, 10, 20), material), 0, 4.5, -120);
      const flag = placed(new Mesh(new BoxGeometry(0.4, 4, 0.4), material), 0, 11, -120);
      const at = scene(
        [['achievement:star-award', flag]],
        [
          ['node:northeastern', front],
          ['node:capgemini', back],
        ],
      );
      // Just under the horizon the near island is drawn, a few pixels below the far flag.
      expect(at(50, 56)).toBe('node:northeastern');
    });

    it('still gives the ground around a flag to the flag that stands on it', () => {
      const island = placed(new Mesh(new BoxGeometry(20, 10, 20), material), 0, 4.5, -30);
      const flag = placed(new Mesh(new BoxGeometry(0.4, 4, 0.4), material), 0, 11, -25);
      const at = scene([['achievement:star-award', flag]], [['node:northeastern', island]]);
      expect(at(60, 53)).toBe('achievement:star-award');
    });

    it("gives a part to itself, not to another island's flag close behind it", () => {
      const ground = placed(new Mesh(new BoxGeometry(60, 1, 20), material), 0, 0, -30);
      const part = placed(new Mesh(new BoxGeometry(8, 8, 2), material), 0, 5, -30);
      const flag = placed(new Mesh(new BoxGeometry(0.4, 4, 0.4), material), 0, 11, -120);
      const at = scene(
        [
          ['component:etcd', part],
          ['achievement:star-award', flag],
        ],
        [['node:control-plane', ground]],
        [['component:etcd', ground]],
      );
      expect(at(50, 56)).toBe('component:etcd');
    });
  });
});

describe('doubleClicks', () => {
  const at = (x: number, y: number) => ({ x, y });

  it('is a double click on the first object when the same spot is clicked again within 350 ms', () => {
    const isDouble = doubleClicks();
    expect(isDouble('pod:asktrace', 1000, at(50, 50))).toBeUndefined();
    expect(isDouble('pod:asktrace', 1349, at(52, 49))).toBe('pod:asktrace');
  });

  it("takes the browser's own count of a double click, however late a busy page handles it", () => {
    const isDouble = doubleClicks();
    isDouble('pod:asktrace', 0, at(50, 50), 1);
    expect(isDouble('node:northeastern', 900, at(50, 50), 2)).toBe('pod:asktrace');
  });

  it('keeps the first object when the camera moved it from under the second click', () => {
    const isDouble = doubleClicks();
    isDouble('pod:asktrace', 0, at(50, 50));
    expect(isDouble('node:northeastern', 120, at(50, 50))).toBe('pod:asktrace');
  });

  it('is not one after 350 ms, somewhere else, on nothing, or for a third click', () => {
    const isDouble = doubleClicks();
    isDouble('pod:asktrace', 0, at(50, 50));
    expect(isDouble('pod:asktrace', 350, at(50, 50))).toBeUndefined();
    expect(isDouble('pod:asktrace', 400, at(80, 50))).toBeUndefined();
    isDouble(undefined, 1000, at(10, 10));
    expect(isDouble(undefined, 1010, at(10, 10))).toBeUndefined();
    isDouble('pod:asktrace', 2000, at(50, 50));
    expect(isDouble('pod:asktrace', 2100, at(50, 50))).toBe('pod:asktrace');
    expect(isDouble('pod:asktrace', 2200, at(50, 50))).toBeUndefined();
  });
});
