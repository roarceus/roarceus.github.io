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
 * The pod the terminal is inside (`exec`, #106), or undefined at the cluster level. Each run sets it
 * from its result: the interior commands keep or move it, `help` keeps it, anything else leaves.
 */
export const $insidePod = atom<string | undefined>(undefined);

/**
 * Which renderer the stage shows (design doc stage-4 §6, §10). `2d` with no reason: 3D hasn't loaded (yet).
 * The reasons: `lost` (the GPU dropped the context; a restore brings the scene back), `failed` (the
 * chunk didn't load), `error` (it couldn't start), or `slow` (the frame rate stayed low); then the stage
 * stays 2D until "Try 3D again".
 * Never stored across visits.
 */
export type SceneMode = { mode: '3d' } | { mode: '2d'; reason?: 'lost' | 'failed' | 'error' | 'slow' };

export const $sceneMode = atom<SceneMode>({ mode: '2d' });

/**
 * The visitor steers the ship (#329). Here and not in the scene's code: an atom outside what the page starts with costs
 * 180 bytes.
 */
export const $steering = atom(false);

/**
 * What shows of the welcome (#362): the arrival card, or the turn of the lighthouse, which the card and the about view
 * ask for and the 3D scene plays. Here for the same reason.
 */
export const $intro = atom<'card' | 'turn' | undefined>(undefined);
