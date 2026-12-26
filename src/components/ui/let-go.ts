import type { MouseEvent } from 'react';

/**
 * After a mouse or a finger the button lets go of the focus: the next key to steer drew a ring around it (#341). A click
 * by keyboard has no `detail`, and keeps it.
 */
export function letGo({ detail, currentTarget }: MouseEvent<HTMLElement>): void {
  if (detail > 0) currentTarget.blur();
}
