import { atom, computed } from 'nanostores';

import { breakablePods, failingPods } from '@/lib/game/health';

import { $booth } from './booth';
import { $liveSnapshot } from './game';
import { $steering } from './scene';
import { $terminalOpen, foldTerminal, unfoldTerminal } from './terminal';

/**
 * The groups of buttons at the bottom of the harbor (#359): one thing is open at a time, and what folds what is said
 * here alone, never in a component. Nothing is stored.
 */

/** `Explore` shows the sections in place of its own buttons. */
export const $exploreOpen = atom(false);

/** The visitor hid the buttons, to look at the harbor. Only on the desk: phones have no button for it. */
export const $controlsHidden = atom(false);

/** A pod fails, so `Self-heal` shows. */
export const $failing = computed(
  $liveSnapshot,
  (snapshot) => snapshot !== undefined && failingPods(snapshot).length > 0,
);

/** A pod is left to break. Before the data is here every pod counts as healthy. */
export const $breakable = computed(
  $liveSnapshot,
  (snapshot) => snapshot === undefined || breakablePods(snapshot).length > 0,
);

export function closeExplore(): void {
  $exploreOpen.set(false);
}

export function openExplore(): void {
  foldTerminal();
  $exploreOpen.set(true);
}

$controlsHidden.listen((hidden) => {
  if (hidden) foldTerminal(true);
  else unfoldTerminal();
});

$terminalOpen.listen((open) => {
  if (!open) return;
  closeExplore();
  // Whatever opened it has an answer in there.
  $controlsHidden.set(false);
});

// The card at the counter needs the terminal's room, and the terminal would end the visit.
$booth.listen((at) => {
  if (at && $controlsHidden.get()) foldTerminal();
});

$steering.listen((steering) => {
  if (!steering) return;
  closeExplore();
  foldTerminal();
});

// So `Self-heal` is in sight.
$failing.listen((failing) => {
  if (failing) closeExplore();
});
