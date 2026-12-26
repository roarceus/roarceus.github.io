import { BOTTLE } from '@/lib/state/bottle';

import { BoostButton } from './BoostButton';
import { letGo, SCENE_BUTTON } from './scene-button';

import type { Spot } from './helm';
import type { ReactNode, Ref } from 'react';

interface Props {
  /** Not inside a pod, where there's no ship. */
  available: boolean;
  steering: boolean;
  /** The connection is lost (#341): until the ship is back nobody has the helm, and the button does nothing. */
  locked?: boolean;
  /** The island whose dock is in reach. */
  dock: string | undefined;
  boosting: boolean;
  onHelm: () => void;
  onBoost: (on: boolean) => void;
  onLook: (at?: Spot) => void;
  /** The helm's button, which takes over the focus of a `Dock` that goes. */
  ref?: Ref<HTMLButtonElement>;
  /** `Pause motion`, beside it. */
  children: ReactNode;
}

/**
 * The buttons over the scene's bottom right corner (stage-8 #329): `Take the helm`, which becomes `Leave the helm`. What
 * a screen reader hears about the docks is here too, since `Dock` itself (`DockPrompt`) comes and goes.
 */
export function HelmButtons({
  available,
  steering: atHelm,
  locked = false,
  dock,
  boosting,
  onHelm,
  onBoost,
  onLook,
  ref,
  children,
}: Props) {
  const steering = atHelm && !locked;
  return (
    <>
      <p role="status" className="sr-only">
        {!steering
          ? ''
          : dock === undefined
            ? 'You have the helm. W or the up arrow sails ahead, A and D turn, and S backs up. Hold Shift to boost. Escape leaves it.'
            : dock === BOTTLE
              ? 'A message in a bottle is in reach. Press Read, or E, to read it.'
              : `${dock} is in reach. Press Dock, or E, to dock.`}
      </p>
      {available && steering && (
        // Beside the details, which cover the corner over the buttons.
        <div data-boost className="desk:mr-[max(0px,calc(var(--details-cover,0px)-1.5rem))]">
          <BoostButton boosting={boosting} onBoost={onBoost} onLook={onLook} />
        </div>
      )}
      <div className="flex gap-2 whitespace-nowrap">
        {available && (
          <button
            ref={ref}
            type="button"
            data-cursor={steering ? 'anchor' : 'cap'}
            aria-disabled={locked || undefined}
            onClick={(event) => {
              letGo(event);
              if (!locked) onHelm();
            }}
            className={`relative ${SCENE_BUTTON} aria-disabled:text-text-muted`}
          >
            {steering ? 'Leave the helm' : 'Take the helm'}
          </button>
        )}
        {children}
      </div>
    </>
  );
}
