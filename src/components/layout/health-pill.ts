import { computed } from 'nanostores';

import { failing } from '@/lib/game/overlay';
import { $game } from '@/lib/state/game';
import { $snapshot } from '@/lib/state/snapshot-loader';

/**
 * The top bar's health pill (stage-6 design §5): `All pods healthy`, or how many pods are in
 * CrashLoopBackOff, as the concept counts them. Its color follows `data-health` (ok or bad) and changes
 * without animation; its width is set by its longest text, so nothing shifts. Not a live region: the
 * terminal already announces a failure. The dashboard's island starts it with `chaosMode`; elsewhere
 * the pill keeps the text the page was built with. Returns a function that stops it.
 */
export function startHealthPill(el: HTMLElement): () => void {
  const text = el.querySelector('[data-health-text]') ?? el;
  const $failing = computed([$snapshot, $game], (snapshot, game) =>
    snapshot.data === undefined ? 0 : failing(game, snapshot.data),
  );
  return $failing.subscribe((bad) => {
    text.textContent = bad === 0 ? 'All pods healthy' : `${String(bad)} pod${bad === 1 ? '' : 's'} failing`;
    el.dataset.health = bad === 0 ? 'ok' : 'bad';
  });
}
