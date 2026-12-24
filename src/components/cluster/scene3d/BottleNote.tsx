import { useStore } from '@nanostores/react';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

import { focusRing } from '@/components/ui/recipes';
import { runCommand } from '@/lib/state/run';
import { $snapshot } from '@/lib/state/snapshot-loader';

import { useCardFocus } from './card-focus';

const BUTTON = `min-h-11 px-4 font-sans text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--scene-booth-teal)`;

/**
 * The message from the bottle in the bay (#341), on a sheet of paper; the words are content (`bottle.yaml`). It takes the
 * focus and gives it back. On phones it's a window over the bottom, and
 * on short ones over the helm's buttons too, which hide meanwhile (Scene3D). Loaded the first time someone reads it.
 */
export function BottleNote({ onClose }: { onClose: () => void }) {
  const snapshot = useStore($snapshot);
  const ref = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLElement>(undefined);
  const opener = useCallback(() => openerRef.current, []);
  useLayoutEffect(() => {
    const { activeElement } = document;
    openerRef.current = activeElement instanceof HTMLElement ? activeElement : undefined;
  }, []);
  useCardFocus(ref, opener);
  useLayoutEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.repeat) return;
      // Before the helm's, which would leave the helm.
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, [onClose]);

  if (snapshot.status !== 'ready') return null;
  const { title, text, signed } = snapshot.data.bottle;
  return (
    <section
      ref={ref}
      data-bottle
      tabIndex={-1}
      aria-labelledby="bottle-title"
      className={`pointer-events-auto absolute z-dock overflow-y-auto rounded-sm border-y-8 border-(--scene-booth-roll) bg-(--scene-booth-paper) p-5 text-(--scene-booth-ink) shadow-2xl desk:top-[calc(var(--header,7rem)+0.75rem)] desk:right-6 desk:max-h-[calc(100%-var(--header,7rem)-var(--dock,0px)-4.75rem)] desk:w-96 desk:rotate-1 phone:inset-x-3 phone:bottom-3 phone:max-h-[calc(100%-5rem)] phone:[@media(max-height:600px)]:max-h-[calc(100%-1.5rem)] phone:[@media(max-height:600px)]:p-3 ${focusRing} data-pointer:outline-none!`}
    >
      <h2 id="bottle-title" className="text-lg font-bold">
        {title}
      </h2>
      {text.map((line) => (
        <p key={line} className="mt-2 text-sm leading-relaxed">
          {line}
        </p>
      ))}
      <p className="mt-3 text-right text-base font-semibold italic phone:[@media(max-height:600px)]:mt-1">
        {signed}
      </p>
      <div className="mt-4 flex flex-wrap gap-2 phone:[@media(max-height:600px)]:mt-2">
        <button
          type="button"
          data-cursor="bottle"
          onClick={() => {
            onClose();
            void runCommand('kubectl apply -f contact.yaml', 'link');
          }}
          className={`${BUTTON} bg-(--scene-booth-teal) text-(--scene-booth-paper) hover:bg-(--scene-booth-teal-dark)`}
        >
          Write back
        </button>
        <button type="button" data-cursor="astern" onClick={onClose} className={`${BUTTON} underline`}>
          Close
        </button>
      </div>
    </section>
  );
}
