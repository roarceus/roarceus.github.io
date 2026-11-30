import { useEffect, useRef } from 'react';
import { PCFShadowMap, PerspectiveCamera, WebGLRenderer } from 'three';

import { sceneLayout } from '@/lib/scene/layout';
import { $snapshot } from '@/lib/state/snapshot-loader';

import { buildScene, pickTier } from './build';
import { fitCamera } from './camera';
import { startLoop } from './loop';
import { readPalette } from './palette';

import type { SceneProps } from './types';

/** The concept's fog ran from about 1.1 to 2 times the camera distance: the far ground fades out. */
const FOG = { near: 1.1, far: 2 };

/**
 * The 3D scene island (stage-4 Task 7, ADR 0006): draws the static cluster from the content snapshot
 * and reports ready after the first frame, which hides the 2D map. Renders on demand (a resize, for
 * now). The canvas is decorative: the panel and the terminal carry everything (design doc §12).
 * Cleanup frees every geometry, material, and the renderer, and is safe under a StrictMode double
 * mount.
 */
export default function Scene3D({ onReady, onError }: SceneProps) {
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
    let started = false;
    let stop: (() => void) | undefined;
    let fit: (() => void) | undefined;
    const observer = new ResizeObserver(() => fit?.());
    // A lost context (the GPU reset, out of memory) would leave a dead canvas over the hidden map: hand
    // back to the map instead. Bringing the scene back after a restore comes with 4b-4's switching.
    const lost = () => {
      onError();
    };
    canvas.addEventListener('webglcontextlost', lost);

    const start = (objects: ReturnType<typeof buildScene>) => {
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
      observer.observe(canvas);
      fit();
      stop = () => {
        loop.dispose();
        objects.dispose();
        hook?.memory.push({ baseline, drawn, freed: { ...renderer.info.memory } });
      };
    };

    // The cluster comes from the snapshot the terminal loads; until it's there, the map stays.
    // (subscribe calls back at once with the current state.)
    const unsubscribe = $snapshot.subscribe((state) => {
      if (started || state.status !== 'ready') return;
      started = true;
      try {
        start(buildScene(sceneLayout(state.data), tier, readPalette(canvas)));
      } catch {
        onError();
      }
    });

    return () => {
      unsubscribe();
      canvas.removeEventListener('webglcontextlost', lost);
      observer.disconnect();
      stop?.();
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }, [onReady, onError]);

  return <canvas ref={canvasRef} aria-hidden="true" className="block h-full w-full" />;
}
