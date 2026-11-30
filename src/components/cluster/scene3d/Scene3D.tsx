import { useEffect, useRef } from 'react';
import { Color, WebGLRenderer } from 'three';

import type { SceneProps } from './types';

/**
 * The 3D scene island (stage-4 Task 6, ADR 0006). For now it only starts a renderer and clears to
 * the scene background, so the lazy chunk, its budget, and its cleanup are real before the scene
 * draws anything (Task 7 adds the cluster). The canvas is decorative: the map, the panel, and the
 * terminal carry everything (design doc §12).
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
    renderer.setClearColor(new Color(getComputedStyle(canvas).getPropertyValue('--scene-bg').trim()));
    const draw = () => {
      renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
      renderer.clear();
    };
    // Render on demand: only when the box changes size.
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    draw();
    onReady();
    return () => {
      observer.disconnect();
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }, [onReady, onError]);

  return <canvas ref={canvasRef} aria-hidden="true" className="block h-full w-full" />;
}
