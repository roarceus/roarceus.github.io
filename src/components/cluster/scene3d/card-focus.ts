import { useLayoutEffect, type RefObject } from 'react';

/**
 * The focus goes back to what opened the card, or to the scene's heading where that's gone. After a mouse, or where
 * nothing had it, it goes nowhere: the next key to steer drew a ring around my name (#341).
 */
function giveBack(opener: HTMLElement | undefined, pointer: boolean) {
  if (pointer || opener === document.body) return;
  const heading = document.getElementById('cluster-heading');
  opener?.focus();
  if (!opener || document.activeElement !== opener) {
    heading?.focus();
    return;
  }
  // A turned phone draws a new scene, whose list has no row for it yet.
  setTimeout(() => {
    if (!opener.isConnected && document.activeElement === document.body) heading?.focus();
  });
}

/** For a card over the scene that takes the focus (#344, #341): the ring only for the keyboard, and the focus back. */
export function useCardFocus(
  ref: RefObject<HTMLElement | null>,
  opener: () => HTMLElement | undefined,
): void {
  // The focus moves here by script, so the browser can't tell a mouse from a keyboard, and drew its ring for both.
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    const by = (mouse: boolean) => card.toggleAttribute('data-pointer', mouse);
    /** Whether a mouse or a touch opened it. */
    const pointer = !document.activeElement?.matches(':focus-visible');
    by(pointer);
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    document.addEventListener('pointerdown', () => by(true), options);
    document.addEventListener('keydown', () => by(false), options);
    return () => {
      listeners.abort();
      // Someone who typed a command, or opened another card, is there already.
      if (card.contains(document.activeElement)) giveBack(opener(), pointer);
    };
  }, [ref, opener]);
}
