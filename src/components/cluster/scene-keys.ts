import { $exploreOpen, closeExplore } from '@/lib/state/controls';
import { $panelOpen, hideDetails } from '@/lib/state/panel';
import { escapeScene, leavePod } from '@/lib/state/run';
import { $sceneFilter } from '@/lib/state/scene';
import { onDesk } from '@/lib/utils/screen';

/**
 * Esc on the dashboard (concept behavior inventory §4): clears the skill filter, else goes back to the
 * about view and the home camera. The open sections fold before that (#359). On phones it closes the details window first, which keeps the selection. A
 * form keeps its Esc, so a drafted message isn't lost. The phone's "Clear" button clears the filter too, and its
 * "Leave" button leaves the pod (#107). Returns a function that stops it.
 */
export function startSceneKeys(): () => void {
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
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeyDown);
  return () => {
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('click', onClick);
  };
}
