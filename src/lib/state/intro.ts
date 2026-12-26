import { $arrival } from './arrival';
import { $booth } from './booth';
import { $exploreOpen, $failing } from './controls';
import { $panelOpen } from './panel';
import { $insidePod, $steering } from './scene';
import { $selection } from './selection';
import { $terminalOpen } from './terminal';

/**
 * The arrival card (#362) greets a first visit once the arrival is over, and never again in this browser once it was
 * answered or closed. Its code loads only then. `$intro` in `scene.ts` says what shows of it.
 */

const KEY = 'roarceus.card.v1';

export function cardSeen(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

export function seeCard(): void {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // Not stored: the next visit gets it again.
  }
}

/** What needs the card's room, or moves the camera. */
const OTHERS = [
  $selection,
  $panelOpen,
  $terminalOpen,
  $exploreOpen,
  $booth,
  $steering,
  $insidePod,
  $failing,
] as const;

export const otherOpen = (): boolean => OTHERS.some(($open) => $open.get());

/** Calls `close` when one of them opens. */
export function onOther(close: () => void): () => void {
  const stops = OTHERS.map(($open) =>
    $open.listen((open: unknown) => {
      if (open) close();
    }),
  );
  return () => {
    for (const stop of stops) stop();
  };
}

/** `greet` shows the card when the harbor (or the map) is there, and returns how to take it away. */
export function startIntro(load: () => Promise<{ greet: () => () => void }>): () => void {
  let stop: (() => void) | undefined;
  let started = false;
  let live = true;
  if (cardSeen() || new URLSearchParams(location.search).has('run')) return () => undefined;
  const unlisten = $arrival.subscribe((phase) => {
    if (started || phase === 'loading' || phase === 'opening') return;
    started = true;
    load().then(
      ({ greet }) => {
        if (live) stop = greet();
      },
      // Offline, or after a deploy: no card this time.
      () => undefined,
    );
  });
  return () => {
    live = false;
    unlisten();
    stop?.();
  };
}
