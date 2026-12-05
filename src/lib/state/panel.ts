import { atom } from 'nanostores';

import type { PanelTarget } from '@/lib/commands/types';

import { $selection } from './selection';

/**
 * What the detail panel shows (inventory §3), apart from `$selection` (what the scene selects):
 * `get certificates` shows the list while the first certificate is selected. Undefined is the about
 * view. `id` is the terminal entry that opened it, so phones know their window should show this view
 * rather than that run's output. Only `state/run.ts` and the deep link's Back write it.
 */
export const $panel = atom<{ target: PanelTarget; id: number } | undefined>(undefined);

/**
 * Whether the details window is open on phones (ADR 0008), where the panel covers part of the map. Its own
 * state, because `$panel` undefined is the about view. Any run opens it; only phones look at it.
 */
export const $panelOpen = atom(false);

/** Closes the details with nothing selected. A skill filter stays, so its pods stay lit on the map. */
export function closePanel(): void {
  $panelOpen.set(false);
  $panel.set(undefined);
  $selection.set(undefined);
}

/** `top skills` keeps the camera where it is (inventory §1: "No Home"); other lists glide home. */
export const keepsCamera = (panel: PanelTarget | undefined): boolean => panel?.kind === 'skills';
