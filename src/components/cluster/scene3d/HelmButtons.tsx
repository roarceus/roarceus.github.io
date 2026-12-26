import { letGo } from '@/components/ui/let-go';
import { plateButton } from '@/components/ui/recipes';
import { BOTTLE } from '@/lib/state/bottle';

import { BoostButton } from './BoostButton';

import type { Spot } from './helm';
import type { Ref } from 'react';

const Key = ({ children }: { children: string }) => (
  <kbd className="rounded-[0.3125rem] border-b-2 border-accent-soft bg-accent px-1.25 font-mono text-label leading-tight font-bold text-on-accent">
    {children}
  </kbd>
);

interface Props {
  steering: boolean;
  /** The connection is lost (#341): until the ship is back nobody has the helm, and the button does nothing. */
  locked?: boolean;
  onHelm: () => void;
  /** The helm's button, which takes over the focus of a `Dock` that goes. */
  ref?: Ref<HTMLButtonElement>;
}

/**
 * The scene's part of the middle group (#359): `Take the helm`, which becomes `Leave the helm` (#329) with the keys beside
 * it. A finger has no keys, so it's told what to do instead. `HelmCorner` says all of it to a screen reader.
 */
export function HelmButtons({ steering: atHelm, locked = false, onHelm, ref }: Props) {
  const steering = atHelm && !locked;
  return (
    <>
      {steering && (
        <span
          aria-hidden="true"
          data-keys
          className="flex items-center gap-3 px-3.25 font-sans text-[0.8125rem] font-medium phone:px-2.5 phone:text-xs phone:max-[22.5rem]:px-1.5"
        >
          <span className="flex items-center gap-0.5 pointer-coarse:hidden">
            <Key>W</Key>
            <Key>A</Key>
            <Key>S</Key>
            <Key>D</Key>
            <span className="ml-1">steer</span>
          </span>
          <span className="flex items-center gap-1.5 pointer-coarse:hidden phone:hidden">
            <Key>E</Key>
            dock
          </span>
          <span className="hidden leading-tight pointer-coarse:inline phone:max-w-22">
            Hold the water to steer
          </span>
        </span>
      )}
      <button
        ref={ref}
        type="button"
        data-helm-button
        data-cursor={steering ? 'anchor' : 'cap'}
        aria-disabled={locked || undefined}
        onClick={(event) => {
          letGo(event);
          if (!locked) onHelm();
        }}
        className={`${plateButton('main')} aria-disabled:text-text-muted`}
      >
        {steering ? 'Leave the helm' : 'Take the helm'}
      </button>
    </>
  );
}

interface CornerProps {
  steering: boolean;
  /** The island whose dock is in reach. */
  dock: string | undefined;
  boosting: boolean;
  onBoost: (on: boolean) => void;
  onLook: (at?: Spot) => void;
}

/**
 * What the helm has in the scene's bottom right corner (#329): `Boost`, and what a screen reader hears about the keys and
 * the docks, since `Dock` itself (`DockPrompt`) comes and goes.
 */
export function HelmCorner({ steering, dock, boosting, onBoost, onLook }: CornerProps) {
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
      {steering && (
        // Beside the details, which cover the corner over the buttons.
        <div data-boost className="desk:mr-[max(0px,calc(var(--details-cover,0px)-1.5rem))]">
          <BoostButton boosting={boosting} onBoost={onBoost} onLook={onLook} />
        </div>
      )}
    </>
  );
}
