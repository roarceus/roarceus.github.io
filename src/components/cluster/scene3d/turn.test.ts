// @vitest-environment happy-dom
import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { sceneLayout } from '@/lib/scene/layout';
import { SNAPSHOT } from '@/lib/scene/test-harbor';
import { planTurn } from '@/lib/scene/turn';
import { $panelOpen, closePanel } from '@/lib/state/panel';
import { $intro } from '@/lib/state/scene';

import { homeView, setLens } from './camera';
import { startTurn } from './turn';

const LAYOUT = sceneLayout(SNAPSHOT);
const BOX = { width: 1280, height: 800 };
const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const WORDS = Object.fromEntries(
  LAYOUT.nodes.map(({ name }) => [name, { name: `The ${name}`, line: `About ${name}, 2016 to 2020` }]),
);
const page = document.documentElement;
const skip = () => document.querySelector<HTMLButtonElement>('[data-turn-skip]');
const words = () => document.querySelector('[data-turn-words]');

function start(still = false) {
  const slot = document.body.appendChild(document.createElement('div'));
  const camera = new PerspectiveCamera();
  setLens(camera, BOX.width / BOX.height, 'wide');
  const home = homeView(
    LAYOUT.controlPlane.position,
    LAYOUT.nodes[0]?.position ?? LAYOUT.ship,
    BOX,
    NONE,
    'wide',
  );
  camera.position.copy(home.position);
  camera.lookAt(home.target);
  camera.updateMatrixWorld();
  const glare = { value: 1 };
  const [beam, expose, done] = [vi.fn(), vi.fn(), vi.fn()];
  $intro.set('turn');
  const turn = startTurn({
    slot,
    camera,
    layout: LAYOUT,
    words: WORDS,
    home,
    upright: false,
    still,
    beam,
    expose,
    glare,
    done,
  });
  let now = 1000;
  /** Draws frames for so many seconds; returns the camera's way in each, as it's drawn. */
  const play = (seconds: number, frame = 1 / 30) => {
    const looks: { at: Vector3; way: Vector3; zoom: number }[] = [];
    for (let t = 0; t < seconds; t += frame) {
      now += frame * 1000;
      vi.advanceTimersByTime(frame * 1000);
      const back = turn.frame(now);
      camera.updateMatrixWorld();
      looks.push({
        at: camera.position.clone(),
        way: camera.getWorldDirection(new Vector3()),
        zoom: camera.zoom,
      });
      back();
    }
    return looks;
  };
  return { camera, turn, beam, expose, glare, done, play, home, slot };
}

let running: ReturnType<typeof start> | undefined;
const begin = (still = false) => (running = start(still));

beforeEach(() => {
  vi.useFakeTimers();
  const heading = document.createElement('h1');
  heading.id = 'cluster-heading';
  heading.tabIndex = -1;
  const under = document.createElement('button');
  under.id = 'under';
  document.body.replaceChildren(heading, under);
  closePanel();
});
afterEach(() => {
  running?.turn.dispose();
  running = undefined;
  $intro.set(undefined);
  vi.useRealTimers();
});

describe('the turn of the light (#362)', () => {
  it('starts at home, goes around, and ends there, with everything put back', () => {
    const { camera, play, home, done, expose } = begin();
    const looks = play(17);
    expect(looks[0]?.at.distanceTo(home.position)).toBeLessThan(0.5);
    // Never further than a step from the last frame, but it does go around.
    looks.forEach(({ at }, i) => {
      expect(at.distanceTo(looks[i - 1]?.at ?? at)).toBeLessThan(6);
    });
    expect(Math.max(...looks.map(({ way }) => way.z))).toBeGreaterThan(0.8);
    expect(done).toHaveBeenCalledOnce();
    expect(camera.position.equals(home.position)).toBe(true);
    expect(camera.zoom).toBe(1);
    expect(expose.mock.lastCall).toEqual([0]);
    expect(page.dataset.turn).toBeUndefined();
    expect(skip()).toBeNull();
    expect($intro.get()).toBeUndefined();
  });

  it('takes the glare off the water while it is away, and gives it back', () => {
    const { play, glare } = begin();
    play(6);
    expect(glare.value).toBe(0);
    play(11);
    expect(glare.value).toBe(1);
  });

  it('gives the camera back after every frame', () => {
    const { camera, play, home } = begin();
    const before = camera.quaternion.clone();
    play(6);
    expect(camera.position.equals(home.position)).toBe(true);
    expect(camera.quaternion.equals(before)).toBe(true);
    expect(camera.zoom).toBe(1);
  });

  // Its no-break spaces keep the years on one line where a phone wraps the words.
  it('names each island in a live region, and points the beam at it', () => {
    const { play, beam } = begin();
    expect(words()?.getAttribute('role')).toBe('status');
    const said = new Set<string>();
    for (let i = 0; i < 40; i++) {
      play(0.4);
      if (words()?.hasAttribute('data-on')) said.add(words()?.textContent ?? '');
    }
    expect([...said]).toHaveLength(LAYOUT.nodes.length);
    expect(said).toContain('The personal About personal, 2016\u00a0to\u00a02020');
    expect(beam.mock.calls.some(([, share]) => share === 1)).toBe(true);
  });

  it('has the focus on Skip, which ends it and glides home', () => {
    const { play, done } = begin();
    expect(document.activeElement).toBe(skip());
    expect(page.dataset.turn).toBe('on');
    play(5);
    skip()?.click();
    // The buttons are back at once, the camera a moment later.
    expect(page.dataset.turn).toBe('over');
    expect($intro.get()).toBeUndefined();
    expect(done).not.toHaveBeenCalled();
    play(1.3);
    expect(done).toHaveBeenCalledOnce();
    expect(skip()).toBeNull();
  });

  it('keeps a press on Skip from ending it too early, on what is under it (the mock)', () => {
    begin();
    skip()?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(page.dataset.turn).toBe('on');
  });

  it.each([
    [
      'Esc',
      () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    ],
    [
      'an arrow',
      () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })),
    ],
    ['a press', () => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))],
    ['a scroll', () => document.body.dispatchEvent(new WheelEvent('wheel', { bubbles: true }))],
    [
      'something that opens',
      () => {
        $panelOpen.set(true);
        return true;
      },
    ],
  ])('ends with %s', (_, act) => {
    const { play } = begin();
    play(2);
    act();
    expect(page.dataset.turn).toBe('over');
  });

  it('goes on for Tab, and leaves Enter to the button it is pressed on', () => {
    begin();
    for (const key of ['Tab', 'Shift', 'Enter', ' '])
      skip()?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    expect(page.dataset.turn).toBe('on');
  });

  it('gives the focus to my name when Skip goes, but not a ring to a mouse', () => {
    begin();
    skip()?.click();
    expect([document.body, document.getElementById('cluster-heading')]).toContain(document.activeElement);
    expect(document.activeElement?.closest('[data-turn-skip]')).toBeNull();
  });

  it('does not count the time the tab was hidden', () => {
    const { turn, camera, play } = begin();
    play(1);
    turn.frame(60_000)();
    expect(page.dataset.turn).toBe('on');
    expect(camera.zoom).toBe(1);
  });

  // CI's slowest runner took up to 7 s for a frame, and an island has 1.6 to 2.5 s (#368). A browser that busy may run no timer
  // between two frames, so none runs here.
  it.each([true, false].flatMap((still) => [0.6, 0.9, 1.5, 3, 7].map((frame) => ({ still, frame }))))(
    'names every island in order, and ends, where a frame takes $frame s (reduced motion: $still)',
    ({ still, frame }) => {
      const { turn, done } = begin(still);
      const said: string[] = [];
      let now = 1000;
      for (let frames = 0; frames < 60; frames++) {
        now += frame * 1000;
        turn.frame(now)();
        const name = words()?.hasAttribute('data-on') ? words()?.querySelector('b')?.textContent : undefined;
        if (name && name !== said.at(-1)) said.push(name);
      }
      const plan = planTurn(LAYOUT, 0, still);
      const inOrder: string[] = [];
      for (let t = 0; t < plan.seconds; t += 0.1) {
        const name = WORDS[plan.at(t).node ?? '']?.name;
        if (name && name !== inOrder.at(-1)) inOrder.push(name);
      }
      expect(inOrder).toHaveLength(LAYOUT.nodes.length);
      expect(said).toEqual(inOrder);
      expect(done).toHaveBeenCalledOnce();
    },
  );

  it('cuts from island to island where nothing may move', () => {
    const { play, done } = begin(true);
    const looks = play(16);
    const spots = new Set(looks.map(({ at }) => at.toArray().map(Math.round).join()));
    // The islands, and home.
    expect(spots.size).toBe(LAYOUT.nodes.length + 1);
    expect(done).toHaveBeenCalledOnce();
  });

  it('puts all back at once when the scene goes', () => {
    const { turn, play } = begin();
    play(3);
    turn.dispose();
    expect(page.dataset.turn).toBeUndefined();
    expect(skip()).toBeNull();
    expect(words()).toBeNull();
    expect($intro.get()).toBeUndefined();
  });
});
