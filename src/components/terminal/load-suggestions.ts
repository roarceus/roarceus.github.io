import { atom } from 'nanostores';

import type * as Chunk from './Suggestions';

/**
 * The suggestions (#361) are a chunk of their own, since startup has no room for them: it loads when the terminal opens
 * or the prompt gets the focus.
 */
export const $suggestions = atom<typeof Chunk | undefined>(undefined);

let loading: Promise<void> | undefined;

/** Offline, or after a deploy, it fails: the prompt works without, and the next focus tries again. */
export const loadSuggestions = (): Promise<void> =>
  (loading ??= import('./Suggestions').then(
    (chunk) => {
      $suggestions.set(chunk);
    },
    () => {
      loading = undefined;
    },
  ));

export const isLoading = (): boolean => loading !== undefined && !$suggestions.get();
