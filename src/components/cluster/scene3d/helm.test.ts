// @vitest-environment happy-dom
import { Group, MOUSE, PerspectiveCamera, Scene, SpotLight, TOUCH, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { bayOf, type Bay } from '@/lib/scene/bay';
import { HELM_EYE } from '@/lib/scene/land-view';
import type { Vec3 } from '@/lib/scene/layout';
import { createSailor, type Pose, type Sailor } from '@/lib/scene/sail';
import { LAYOUTS } from '@/lib/scene/test-harbor';

import { HELM_AWAY, helmRise } from './camera';
import { startHelm, type Helm } from './helm';
import { TOKENS, type Palette } from './palette';

/** The element, dock, or layout that has to be there. */
const sure = <T>(value: T | null | undefined): T => {
  if (value == null) throw new Error('missing');
  return value;
};
const layout = sure(LAYOUTS[0]?.[1]);
const FRAME = 1000 / 60;
const palette = Object.fromEntries(Object.keys(TOKENS).map((key) => [key, '#808080'])) as Palette;

let helm: Helm | undefined;
let reduced = false;
let locked = false;
beforeEach(() => {
  vi.useFakeTimers();
  reduced = locked = false;
});
afterEach(() => {
  helm?.stop();
  helm = undefined;
  document.body.replaceChildren();
  vi.useRealTimers();
});

/** Where the camera looks: the ship's bridge. */
const bridge = (sailor: Sailor) => new Vector3(...sailor.at()).setY(HELM_EYE);

interface View {
  camera: PerspectiveCamera;
  controls: ReturnType<typeof viewControls>;
  sailor: Sailor;
}
const viewControls = (camera: PerspectiveCamera) => ({
  target: new Vector3(0, 0, 0),
  mouseButtons: { LEFT: MOUSE.ROTATE, RIGHT: MOUSE.PAN },
  touches: { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN },
  enableDamping: true,
  // What's left of a drag turns the camera.
  update: vi.fn(() => {
    camera.position.x += 5;
    return true;
  }),
});

/** `again` takes the helm once more, with the view and the ship as they were left. */
function setup({
  bay,
  from,
  again,
  backOut = false,
}: { bay?: Bay; from?: Pose; again?: View; backOut?: boolean } = {}) {
  const canvas = document.createElement('canvas');
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600 }) as DOMRect;
  document.body.append(canvas);
  const camera = again?.camera ?? new PerspectiveCamera(42, 800 / 600, 0.1, 1000);
  const controls = again?.controls ?? viewControls(camera);
  if (!again) camera.position.set(0, 60, 120);
  camera.lookAt(controls.target);
  camera.updateMatrixWorld();
  const sailor = again?.sailor ?? createSailor(layout);
  if (from) sailor.put(from, () => undefined);
  const on = { dock: vi.fn(), docked: vi.fn(), leave: vi.fn(), read: vi.fn(), wake: vi.fn(), boost: vi.fn() };
  const world = new Scene();
  const ship = new Group().add(new Group());
  world.add(new Group().add(ship));
  const started = startHelm({
    canvas,
    camera,
    controls,
    layout,
    ship: sailor,
    risen: () => new Set(),
    bay,
    distance: HELM_AWAY,
    backOut,
    rise: bay ? helmRise('wide') : 0.5,
    reduced: () => reduced,
    locked: () => locked,
    lamp: {
      ship,
      world,
      renderer: { compile: vi.fn(), info: { programs: [] } } as never,
      palette,
    },
    ...on,
  });
  helm = started;
  let now = 0;
  /** Draws for this many ms, as the scene's loop does; the last answer. */
  const run = (ms: number) => {
    let moves = false;
    for (let time = 0; time < ms; time += FRAME) {
      now += FRAME;
      vi.advanceTimersByTime(FRAME);
      moves = started.step(now);
      sailor.step(FRAME, reduced);
      camera.lookAt(controls.target);
      camera.updateMatrixWorld();
    }
    return moves;
  };
  /** How bright the searchlight is. */
  const light = () => {
    let power = NaN;
    world.traverse((part) => {
      if (part instanceof SpotLight) power = part.intensity;
    });
    return power;
  };
  /** Leaves the helm, and draws on for this many ms. How far the ship went on each frame. */
  const leaveFor = (ms: number, follow = true) => {
    const coast = started.stop();
    helm = undefined;
    return Array.from({ length: Math.ceil(ms / FRAME) }, () => {
      now += FRAME;
      const [x, , z] = sailor.at();
      coast(now, follow);
      sailor.step(FRAME, reduced);
      return Math.hypot(sailor.at()[0] - x, sailor.at()[2] - z);
    });
  };
  return { canvas, camera, controls, sailor, run, light, leaveFor, helm: started, ...on };
}

const key = (type: 'keydown' | 'keyup', name: string, target: Element = document.body, init = {}) => {
  const code = name.length === 1 ? `Key${name.toUpperCase()}` : name;
  const event = new KeyboardEvent(type, { key: name, code, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};
const pointer = (type: string, canvas: Element, x: number, y: number, pointerId = 1, button = 0) => {
  canvas.dispatchEvent(
    Object.assign(new Event(type, { bubbles: true }), { clientX: x, clientY: y, button, pointerId }),
  );
};
const went = (from: Vec3, to: Vec3) => ({ x: to[0] - from[0], z: to[2] - from[2] });

describe('steering by keys', () => {
  // How far ahead it goes, and to the right.
  it.each([
    ['w', 1, 0],
    ['ArrowUp', 1, 0],
    ['d', 1, 1],
    ['ArrowRight', 1, 1],
    ['a', 1, -1],
    ['ArrowLeft', 1, -1],
    ['s', -1, 0],
    ['ArrowDown', -1, 0],
  ] as const)('%s sails from the bow until it is let go', (name, ahead, right) => {
    const { sailor, run, wake } = setup();
    const [start, heading] = [sailor.at(), sailor.heading()];
    key('keydown', name);
    expect(wake).toHaveBeenCalled();
    expect(run(800)).toBe(true);
    const { x, z } = went(start, sailor.at());
    const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
    expect((x * cos - z * sin) * ahead).toBeGreaterThan(2);
    const side = x * sin + z * cos;
    if (right) expect(side * right).toBeGreaterThan(1);
    else expect(Math.abs(side)).toBeLessThan(0.5);
    key('keyup', name);
    expect(run(5000)).toBe(false);
  });

  it('keeps arrows from scrolling the page, and leaves modified keys to the browser', () => {
    const { sailor, run } = setup();
    expect(key('keydown', 'ArrowDown').defaultPrevented).toBe(true);
    key('keyup', 'ArrowDown');
    const start = sailor.at();
    expect(key('keydown', 'd', document.body, { ctrlKey: true }).defaultPrevented).toBe(false);
    run(500);
    expect(sailor.at()).toEqual(start);
  });

  it.each(['input', 'textarea', 'select'])('never steers while a %s has focus', (tag) => {
    const { sailor, run, leave } = setup();
    const field = document.body.appendChild(document.createElement(tag));
    const start = sailor.at();
    for (const name of ['d', 'w', 'ArrowDown', 'e'])
      expect(key('keydown', name, field).defaultPrevented).toBe(false);
    run(500);
    expect(sailor.at()).toEqual(start);
    // Esc still leaves the helm from there, and nothing else happens.
    expect(key('keydown', 'Escape', field).defaultPrevented).toBe(true);
    expect(leave).toHaveBeenCalledOnce();
  });

  it('leaves arrows to the object list and the cards, where WASD still steers', () => {
    const { sailor, run } = setup();
    document.body.insertAdjacentHTML('beforeend', '<div role="toolbar"><button>pod</button></div>');
    const button = sure(document.querySelector('button'));
    const start = sailor.at();
    expect(key('keydown', 'ArrowRight', button).defaultPrevented).toBe(false);
    run(300);
    expect(sailor.at()).toEqual(start);
    key('keydown', 'd', button);
    run(300);
    expect(sailor.at()).not.toEqual(start);
  });

  it('stops for a field that takes focus, and for a window that loses it, with a key still down', () => {
    const { sailor, run } = setup();
    const field = document.body.appendChild(document.createElement('input'));
    for (const stop of [
      () => {
        field.focus();
      },
      () => window.dispatchEvent(new Event('blur')),
    ]) {
      key('keydown', 'd');
      run(300);
      stop();
      expect(run(4000)).toBe(false);
      const { 0: x } = sailor.at();
      run(300);
      expect(sailor.at()[0]).toBe(x);
      field.blur();
    }
  });

  it('takes focus out of the prompt when it starts and when the scene is pressed', () => {
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();
    const { canvas } = setup();
    expect(document.activeElement).not.toBe(field);
    field.focus();
    pointer('pointerdown', canvas, 10, 10);
    expect(document.activeElement).not.toBe(field);
  });

  it('leaves Esc to whoever used it first, and to a form', () => {
    const { leave } = setup();
    document.body.insertAdjacentHTML('beforeend', '<form><input /></form><p></p>');
    expect(key('keydown', 'Escape', sure(document.querySelector('form input'))).defaultPrevented).toBe(false);
    const list = document.querySelector('p') as Element;
    list.addEventListener('keydown', (event) => {
      event.preventDefault();
    });
    key('keydown', 'Escape', list);
    expect(leave).not.toHaveBeenCalled();
  });
});

describe('steering by holding', () => {
  it('sails toward a held pointer and says so, so letting go picks nothing', () => {
    const { canvas, sailor, run, helm: at } = setup();
    const start = sailor.at();
    pointer('pointerdown', canvas, 700, 560);
    expect(at.holding()).toBe(false);
    run(1500);
    expect(at.holding()).toBe(true);
    expect(went(start, sailor.at()).x).toBeGreaterThan(5);
    pointer('pointerup', canvas, 700, 560);
    expect(at.holding()).toBe(false);
    expect(run(4000)).toBe(false);
  });

  it('does nothing on a quick click', () => {
    const { canvas, sailor, run, helm: at } = setup();
    const start = sailor.at();
    pointer('pointerdown', canvas, 700, 560);
    run(60);
    expect(at.holding()).toBe(false);
    pointer('pointerup', canvas, 700, 560);
    run(1000);
    expect(sailor.at()).toEqual(start);
  });

  it('follows the pointer from the first move, and sails for the sky above the water too', () => {
    const { canvas, sailor, run, helm: at } = setup();
    pointer('pointerdown', canvas, 400, 300);
    pointer('pointermove', canvas, 20, 300);
    expect(at.holding()).toBe(true);
    const start = sailor.at();
    run(600);
    expect(went(start, sailor.at()).x).toBeLessThan(-1);
    pointer('pointermove', canvas, 400, 1);
    const middle = sailor.at();
    run(1200);
    expect(Math.hypot(...Object.values(went(middle, sailor.at())))).toBeGreaterThan(5);
  });

  it.each(['pointercancel', 'a second finger'])('stops on %s', (what) => {
    const { canvas, run, helm: at } = setup();
    pointer('pointerdown', canvas, 700, 560);
    run(500);
    if (what === 'pointercancel') pointer(what, canvas, 700, 560);
    else pointer('pointerdown', canvas, 300, 300, 2);
    expect(at.holding()).toBe(what !== 'pointercancel');
    expect(run(4000)).toBe(false);
  });
});

describe('docking', () => {
  const near = () => {
    const all = setup();
    const dock = sure(layout.docks.northeastern);
    // By hand to near the dock: ahead, turning toward it.
    for (let i = 0; i < 80 && all.dock.mock.lastCall?.[0] !== 'northeastern'; i++) {
      const [x, , z] = all.sailor.at();
      const way = Math.sin(Math.atan2(z - dock[2], dock[0] - x) - all.sailor.heading());
      const name = way > 0 ? 'a' : 'd';
      key('keydown', name);
      all.run(150);
      key('keyup', name);
    }
    expect(all.dock.mock.lastCall).toEqual(['northeastern']);
    return { ...all, at: dock };
  };

  it('parks at the dock in reach on E, and only then says it docked', () => {
    const { sailor, run, docked, at, helm: held } = near();
    expect(held.docking()).toBe(false);
    key('keydown', 'e');
    run(100);
    expect(docked).not.toHaveBeenCalled();
    // Nothing stops it on its way in, so the animals have to know (#340).
    expect(held.docking()).toBe(true);
    run(4000);
    expect(held.docking()).toBe(false);
    expect(sailor.at()).toEqual(at);
    expect(docked).toHaveBeenCalledExactlyOnceWith('northeastern');
  });

  it('gives the helm back when the visitor steers on the way in', () => {
    const { sailor, run, docked, helm: held, dock } = near();
    held.dock();
    run(100);
    key('keydown', 's');
    run(1500);
    key('keyup', 's');
    run(4000);
    expect(docked).not.toHaveBeenCalled();
    expect(sailor.at()).not.toEqual(layout.docks.northeastern);
    expect(dock.mock.calls.length).toBeGreaterThan(1);
  });

  it('steers from where the ship is by then, when it was taken on its way home', () => {
    const before = setup();
    before.sailor.go('northeastern', true);
    before.sailor.go(undefined);
    before.run(400);
    before.helm.stop();
    const { sailor, run } = setup({ again: before });
    const taken = sailor.at();
    run(500);
    const from = sailor.at();
    expect(Math.hypot(from[0] - taken[0], from[2] - taken[2])).toBeGreaterThan(5);
    key('keydown', 'w');
    run(FRAME);
    const { x, z } = went(from, sailor.at());
    expect(Math.hypot(x, z)).toBeLessThan(1);
    const start = sailor.at();
    run(800);
    expect(Math.hypot(went(start, sailor.at()).x, went(start, sailor.at()).z)).toBeGreaterThan(2);
  });

  it('does nothing on E with no dock in reach', () => {
    const { run, docked } = setup();
    key('keydown', 'e');
    run(3000);
    expect(docked).not.toHaveBeenCalled();
  });
});

describe('the camera', () => {
  /** How far the view is turned from straight along the bow, and how high it looks from. */
  const view = ({ camera, controls, sailor }: ReturnType<typeof setup>) => {
    const { x, y, z } = camera.position.clone().sub(controls.target);
    const off = Math.atan2(z, -x) - sailor.heading();
    return { off: Math.abs(Math.atan2(Math.sin(off), Math.cos(off))), rise: Math.atan2(y, Math.hypot(x, z)) };
  };

  it.each([
    [0, 60, 120],
    [90, 90, -10],
    [1, 200, 0],
    [-60, 10, -60],
  ])('goes behind the ship and looks along its bow, from %i, %i, %i', (x, y, z) => {
    const all = setup();
    all.camera.position.set(x, y, z);
    all.run(4000);
    expect(view(all).off).toBeLessThan(0.02);
    expect(view(all).rise).toBeCloseTo(0.5, 1);
    key('keydown', 'd');
    all.run(1500);
    key('keyup', 'd');
    all.run(5000);
    expect(view(all).off).toBeLessThan(0.02);
    expect(all.camera.position.distanceTo(all.controls.target)).toBeCloseTo(HELM_AWAY, 0);
    expect(all.controls.target.distanceTo(bridge(all.sailor))).toBeLessThan(0.1);
  });

  it.each([
    ['the right button', 'pointerup'],
    ['two fingers', 'pointerup'],
    ['the right button', 'blur'],
  ])('looks around with %s, and goes back behind the ship on %s', (what, end) => {
    const all = setup();
    const { canvas, camera, controls, run, helm: held } = all;
    run(3000);
    if (what === 'two fingers') pointer('pointerdown', canvas, 300, 300, 2);
    pointer('pointerdown', canvas, 400, 300, 1, what === 'two fingers' ? 0 : 2);
    // What OrbitControls does with the drag.
    camera.position
      .sub(controls.target)
      .applyAxisAngle(new Vector3(0, 1, 0), 1.2)
      .add(controls.target);
    key('keydown', 'w');
    run(500);
    expect(view(all).off).toBeCloseTo(1.2, 1);
    key('keyup', 'w');
    expect(held.holding()).toBe(false);
    if (end === 'blur') window.dispatchEvent(new Event('blur'));
    else {
      pointer(end, canvas, 400, 300, 1, 2);
      if (what === 'two fingers') pointer(end, canvas, 300, 300, 2);
    }
    run(4000);
    expect(view(all).off).toBeLessThan(0.02);
  });

  it.each([
    [true, HELM_AWAY],
    // Zoomed in by hand it stays there.
    [false, 9],
  ])('backs out when it comes from the booth: %s (#344)', (backOut, far) => {
    const all = setup({ backOut });
    all.camera.position.set(1, 1, 9);
    all.controls.target.set(0, 0, 0);
    all.run(5000);
    expect(Math.abs(all.camera.position.distanceTo(all.controls.target) - far)).toBeLessThan(1);
  });

  it('comes closer while the shore is behind it, stays over the land, and goes back out', () => {
    const bay = bayOf(layout);
    const angle = 1.8;
    const at = bay.at(angle, bay.rim(angle) - 8);
    const inward = Math.atan2(-(bay.middle[1] - at[2]), bay.middle[0] - at[0]);
    const { camera, controls, run } = setup({ bay, from: { at, heading: inward } });
    run(4000);
    const { x, y, z } = camera.position;
    expect(y).toBeGreaterThan(bay.ground(x, z) + 1.9);
    expect(camera.position.distanceTo(controls.target)).toBeLessThan(44);
    expect(run(FRAME)).toBe(false);
    key('keydown', 'w');
    run(5000);
    key('keyup', 'w');
    run(4000);
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(HELM_AWAY, 0);
  });

  it('is as far away as ever when the helm is taken again with the shore behind it', () => {
    const bay = bayOf(layout);
    const at = bay.at(1.8, bay.rim(1.8) - 8);
    const heading = Math.atan2(-(bay.middle[1] - at[2]), bay.middle[0] - at[0]);
    let view = setup({ bay, from: { at, heading } });
    view.run(4000);
    const near = view.camera.position.distanceTo(view.controls.target);
    for (let i = 0; i < 3; i++) {
      view.helm.stop();
      view = setup({ bay, again: view });
      const before = view.camera.position.clone();
      view.run(FRAME * 2);
      expect(view.camera.position.distanceTo(before)).toBeLessThan(0.5);
      view.run(3000);
    }
    expect(view.camera.position.distanceTo(view.controls.target)).toBeCloseTo(near, 0);
    key('keydown', 'w');
    view.run(5000);
    key('keyup', 'w');
    view.run(4000);
    expect(view.camera.position.distanceTo(view.controls.target)).toBeCloseTo(HELM_AWAY, 0);
  });

  it('leaves the zoom to the visitor once it is there', () => {
    const { camera, controls, run } = setup();
    run(3000);
    camera.position.sub(controls.target).multiplyScalar(2).add(controls.target);
    run(1000);
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(HELM_AWAY * 2, 0);
  });

  it('stops coming closer once two fingers zoom', () => {
    const { canvas, camera, controls, run } = setup();
    run(200);
    pointer('pointerdown', canvas, 300, 300, 1);
    pointer('pointerdown', canvas, 500, 300, 2);
    const before = camera.position.distanceTo(controls.target);
    expect(before).toBeGreaterThan(60);
    run(1000);
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(before, 1);
  });

  it('is there at once under reduced motion, where the ship still sails', () => {
    reduced = true;
    const { camera, controls, sailor, run } = setup();
    run(FRAME);
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(HELM_AWAY);
    const start = sailor.at();
    key('keydown', 'd');
    run(500);
    expect(sailor.at()).not.toEqual(start);
    expect(controls.target.distanceTo(bridge(sailor))).toBeCloseTo(0);
  });

  it('turns in steps under reduced motion, never along with the ship', () => {
    reduced = true;
    const all = setup();
    all.run(FRAME);
    expect(view(all).off).toBeLessThan(0.02);
    key('keydown', 'd');
    let turns = 0;
    let before = all.camera.position.clone().sub(all.controls.target);
    for (let i = 0; i < 120; i++) {
      all.run(FRAME);
      const now = all.camera.position.clone().sub(all.controls.target);
      if (now.distanceTo(before) > 0.01) turns++;
      before = now;
      expect(view(all).off).toBeLessThan(Math.PI / 4 + 0.1);
    }
    expect(turns).toBeGreaterThan(0);
    expect(turns).toBeLessThan(6);
    key('keyup', 'd');
    all.run(5000);
    expect(view(all).off).toBeLessThan(0.02);
  });

  it('spends what is left of a drag, which would push the view off the bow', () => {
    const { camera, controls, helm: at } = setup();
    expect(controls.update).toHaveBeenCalledOnce();
    expect(controls.enableDamping).toBe(false);
    expect(camera.position.toArray()).toEqual([0, 60, 120]);
    at.stop();
    expect(controls.enableDamping).toBe(true);
  });

  it.each([false, true])(
    'coasts to rest once the helm is left, as after a key (boosted: %s) (#387)',
    (boosted) => {
      const sail = () => {
        const at = setup();
        if (boosted) key('keydown', 'Shift', document.body, { code: 'ShiftLeft' });
        key('keydown', 'w');
        at.run(800);
        return at;
      };
      const usual = sail();
      const from = usual.sailor.at();
      key('keyup', 'w');
      if (boosted) key('keyup', 'Shift', document.body, { code: 'ShiftLeft' });
      usual.run(5000);
      const far = went(from, usual.sailor.at());
      usual.helm.stop();

      const { sailor, camera, controls, leaveFor } = sail();
      const start = sailor.at();
      const view = camera.position.clone().sub(controls.target);
      const steps = leaveFor(5000);
      expect(steps[0]).toBeGreaterThan(0.05);
      // Slower on every frame, and never in one go.
      for (const [i, step] of steps.slice(1).entries())
        expect(step).toBeLessThanOrEqual((steps[i] ?? 0) + 1e-9);
      expect(steps.at(-1)).toBe(0);
      const coasted = went(start, sailor.at());
      expect(coasted.x).toBeCloseTo(far.x, 1);
      expect(coasted.z).toBeCloseTo(far.z, 1);
      // The camera went along.
      expect(camera.position.clone().sub(controls.target).distanceTo(view)).toBeLessThan(1e-6);
    },
  );

  it('coasts without the camera when that has somewhere to be (#387)', () => {
    const { sailor, camera, run, leaveFor } = setup();
    key('keydown', 'w');
    run(800);
    const [start, seen] = [sailor.at(), camera.position.clone()];
    leaveFor(1000, false);
    expect(sailor.at()).not.toEqual(start);
    expect(camera.position).toEqual(seen);
  });

  it('leaves the ship to whoever has it next, and goes on from its speed when taken again (#387)', () => {
    const first = setup();
    key('keydown', 'w');
    first.run(800);
    first.leaveFor(100);
    const again = setup({ again: first });
    const start = again.sailor.at();
    again.run(100);
    expect(again.sailor.at()).not.toEqual(start);
    // Put somewhere else, it stays there.
    const coast = again.helm.stop();
    const elsewhere: Pose = { at: [40, 0, 40], heading: 0 };
    again.sailor.put(elsewhere, () => undefined);
    expect(coast(1e4, true)).toBe(false);
    expect(again.sailor.at()).toBe(elsewhere.at);
  });

  it('gives the drags back after the helm is left', () => {
    const { controls, helm: at, sailor, run } = setup();
    expect(controls.mouseButtons.LEFT).not.toBe(MOUSE.ROTATE);
    expect(controls.mouseButtons.RIGHT).toBe(MOUSE.ROTATE);
    expect(controls.touches).toEqual({ ONE: null, TWO: TOUCH.DOLLY_ROTATE });
    at.stop();
    expect(controls.mouseButtons).toEqual({ LEFT: MOUSE.ROTATE, RIGHT: MOUSE.PAN });
    expect(controls.touches).toEqual({ ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN });
    const start = sailor.at();
    key('keydown', 'd');
    run(300);
    expect(sailor.at()).toEqual(start);
  });
});

describe('boosting', () => {
  const shift = (type: 'keydown' | 'keyup', code = 'ShiftLeft', init = {}) => {
    const event = new KeyboardEvent(type, {
      key: 'Shift',
      code,
      shiftKey: type === 'keydown',
      bubbles: true,
      ...init,
    });
    document.body.dispatchEvent(event);
  };
  /** How far it goes in this long. */
  const sails = ({ sailor, run }: ReturnType<typeof setup>, ms: number) => {
    const from = sailor.at();
    run(ms);
    const { x, z } = went(from, sailor.at());
    return Math.hypot(x, z);
  };

  it('sails faster with Shift held', () => {
    const usual = setup();
    key('keydown', 'w');
    const slow = sails(usual, 500);
    usual.helm.stop();
    const all = setup();
    key('keydown', 'w');
    shift('keydown');
    expect(all.boost).toHaveBeenLastCalledWith(true);
    expect(sails(all, 500)).toBeGreaterThan(slow * 1.4);
    shift('keyup');
    expect(all.boost).toHaveBeenLastCalledWith(false);
  });

  it.each(['Shift', 'the button'])('sails on ahead with %s alone, until it is let go', (what) => {
    const all = setup();
    const { sailor, helm: at, run } = all;
    const [start, heading] = [sailor.at(), sailor.heading()];
    const hold = (on: boolean) => {
      if (what === 'Shift') shift(on ? 'keydown' : 'keyup');
      else at.boost(on);
    };
    hold(true);
    expect(run(600)).toBe(true);
    const { x, z } = went(start, sailor.at());
    expect(x * Math.cos(heading) - z * Math.sin(heading)).toBeGreaterThan(5);
    hold(false);
    expect(run(5000)).toBe(false);
  });

  it('keeps going with one of the two let go, and ends when the window or the prompt takes over', () => {
    const { helm: at, boost } = setup();
    shift('keydown');
    at.boost(true);
    shift('keyup');
    expect(boost).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('blur'));
    expect(boost).toHaveBeenLastCalledWith(false);
    shift('keydown');
    document.body.appendChild(document.createElement('input')).focus();
    expect(boost).toHaveBeenLastCalledWith(false);
  });

  it.each([
    ['Shift', { shiftKey: true }, MOUSE.PAN],
    ['nothing', {}, MOUSE.ROTATE],
  ])('leaves the right button to turn the view with %s held', (_, held, action) => {
    const { canvas, controls } = setup();
    // OrbitControls listens first, and swaps turning for panning while Shift is down.
    canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { button: 2, pointerId: 1, ...held }));
    expect(controls.mouseButtons.RIGHT).toBe(action);
  });

  it('turns the view by the pointer that holds the button, and back once it lets go', () => {
    const { camera, controls, helm: at, run } = setup();
    run(5000);
    const view = () => {
      const { x, z } = camera.position.clone().sub(controls.target);
      return Math.atan2(x, z);
    };
    const [start, far] = [view(), camera.position.distanceTo(controls.target)];
    at.look({ x: 400, y: 300 });
    expect(view()).toBeCloseTo(start);
    at.look({ x: 500, y: 300 });
    run(500);
    // A third of the canvas's height is a third of a turn's half.
    expect(Math.abs(Math.sin(view() - start))).toBeCloseTo(Math.sin((2 * Math.PI * 100) / 600), 1);
    expect(camera.position.distanceTo(controls.target)).toBeCloseTo(far, 1);
    at.look({ x: 500, y: 99999 });
    expect(camera.position.y).toBeGreaterThan(controls.target.y);
    at.look();
    run(5000);
    expect(view()).toBeCloseTo(start, 1);
  });

  it('is not for Shift+Tab, or for a capital letter in the prompt', () => {
    const { boost } = setup();
    shift('keydown');
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', shiftKey: true, bubbles: true }),
    );
    expect(boost).toHaveBeenLastCalledWith(false);
    shift('keydown', 'ShiftLeft', { repeat: true });
    expect(boost).toHaveBeenCalledTimes(2);
    const prompt = document.body.appendChild(document.createElement('input'));
    prompt.focus();
    prompt.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', code: 'ShiftLeft', bubbles: true }));
    expect(boost).toHaveBeenCalledTimes(2);
  });

  it('gives way to the dock, though it is still held', () => {
    // Just off northeastern's dock.
    const [x, , z] = layout.docks.northeastern ?? [0, 0, 0];
    const { run, dock, docked, boost } = setup({ from: { at: [x, 0, z + 6], heading: 0 } });
    run(FRAME);
    expect(dock.mock.lastCall?.[0]).toBeDefined();
    shift('keydown');
    key('keydown', 'e');
    expect(boost).toHaveBeenLastCalledWith(false);
    run(8000);
    expect(docked).toHaveBeenCalled();
  });
});

describe('by the bottle', () => {
  const bay = bayOf(layout);
  const { near } = bay.finds.bottle;

  it('reads its message with E, and moves nowhere', () => {
    const { run, dock, read, sailor, helm: at } = setup({ bay, from: { at: near, heading: 1 } });
    run(100);
    expect(dock).toHaveBeenLastCalledWith('bottle');
    key('keydown', 'e');
    expect(read).toHaveBeenCalledOnce();
    expect(at.docking()).toBe(false);
    run(500);
    expect(sailor.at()).toEqual(near);
  });

  it('has nothing to read out of reach, or while the connection is lost', () => {
    const { run, dock, read, sailor } = setup({ bay, from: { at: near, heading: 1 } });
    run(100);
    locked = true;
    key('keydown', 'e');
    locked = false;
    sailor.put({ at: bay.finds.wreck.near, heading: 0 }, () => undefined);
    run(100);
    expect(dock).toHaveBeenLastCalledWith(undefined);
    key('keydown', 'e');
    expect(read).not.toHaveBeenCalled();
  });
});

describe('while the connection is lost', () => {
  const [w, up, left] = ['w', 'ArrowUp', 'ArrowLeft'];
  /** Where the ship is after this long. */
  const still = ({ run, sailor }: ReturnType<typeof setup>, ms = 1500) => {
    const [at, heading] = [sailor.at(), sailor.heading()];
    run(ms);
    expect(sailor.at()).toEqual(at);
    expect(sailor.heading()).toBe(heading);
  };

  it.each([w, up, left, 'd', 's'])('takes no %s, held from before or pressed then', (name) => {
    const scene = setup();
    key('keydown', name);
    scene.run(500);
    locked = true;
    still(scene);
    key('keyup', name);
    key('keydown', name);
    still(scene);
  });

  it('takes no Shift, no Boost, and no E', () => {
    const scene = setup();
    scene.sailor.put({ at: sure(layout.docks.mumbai), heading: 0 }, () => undefined);
    scene.run(50);
    expect(scene.dock).toHaveBeenLastCalledWith('mumbai');
    key('keydown', 'Shift');
    scene.run(200);
    expect(scene.boost).toHaveBeenLastCalledWith(true);
    locked = true;
    scene.run(50);
    expect(scene.boost).toHaveBeenLastCalledWith(false);
    scene.boost.mockClear();
    key('keyup', 'Shift');
    key('keydown', 'Shift');
    scene.helm.boost(true);
    key('keydown', 'e');
    scene.helm.dock();
    still(scene);
    expect(scene.boost).not.toHaveBeenCalled();
    expect(scene.helm.docking()).toBe(false);
    expect(scene.dock).toHaveBeenLastCalledWith(undefined);
  });

  it('takes no pointer, held from before or pressed then', () => {
    const scene = setup();
    pointer('pointerdown', scene.canvas, 400, 200);
    scene.run(600);
    locked = true;
    still(scene);
    pointer('pointermove', scene.canvas, 500, 200);
    still(scene);
    pointer('pointerup', scene.canvas, 500, 200);
    pointer('pointerdown', scene.canvas, 400, 200);
    pointer('pointermove', scene.canvas, 300, 200);
    still(scene);
    locked = false;
    still(scene);
    pointer('pointerup', scene.canvas, 300, 200);
    pointer('pointerdown', scene.canvas, 400, 200);
    const at = scene.sailor.at();
    scene.run(800);
    expect(scene.sailor.at()).not.toEqual(at);
  });

  it('leaves the ship and the camera to whoever carries them, and sails on from there', () => {
    const { run, sailor, camera } = setup();
    key('keydown', w);
    run(1000);
    locked = true;
    run(50);
    const eye = camera.position.clone();
    const there: Pose = { at: [60, 0, 60], heading: 1 };
    sailor.put(there, () => undefined);
    run(1000);
    expect(camera.position.distanceTo(eye)).toBe(0);
    expect(sailor.at()).toEqual(there.at);
    locked = false;
    // Still held: it counts again only once it's pressed anew.
    key('keydown', w, document.body, { repeat: true });
    run(1000);
    expect(sailor.at()).toEqual(there.at);
    key('keyup', w);
    key('keydown', w);
    run(1000);
    expect(went(there.at, sailor.at()).x).toBeGreaterThan(3);
  });

  it('still tells the scene about Esc, which skips to the end', () => {
    const { leave } = setup();
    locked = true;
    expect(key('keydown', 'Escape').defaultPrevented).toBe(true);
    expect(leave).toHaveBeenCalledOnce();
  });
});

describe('the searchlight', () => {
  const hidden = (canvas: Element) => canvas.classList.contains('cursor-none!');

  it('shines while the pointer steers, in place of the cursor', () => {
    const { canvas, run, light } = setup();
    pointer('pointerdown', canvas, 600, 300);
    run(500);
    expect(light()).toBeGreaterThan(0);
    expect(hidden(canvas)).toBe(true);
    pointer('pointerup', canvas, 600, 300);
    run(500);
    expect(light()).toBe(0);
    expect(hidden(canvas)).toBe(false);
  });

  it('never flashes for a click, and stays dark for the keys', () => {
    const { canvas, run, light } = setup();
    pointer('pointerdown', canvas, 600, 300);
    run(100);
    expect(light()).toBe(0);
    pointer('pointerup', canvas, 600, 300);
    run(300);
    expect(light()).toBe(0);
    key('keydown', 'w');
    run(300);
    expect(light()).toBe(0);
    expect(hidden(canvas)).toBe(false);
  });

  it('goes out for two fingers, and gives the cursor back when the helm is left', () => {
    const { canvas, run, light, helm: started } = setup();
    pointer('pointerdown', canvas, 600, 300);
    run(500);
    pointer('pointerdown', canvas, 300, 300, 2);
    run(500);
    expect(light()).toBe(0);
    pointer('pointerup', canvas, 300, 300, 2);
    pointer('pointerup', canvas, 600, 300);
    pointer('pointerdown', canvas, 600, 300);
    run(500);
    expect(hidden(canvas)).toBe(true);
    started.stop();
    expect(hidden(canvas)).toBe(false);
    expect(light()).toBeNaN();
  });
});
