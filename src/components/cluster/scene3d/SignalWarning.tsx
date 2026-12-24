import { useStore } from '@nanostores/react';
import { atom } from 'nanostores';

import type { CSSProperties } from 'react';

/** What the page says while the connection is lost (stage-8 #341). The scene sets it (`signal.ts`). */
interface Warning {
  /** The countdown runs, with this many seconds left, and the ship is on its way back. */
  losing: boolean;
  left: number;
  homeward: boolean;
  /** The dark is closed, and how many lines are typed on it. */
  dark: boolean;
  error: number;
  /** What it says for a moment once the ship is back. */
  note: string;
}
export const CLEAR: Warning = {
  losing: false,
  left: 10,
  homeward: false,
  dark: false,
  error: 0,
  note: '',
};
export const $warning = atom<Warning>(CLEAR);

const ERROR = 'Unable to connect to the server: net/http: TLS handshake timeout';
const mix = (token: string, share: number) =>
  `color-mix(in srgb, var(--scene-lost-${token}) ${String(share)}%, transparent)`;
const MIST: CSSProperties = {
  opacity: 'calc(var(--storm, 0) * 0.95)',
  background: `radial-gradient(ellipse 75% 70% at 50% 52%, ${mix('fog', 10)} 0%, ${mix('mist', 72)} 55%, ${mix('deep', 98)} 100%)`,
};
const LIGHT: CSSProperties = {
  opacity: 'var(--warm, 0)',
  background: `radial-gradient(ellipse 60% 55% at 50% 38%, ${mix('light', 85)} 0%, ${mix('light', 25)} 45%, transparent 80%)`,
};
/** Under the header on the desk, and at the top of a phone's scene. */
const TOP =
  'pointer-events-none absolute left-1/2 z-dock -translate-x-1/2 top-4 desk:top-[calc(var(--header,7rem)+0.75rem)]';

/**
 * The warning with its countdown, the weather over the picture, the dark with kubectl's error, and the message at the
 * end. The dark covers the harbor only: the cards and the buttons stay over it, since they keep working. A screen reader
 * hears the warning once and not every second.
 */
export function SignalWarning() {
  const { losing, left, homeward, dark, error, note } = useStore($warning);
  return (
    <div data-signal className="contents in-data-[renderer=svg]:hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-1" style={MIST} />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-1" style={LIGHT} />
      <div role="alert" className="sr-only">
        {losing && 'Losing connection to sohan-cluster. Turn back toward the lighthouse.'}
        {error > 1 && ERROR}
      </div>
      <p role="status" className="sr-only">
        {note}
      </p>
      {losing && (
        <div
          aria-hidden="true"
          data-warning
          className={`${TOP} w-[min(25rem,calc(100%-2rem))] rounded-xl border border-accent bg-(--card) px-4 py-3 font-sans text-text`}
        >
          <div className="flex items-center gap-3.5">
            <span className="min-w-11 text-center font-mono text-4xl leading-none font-bold text-accent tabular-nums">
              {left}
            </span>
            <div className="text-sm leading-snug">
              <p className="font-semibold">Losing connection to sohan-cluster</p>
              <p className="text-panel text-text-muted">
                {homeward ? 'Signal coming back, keep going' : 'Turn back toward the lighthouse'}
              </p>
            </div>
          </div>
          <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full origin-left scale-x-(--left) bg-accent" />
          </div>
        </div>
      )}
      {!losing && note !== '' && !dark && (
        <p
          aria-hidden="true"
          data-signal-note
          className={`${TOP} w-max max-w-[calc(100%-2rem)] rounded-3xl border border-accent bg-(--card) px-4.5 py-2 text-center font-sans text-sm font-semibold text-text`}
        >
          {note}
        </p>
      )}
      {dark && (
        // It takes the clicks: nobody means what they can't see.
        <div
          aria-hidden="true"
          data-lost
          className="absolute inset-0 z-3 grid place-items-center bg-(--scene-lost-dark) p-6 font-mono text-sm leading-relaxed text-(--scene-lost-text) opacity-(--dark)"
        >
          <p className="w-full max-w-2xl whitespace-pre-wrap">
            {error > 0 && '$ kubectl get nodes\n'}
            {error > 1 && ERROR}
            {error > 2 && '\n\nLooking for you...'}
          </p>
        </div>
      )}
    </div>
  );
}
