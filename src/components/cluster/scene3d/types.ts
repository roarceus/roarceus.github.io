import type { ComponentType } from 'react';

/** What the lazy scene component gets from the loader (stage-4 Task 6). */
export interface SceneProps {
  /** The scene drew its first frame. */
  onReady: () => void;
  /** The scene couldn't start (no context, a renderer error): fall back to the 2D map. */
  onError: () => void;
}

/** The lazy chunk's shape: `import('./Scene3D')`. */
export interface SceneModule {
  default: ComponentType<SceneProps>;
}
