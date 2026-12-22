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
 * Whether the details are open: the card on the desk, the window on phones (ADR 0008). Its own state, because
 * `$panel` undefined is the about view. They start folded.
 */
export const $panelOpen = atom(false);

/**
 * Goes back to the start: the details closed and nothing selected. A skill filter stays, so its pods stay lit on
 * the map.
 */
export function closePanel(): void {
  $panelOpen.set(false);
  $panel.set(undefined);
  $selection.set(undefined);
}

/** Folds the details card, or closes the phone's window; what's selected stays selected. */
export function hideDetails(): void {
  $panelOpen.set(false);
}

/** `top skills` keeps the camera where it is (inventory §1: "No Home"); other lists glide home. */
/** Inside a pod, the object whose details show: both maps draw it larger. */
export const pickedPart = (panel: PanelTarget | undefined) => {
  if (panel?.kind !== 'interior') return undefined;
  return panel.view.part === 'decoded' ? 'secret' : panel.view.part;
};

export const keepsCamera = (panel: PanelTarget | undefined): boolean => panel?.kind === 'skills';
