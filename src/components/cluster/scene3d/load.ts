import { createElement } from 'react';
import { createRoot } from 'react-dom/client';

import type { SceneModule } from './types';

/**
 * The lazy 3D scene loader (stage-4 Task 6, ADR 0006). The 3D chunk (three.js and our scene code)
 * loads only with the `cluster3d` flag, on a screen at least 1024x700 (the one-screen layout), with
 * WebGL2 (three.js r187 needs it). Everyone else keeps the server-rendered 2D map, and if the chunk
 * or the scene fails, the map simply stays. This file never imports three.js itself.
 */

/** Must match the `desk` variant in src/styles/global.css and `useDesk`. */
export const SCENE_QUERY = 'screen and (min-width: 64rem) and (min-height: 43.75rem)';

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

/**
 * Mounts the scene into the stage's `[data-scene-slot]`, under the map. Resolves to an unmount
 * function, or `undefined` when there's no slot, the chunk fails to load, or `stopped()` turned true
 * while it loaded. Once the scene has drawn, the stage has `data-scene3d="ready"` and
 * `data-renderer="webgl"`, and its CSS hides the 2D map.
 */
export async function mountScene(
  stage: HTMLElement,
  load: () => Promise<SceneModule> = loadScene,
  stopped: () => boolean = () => false,
): Promise<(() => void) | undefined> {
  const slot = stage.querySelector<HTMLElement>('[data-scene-slot]');
  if (!slot) return undefined;
  let module: SceneModule;
  try {
    module = await load();
  } catch {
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
  const unmount = () => {
    if (!mounted) return;
    mounted = false;
    root.unmount();
    container.remove();
    delete stage.dataset.scene3d;
    stage.dataset.renderer = 'svg';
  };
  root.render(
    createElement(module.default, {
      onReady: () => {
        if (!mounted) return;
        stage.dataset.scene3d = 'ready';
        stage.dataset.renderer = 'webgl';
      },
      // After the current render, since React can't unmount a root while it renders it.
      onError: () => {
        queueMicrotask(unmount);
      },
    }),
  );
  return unmount;
}

/**
 * Starts the scene for the stage and returns a stop function, safe to call before the chunk has
 * loaded (a StrictMode double mount stops the first start at once).
 */
export function startScene3d(stage: HTMLElement, load: () => Promise<SceneModule> = loadScene): () => void {
  let stopped = false;
  let unmount: (() => void) | undefined;
  void mountScene(stage, load, () => stopped).then((done) => {
    unmount = done;
  });
  return () => {
    stopped = true;
    // Usually called from another island's effect cleanup: React can't unmount a root while it is
    // committing, so the scene goes after the current task.
    const done = unmount;
    if (done) queueMicrotask(done);
  };
}

/**
 * `startScene3d` for the `fixtures` build: also puts `window.__scene3d` up, so the e2e test can stop
 * and restart the scene in place and read the memory each mount reports (stage-4 Task 7).
 */
export function startScene3dWithHook(
  stage: HTMLElement,
  load: () => Promise<SceneModule> = loadScene,
): () => void {
  let stop = startScene3d(stage, load);
  window.__scene3d = {
    start: () => {
      stop();
      stop = startScene3d(stage, load);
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
