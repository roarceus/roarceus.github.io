import { UPRIGHT_QUERY } from '@/components/ui/useDesk';
import type { Arrangement } from '@/lib/scene/layout';
import { DESK_QUERY } from '@/lib/utils/screen';

/** Turning a phone or resizing a window can fire several changes; act once it settles. */
const DEBOUNCE_MS = 250;

/** What the 3D scene needs to know about the screen: phones get lighter graphics (ADR 0008). */
interface SceneScreen {
  phone: boolean;
  arrangement: Arrangement;
}

export function sceneScreen(win: Window = window): SceneScreen {
  return {
    phone: !win.matchMedia(DESK_QUERY).matches,
    arrangement: win.matchMedia(UPRIGHT_QUERY).matches ? 'upright' : 'wide',
  };
}

/** Calls `onChange` when the screen becomes another kind (a turned phone). Returns a stop function. */
export function watchScreen(onChange: () => void, win: Window = window): () => void {
  const queries = [win.matchMedia(DESK_QUERY), win.matchMedia(UPRIGHT_QUERY)];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = sceneScreen(win);
  const check = () => {
    const next = sceneScreen(win);
    if (next.phone === last.phone && next.arrangement === last.arrangement) return;
    last = next;
    onChange();
  };
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(check, DEBOUNCE_MS);
  };
  for (const query of queries) query.addEventListener('change', changed);
  return () => {
    clearTimeout(timer);
    for (const query of queries) query.removeEventListener('change', changed);
  };
}
