import { computed } from 'nanostores';

import { $failing } from '@/lib/state/controls';
import { $selection } from '@/lib/state/selection';

/**
 * The color key over the harbor (#359) shows only while it explains something: with a node or a pod selected, or a pod
 * failing (`data-on`). It keeps its room, so nothing moves. Returns a function that stops it.
 */
export function startColorKey(key: HTMLElement): () => void {
  const $on = computed(
    [$selection, $failing],
    (selection, failing) => failing || selection?.kind === 'node' || selection?.kind === 'pod',
  );
  return $on.subscribe((on) => {
    key.toggleAttribute('data-on', on);
  });
}
