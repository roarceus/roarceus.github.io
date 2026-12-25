import { focusRing } from '@/components/ui/recipes';

import type { MouseEvent } from 'react';

/**
 * The scene's 36px buttons. Not the `button()` recipe, whose `relative` would win over `absolute`. The hit area
 * grows to 44px, as the recipe's does.
 */
export const SCENE_BUTTON = [
  'inline-flex min-h-9 min-w-11 items-center',
  'rounded-md border border-border-strong bg-(--card) px-3 font-sans text-[0.8125rem] text-text',
  "hover:border-accent-soft hover:text-accent-soft after:absolute after:inset-x-0 after:-inset-y-1.25 after:content-['']",
  focusRing,
].join(' ');

/**
 * After a mouse or a finger the button lets go of the focus: the next key to steer drew a ring around it (#341). A click
 * by keyboard has no `detail`, and keeps it.
 */
export function letGo({ detail, currentTarget }: MouseEvent<HTMLElement>): void {
  if (detail > 0) currentTarget.blur();
}
