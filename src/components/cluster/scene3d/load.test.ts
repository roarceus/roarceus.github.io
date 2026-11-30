// @vitest-environment happy-dom
import { createElement, useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { $sceneMode } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';
import { $terminal } from '@/lib/state/terminal';

import { canUse3d, mountScene, NOTICE, SCENE_QUERY, startScene3d, startScene3dWithHook } from './load';

import type { SceneModule, SceneProps } from './types';

/** A window whose media query and WebGL2 context we control. */
function fakeWindow({ matches = true, gl = true, throws = false } = {}) {
  const loseContext = vi.fn();
  const getContext = vi.fn(() => {
    if (throws) throw new Error('blocked');
    return gl ? { getExtension: () => ({ loseContext }) } : null;
  });
  const listeners = new Set<() => void>();
  const query = {
    matches,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  };
  const matchMedia = vi.fn((media: string) => {
    query.matches = matches && media === SCENE_QUERY;
    return query;
  });
  const win = {
    matchMedia,
    document: { createElement: () => ({ getContext }) },
  } as unknown as Window;
  /** Resizes across 1024x700: the media query changes and tells its listeners. */
  const resize = (fits: boolean) => {
    matches = fits;
    query.matches = fits;
    for (const listener of listeners) listener();
  };
  return { win, getContext, loseContext, matchMedia, resize, listeners };
}

describe('canUse3d', () => {
  it('is true with the flag on, a 1024x700 screen, and WebGL2, and frees the test context', () => {
    const { win, getContext, loseContext } = fakeWindow();
    expect(canUse3d(win, true)).toBe(true);
    expect(getContext).toHaveBeenCalledWith('webgl2');
    expect(loseContext).toHaveBeenCalledOnce();
  });

  it('is false with the flag off, and never touches WebGL', () => {
    const { win, getContext } = fakeWindow();
    expect(canUse3d(win, false)).toBe(false);
    expect(getContext).not.toHaveBeenCalled();
  });

  it('is false below 1024x700 (the same query as the one-screen layout)', () => {
    const { win, getContext } = fakeWindow({ matches: false });
    expect(canUse3d(win, true)).toBe(false);
    expect(getContext).not.toHaveBeenCalled();
    expect(SCENE_QUERY).toBe('screen and (min-width: 64rem) and (min-height: 43.75rem)');
  });

  it('is false without WebGL2, or when creating a context throws', () => {
    expect(canUse3d(fakeWindow({ gl: false }).win, true)).toBe(false);
    expect(canUse3d(fakeWindow({ throws: true }).win, true)).toBe(false);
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

  it('keeps the 2D map when the chunk fails to load', async () => {
    const { root, slot } = stage();
    const onError = vi.fn();
    const unmount = await mountScene(root, () => Promise.reject(new Error('offline')), undefined, {
      onError,
    });
    expect(unmount).toBeUndefined();
    expect(onError).toHaveBeenCalledOnce();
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

  it('drops the scene below 1024x700 and brings it back above, keeping the selection', async () => {
    const { root, scenes } = stage();
    const { win, resize } = fakeWindow();
    const { load } = controllable();
    $selection.set({ kind: 'pod', name: 'api' });
    const stop = startScene3d(root, { load, win });
    await vi.waitFor(() => {
      expect(root.dataset.renderer).toBe('webgl');
    });
    expect($sceneMode.get()).toEqual({ mode: '3d' });
    resize(false);
    await vi.waitFor(() => {
      expect(scenes()).toBe(0);
    });
    expect(root.dataset.renderer).toBe('svg');
    expect($sceneMode.get()).toEqual({ mode: '2d', reason: 'size' });
    resize(true);
    await vi.waitFor(() => {
      expect(root.dataset.renderer).toBe('webgl');
    });
    expect(load).toHaveBeenCalledTimes(2);
    expect($selection.get()).toEqual({ kind: 'pod', name: 'api' });
    // A switch is expected, so it says nothing.
    expect($terminal.get().announcement).toBe('');
    stop();
  });

  it('settles a burst of resizes into one switch', async () => {
    const { root } = stage();
    const { win, resize } = fakeWindow();
    const { load } = controllable();
    const stop = startScene3d(root, { load, win });
    await vi.waitFor(() => {
      expect(root.dataset.renderer).toBe('webgl');
    });
    for (const fits of [false, true, false, true]) resize(fits);
    await settle();
    expect(load).toHaveBeenCalledOnce();
    expect(root.dataset.renderer).toBe('webgl');
    stop();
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

  it('stays on the map after a failed start until Try 3D again, even across resizes', async () => {
    const { root, notice, scenes } = stage();
    const { win, resize } = fakeWindow();
    const { load, last } = controllable();
    const stop = startScene3d(root, { load, win });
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
    resize(false);
    await vi.waitFor(() => {
      expect(notice.hidden).toBe(true);
    });
    resize(true);
    await vi.waitFor(() => {
      expect(notice.hidden).toBe(false);
    });
    expect(load).toHaveBeenCalledOnce();
    notice.querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(root.dataset.renderer).toBe('webgl');
    });
    expect(notice.hidden).toBe(true);
    expect(load).toHaveBeenCalledTimes(2);
    stop();
    expect($sceneMode.get()).toEqual({ mode: '2d', reason: 'size' });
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

  it('stops listening for resizes when stopped', () => {
    const { root } = stage();
    const { win, listeners } = fakeWindow({ matches: false });
    const stop = startScene3d(root, { load: controllable().load, win });
    expect(listeners.size).toBe(1);
    stop();
    expect(listeners.size).toBe(0);
  });
});
