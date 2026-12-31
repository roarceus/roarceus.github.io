// @vitest-environment happy-dom
import { createElement, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { $arrival, arrivalEvent } from '@/lib/state/arrival';
import { $sceneMode } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminal } from '@/lib/state/terminal';
import { DESK_QUERY } from '@/lib/utils/screen';

import { canUse3d, mountScene, NOTICE, startScene3d, startScene3dWithHook } from './load';

import type { SceneModule, SceneProps } from './types';

/** A window whose screen, WebGL2 context, and idle moment we control. */
function fakeWindow({
  desk = true,
  gl = true,
  throws = false,
  loaded = true,
  painted = true,
  renderer = 'ANGLE (Apple, ANGLE Metal Renderer: Apple A17 Pro, Unspecified Version)',
} = {}) {
  const loseContext = vi.fn();
  const RENDERER = 0x1f01;
  const UNMASKED_RENDERER_WEBGL = 0x9246;
  const getContext = vi.fn(() => {
    if (throws) throw new Error('blocked');
    if (!gl) return null;
    return {
      RENDERER,
      // Chrome and Safari hide the real name behind this one; the debug extension gives it.
      getParameter: (name: number) => (name === UNMASKED_RENDERER_WEBGL ? renderer : 'WebKit WebGL'),
      getExtension: (name: string) =>
        name === 'WEBGL_lose_context' ? { loseContext } : { UNMASKED_RENDERER_WEBGL },
    };
  });
  const events = new EventTarget();
  const idle = new Set<() => void>();
  /** What waits for the first paint. */
  const unseen = new Set<() => void>();
  /** What waits for the next frame, unless the page draws at once (`painted`). */
  const frames = new Set<() => void>();
  const win = Object.assign(events, {
    matchMedia: (media: string) => ({ matches: desk && media === DESK_QUERY }),
    document: { createElement: () => ({ getContext }), readyState: loaded ? 'complete' : 'interactive' },
    requestIdleCallback: (go: () => void) => {
      idle.add(go);
      return go;
    },
    cancelIdleCallback: (go: () => void) => idle.delete(go),
    requestAnimationFrame: (go: () => void) => {
      if (painted) go();
      else frames.add(go);
      return go;
    },
    cancelAnimationFrame: (go: () => void) => frames.delete(go),
    PerformanceObserver: class {
      constructor(private readonly seen: () => void) {}
      observe() {
        if (painted) this.seen();
        else unseen.add(this.seen);
      }
      disconnect() {
        unseen.delete(this.seen);
      }
    },
  }) as unknown as Window & typeof globalThis;
  /** The page goes quiet: what waited for it runs. */
  const rest = () => {
    for (const go of idle) go();
    idle.clear();
  };
  return {
    win,
    getContext,
    loseContext,
    idle,
    rest,
    paint: () => {
      for (const go of [...unseen, ...frames]) go();
      frames.clear();
    },
    finishLoading: () => events.dispatchEvent(new Event('load')),
  };
}

describe('canUse3d', () => {
  it('is true with WebGL2, and frees the test context', () => {
    const { win, getContext, loseContext } = fakeWindow();
    expect(canUse3d(win)).toBe(true);
    expect(getContext).toHaveBeenCalledWith('webgl2');
    expect(loseContext).toHaveBeenCalledOnce();
  });

  const SWIFTSHADER = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)';

  it('is true on phones with graphics hardware', () => {
    expect(canUse3d(fakeWindow({ desk: false }).win)).toBe(true);
  });

  it.each([SWIFTSHADER, 'llvmpipe (LLVM 15.0.7, 256 bits)', 'Microsoft Basic Render Driver'])(
    'is false on phones that draw in software (%s), and frees the test context',
    (renderer) => {
      const { win, loseContext } = fakeWindow({ desk: false, renderer });
      expect(canUse3d(win)).toBe(false);
      expect(loseContext).toHaveBeenCalledOnce();
    },
  );

  it('lets e2e tests have 3D on phones with software graphics', () => {
    expect(canUse3d(fakeWindow({ desk: false, renderer: SWIFTSHADER }).win, { software: true })).toBe(true);
  });

  it('keeps software graphics on a desk-size screen', () => {
    expect(canUse3d(fakeWindow({ renderer: SWIFTSHADER }).win)).toBe(true);
  });

  it('is false without WebGL2, or when creating a context throws', () => {
    expect(canUse3d(fakeWindow({ gl: false }).win)).toBe(false);
    expect(canUse3d(fakeWindow({ throws: true }).win)).toBe(false);
  });
});

describe('mountScene', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  function stage() {
    const root = document.createElement('section');
    root.dataset.renderer = 'svg';
    const slot = document.createElement('div');
    slot.dataset.sceneSlot = '';
    root.append(slot);
    document.body.append(root);
    return { root, slot };
  }

  /** A scene module whose component reports ready (or fails) once mounted. */
  const scene = (outcome: 'ready' | 'error'): SceneModule => ({
    default: ({ onReady, onError }) => {
      useEffect(() => {
        if (outcome === 'ready') onReady();
        else onError();
      }, [onReady, onError]);
      return createElement('canvas', { 'aria-hidden': 'true' });
    },
  });

  it('mounts the scene in the slot and marks it ready, and cleans up fully', async () => {
    const { root, slot } = stage();
    const unmount = await mountScene(root, () => Promise.resolve(scene('ready')));
    expect(unmount).toBeTypeOf('function');
    await vi.waitFor(() => {
      expect(root.dataset.scene3d).toBe('ready');
    });
    // The scene is the view now; the stage's CSS hides the map.
    expect(root.dataset.renderer).toBe('webgl');
    expect(slot.querySelector('[data-scene3d] canvas')).not.toBeNull();
    unmount?.();
    expect(slot.querySelector('[data-scene3d]')).toBeNull();
    expect(root.dataset.scene3d).toBeUndefined();
    expect(root.dataset.renderer).toBe('svg');
  });

  it('keeps the 2D map when the chunk fails to load, and says it failed rather than failed to start', async () => {
    const { root, slot } = stage();
    const onError = vi.fn();
    const onFailed = vi.fn();
    const unmount = await mountScene(root, () => Promise.reject(new Error('offline')), undefined, {
      onError,
      onFailed,
    });
    expect(unmount).toBeUndefined();
    expect(onFailed).toHaveBeenCalledOnce();
    expect(onError).not.toHaveBeenCalled();
    expect(slot.querySelector('[data-scene3d]')).toBeNull();
    expect(root.dataset.scene3d).toBeUndefined();
    expect(root.dataset.renderer).toBe('svg');
  });

  it('keeps the 2D map when the scene fails to start', async () => {
    const { root, slot } = stage();
    await mountScene(root, () => Promise.resolve(scene('error')));
    await vi.waitFor(() => {
      expect(slot.querySelector('[data-scene3d]')).toBeNull();
    });
    expect(root.dataset.scene3d).toBeUndefined();
  });

  it('never renders the scene when stopped before the chunk arrives (StrictMode unmounts at once)', async () => {
    const { root, slot } = stage();
    let resolve: (module: SceneModule) => void = () => undefined;
    const rendered = vi.fn(() => null);
    const stop = startScene3d(root, {
      load: () => new Promise<SceneModule>((done) => (resolve = done)),
      win: fakeWindow().win,
    });
    stop();
    resolve({ default: rendered });
    await new Promise((done) => setTimeout(done, 0));
    expect(rendered).not.toHaveBeenCalled();
    expect(slot.querySelector('[data-scene3d]')).toBeNull();
    expect(root.dataset.scene3d).toBeUndefined();
  });

  it('unmounts a running scene after the current task when stopped (never inside a React commit)', async () => {
    const { root, slot } = stage();
    const stop = startScene3d(root, { load: () => Promise.resolve(scene('ready')), win: fakeWindow().win });
    await vi.waitFor(() => {
      expect(root.dataset.scene3d).toBe('ready');
    });
    stop();
    expect(slot.querySelector('[data-scene3d]')).not.toBeNull();
    await vi.waitFor(() => {
      expect(slot.querySelector('[data-scene3d]')).toBeNull();
    });
  });

  it('lets the fixtures build stop and restart the scene, and removes the hook on cleanup', async () => {
    const { root, slot } = stage();
    const cleanup = startScene3dWithHook(root, {
      load: () => Promise.resolve(scene('ready')),
      win: fakeWindow().win,
    });
    await vi.waitFor(() => {
      expect(root.dataset.scene3d).toBe('ready');
    });
    window.__scene3d?.stop();
    await vi.waitFor(() => {
      expect(slot.querySelector('[data-scene3d]')).toBeNull();
    });
    window.__scene3d?.start();
    await vi.waitFor(() => {
      expect(root.dataset.scene3d).toBe('ready');
    });
    expect(slot.querySelectorAll('[data-scene3d]')).toHaveLength(1);
    expect(window.__scene3d?.memory).toEqual([]);
    cleanup();
    expect(window.__scene3d).toBeUndefined();
    await vi.waitFor(() => {
      expect(slot.querySelector('[data-scene3d]')).toBeNull();
    });
  });

  it('does nothing without a scene slot', async () => {
    const root = document.createElement('section');
    const load = vi.fn(() => Promise.resolve(scene('ready')));
    expect(await mountScene(root, load)).toBeUndefined();
    expect(load).not.toHaveBeenCalled();
  });
});

describe('startScene3d switching and fallback', () => {
  afterEach(() => {
    document.body.replaceChildren();
    $selection.set(undefined);
    $terminal.setKey('announcement', '');
  });

  function stage() {
    const root = document.createElement('section');
    root.dataset.renderer = 'svg';
    // As ClusterStage.astro renders it: the slot, and the hidden notice in it.
    const slot = document.createElement('div');
    slot.dataset.sceneSlot = '';
    const notice = document.createElement('div');
    notice.dataset.sceneNotice = '';
    notice.hidden = true;
    const text = document.createElement('p');
    text.dataset.sceneNoticeText = '';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.dataset.sceneRetry = '';
    retry.textContent = 'Try 3D again';
    notice.append(text, retry);
    slot.append(notice);
    root.append(slot);
    document.body.append(root);
    return { root, notice, scenes: () => root.querySelectorAll('[data-scene3d]').length };
  }

  /** A scene that reports ready and hands out its callbacks, so a test can lose or fail it. */
  function controllable() {
    const mounts: SceneProps[] = [];
    const module: SceneModule = {
      default: (props) => {
        useEffect(() => {
          mounts.push(props);
          props.onReady();
        }, [props]);
        return createElement('canvas');
      },
    };
    const load = vi.fn(() => Promise.resolve(module));
    const last = () => {
      const props = mounts.at(-1);
      if (!props) throw new Error('not mounted');
      return props;
    };
    return { load, last };
  }

  const settle = () => new Promise((done) => setTimeout(done, 400));

  it('loads on a desk-size screen without waiting for the rest of the page', async () => {
    const { root } = stage();
    const { load } = controllable();
    const stop = startScene3d(root, { load, win: fakeWindow({ loaded: false }).win });
    await vi.waitFor(() => {
      expect($sceneMode.get()).toEqual({ mode: '3d' });
    });
    stop();
    expect($sceneMode.get()).toEqual({ mode: '2d' });
  });

  it('touches WebGL on a desk-size screen only after the next paint, since it can hold the page up (#400)', () => {
    vi.useFakeTimers();
    try {
      const { root } = stage();
      const { load } = controllable();
      const { win, getContext, paint } = fakeWindow({ painted: false });
      const stop = startScene3d(root, { load, win });
      expect(getContext).not.toHaveBeenCalled();
      paint();
      // The frame's own callback still runs before its paint.
      expect(getContext).not.toHaveBeenCalled();
      vi.advanceTimersByTime(0);
      expect(load).toHaveBeenCalledOnce();
      vi.advanceTimersByTime(5000);
      expect(load).toHaveBeenCalledOnce();
      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('loads in a desk-size tab that never paints (in the background), once, and not after a stop', () => {
    vi.useFakeTimers();
    try {
      const { load } = controllable();
      const [kept, gone] = [0, 1].map(() => {
        const { win, paint } = fakeWindow({ painted: false });
        return { stop: startScene3d(stage().root, { load, win }), paint };
      });
      gone?.stop();
      vi.advanceTimersByTime(1000);
      expect(load).toHaveBeenCalledOnce();
      // Back in the tab, it paints: nothing starts again.
      kept?.paint();
      gone?.paint();
      vi.advanceTimersByTime(1000);
      expect(load).toHaveBeenCalledOnce();
      kept?.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits on phones until the page has loaded and gone quiet, and only then touches WebGL', () => {
    const { root } = stage();
    const { load } = controllable();
    const { win, getContext, rest, finishLoading } = fakeWindow({ desk: false, loaded: false });
    const stop = startScene3d(root, { load, win });
    rest();
    expect(getContext).not.toHaveBeenCalled();
    finishLoading();
    expect(load).not.toHaveBeenCalled();
    rest();
    expect(load).toHaveBeenCalledOnce();
    stop();
  });

  it('waits on phones for the first paint, which a new WebGL context would hold the page up for (#383)', () => {
    const { root } = stage();
    const { load } = controllable();
    const { win, getContext, rest, paint } = fakeWindow({ desk: false, painted: false });
    const stop = startScene3d(root, { load, win });
    rest();
    expect(getContext).not.toHaveBeenCalled();
    paint();
    expect(load).toHaveBeenCalledOnce();
    // The other paint the browser reports starts nothing again.
    paint();
    expect(load).toHaveBeenCalledOnce();
    stop();
  });

  it('loads on phones that never report a paint, once its time is up, and not after a stop', () => {
    vi.useFakeTimers();
    try {
      const { load } = controllable();
      const [seen, gone] = [0, 1].map(() => {
        const { win, rest } = fakeWindow({ desk: false, painted: false });
        const stop = startScene3d(stage().root, { load, win });
        rest();
        return stop;
      });
      gone?.();
      vi.advanceTimersByTime(1000);
      expect(load).toHaveBeenCalledOnce();
      seen?.();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the map on a phone with software graphics, and says nothing', () => {
    const { root, notice } = stage();
    const { load } = controllable();
    const { win, rest } = fakeWindow({ desk: false, renderer: 'SwiftShader' });
    const stop = startScene3d(root, { load, win });
    rest();
    expect(load).not.toHaveBeenCalled();
    expect(notice.hidden).toBe(true);
    stop();
  });

  it('loads on phones in a browser without idle callbacks (Safari)', async () => {
    const { root } = stage();
    const { load } = controllable();
    const { win } = fakeWindow({ desk: false });
    Reflect.deleteProperty(win, 'requestIdleCallback');
    const stop = startScene3d(root, { load, win });
    await vi.waitFor(() => {
      expect(load).toHaveBeenCalledOnce();
    });
    stop();
  });

  it('loads on phones that never report an idle moment, once its time is up (#309)', () => {
    vi.useFakeTimers();
    try {
      const { root } = stage();
      const { load } = controllable();
      const { win } = fakeWindow({ desk: false });
      // Chromium can stop giving idle time after a resize while the page loads: only the timeout still runs.
      win.requestIdleCallback = (go, options) => {
        if (options?.timeout === undefined) return 0;
        return Number(setTimeout(go as () => void, options.timeout));
      };
      const stop = startScene3d(root, { load, win });
      expect(load).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(load).toHaveBeenCalledOnce();
      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('restarting before onReady still ends on webgl (#189)', async () => {
    const { root, scenes } = stage();
    // Scenes that report ready only when the test says, as a slow first draw would.
    const mounts: SceneProps[] = [];
    const module: SceneModule = {
      default: (props) => {
        useEffect(() => {
          mounts.push(props);
        }, [props]);
        return createElement('canvas');
      },
    };
    const cleanup = startScene3dWithHook(root, {
      load: () => Promise.resolve(module),
      win: fakeWindow().win,
    });
    await vi.waitFor(() => {
      expect(mounts).toHaveLength(1);
    });
    const first = mounts[0];
    // The screen changes while the first scene is still drawing: a new start replaces it.
    window.__scene3d?.start();
    first?.onReady();
    await vi.waitFor(() => {
      expect(mounts).toHaveLength(2);
    });
    mounts[1]?.onReady();
    // The superseded start's late callbacks can't take the stage back to the map.
    first?.onReady();
    first?.onLost();
    await settle();
    expect(root.dataset.renderer).toBe('webgl');
    expect(root.dataset.scene3d).toBe('ready');
    expect($sceneMode.get()).toEqual({ mode: '3d' });
    expect(scenes()).toBe(1);
    cleanup();
  });

  it('never loads when stopped while it waits for the page', () => {
    const { root } = stage();
    const { load } = controllable();
    const { win, idle, rest, finishLoading } = fakeWindow({ desk: false, loaded: false });
    startScene3d(root, { load, win })();
    finishLoading();
    expect(idle.size).toBe(0);
    const { win: quiet, rest: restQuiet } = fakeWindow({ desk: false });
    startScene3d(root, { load, win: quiet })();
    rest();
    restQuiet();
    expect(load).not.toHaveBeenCalled();
  });

  it('shows the map and the notice when the context is lost, and comes back on restore', async () => {
    const { root, notice, scenes } = stage();
    const { load, last } = controllable();
    const stop = startScene3d(root, { load, win: fakeWindow().win });
    await vi.waitFor(() => {
      expect(root.dataset.renderer).toBe('webgl');
    });
    last().onLost();
    expect(root.dataset.renderer).toBe('svg');
    expect(root.dataset.scene3d).toBeUndefined();
    expect(notice.hidden).toBe(false);
    expect(notice.textContent).toContain(NOTICE.lost);
    expect($terminal.get().announcement).toBe(NOTICE.lost);
    // Still mounted, waiting for the browser to give the context back.
    expect(scenes()).toBe(1);
    last().onReady();
    expect(root.dataset.renderer).toBe('webgl');
    expect(notice.hidden).toBe(true);
    expect($terminal.get().announcement).toBe(NOTICE.restored);
    stop();
  });

  it('stays on the map after a failed start until Try 3D again', async () => {
    const { root, notice, scenes } = stage();
    const { load, last } = controllable();
    const stop = startScene3d(root, { load, win: fakeWindow().win });
    await vi.waitFor(() => {
      expect(root.dataset.renderer).toBe('webgl');
    });
    last().onError();
    await vi.waitFor(() => {
      expect(scenes()).toBe(0);
    });
    expect(notice.hidden).toBe(false);
    expect(notice.textContent).toContain(NOTICE.error);
    expect($terminal.get().announcement).toBe(NOTICE.error);
    expect(load).toHaveBeenCalledOnce();
    notice.querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(root.dataset.renderer).toBe('webgl');
    });
    expect(notice.hidden).toBe(true);
    expect(load).toHaveBeenCalledTimes(2);
    stop();
    expect($sceneMode.get()).toEqual({ mode: '2d' });
  });

  it('stays on the map with its own line when the chunk fails to load, until Try 3D again', async () => {
    const { root, notice } = stage();
    const { load: works } = controllable();
    const load = vi.fn<() => Promise<SceneModule>>(() => Promise.reject(new Error('offline')));
    const stop = startScene3d(root, { load, win: fakeWindow().win });
    await vi.waitFor(() => {
      expect($sceneMode.get()).toEqual({ mode: '2d', reason: 'failed' });
    });
    expect(NOTICE.failed).toBe('Showing the 2D map. The 3D view failed to load.');
    expect(root.dataset.renderer).toBe('svg');
    expect(notice.hidden).toBe(false);
    expect(notice.textContent).toContain(NOTICE.failed);
    expect($terminal.get().announcement).toBe(NOTICE.failed);
    load.mockImplementation(works);
    notice.querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(root.dataset.renderer).toBe('webgl');
    });
    expect(notice.hidden).toBe(true);
    stop();
  });

  it('drops a slow scene for the map and stays there until Try 3D again', async () => {
    const { root, notice, scenes } = stage();
    const { load, last } = controllable();
    const stop = startScene3d(root, { load, win: fakeWindow().win });
    await vi.waitFor(() => {
      expect(root.dataset.renderer).toBe('webgl');
    });
    last().onSlow();
    await vi.waitFor(() => {
      expect(scenes()).toBe(0);
    });
    expect(root.dataset.renderer).toBe('svg');
    expect($sceneMode.get()).toEqual({ mode: '2d', reason: 'slow' });
    expect(notice.hidden).toBe(false);
    expect(notice.textContent).toContain(NOTICE.slow);
    expect($terminal.get().announcement).toBe(NOTICE.slow);
    expect(load).toHaveBeenCalledOnce();
    notice.querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(root.dataset.renderer).toBe('webgl');
    });
    expect(notice.hidden).toBe(true);
    expect(load).toHaveBeenCalledTimes(2);
    stop();
  });

  describe('the hold on the 2D map (#185)', () => {
    const hold = () => {
      document.documentElement.setAttribute('data-hold3d', '');
    };
    const held = () => document.documentElement.hasAttribute('data-hold3d');
    afterEach(() => {
      document.documentElement.removeAttribute('data-hold3d');
      $snapshot.set({ status: 'idle' });
    });

    it('lets the map show once the scene is ready', async () => {
      hold();
      const { root } = stage();
      const { load } = controllable();
      const stop = startScene3d(root, { load, win: fakeWindow().win });
      expect(held()).toBe(true);
      await vi.waitFor(() => {
        expect($sceneMode.get()).toEqual({ mode: '3d' });
      });
      expect(held()).toBe(false);
      stop();
    });

    it('lets the map show without WebGL2, once it has checked', async () => {
      hold();
      const { root } = stage();
      const stop = startScene3d(root, { load: controllable().load, win: fakeWindow({ gl: false }).win });
      await vi.waitFor(() => {
        expect(held()).toBe(false);
      });
      stop();
    });

    it('lets the map show on a phone with software graphics once it has checked', () => {
      hold();
      const { root } = stage();
      const { win, rest } = fakeWindow({ desk: false, renderer: 'SwiftShader' });
      const stop = startScene3d(root, { load: controllable().load, win });
      expect(held()).toBe(true);
      rest();
      expect(held()).toBe(false);
      stop();
    });

    it('lets the map show when the chunk fails to load', async () => {
      hold();
      const { root } = stage();
      const load = vi.fn(() => Promise.reject(new Error('offline')));
      const stop = startScene3d(root, { load, win: fakeWindow().win });
      await vi.waitFor(() => {
        expect(held()).toBe(false);
      });
      stop();
    });

    it('lets the map show when the data file fails, since 3D cannot draw without it', () => {
      hold();
      const { root } = stage();
      const load = vi.fn(() => new Promise<SceneModule>(() => undefined));
      const stop = startScene3d(root, { load, win: fakeWindow().win });
      $snapshot.set({ status: 'loading' });
      expect(held()).toBe(true);
      $snapshot.set({ status: 'error' });
      expect(held()).toBe(false);
      stop();
    });

    it('lets the map show when the data file had already failed', () => {
      hold();
      $snapshot.set({ status: 'error' });
      const { root } = stage();
      const stop = startScene3d(root, {
        load: () => new Promise<SceneModule>(() => undefined),
        win: fakeWindow().win,
      });
      expect(held()).toBe(false);
      stop();
    });

    it('lets the map show when the scene stops', () => {
      hold();
      const { root } = stage();
      const { win } = fakeWindow({ desk: false, loaded: false });
      const stop = startScene3d(root, { load: controllable().load, win });
      stop();
      expect(held()).toBe(false);
    });
  });

  it('never loads the scene without WebGL2, and says nothing', async () => {
    const { root, notice } = stage();
    const { load } = controllable();
    const stop = startScene3d(root, { load, win: fakeWindow({ gl: false }).win });
    await settle();
    expect(load).not.toHaveBeenCalled();
    expect(notice.hidden).toBe(true);
    stop();
  });
});

describe('the arrival (#312)', () => {
  const root = document.documentElement;
  /** What the head script does when it's asked to end. */
  const headScript = () => {
    if (!root.hasAttribute('data-arrival')) return;
    root.removeAttribute('data-arrival');
    document.dispatchEvent(new Event('arrival:ended'));
  };
  const events = () => [...document.querySelectorAll('[data-arrival-events] li')].map((li) => li.textContent);
  let props: SceneProps;
  let stop: (() => void) | undefined;
  const loaded: SceneModule = {
    default: (given) => {
      props = given;
      return createElement('canvas', { 'aria-hidden': 'true' });
    },
  };
  const start = (load: () => Promise<SceneModule>, win = fakeWindow().win) => {
    stop = startScene3d(document.querySelector('section') ?? document.body, { load, win });
  };

  beforeEach(() => {
    document.body.replaceChildren(
      document.createRange()
        .createContextualFragment(`<section><div data-scene-slot></div><div data-scene-notice hidden><p data-scene-notice-text></p></div></section>
      <ul data-arrival-events></ul>`),
    );
    $snapshot.set({ status: 'idle' });
    $terminal.set({ entries: [], history: [], announcement: '' });
    $arrival.set('off');
    root.setAttribute('data-hold3d', '');
    root.setAttribute('data-arrival', 'loading');
    document.addEventListener('arrival:end', headScript);
  });
  afterEach(() => {
    stop?.();
    document.dispatchEvent(new Event('arrival:end'));
    document.removeEventListener('arrival:end', headScript);
    for (const name of ['data-hold3d', 'data-arrival', 'data-locks']) root.removeAttribute(name);
    document.body.replaceChildren();
  });

  it('says when the 3D code is asked for, and how long it really took', async () => {
    let arrive: (module: SceneModule) => void = () => undefined;
    start(() => new Promise((done) => (arrive = done)));
    expect($arrival.get()).toBe('loading');
    await vi.waitFor(() => {
      expect(events()).toEqual(['Normal Pulling image "harbor"']);
    });
    arrive(loaded);
    await vi.waitFor(() => {
      expect(events()[1]).toMatch(/^Normal Pulled image "harbor" in \d+ms$/);
    });
  });

  it('leaves the doors to the scene, which opens them once it is whole (#388)', async () => {
    start(() => Promise.resolve(loaded));
    await vi.waitFor(() => {
      expect(root.dataset.locks).toBe('2');
    });
    expect(events()).toHaveLength(2);
    props.onReady();
    expect($arrival.get()).toBe('loading');
    expect(events()).toHaveLength(2);
    arrivalEvent('Started', 'opening the doors');
    await vi.waitFor(() => {
      expect($arrival.get()).toBe('opening');
    });
  });

  const fails: [string, () => void | Promise<void>, string | undefined][] = [
    [
      'the download fails',
      () => {
        start(() => Promise.reject(new Error('offline')));
      },
      NOTICE.failed,
    ],
    [
      "3D can't start",
      async () => {
        start(() => Promise.resolve(loaded));
        await vi.waitFor(() => {
          expect(document.querySelector('canvas')).not.toBeNull();
        });
        props.onError();
      },
      NOTICE.error,
    ],
    [
      'the graphics context is lost',
      async () => {
        start(() => Promise.resolve(loaded));
        await vi.waitFor(() => {
          expect(document.querySelector('canvas')).not.toBeNull();
        });
        props.onLost();
      },
      NOTICE.lost,
    ],
    [
      "the browser can't draw 3D",
      () => {
        start(() => Promise.resolve(loaded), fakeWindow({ gl: false }).win);
      },
      undefined,
    ],
    [
      'the data file fails',
      () => {
        start(() => new Promise(() => undefined));
        $snapshot.set({ status: 'error' });
      },
      undefined,
    ],
  ];
  it.each(fails)('ends at once and shows the map when %s', async (_, fail, notice) => {
    await fail();
    await vi.waitFor(() => {
      expect(root.hasAttribute('data-arrival')).toBe(false);
    });
    expect(root.hasAttribute('data-hold3d')).toBe(false);
    // The notice says what happened; no closing lines claim the harbor is there.
    expect($terminal.get().entries).toEqual([]);
    if (notice !== undefined)
      expect(document.querySelector('[data-scene-notice-text]')?.textContent).toBe(notice);
  });
});
