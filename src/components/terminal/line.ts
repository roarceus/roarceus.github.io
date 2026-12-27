import { atom } from 'nanostores';

import { $terminalOpen } from '@/lib/state/terminal';

import type { InputHTMLAttributes } from 'react';

/** What the prompt and its suggestions (#361) share. */

/**
 * The line in the prompt. `quiet`: it lists nothing, as after Esc or for a line out of the history, or while the focus
 * is `away`, which brings the list back with it.
 */
export const $line = atom<{ text: string; quiet: boolean | 'away' }>({ text: '', quiet: false });

export function setLine(text: string, quiet = false): void {
  // The first letter opens the terminal over the prompt, and so does a click; focus alone doesn't (#359).
  if (text !== '') $terminalOpen.set(true);
  $line.set({ text, quiet });
}

/** What the open list says about itself on the input. */
export const $listProps = atom<InputHTMLAttributes<HTMLInputElement>>({});
