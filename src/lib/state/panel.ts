import { atom } from 'nanostores';

import type { PanelTarget } from '@/lib/commands/types';

import { $selection } from './selection';

/** A list a visitor opened something from: its command, its name, and the page they left it on (#380). */
export interface Step {
  run: string;
  label: string;
  page: number;
}

/** Where a view came from: the lists that lead back from it, and the page it opens on. */
export interface From {
  trail: Step[];
  page?: number;
}

/**
 * What the detail panel shows (inventory §3), apart from `$selection` (what the scene selects):
 * `get certificates` shows the list while the first certificate is selected. Undefined is the about
 * view. `id` is the terminal entry that opened it, so phones know their window should show this view
 * rather than that run's output. Only `state/run.ts` and the deep link's Back write it.
 */
export const $panel = atom<({ target: PanelTarget; id: number } & Partial<From>) | undefined>(undefined);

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

/** The two show the same thing. */
export const sameTarget = (a: PanelTarget | undefined, b: PanelTarget | undefined): boolean =>
  a?.kind === b?.kind && (a && 'name' in a && a.name) === (b && 'name' in b && b.name);

/** `top skills` keeps the camera where it is (inventory §1: "No Home"); other lists glide home. */
/** Inside a pod, the object whose details show: both maps draw it larger. */
export const pickedPart = (panel: PanelTarget | undefined) => {
  if (panel?.kind !== 'interior') return undefined;
  return panel.view.part === 'decoded' ? 'secret' : panel.view.part;
};

export const keepsCamera = (panel: PanelTarget | undefined): boolean => panel?.kind === 'skills';
