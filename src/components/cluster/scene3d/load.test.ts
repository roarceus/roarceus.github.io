// @vitest-environment happy-dom
import { createElement, useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { canUse3d, mountScene, SCENE_QUERY, startScene3d, startScene3dWithHook } from './load';

import type { SceneModule } from './types';

/** A window whose media query and WebGL2 context we control. */
function fakeWindow({ matches = true, gl = true, throws = false } = {}) {
  const loseContext = vi.fn();
  const getContext = vi.fn(() => {
    if (throws) throw new Error('blocked');
    return gl ? { getExtension: () => ({ loseContext }) } : null;
  });
  const matchMedia = vi.fn((query: string) => ({ matches: matches && query === SCENE_QUERY }));
  const win = {
    matchMedia,
    document: { createElement: () => ({ getContext }) },
  } as unknown as Window;
  return { win, getContext, loseContext, matchMedia };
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
    const unmount = await mountScene(root, () => Promise.reject(new Error('offline')));
    expect(unmount).toBeUndefined();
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
    const stop = startScene3d(root, () => new Promise<SceneModule>((done) => (resolve = done)));
    stop();
    resolve({ default: rendered });
    await new Promise((done) => setTimeout(done, 0));
    expect(rendered).not.toHaveBeenCalled();
    expect(slot.querySelector('[data-scene3d]')).toBeNull();
    expect(root.dataset.scene3d).toBeUndefined();
  });

  it('unmounts a running scene after the current task when stopped (never inside a React commit)', async () => {
    const { root, slot } = stage();
    const stop = startScene3d(root, () => Promise.resolve(scene('ready')));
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
    const cleanup = startScene3dWithHook(root, () => Promise.resolve(scene('ready')));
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
