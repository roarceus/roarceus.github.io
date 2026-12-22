import { SCENE_BUTTON } from './scene-button';

import type { ReactNode, Ref } from 'react';

interface Props {
  /** Not inside a pod, where there's no ship. */
  available: boolean;
  steering: boolean;
  /** The island whose dock is in reach. */
  dock: string | undefined;
  onHelm: () => void;
  /** The helm's button, which takes over the focus of a `Dock` that goes. */
  ref?: Ref<HTMLButtonElement>;
  /** `Pause motion`, beside it. */
  children: ReactNode;
}

/**
 * The buttons over the scene's bottom right corner (stage-8 #329): `Take the helm`, which becomes `Leave the helm`. What
 * a screen reader hears about the docks is here too, since `Dock` itself (`DockPrompt`) comes and goes.
 */
export function HelmButtons({ available, steering, dock, onHelm, ref, children }: Props) {
  return (
    <>
      <p role="status" className="sr-only">
        {!steering
          ? ''
          : dock === undefined
            ? 'You have the helm. W or the up arrow sails ahead, A and D turn, and S backs up. Escape leaves it.'
            : `${dock} is in reach. Press Dock, or E, to dock.`}
      </p>
      <div className="flex gap-2 whitespace-nowrap">
        {available && (
          <button ref={ref} type="button" onClick={onHelm} className={`relative ${SCENE_BUTTON}`}>
            {steering ? 'Leave the helm' : 'Take the helm'}
          </button>
        )}
        {children}
      </div>
    </>
  );
}
