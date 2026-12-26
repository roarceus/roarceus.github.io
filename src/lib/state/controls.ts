import { atom, computed } from 'nanostores';

import { failingPods } from '@/lib/game/health';

import { $booth } from './booth';
import { $liveSnapshot } from './game';
import { $steering } from './scene';
import { $terminalOpen } from './terminal';

/**
 * The groups of buttons at the bottom of the harbor (#359): one thing is open at a time, and what folds what is said
 * here alone, never in a component. Nothing is stored.
 */

/** `Explore` shows the sections in place of its own buttons. */
export const $exploreOpen = atom(false);

/** The visitor hid the buttons, to look at the harbor. Only on the desk: phones have no button for it. */
export const $controlsHidden = atom(false);

export function closeExplore(): void {
  $exploreOpen.set(false);
}

export function openExplore(): void {
  $terminalOpen.set(false);
  $exploreOpen.set(true);
}

/** The terminal was open when the buttons went, so it comes back with them. */
let unfold = false;

$controlsHidden.listen((hidden) => {
  if (hidden) {
    unfold = $terminalOpen.get();
    $terminalOpen.set(false);
  } else if (unfold) $terminalOpen.set(true);
});

$terminalOpen.listen((open) => {
  if (!open) return;
  closeExplore();
  // Whatever opened it has an answer in there.
  $controlsHidden.set(false);
});

// The card at the counter needs the terminal's room, and the terminal would end the visit.
$booth.listen((at) => {
  if (at) unfold = false;
});

$steering.listen((steering) => {
  if (!steering) return;
  closeExplore();
  $terminalOpen.set(false);
});

// So `Self-heal` is in sight.
computed($liveSnapshot, (snapshot) => snapshot !== undefined && failingPods(snapshot).length > 0).listen(
  (failing) => {
    if (failing) closeExplore();
  },
);
