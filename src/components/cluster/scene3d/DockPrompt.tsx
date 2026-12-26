import { useCallback, type Ref } from 'react';

import { letGo } from '@/components/ui/let-go';
import { focusRing } from '@/components/ui/recipes';
import { BOTTLE } from '@/lib/state/bottle';

interface Props {
  /** The island, or `BOTTLE`. */
  dock: string;
  onDock: () => void;
  /** It goes off the page while it has keyboard focus. */
  onGone: () => void;
  /** The box the scene moves to the pier, whose bottom middle is the point it marks. */
  ref?: Ref<HTMLDivElement>;
  className?: string;
}

/**
 * `Dock`, over the pier it means (stage-8 #329): the key to press, or an anchor on touch screens, on a stem that ends in
 * a mooring ring. By the bottle in the bay it's `Read`. Hidden until the scene has put it somewhere.
 */
export function DockPrompt({ dock, onDock, onGone, ref, className = '' }: Props) {
  const reads = dock === BOTTLE;
  // This runs just before React takes the button off the page: with its dock, or once pressed.
  const buttonRef = useCallback(
    (button: HTMLButtonElement) => () => {
      if (document.activeElement === button) onGone();
    },
    [onGone],
  );
  return (
    <div
      ref={ref}
      data-mooring
      style={{ visibility: 'hidden' }}
      className={`pointer-events-none absolute top-0 left-0 z-dock ${className}`}
    >
      <div className="flex origin-bottom flex-col items-center transition duration-ui ease-out motion-safe:starting:scale-75 motion-safe:starting:opacity-0">
        <button
          ref={buttonRef}
          type="button"
          aria-keyshortcuts="E"
          data-cursor="anchor"
          onClick={(event) => {
            letGo(event);
            onDock();
          }}
          className={`group pointer-events-auto flex min-h-11 items-center gap-2 rounded-full border-2 border-accent bg-bg/90 py-1 pr-4 pl-1.5 font-sans text-sm font-semibold whitespace-nowrap text-text hover:bg-accent-fill ${focusRing}`}
        >
          <span
            aria-hidden="true"
            className="grid size-7 place-items-center rounded-md border-b-3 border-accent-soft bg-accent font-mono text-sm font-bold text-on-accent group-active:border-b-0 pointer-coarse:rounded-full pointer-coarse:border-b-0"
          >
            <span className="pointer-coarse:hidden">E</span>
            <svg
              viewBox="0 0 24 24"
              className="hidden size-4.5 fill-none stroke-current stroke-2 pointer-coarse:block"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {reads ? (
                <path d="M6 3h12v18H6zM9 8h6M9 12h6M9 16h3" />
              ) : (
                <>
                  <circle cx="12" cy="5" r="2.5" />
                  <path d="M12 7.5V21M8 11h8M4 14a8 7 0 0 0 16 0" />
                </>
              )}
            </svg>
          </span>
          {reads ? 'Read' : 'Dock'}
          {/* In the text, not a label over it: the name then holds the words on the button (WCAG 2.5.3). */}
          <span className="sr-only">{reads ? ' the message in the bottle' : ` at ${dock}`}</span>
        </button>
        <span aria-hidden="true" className="h-6 w-0.5 bg-accent" />
        <span aria-hidden="true" className="-mt-0.5 size-3 rounded-full border-2 border-accent bg-bg/60" />
      </div>
    </div>
  );
}
