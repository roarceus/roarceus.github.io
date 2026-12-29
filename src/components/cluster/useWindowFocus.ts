import { useEffect, useRef, type RefObject } from 'react';

import { escapedByPointer } from './scene-keys';

/**
 * Moves focus into the phone's details window when it opens or a command run from outside it changes it
 * (`runId`), and gives it back to the control that opened it when it closes. The heading over the map takes
 * it when there is none: Safari doesn't focus a tapped link, and a `?run=` link opens it with the page.
 */
export function useWindowFocus(
  panel: RefObject<HTMLElement | null>,
  { phone, open, runId }: { phone: boolean; open: boolean; runId: number | undefined },
): void {
  const openerRef = useRef<Element | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = phone && open;
    if (!phone || escapedByPointer()) return;
    const from = document.activeElement;
    if (open) {
      if (panel.current?.contains(from)) return;
      // A link in the window that ran a command is gone by now, which leaves focus on the body.
      if (!wasOpen || from !== document.body) openerRef.current = from;
      panel.current?.focus({ preventScroll: true });
    } else if (wasOpen) {
      // Esc pressed on something under the window: it shows now, and keeps its focus (WCAG 2.4.11).
      if (from !== document.body && !panel.current?.contains(from)) return;
      const opener = openerRef.current;
      if (opener instanceof HTMLElement || opener instanceof SVGElement) opener.focus();
      if (opener === document.body || document.activeElement !== opener)
        document.getElementById('cluster-heading')?.focus();
    }
  }, [panel, phone, open, runId]);
}
