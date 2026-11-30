import { useEffect, useRef } from 'react';
import { PCFShadowMap, PerspectiveCamera, WebGLRenderer } from 'three';

import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { sceneLayout } from '@/lib/scene/layout';
import { $snapshot } from '@/lib/state/snapshot-loader';

import { connectScene } from './adapter';
import { buildScene, pickTier } from './build';
import { fitCamera } from './camera';
import { startLoop } from './loop';
import { readPalette } from './palette';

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
 */
export default function Scene3D({ onReady, onLost, onError }: SceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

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
      const objects = buildScene(sceneLayout(data), tier, palette);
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
      if (hook) hook.state = link.state;
      fit = () => {
        const { clientWidth: width, clientHeight: height } = canvas;
        if (width === 0 || height === 0) return;
        renderer.setSize(width, height, false);
        const distance = fitCamera(camera, objects.extent, width / height);
        if (objects.scene.fog && 'near' in objects.scene.fog) {
          objects.scene.fog.near = distance * FOG.near;
          objects.scene.fog.far = distance * FOG.far;
        }
        loop.resume();
        loop.invalidate();
      };
      fit();
      stop = (freed) => {
        fit = undefined;
        loop.dispose();
        link.stop();
        objects.dispose();
        if (hook) delete hook.state;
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

  return <canvas ref={canvasRef} aria-hidden="true" className="block h-full w-full" />;
}
