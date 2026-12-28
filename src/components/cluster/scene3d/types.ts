import type { Rect } from '@/lib/scene/declutter';

import type { BayPlan } from './bay';
import type { Plunger } from './plunger';
import type { LostSignal } from './signal';
import type { ComponentType } from 'react';

/** What the lazy scene component gets from the loader (stage-4 Task 6). */
export interface SceneProps {
  /** The scene drew its first frame. */
  onReady: () => void;
  /** The GPU dropped the context: show the 2D map; the scene stays mounted and calls `onReady` again
   * if the context comes back. */
  onLost: () => void;
  /** The scene couldn't start (no context, a renderer error): fall back to the 2D map. */
  onError: () => void;
  /** The frame rate stayed low (design doc §10): fall back to the 2D map until "Try 3D again". */
  onSlow: () => void;
}

/** The lazy chunk's shape: `import('./Scene3D')`. */
export interface SceneModule {
  default: ComponentType<SceneProps>;
}

interface Memory {
  geometries: number;
  textures: number;
}

/** One mount's GPU memory (renderer.info.memory): at the start, after the first frame, after cleanup. */
interface SceneMemory {
  baseline: Memory;
  drawn: Memory;
  freed: Memory;
}

/** A resize the scene saw (test hook): its canvas size and, when the scene refit, what it knew then. */
export interface SceneFit {
  at: number;
  /** What asked: the canvas's observer, the scene's start, or its first draw. */
  by: 'canvas' | 'start' | 'draw';
  width: number;
  height: number;
  /** Absent when no scene was running to refit. */
  room?: boolean;
  roomAtView?: boolean;
  dragging?: boolean;
}

declare global {
  interface Window {
    /** Test-only, in the `fixtures` build: set before the page loads, phones draw 3D in software too. */
    __software3d?: boolean;
    /** Test-only, in the `fixtures` build: the low-fps check runs only when a test sets its limits. */
    __fpsWatch?: { below: number; forMs: number };
    /** Test-only, in the `fixtures` build: e2e restarts the scene and reads its memory (Task 7). */
    __scene3d?: {
      start: () => void;
      stop: () => void;
      memory: SceneMemory[];
      /** The last resizes and refits, oldest first, for a failing refit test to print (#191). */
      fits: SceneFit[];
      /** What the adapter shows (Task 7b), set while a scene is drawn. */
      state?: () => {
        selected: string | undefined;
        focused: string | undefined;
        dimmed: string[];
        lit: string[];
        /** The failing pods, which smoke, and what the cranes carry, `in:pod` or `out:pod` (#308). */
        smoking: string[];
        lifting: string[];
        /** The nodes whose barge is up, or on its way. */
        barges: string[];
        /** The award whose flag is orange with its island (#309). */
        award: string | undefined;
      };
      /** Where an object's center is on the page, in client pixels (Task 8a). */
      /** Inside a pod (#191): its slug once the room shows. */
      room?: () => string | undefined;
      screen?: (key: string) => { x: number; y: number } | undefined;
      /** What a click at this point of the page picks (#309). */
      pick?: (x: number, y: number) => string | undefined;
      /** The camera against its target (Task 8a): distance, polar angle from straight up, and limits. */
      camera?: () => {
        distance: number;
        polar: number;
        position: number[];
        target: number[];
        limits: { minDistance: number; maxDistance: number; maxPolarAngle: number };
      };
      /** Whether anything but idle motion (the sea, the heartbeats) moves: the camera, packets, pulses, the arrival. */
      moving?: () => boolean;
      /** Whether the camera does: a glide, or a drag settling. */
      gliding?: () => boolean;
      /** Frames drawn since the scene started, and what the last one cost. */
      frames?: () => { drawn: number; calls: number; triangles: number };
      /** Packets sent since the scene started, and what flies now (4c-2). */
      packets?: () => { sent: number; flying: number; heartbeats: number; pulses: number };
      /** Where the visitor's ship is, on the water (#310). */
      ship?: () => readonly [number, number, number];
      /** Where things are in the bay around the harbor, once all of it shows (#339). */
      bay?: () => BayPlan | undefined;
      /** Losing the connection (#341), once the helm's code is there. */
      signal?: () => LostSignal['test'] | undefined;
      /** Whether all of the landmarks shows (#343). */
      landmarks?: () => boolean;
      /** My booth once all of it shows (#344): `here` while the visitor is at its counter. */
      booth?: () => 'here' | 'there' | undefined;
      /** The plunger's raft (#367), once it shows: where it is, on which stretch of its way, and what it covers. */
      plunger?: () => (ReturnType<Plunger['at']> & { stretch: string; covers: Rect | undefined }) | undefined;
      /** The sound (#350): the audio's own state once it's on, and what's heard now. */
      sound?: () => { audio: AudioContextState | undefined; playing: string[] };
      /** Whether the visitor steers it (#329). */
      steering?: () => boolean;
      /** Where the ship's bow points (`sail.ts`), and where on the page the pier is that `Dock` stands over. */
      heading?: () => number;
      mooring?: () => { x: number; y: number } | undefined;
      /** Puts `Dock` as if its pier were at this spot of the page, until the scene is rebuilt (#357). */
      moorAt?: (x: number, y: number) => void;
    };
  }
}
