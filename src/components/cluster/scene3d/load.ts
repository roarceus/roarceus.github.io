import { createElement } from 'react';
import { createRoot } from 'react-dom/client';

import { $sceneMode } from '@/lib/state/scene';
import type { SceneMode } from '@/lib/state/scene';
import { announce } from '@/lib/state/terminal';

import type { SceneModule } from './types';

/**
 * The lazy 3D scene loader (stage-4 Tasks 6 and 7b, ADR 0006). The 3D chunk (three.js and our scene
 * code) loads only with the `cluster3d` flag, on a screen at least 1024x700 (the one-screen layout),
 * with WebGL2 (three.js r187 needs it). Everyone else keeps the server-rendered 2D map. The window
 * size is checked live: the scene comes and goes as it crosses 1024x700, and the selection stays
 * (it lives in the stores). A lost context or a failed start falls back to the map with a notice.
 * This file never imports three.js itself.
 */

/** Must match the `desk` variant in src/styles/global.css and `useDesk`. */
export const SCENE_QUERY = 'screen and (min-width: 64rem) and (min-height: 43.75rem)';

/** Resizing fires many changes; switch once it settles. */
const DEBOUNCE_MS = 250;

export const NOTICE = {
  lost: 'Showing the 2D map. The 3D view lost its graphics context.',
  error: "Showing the 2D map. The 3D view couldn't start.",
  restored: '3D view restored.',
} as const;

const loadScene = (): Promise<SceneModule> => import('./Scene3D');

/** True when this window should get the 3D scene. Creates and frees one throwaway WebGL2 context. */
export function canUse3d(win: Window, enabled: boolean): boolean {
  if (!enabled || !win.matchMedia(SCENE_QUERY).matches) return false;
  try {
    const gl = win.document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

interface SceneEvents {
  onReady: () => void;
  onLost: () => void;
  onError: () => void;
}

/**
 * Mounts the scene into the stage's `[data-scene-slot]`, under the map. Resolves to an unmount
 * function, or `undefined` when there's no slot, the chunk fails to load (`onError`), or `stopped()`
 * turned true while it loaded. While the scene is drawn, the stage has `data-scene3d="ready"` and
 * `data-renderer="webgl"`, and its CSS hides the 2D map; a lost context hands the stage back to the
 * map but keeps the scene mounted, so a restore can bring it back.
 */
export async function mountScene(
  stage: HTMLElement,
  load: () => Promise<SceneModule> = loadScene,
  stopped: () => boolean = () => false,
  events: Partial<SceneEvents> = {},
): Promise<(() => void) | undefined> {
  const slot = stage.querySelector<HTMLElement>('[data-scene-slot]');
  if (!slot) return undefined;
  let module: SceneModule;
  try {
    module = await load();
  } catch {
    if (!stopped()) events.onError?.();
    return undefined;
  }
  if (stopped()) return undefined;
  const container = document.createElement('div');
  container.dataset.scene3d = '';
  container.className = 'absolute inset-0';
  // First in the slot, under the map, which stays the view until the scene has drawn the cluster.
  slot.prepend(container);
  const root = createRoot(container);
  let mounted = true;
  const toMap = () => {
    delete stage.dataset.scene3d;
    stage.dataset.renderer = 'svg';
  };
  const unmount = () => {
    if (!mounted) return;
    mounted = false;
    root.unmount();
    container.remove();
    toMap();
  };
  root.render(
    createElement(module.default, {
      onReady: () => {
        if (!mounted) return;
        stage.dataset.scene3d = 'ready';
        stage.dataset.renderer = 'webgl';
        events.onReady?.();
      },
      onLost: () => {
        if (!mounted) return;
        toMap();
        events.onLost?.();
      },
      // After the current render, since React can't unmount a root while it renders it.
      onError: () => {
        queueMicrotask(() => {
          if (!mounted) return;
          unmount();
          events.onError?.();
        });
      },
    }),
  );
  return unmount;
}

interface StartOptions {
  load?: () => Promise<SceneModule>;
  win?: Window;
}

/**
 * Runs the stage's renderer for the page's life (with the `cluster3d` flag on) and returns a stop
 * function, safe to call before the chunk has loaded (a StrictMode double mount stops the first
 * start at once). Writes `$sceneMode` and shows the fallback notice from it.
 */
export function startScene3d(
  stage: HTMLElement,
  { load = loadScene, win = window }: StartOptions = {},
): () => void {
  const query = win.matchMedia(SCENE_QUERY);
  const notice = stage.querySelector<HTMLElement>('[data-scene-notice]');
  const text = notice?.querySelector('[data-scene-notice-text]');
  const retry = notice?.querySelector('[data-scene-retry]');
  let stopped = false;
  let generation = 0;
  let pending = false;
  let unmount: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const fallback = (mode: SceneMode = $sceneMode.get()) =>
    mode.mode === '2d' && mode.reason !== 'size' ? mode.reason : undefined;

  const show = () => {
    if (!notice) return;
    const reason = fallback();
    // The notice is about the desk layout; under 1024x700 the map is the view anyway.
    notice.hidden = stopped || reason === undefined || !query.matches;
    if (text && reason) text.textContent = NOTICE[reason];
  };
  const set = (mode: SceneMode) => {
    $sceneMode.set(mode);
    show();
  };

  /** Drops the scene, mounted or still loading. Unmounts after the current task: this often runs
   * from another island's effect cleanup, and React can't unmount a root while it commits. */
  const drop = () => {
    generation++;
    pending = false;
    const done = unmount;
    unmount = undefined;
    if (done) queueMicrotask(done);
  };

  const mount = () => {
    const id = ++generation;
    pending = true;
    void mountScene(stage, load, () => stopped || id !== generation, {
      onReady: () => {
        const restored = fallback() === 'lost';
        set({ mode: '3d' });
        if (restored) announce(NOTICE.restored);
      },
      onLost: () => {
        set({ mode: '2d', reason: 'lost' });
        announce(NOTICE.lost);
      },
      onError: () => {
        if (id === generation) {
          pending = false;
          unmount = undefined;
        }
        set({ mode: '2d', reason: 'error' });
        announce(NOTICE.error);
      },
    }).then((done) => {
      if (id !== generation) return;
      pending = false;
      unmount = done;
    });
  };

  const apply = () => {
    if (stopped) return;
    if (!query.matches) {
      // Below 1024x700 the map is the view. A fallback stays until "Try 3D again".
      drop();
      if (fallback()) show();
      else set({ mode: '2d', reason: 'size' });
      return;
    }
    show();
    if (fallback() || pending || unmount) return;
    if (canUse3d(win, true)) mount();
  };

  const onChange = () => {
    clearTimeout(timer);
    timer = setTimeout(apply, DEBOUNCE_MS);
  };
  const onRetry = () => {
    drop();
    set({ mode: '2d', reason: 'size' });
    apply();
  };

  query.addEventListener('change', onChange);
  retry?.addEventListener('click', onRetry);
  apply();

  return () => {
    stopped = true;
    clearTimeout(timer);
    query.removeEventListener('change', onChange);
    retry?.removeEventListener('click', onRetry);
    drop();
    $sceneMode.set({ mode: '2d', reason: 'size' });
    show();
  };
}

/**
 * `startScene3d` for the `fixtures` build: also puts `window.__scene3d` up, so the e2e test can stop
 * and restart the scene in place and read the memory each mount reports (stage-4 Task 7).
 */
export function startScene3dWithHook(stage: HTMLElement, options: StartOptions = {}): () => void {
  let stop = startScene3d(stage, options);
  window.__scene3d = {
    start: () => {
      stop();
      stop = startScene3d(stage, options);
    },
    stop: () => {
      stop();
    },
    memory: [],
  };
  return () => {
    stop();
    delete window.__scene3d;
  };
}
