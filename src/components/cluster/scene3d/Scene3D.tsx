import { useEffect, useRef, useState } from 'react';
import { Box3, PCFShadowMap, PerspectiveCamera, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { button } from '@/components/ui/recipes';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { sceneLayout } from '@/lib/scene/layout';
import { objectCommand, sceneObjects, type SceneObject } from '@/lib/scene/objects';
import { runCommand } from '@/lib/state/run';
import { $snapshot } from '@/lib/state/snapshot-loader';

import { connectScene } from './adapter';
import { buildScene, pickTier } from './build';
import { boundPan, cameraLimits, fitCamera, fitTarget } from './camera';
import { startLoop } from './loop';
import { ObjectList } from './ObjectList';
import { readPalette } from './palette';
import { pickable, startPicking } from './pick';

import type { SceneProps } from './types';

/** The concept's fog ran from about 1.1 to 2 times the camera distance: the far ground fades out. */
const FOG = { near: 1.1, far: 2 };

/**
 * The 3D scene island (stage-4 Tasks 7 and 7b, ADR 0006): draws the cluster from the content snapshot,
 * connects it to the stores through the adapter, and reports ready after the first frame, which hides
 * the 2D map. Renders on demand (a resize, a selection, a filter). The canvas is decorative: the panel
 * and the terminal carry everything (design doc §12). A lost context hands the stage to the map; a
 * restore rebuilds the scene and reports ready again. Cleanup frees every geometry, material, and the
 * renderer, and is safe under a StrictMode double mount.
 *
 * Picking, the keyboard list, and Home (Task 8a): a click on an object runs its command (selection then
 * comes back through the stores, like a typed command), a click on empty ground or Home goes back to the
 * home view, and the camera orbits within limits that keep it above the ground and near the cluster.
 */
export default function Scene3D({ onReady, onLost, onError }: SceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** The drawn scene's objects for the keyboard list; empty while nothing is drawn. */
  const [objects, setObjects] = useState<readonly SceneObject[]>([]);
  const focusRef = useRef<(key: string | undefined) => void>(undefined);
  const homeRef = useRef<() => void>(undefined);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    } catch {
      onError();
      return;
    }
    // Capped at 2 (design doc §10): sharper than that costs GPU time nobody sees.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const tier = pickTier(renderer.capabilities);
    renderer.shadowMap.enabled = tier === 'high';
    renderer.shadowMap.type = PCFShadowMap;
    const hook = window.__scene3d;
    const baseline = { ...renderer.info.memory };
    const camera = new PerspectiveCamera();
    let snapshot: ClusterSnapshot | undefined;
    // While the context is lost nothing starts: a draw would report ready over a dead canvas.
    let contextLost = false;
    let stop: ((freed: boolean) => void) | undefined;
    let fit: (() => void) | undefined;
    const observer = new ResizeObserver(() => fit?.());
    observer.observe(canvas);

    const start = (data: ClusterSnapshot) => {
      const palette = readPalette(canvas);
      const layout = sceneLayout(data);
      const objects = buildScene(layout, tier, palette);
      let ready = false;
      let drawn = baseline;
      // Paused until the first fit, so the first frame (which hides the map) is never unframed.
      const loop = startLoop(() => {
        renderer.render(objects.scene, camera);
        if (ready) return;
        ready = true;
        drawn = { ...renderer.info.memory };
        onReady();
      });
      loop.pause();
      const link = connectScene(objects, {
        palette,
        podSkills: new Map(
          data.projects.map((project) => [project.slug, project.tech.map((skill) => skill.toLowerCase())]),
        ),
        initial: data.selected === undefined ? undefined : `node:${data.selected}`,
        invalidate: () => {
          loop.invalidate();
        },
      });
      // No damping: the camera moves only while the pointer does, so frames stay on demand.
      const controls = new OrbitControls(camera, canvas);
      // Pans slide along the ground: screen-space panning would push the target up, and boundPan
      // would throw that away.
      controls.screenSpacePanning = false;
      const moved = () => {
        // A pan past the cluster's edge is pulled back; update() reports the change again, in bounds.
        if (boundPan(controls.target, camera.position, objects.extent)) controls.update();
        loop.invalidate();
      };
      controls.addEventListener('change', moved);
      let hovered: string | undefined;
      let listed: string | undefined;
      const stopPicking = startPicking(canvas, camera, objects, {
        onPick: (key) => {
          const command = key === undefined ? undefined : objectCommand(key);
          if (command !== undefined) void runCommand(command, 'link');
          else fit?.();
        },
        onHover: (key) => {
          hovered = key;
          if (listed === undefined) link.focus(key);
        },
      });
      // The home view: fitted to the box, so a resize goes home too.
      fit = () => {
        const { clientWidth: width, clientHeight: height } = canvas;
        if (width === 0 || height === 0) return;
        renderer.setSize(width, height, false);
        const distance = fitCamera(camera, objects.extent, width / height);
        if (objects.scene.fog && 'near' in objects.scene.fog) {
          objects.scene.fog.near = distance * FOG.near;
          objects.scene.fog.far = distance * FOG.far;
        }
        controls.target.copy(fitTarget(objects.extent));
        Object.assign(controls, cameraLimits(distance));
        controls.update();
        loop.resume();
        loop.invalidate();
      };
      fit();
      // The list's focus wins over a hover, so the outline stays on what the keyboard is on.
      focusRef.current = (key) => {
        listed = key;
        link.focus(key ?? hovered);
      };
      homeRef.current = () => fit?.();
      setObjects(sceneObjects(layout));
      if (hook) {
        hook.state = link.state;
        const roots = new Map([...pickable(objects)].map(([object, key]) => [key, object]));
        hook.screen = (key) => {
          const root = roots.get(key);
          if (!root) return undefined;
          const point = new Box3().setFromObject(root).getCenter(new Vector3()).project(camera);
          const box = canvas.getBoundingClientRect();
          return {
            x: box.left + ((point.x + 1) / 2) * box.width,
            y: box.top + ((1 - point.y) / 2) * box.height,
          };
        };
        hook.camera = () => {
          const offset = camera.position.clone().sub(controls.target);
          return {
            distance: offset.length(),
            polar: Math.acos(offset.y / offset.length()),
            position: camera.position.toArray(),
            target: controls.target.toArray(),
            limits: {
              minDistance: controls.minDistance,
              maxDistance: controls.maxDistance,
              maxPolarAngle: controls.maxPolarAngle,
            },
          };
        };
      }
      stop = (freed) => {
        fit = undefined;
        focusRef.current = undefined;
        homeRef.current = undefined;
        setObjects([]);
        stopPicking();
        controls.removeEventListener('change', moved);
        controls.dispose();
        loop.dispose();
        link.stop();
        objects.dispose();
        if (hook) {
          delete hook.state;
          delete hook.screen;
          delete hook.camera;
        }
        if (freed) hook?.memory.push({ baseline, drawn, freed: { ...renderer.info.memory } });
      };
    };
    const tryStart = (data: ClusterSnapshot) => {
      try {
        start(data);
      } catch {
        onError();
      }
    };

    // A lost context (the GPU reset, out of memory) would leave a dead canvas: hand the stage to the map
    // and stop drawing. preventDefault tells the browser we can restore, so it may give the context back.
    const lost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
      stop?.(false);
      stop = undefined;
      onLost();
    };
    // three.js rebuilds its own state first (its listener was added before ours); we rebuild the scene.
    const restored = () => {
      contextLost = false;
      stop?.(false);
      stop = undefined;
      if (snapshot) tryStart(snapshot);
    };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);

    // The cluster comes from the snapshot the terminal loads; until it's there, the map stays.
    // (subscribe calls back at once with the current state.)
    const unsubscribe = $snapshot.subscribe((state) => {
      if (snapshot || state.status !== 'ready') return;
      snapshot = state.data;
      if (!contextLost) tryStart(state.data);
    });

    return () => {
      unsubscribe();
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      observer.disconnect();
      stop?.(true);
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }, [onReady, onLost, onError]);

  return (
    <>
      <canvas ref={canvasRef} aria-hidden="true" className="block h-full w-full" />
      {objects.length > 0 && (
        // Top of the scene: the list (shown while it has focus) and Home on the right. The notice takes
        // the top left only in 2D, where this hides; the legend floats over the bottom left.
        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-end gap-2 in-data-[renderer=svg]:hidden">
          <div className="relative min-w-0 flex-1">
            <ObjectList
              objects={objects}
              onFocus={(key) => focusRef.current?.(key)}
              onRun={(command) => void runCommand(command, 'link')}
            />
          </div>
          <button
            type="button"
            aria-label="Reset camera to the home view"
            className={`${button('secondary')} pointer-events-auto shrink-0 bg-surface-1`}
            onClick={() => homeRef.current?.()}
          >
            Home
          </button>
        </div>
      )}
    </>
  );
}
