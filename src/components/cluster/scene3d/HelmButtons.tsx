import { useCallback, useRef, type ReactNode } from 'react';

import { SCENE_BUTTON } from './scene-button';

interface Props {
  /** Not inside a pod, where there's no ship. */
  available: boolean;
  steering: boolean;
  /** The island whose dock is in reach. */
  dock: string | undefined;
  onHelm: () => void;
  onDock: () => void;
  /** `Pause motion`, beside them. */
  children: ReactNode;
}

/**
 * The buttons over the scene's bottom right corner (stage-8 #329): `Take the helm`, which becomes `Leave the helm`, and
 * `Dock` in a row of its own over them, so nothing moves under a pointer when a dock comes in reach.
 */
export function HelmButtons({ available, steering, dock, onHelm, onDock, children }: Props) {
  const helmRef = useRef<HTMLButtonElement>(null);
  // The dock button goes with its dock, or once pressed. If it has keyboard focus then, focus moves on to the one that
  // stays: this runs just before React takes it off the page.
  const dockRef = useCallback(
    (button: HTMLButtonElement) => () => {
      if (document.activeElement === button) helmRef.current?.focus();
    },
    [],
  );
  return (
    <>
      <p role="status" className="sr-only">
        {!steering
          ? ''
          : dock === undefined
            ? 'You have the helm. Steer with the arrow keys or W, A, S, and D. Escape leaves it.'
            : `${dock} is in reach. Press E to dock.`}
      </p>
      {dock !== undefined && (
        <button
          ref={dockRef}
          type="button"
          aria-keyshortcuts="E"
          onClick={onDock}
          className={`relative ${SCENE_BUTTON}`}
        >
          Dock
          {/* In the text, not a label over it: the name then holds the words on the button (WCAG 2.5.3). */}
          <span className="sr-only"> at {dock}</span>
          <span aria-hidden="true" className="whitespace-pre pointer-coarse:hidden">
            {' [E]'}
          </span>
        </button>
      )}
      <div className="flex gap-2 whitespace-nowrap">
        {available && (
          <button ref={helmRef} type="button" onClick={onHelm} className={`relative ${SCENE_BUTTON}`}>
            {steering ? 'Leave the helm' : 'Take the helm'}
          </button>
        )}
        {children}
      </div>
    </>
  );
}
