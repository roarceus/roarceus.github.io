import { atom } from 'nanostores';

/**
 * The skill label selector the scene lights up (design doc stage-4 §5): `get pods -l skill=<name>` sets
 * it, and a command that selects something, or `clear`, clears it. Skills are lowercased.
 */
export const $sceneFilter = atom<{ skill: string } | undefined>(undefined);

/**
 * Counts the times something asked for the home view (Esc, `cluster-info`): the 3D scene glides home on
 * each, even when nothing was selected and only the camera had moved.
 */
export const $homeView = atom(0);

/**
 * Which renderer the stage shows (design doc stage-4 §6, §10). `2d` with a reason: `size` (the window
 * is under 900px wide; it comes back by itself), `lost` (the GPU dropped the context; a restore brings
 * the scene back), or `error` (it couldn't start). After `lost` or `error`, the stage stays 2D until
 * "Try 3D again". Never stored across visits.
 */
export type SceneMode = { mode: '3d' } | { mode: '2d'; reason: 'size' | 'lost' | 'error' };

export const $sceneMode = atom<SceneMode>({ mode: '2d', reason: 'size' });
