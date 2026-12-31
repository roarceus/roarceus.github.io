// @vitest-environment happy-dom
import {
  Color,
  Fog,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
} from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { bayOf } from '@/lib/scene/bay';
import type { SceneLayout } from '@/lib/scene/layout';
import { createSailor } from '@/lib/scene/sail';
import { ENDINGS } from '@/lib/scene/signal';
import { LAYOUTS } from '@/lib/scene/test-harbor';

import { HELM_AWAY } from './camera';
import { raiseSignal, type LostSignal } from './signal';
import { CLEAR, type Warning } from './SignalWarning';

const [[, layout]] = LAYOUTS as [[string, SceneLayout]];
const bay = bayOf(layout);
const FRAME = 1000 / 30;

let made: LostSignal | undefined;
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  made?.dispose();
  made = undefined;
  document.body.replaceChildren();
  vi.useRealTimers();
});

function setup({ whale = true } = {}) {
  const box = document.body.appendChild(document.createElement('div'));
  const canvas = box.appendChild(document.createElement('canvas'));
  const scene = new Scene();
  scene.fog = new Fog('#112233', 120, 300);
  const cluster = new Group();
  const sailor = createSailor(layout);
  const lamps = [new Object3D(), new Object3D()];
  const ship = { ...sailor, hull: new Group(), lamps };
  const storm = { value: 0 };
  const sun = new Mesh(undefined, new MeshBasicMaterial({ transparent: true, opacity: 0.6 }));
  sun.position.y = 1;
  const glow = new Mesh(undefined, new MeshBasicMaterial({ transparent: true, opacity: 0.5 }));
  const [carry, splash, hold] = [vi.fn(), vi.fn(), vi.fn()];
  const camera = new PerspectiveCamera();
  const controls = { target: new Vector3() };
  const on = { lock: vi.fn(), wake: vi.fn() };
  const state = { reduced: false, homing: false, warning: CLEAR, said: [] as string[] };
  const signal = raiseSignal({
    bay: {
      plan: { ...bay, movers: () => [], air: { hold } },
      sky: new Group().add(sun, glow),
      life: () => (whale ? ({ carry, splash } as never) : undefined),
    },
    objects: { scene, cluster, sea: { storm }, ship } as never,
    layout,
    camera,
    controls,
    canvas,
    distance: HELM_AWAY,
    rise: 0.3,
    pilot: () => undefined,
    reduced: () => state.reduced,
    homing: () => state.homing,
    show: (warning: Warning) => {
      if (warning.note && warning.note !== state.warning.note) state.said.push(warning.note);
      state.warning = warning;
    },
    ...on,
  });
  made = signal;
  let now = 0;
  const run = (seconds: number) => {
    let moves = false;
    for (let time = 0; time < seconds * 1000; time += FRAME) {
      now += FRAME;
      vi.advanceTimersByTime(FRAME);
      moves = signal.step(now);
      ship.hull.rotation.set(0, 0, 0);
      ship.hull.position.set(0, 0, 0);
      signal.weather();
    }
    return moves;
  };
  /** Past the buoys, and into this phase. */
  const into = (phase: 'losing' | 'lost' | 'beam' | 'ride', ending: 'beam' | 'ride' = 'beam') => {
    signal.test.next(phase === 'ride' ? 'ride' : ending);
    signal.test.put(5);
    run(3);
    for (let i = 0; i < 1000 && signal.test.state().phase !== phase; i++) run(FRAME / 1000);
    run(1.5);
    expect(signal.test.state().phase).toBe(phase);
  };
  const css = (name: string) => Number(box.style.getPropertyValue(name) || 0);
  const past = () => {
    const [x, , z] = sailor.at();
    return signal.plan.past(x, z);
  };
  /** The harbor as it was, and the ship in the bay's open water. */
  const wellAgain = () => {
    expect([css('--storm'), css('--dark'), css('--warm')]).toEqual([0, 0, 0]);
    expect(scene.fog).toMatchObject({ near: 120, far: 300 });
    expect((scene.fog as Fog).color.equals(new Color('#112233'))).toBe(true);
    expect([sun.position.y, sun.material.opacity, glow.material.opacity]).toEqual([1, 0.6, 0.5]);
    // It may still fade in.
    expect(document.documentElement.dataset.connection).not.toBe('lost');
    expect(storm.value).toBe(0);
    expect(lamps.every(({ visible }) => visible)).toBe(true);
    expect(signal.locked()).toBe(false);
    expect(cluster.children.every(({ visible }) => !visible)).toBe(true);
    expect(state.warning).toMatchObject({ losing: false, dark: false, error: 0 });
    const [x, , z] = sailor.at();
    expect(past()).toBeLessThan(0);
    expect(bay.room(x, z)).toBeGreaterThan(6);
  };
  return {
    hold,
    cluster,
    signal,
    run,
    into,
    css,
    past,
    wellAgain,
    scene,
    sailor,
    camera,
    state,
    carry,
    splash,
    storm,
    sun,
    glow,
    box,
    ...on,
  };
}

describe('losing the connection', () => {
  it('brings bad weather with the countdown, and good weather with the way home', () => {
    const { into, run, css, state, scene, storm, sun, glow, signal, wellAgain, lock } = setup();
    into('losing');
    run(3);
    expect(state.warning).toMatchObject({ losing: true, homeward: false });
    expect(css('--storm')).toBeGreaterThan(0.5);
    expect(storm.value).toBeCloseTo(css('--storm'), 2);
    expect((scene.fog as Fog).far).toBeLessThan(250);
    expect(glow.material.opacity).toBeLessThan(0.3);
    // The sun goes down as the seconds do, and comes up again.
    const { left, phase } = signal.state();
    expect(phase).toBe('losing');
    expect(sun.position.y).toBeCloseTo(1 - 38 * (1 - left / 10), 1);
    expect(sun.material.opacity).toBe(0.6);
    state.homing = true;
    run(1);
    expect(state.warning.homeward).toBe(true);
    run(5);
    expect(state.said).toEqual(['Connection to sohan-cluster restored']);
    expect(lock).not.toHaveBeenCalled();
    signal.test.put(-60);
    run(3);
    wellAgain();
  });

  it.each([
    ['beam', 'The lighthouse found you. Reconnected to sohan-cluster'],
    ['ride', 'A whale carried you back. Reconnected to sohan-cluster'],
  ] as const)('ends with the %s, which locks the helm until the ship is back', (ending, words) => {
    const { into, run, state, wellAgain, lock, carry, splash } = setup();
    into('lost', ending);
    expect(lock.mock.calls).toEqual([[true]]);
    expect(state.warning).toMatchObject({ dark: true, error: 2 });
    run(ENDINGS[ending].lost + ENDINGS[ending].back + 1);
    expect(lock.mock.calls).toEqual([[true], [false]]);
    expect(state.said).toEqual([words]);
    wellAgain();
    // The whale swims off, with a splash.
    expect(splash).toHaveBeenCalledTimes(ending === 'ride' ? 1 : 0);
    if (ending === 'ride') expect(carry).toHaveBeenLastCalledWith();
    run(5);
    expect(state.warning.note).toBe('');
  });

  it('has no whale to call before the animals are there', () => {
    const { signal, into, run, state } = setup({ whale: false });
    into('lost', 'ride');
    expect(signal.test.state().ending).toBe('beam');
    run(10);
    expect(state.said).toHaveLength(1);
  });

  it('with motion off is the words and a cut, with no weather', () => {
    const { signal, run, css, state, scene, wellAgain } = setup();
    state.reduced = true;
    signal.test.put(5);
    for (let i = 0; i < 100; i++) {
      run(0.1);
      expect(css('--storm')).toBe(0);
      expect((scene.fog as Fog).far).toBe(300);
    }
    run(1);
    expect(css('--dark')).toBe(1);
    run(4.2);
    expect(state.said).toEqual(['Reconnected to sohan-cluster']);
    wellAgain();
  });
});

describe('leaving midway', () => {
  const PHASES = ['lost', 'beam', 'ride'] as const;

  it.each(PHASES)('skips to the end from %s, with the ship in open water', (phase) => {
    const { signal, into, wellAgain, state, lock, run } = setup();
    into(phase);
    expect(signal.skip()).toBe(true);
    expect(signal.locked()).toBe(false);
    expect(lock).toHaveBeenLastCalledWith(false);
    expect(state.said.at(-1)).toBe('Reconnected to sohan-cluster');
    run(FRAME / 1000);
    wellAgain();
    expect(signal.skip()).toBe(false);
  });

  it.each(PHASES)('does so for Esc in %s, which is then used up', (phase) => {
    const { into, run, wellAgain } = setup();
    const esc = () => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(esc()).toBe(false);
    into(phase);
    expect(esc()).toBe(true);
    run(FRAME / 1000);
    wellAgain();
    expect(esc()).toBe(false);
  });

  it.each(PHASES)('cuts to the end when motion is paused in %s', (phase) => {
    const { into, run, state, wellAgain } = setup();
    into(phase);
    state.reduced = true;
    run(0.1);
    wellAgain();
  });

  it.each(['losing', ...PHASES] as const)('leaves nothing behind when the scene goes in %s', (phase) => {
    const { signal, into, box, scene, state } = setup();
    into(phase);
    signal.dispose();
    expect(box.getAttribute('style') ?? '').toBe('');
    expect(document.documentElement.dataset.connection).toBeUndefined();
    expect(scene.fog).toMatchObject({ near: 120, far: 300 });
    expect(state.warning).toEqual(CLEAR);
    vi.advanceTimersByTime(10_000);
    expect(state.warning).toEqual(CLEAR);
  });

  it('takes the storm along when a pod hides the harbor before it cleared', () => {
    const { signal, into, run, cluster, scene, storm, sun, glow, css } = setup();
    into('losing');
    run(5);
    expect(storm.value).toBeGreaterThan(0.6);
    cluster.visible = false;
    run(FRAME / 1000);
    expect([storm.value, css('--storm')]).toEqual([0, 0]);
    expect([sun.position.y, glow.material.opacity]).toEqual([1, 0.5]);
    expect(scene.fog).toMatchObject({ near: 120, far: 300 });
    signal.test.put(-60);
    run(3);
    cluster.visible = true;
    run(2);
    expect([sun.position.y, glow.material.opacity]).toEqual([1, 0.5]);
  });

  it.each(PHASES)('leaves only the harbor on the page in %s, and gives the focus back after it', (phase) => {
    const { signal, into, state, sun } = setup();
    const field = document.body.appendChild(document.createElement('input'));
    const page = document.documentElement.dataset;
    into('losing');
    field.focus();
    expect(page.connection).toBeUndefined();
    into(phase);
    expect(page.connection).toBe('lost');
    expect(sun.position.y).toBe(-37);
    // It says who found the ship once it's back, with the rest of the page.
    expect(state.warning.note).toBe('');
    // What a browser does with what hides.
    field.blur();
    signal.skip();
    // It fades in, and can be used at once.
    expect(page.connection).toBe('back');
    expect(document.activeElement).toBe(field);
    vi.advanceTimersByTime(1000);
    expect(page.connection).toBeUndefined();
  });

  it('fades the page out with the picture first, where nothing can be reached any more (#410)', () => {
    const { signal, run } = setup();
    const page = document.documentElement.dataset;
    const main = document.body.appendChild(document.createElement('main'));
    const box = main.appendChild(document.createElement('div'));
    const [, nav, says] = ['canvas', 'nav', 'p'].map((tag) => box.appendChild(document.createElement(tag)));
    says?.setAttribute('data-signal', '');
    const parts = [nav, main.appendChild(document.createElement('footer'))];
    signal.test.next('beam');
    signal.test.put(5);
    for (let i = 0; i < 1000 && signal.test.state().phase !== 'lost'; i++) run(FRAME / 1000);
    expect(page.connection).toBe('fading');
    expect(parts.map((part) => part?.inert)).toEqual([true, true]);
    expect(says?.inert).toBeFalsy();
    run(0.6);
    expect(page.connection).toBe('lost');
    signal.skip();
    expect(parts.map((part) => part?.inert)).toEqual([false, false]);
    main.remove();
  });

  it('shows the page at once with motion off', () => {
    const { signal, into, state } = setup();
    into('lost');
    state.reduced = true;
    signal.skip();
    expect(document.documentElement.dataset.connection).toBeUndefined();
  });

  it('takes one long frame, as after a hidden tab, for half a second', () => {
    const { signal, into } = setup();
    into('losing');
    const { left } = signal.test.state();
    signal.step(1e9);
    expect(signal.test.state().left).toBeCloseTo(left - 0.5, 1);
  });
});

describe('the ride', () => {
  it('is one straight line to the lighthouse, with the whale under the ship', () => {
    const { into, run, sailor, carry, signal } = setup();
    into('ride');
    const from = sailor.at();
    const heading = sailor.heading();
    for (let i = 0; i < 60; i++) {
      run(0.1);
      const at = sailor.at();
      const [dx, dz] = [at[0] - from[0], at[2] - from[2]];
      const aside = Math.abs(dx * Math.sin(heading) + dz * Math.cos(heading));
      expect(aside).toBeLessThan(0.6);
      expect(sailor.heading()).toBeCloseTo(heading, 1);
      expect(carry.mock.lastCall?.[0]).toMatchObject({ at });
    }
    expect(signal.locked()).toBe(true);
  });

  it('holds the breeze until the connection is back, and lets go of it at the end (#371)', () => {
    const { signal, into, run, hold } = setup();
    into('ride', 'ride');
    // The storm is over long before the whale is home.
    run(4);
    expect(signal.test.state().phase).toBe('ride');
    expect(hold).toHaveBeenLastCalledWith(true);
    run(8);
    expect(signal.test.state().phase).toBe('clear');
    expect(hold).toHaveBeenLastCalledWith(false);
    into('losing');
    signal.dispose();
    expect(hold).toHaveBeenLastCalledWith(false);
  });
});
