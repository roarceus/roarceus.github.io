import { createElement } from 'react';
import { createRoot } from 'react-dom/client';

import { $sceneMode } from '@/lib/state/scene';
import type { SceneMode } from '@/lib/state/scene';
import { announce } from '@/lib/state/terminal';

import { sceneScreen } from './screen';

import type { SceneModule } from './types';

/**
 * The lazy 3D scene loader (stage-4 Tasks 6 and 7b, ADR 0006). The 3D chunk (three.js and our scene
 * code) loads only with the `cluster3d` flag and WebGL2 (three.js r187 needs it), at every window size
 * (ADR 0008). Everyone else keeps the server-rendered 2D map. A lost context or a failed start falls back
 * to the map with a notice. This file never imports three.js itself.
 */

/** Where the browser has no idle callbacks (Safari), phones wait this long after the page has loaded. */
const SETTLE_MS = 200;

export const NOTICE = {
  lost: 'Showing the 2D map. The 3D view lost its graphics context.',
  error: "Showing the 2D map. The 3D view couldn't start.",
  restored: '3D view restored.',
} as const;

const loadScene = (): Promise<SceneModule> => import('./Scene3D');

/** True when the browser has WebGL2. Creates and frees one throwaway context. */
export function canUse3d(win: Window): boolean {
  try {
    const gl = win.document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/**
 * Runs `go` at once on a desk-size screen. On phones it waits until the page has loaded and gone quiet, so
 * 3D never competes with the first paint for a slow processor. Returns a cancel.
 */
function whenSettled(win: Window, go: () => void): () => void {
  if (!sceneScreen(win).phone) {
    go();
    return () => undefined;
  }
  let idle: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const rest = () => {
    if ('requestIdleCallback' in win) idle = win.requestIdleCallback(go);
    else timer = setTimeout(go, SETTLE_MS);
  };
  if (win.document.readyState === 'complete') rest();
  else win.addEventListener('load', rest, { once: true });
  return () => {
    win.removeEventListener('load', rest);
    if (idle !== undefined) win.cancelIdleCallback(idle);
    clearTimeout(timer);
  };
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
  const notice = stage.querySelector<HTMLElement>('[data-scene-notice]');
  const text = notice?.querySelector('[data-scene-notice-text]');
  const retry = notice?.querySelector('[data-scene-retry]');
  let stopped = false;
  let generation = 0;
  let unmount: (() => void) | undefined;

  const fallback = (mode: SceneMode = $sceneMode.get()) => (mode.mode === '2d' ? mode.reason : undefined);

  const show = () => {
    if (!notice) return;
    const reason = fallback();
    notice.hidden = stopped || reason === undefined;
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
    const done = unmount;
    unmount = undefined;
    if (done) queueMicrotask(done);
  };

  const mount = () => {
    if (!canUse3d(win)) return;
    const id = ++generation;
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
        if (id === generation) unmount = undefined;
        set({ mode: '2d', reason: 'error' });
        announce(NOTICE.error);
      },
    }).then((done) => {
      if (id !== generation) return;
      unmount = done;
    });
  };

  const onRetry = () => {
    drop();
    set({ mode: '2d' });
    mount();
  };

  retry?.addEventListener('click', onRetry);
  const cancel = whenSettled(win, mount);

  return () => {
    stopped = true;
    cancel();
    retry?.removeEventListener('click', onRetry);
    drop();
    set({ mode: '2d' });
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
