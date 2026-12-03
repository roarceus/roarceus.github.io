import { atom } from 'nanostores';

import type { PanelTarget } from '@/lib/commands/types';

/**
 * What the detail panel shows (inventory §3), apart from `$selection` (what the scene selects):
 * `get certificates` shows the list while the first certificate is selected. Undefined is the about
 * view. `id` is the terminal entry that opened it, so phones know the sheet should show this view
 * rather than that run's output. Only `state/run.ts` and the deep link's Back write it.
 */
export const $panel = atom<{ target: PanelTarget; id: number } | undefined>(undefined);

/** `top skills` keeps the camera where it is (inventory §1: "No Home"); other lists glide home. */
export const keepsCamera = (panel: PanelTarget | undefined): boolean => panel?.kind === 'skills';
