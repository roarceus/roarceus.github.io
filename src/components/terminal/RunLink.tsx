import { plainHref } from '@/lib/commands/fallback';
import { runCommand } from '@/lib/state/run';
import type { RunSource } from '@/lib/state/terminal';
import { cursorForRun } from '@/lib/utils/cursor';

import type { MouseEvent, ReactNode } from 'react';

interface Props {
  /** The whole command line to run. */
  run: string;
  base: string;
  source: RunSource;
  className?: string;
  /** The run leaves the pod the terminal is in (#259). */
  leave?: boolean;
  /** A tooltip: the command buttons name their command (#305). */
  title?: string;
  /** What it shows is open. */
  current?: boolean;
  children: ReactNode;
}

/**
 * A command that looks and works like a link (design doc stage-3 §5.4): without JavaScript it opens the
 * matching plain-view section; with it, a plain click runs the command in place. Modified clicks
 * (new tab, new window) keep the link.
 */
export function RunLink({
  run,
  base,
  source,
  className = 'link',
  leave = false,
  title,
  current = false,
  children,
}: Props) {
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const link = event.currentTarget;
    // Pressed from the keyboard. The click count can't tell: Firefox counts Enter on a link as 1.
    const box = link.matches(':focus-visible')
      ? link.closest<HTMLElement>('[data-details], [role="log"]')
      : null;
    void runCommand(run, source, { leave }).then(() => {
      // The result took the link's place: focus stays in its box instead of falling back to the page
      // (WCAG 2.4.3). The terminal only hides an older result, so a hidden link counts too. Focus the
      // result itself moved, as a form does, stays there.
      const active = document.activeElement;
      if (active === document.body || (active === link && link.offsetParent === null))
        box?.focus({ preventScroll: true });
    });
  };
  return (
    <a
      href={plainHref(run, base)}
      className={className}
      title={title}
      aria-current={current || undefined}
      data-cursor={cursorForRun(run)}
      onClick={onClick}
    >
      {children}
    </a>
  );
}
