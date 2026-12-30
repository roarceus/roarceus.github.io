import { createElement } from 'react';
import { createRoot } from 'react-dom/client';

import { $arrival, arrivalEvent, endArrival, startArrival } from '@/lib/state/arrival';
import { $sceneMode } from '@/lib/state/scene';
import type { SceneMode } from '@/lib/state/scene';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { announce } from '@/lib/state/terminal';

import { releaseHold } from './hold';
import { sceneScreen } from './screen';

import type { SceneModule } from './types';

/**
 * The lazy 3D scene loader (stage-4 Tasks 6 and 7b, ADR 0006). The 3D chunk (three.js and our scene
 * code) loads only with WebGL2 (three.js r187 needs it), at every window size (ADR 0008), except
 * phones whose browser would draw it in software (no GPU, or one it won't use), where it would hold up
 * the page. Everyone else keeps the server-rendered 2D map. A lost context, a chunk that fails to load,
 * or a failed start falls back to the map with a notice. During the arrival (#312) each loading step it takes is an event,
 * and each failure ends it. This file never imports three.js itself.
 */

/** Where the browser has no idle callbacks (Safari), phones wait this long after the page has loaded. */
const SETTLE_MS = 200;
/**
 * The longest a phone waits for an idle moment, and any page for a paint. Chromium can stop giving idle moments when
 * the window changes while the page loads (about 1 load in 100), and 3D then waited 6 s or more, until something else
 * repainted (#309).
 */
const IDLE_LIMIT_MS = 1000;

export const NOTICE = {
  lost: 'Showing the 2D map. The 3D view lost its graphics context.',
  error: "Showing the 2D map. The 3D view couldn't start.",
  failed: 'Showing the 2D map. The 3D view failed to load.',
  slow: 'Showing the 2D map. The 3D view was running too slowly.',
  restored: '3D view restored.',
} as const;

/** What the arrival's events call the 3D scene. */
const IMAGE = 'image "harbor"';

const loadScene = (): Promise<SceneModule> => {
  // Together with the scene, whose first frame needs it (#312). The scene asks again, and deals with a failure.
  if ($arrival.get() === 'loading') import('./flight').catch(() => undefined);
  return import('./Scene3D');
};

/** Renderers that draw on the processor: Chrome's fallback, Mesa's, and Windows' (no GPU, or one it won't use). */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render/i;

/** The graphics renderer's name. Chrome and Safari give it only through the debug extension. */
function rendererOf(gl: WebGL2RenderingContext): string {
  const name = String(gl.getParameter(gl.RENDERER));
  if (name !== 'WebKit WebGL') return name;
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  return debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : name;
}

/**
 * True when the browser has WebGL2, on a phone only with graphics hardware (unless `software`, for e2e tests
 * on machines without a GPU). Creates and frees one throwaway context.
 */
export function canUse3d(win: Window, { software = false } = {}): boolean {
  try {
    const gl = win.document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    const drawsInSoftware = sceneScreen(win).phone && !software && SOFTWARE.test(rendererOf(gl));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !drawsInSoftware;
  } catch {
    return false;
  }
}

/**
 * Runs `go`, which asks for WebGL: the page stands still until the browser answers, for over 5 s when something else
 * keeps the graphics busy (#400). So a desk-size screen first paints what hydration added, the command line among it. On
 * phones it waits until the page has loaded, gone quiet, and painted, so 3D never competes with the first paint for a
 * slow processor: asked for earlier, WebGL held the page up until that paint, for up to 0.8 s (#383). Returns a cancel.
 */
function whenSettled(win: Window & typeof globalThis, go: () => void): () => void {
  let idle: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (!sceneScreen(win).phone) {
    const frame = win.requestAnimationFrame(() => {
      clearTimeout(timer);
      // A frame's callbacks run before its paint, a timer after it.
      timer = setTimeout(go);
    });
    // A tab in the background never paints.
    timer = setTimeout(() => {
      win.cancelAnimationFrame(frame);
      go();
    }, IDLE_LIMIT_MS);
    return () => {
      win.cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }
  const start = () => {
    seen.disconnect();
    clearTimeout(timer);
    go();
  };
  const seen = new win.PerformanceObserver(start);
  const quiet = () => {
    // A tab in the background never paints.
    timer = setTimeout(start, IDLE_LIMIT_MS);
    seen.observe({ type: 'paint', buffered: true });
  };
  const rest = () => {
    if ('requestIdleCallback' in win) idle = win.requestIdleCallback(quiet, { timeout: IDLE_LIMIT_MS });
    else timer = setTimeout(quiet, SETTLE_MS);
  };
  if (win.document.readyState === 'complete') rest();
  else win.addEventListener('load', rest, { once: true });
  return () => {
    win.removeEventListener('load', rest);
    if (idle !== undefined) win.cancelIdleCallback(idle);
    seen.disconnect();
    clearTimeout(timer);
  };
}

interface SceneEvents {
  onReady: () => void;
  onLost: () => void;
  onError: () => void;
  /** The chunk itself didn't load (offline, or a deploy replaced it). */
  onFailed: () => void;
  onSlow: () => void;
}

/**
 * Mounts the scene into the stage's `[data-scene-slot]`, under the map. Resolves to an unmount
 * function, or `undefined` when there's no slot, the chunk fails to load (`onFailed`), or `stopped()`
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
    if (!stopped()) events.onFailed?.();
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
      // Unmounted too, so a slow scene stops drawing and frees the GPU.
      onSlow: () => {
        queueMicrotask(() => {
          if (!mounted) return;
          unmount();
          events.onSlow?.();
        });
      },
    }),
  );
  return unmount;
}

interface StartOptions {
  load?: () => Promise<SceneModule>;
  win?: Window & typeof globalThis;
  /** 3D on phones with software graphics too. */
  software?: boolean;
}

/**
 * Runs the stage's renderer for the page's life and returns a stop function, safe to call before the
 * chunk has loaded (a StrictMode double mount stops the first start at once). Writes `$sceneMode` and
 * shows the fallback notice from it.
 */
export function startScene3d(
  stage: HTMLElement,
  { load = loadScene, win = window, software = false }: StartOptions = {},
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
  // The head script holds the 2D map back while 3D loads (#185): let it show once 3D has drawn or won't.
  const release = () => {
    releaseHold(stage.ownerDocument);
  };

  /** Drops the scene, mounted or still loading. Unmounts after the current task: this often runs
   * from another island's effect cleanup, and React can't unmount a root while it commits. */
  const drop = () => {
    generation++;
    const done = unmount;
    unmount = undefined;
    if (done) queueMicrotask(done);
  };

  /** 3D won't come (or not now): the map, at once. The arrival's closing lines would say otherwise. */
  const giveUp = () => {
    release();
    endArrival({ closing: false });
  };
  /** Loads the scene, and says so in the arrival. */
  const pull = async () => {
    const from = performance.now();
    arrivalEvent('Pulling', IMAGE);
    const module = await load();
    arrivalEvent('Pulled', `${IMAGE} in ${String(Math.round(performance.now() - from))}ms`);
    return module;
  };

  const mount = () => {
    if (!canUse3d(win, { software })) {
      giveUp();
      return;
    }
    const id = ++generation;
    // A scene that didn't load, couldn't start, or ran too slowly: unmounted, and 2D until Try 3D again.
    const fail = (reason: 'failed' | 'error' | 'slow') => {
      if (id === generation) unmount = undefined;
      set({ mode: '2d', reason });
      giveUp();
      announce(NOTICE[reason]);
    };
    void mountScene(stage, pull, () => stopped || id !== generation, {
      onReady: () => {
        const restored = fallback() === 'lost';
        set({ mode: '3d' });
        release();
        if (restored) announce(NOTICE.restored);
      },
      onLost: () => {
        set({ mode: '2d', reason: 'lost' });
        giveUp();
        announce(NOTICE.lost);
      },
      onError: () => {
        fail('error');
      },
      onFailed: () => {
        fail('failed');
      },
      onSlow: () => {
        fail('slow');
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
  startArrival();
  const cancel = whenSettled(win, mount);
  // 3D can't draw without the data file, so a failed one lets the map show now, not when the hold ends.
  const unwatch = $snapshot.subscribe(({ status }) => {
    if (status === 'error') giveUp();
  });

  return () => {
    stopped = true;
    cancel();
    unwatch();
    release();
    retry?.removeEventListener('click', onRetry);
    drop();
    set({ mode: '2d' });
  };
}

/**
 * `startScene3d` for the `fixtures` build: also puts `window.__scene3d` up, so the e2e test can stop
 * and restart the scene in place and read the memory each mount reports (stage-4 Task 7). A test that sets
 * `window.__software3d` gets 3D on phones without a GPU, as CI's machines are.
 */
export function startScene3dWithHook(stage: HTMLElement, given: StartOptions = {}): () => void {
  const options = { software: window.__software3d === true, ...given };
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
    fits: [],
  };
  return () => {
    stop();
    delete window.__scene3d;
  };
}
