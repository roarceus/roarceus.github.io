import { letGo } from '@/components/ui/let-go';
import { focusRing } from '@/components/ui/recipes';

import type { Spot } from './helm';
import type { KeyboardEvent } from 'react';

interface Props {
  /** By this button or by Shift. */
  boosting: boolean;
  onBoost: (on: boolean) => void;
  /** The mouse that holds it turns the view with its right button, now here; nowhere ends it. */
  onLook: (at?: Spot) => void;
}

/**
 * `Boost`, held down at the helm (stage-8 #329): a dial with a chevron, whose rim and middle fill, with a dark gap between them, and which presses in while the
 * ship boosts. Its key cap is `Dock`'s, and touch screens show neither.
 */
export function BoostButton({ boosting, onBoost, onLook }: Props) {
  const onKey = (on: boolean) => (event: KeyboardEvent) => {
    if (event.key === ' ' || event.key === 'Enter') onBoost(on);
  };
  const end = () => {
    onBoost(false);
    onLook();
  };
  return (
    <button
      type="button"
      aria-keyshortcuts="Shift"
      data-cursor="steam"
      data-boosting={boosting ? '' : undefined}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        // A thumb that slides off the button still holds it.
        event.currentTarget.setPointerCapture(event.pointerId);
        onBoost(true);
      }}
      onPointerMove={({ buttons, clientX: x, clientY: y, currentTarget, pointerId }) => {
        // A mouse's second button, down or up, comes as a move.
        if (!currentTarget.hasPointerCapture(pointerId)) return;
        if (!(buttons & 1)) onBoost(false);
        onLook(buttons & 2 ? { x, y } : undefined);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onKeyDown={onKey(true)}
      onKeyUp={onKey(false)}
      onBlur={end}
      onClick={letGo}
      onContextMenu={(event) => {
        event.preventDefault();
      }}
      className={`group relative isolate flex size-18 touch-none flex-col items-center justify-center rounded-full bg-bg/90 font-sans text-xs font-semibold text-text transition duration-fast ease-out select-none [-webkit-touch-callout:none] hover:bg-accent-fill data-boosting:scale-94 data-boosting:bg-bg data-boosting:text-on-accent desk:size-16 ${focusRing}`}
    >
      <span
        aria-hidden="true"
        className="absolute inset-1.5 -z-1 scale-75 rounded-full bg-accent opacity-0 transition duration-fast ease-out group-data-boosting:scale-100 group-data-boosting:opacity-100"
      />
      <svg aria-hidden="true" viewBox="0 0 64 64" className="absolute inset-0 size-full fill-none">
        <circle cx="32" cy="32" r="30" className="stroke-accent/40 stroke-3" />
        {/* The gauge, open at the bottom. */}
        <circle
          cx="32"
          cy="32"
          r="30"
          pathLength="100"
          strokeDasharray="100"
          transform="rotate(90 32 32)"
          className="stroke-accent stroke-3 transition-[stroke-dashoffset] duration-slow ease-out [stroke-dashoffset:70] group-data-boosting:stroke-accent-soft group-data-boosting:[stroke-dashoffset:0]"
        />
      </svg>
      <span
        aria-hidden="true"
        className="absolute -top-1.5 -left-3 rounded-md border-b-3 border-accent-soft bg-accent px-1.5 font-mono text-xs font-bold text-on-accent ring-2 ring-bg group-data-boosting:translate-y-0.5 group-data-boosting:border-b-0 pointer-coarse:hidden"
      >
        Shift
      </span>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-6 fill-none stroke-accent stroke-3 group-data-boosting:stroke-current"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m6 12 6-6 6 6M6 19l6-6 6 6" />
      </svg>
      Boost
    </button>
  );
}
