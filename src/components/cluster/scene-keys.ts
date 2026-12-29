import { $exploreOpen, closeExplore } from '@/lib/state/controls';
import { $panelOpen, hideDetails } from '@/lib/state/panel';
import { escapeScene, leavePod } from '@/lib/state/run';
import { $sceneFilter } from '@/lib/state/scene';
import { onDesk } from '@/lib/utils/screen';

let letGo = false;

/** Whether the last thing pressed was Esc, by someone with a mouse or a finger: no focus moves by itself then (#381). */
export const escapedByPointer = (): boolean => letGo;

/**
 * Esc on the dashboard (concept behavior inventory §4): clears the skill filter, else goes back to the
 * about view and the home camera. The open sections fold before that (#359). On phones it closes the details window first, which keeps the selection. A
 * form keeps its Esc, so a drafted message isn't lost. The phone's "Clear" button clears the filter too, and its
 * "Leave" button leaves the pod (#107). Returns a function that stops it.
 */
export function startSceneKeys(): () => void {
  let pointer = false;
  // A click leaves the focus on its button, and the browser takes the next key for a sign of the keyboard: Esc drew
  // a ring around the button. So Esc lets go of it, before anything else hears the key. From the details, which Esc
  // closes, the focus goes to my name, which draws no ring, and Tab goes on from there (#362).
  const onInput = (event: Event) => {
    const escape = event instanceof KeyboardEvent && event.key === 'Escape';
    if (!escape) pointer = event.type === 'pointerdown';
    letGo = escape && pointer;
    const active = document.activeElement as HTMLElement | null;
    if (!letGo || !active || active.matches('input, textarea, select')) return;
    if (active.closest('[data-details]')) document.getElementById('cluster-heading')?.focus();
    else active.blur();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.repeat) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    // The booth's postcard keeps its words by itself (#344), so Esc ends the booth from there too.
    const { target } = event;
    if (target instanceof Element && target.closest('form') && !target.closest('[data-booth]')) return;
    if ($panelOpen.get() && !onDesk()) hideDetails();
    else if ($exploreOpen.get()) closeExplore();
    else escapeScene();
  };
  const onClick = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const leave = event.target.closest('[data-leave-pod]');
    if (!leave && !event.target.closest('[data-clear-filter]')) return;
    if (leave) void leavePod();
    else $sceneFilter.set(undefined);
    // The button hides with the filter (or the pod), which would drop keyboard focus.
    document.getElementById('cluster-heading')?.focus();
  };
  const listeners = new AbortController();
  const { signal } = listeners;
  document.addEventListener('pointerdown', onInput, { signal, capture: true });
  document.addEventListener('keydown', onInput, { signal, capture: true });
  document.addEventListener('click', onClick, { signal });
  document.addEventListener('keydown', onKeyDown, { signal });
  return () => {
    listeners.abort();
  };
}
