import { useLayoutEffect, useRef, type FocusEvent, type RefObject } from 'react';

/**
 * Moves the focus to `next` in `root` when the control that had it leaves or hides (WCAG 2.4.3), as a button does that
 * shows only while a pod fails (#359). The browser has dropped the focus by then and React sends no blur while it
 * commits, so the control is remembered. Spread the result on the root.
 */
export function useKeepFocus(root: RefObject<HTMLElement | null>, next: string) {
  const focused = useRef<Element>(null);
  useLayoutEffect(() => {
    const from = focused.current;
    if (!from || (from.isConnected && !from.closest('[hidden]'))) return;
    focused.current = null;
    const active = document.activeElement;
    if (active === null || active === document.body || active === from)
      root.current?.querySelector<HTMLElement>(next)?.focus({ preventScroll: true });
  });
  return {
    onFocus: (event: FocusEvent) => {
      focused.current = event.target;
    },
    onBlur: () => {
      focused.current = null;
    },
  };
}
