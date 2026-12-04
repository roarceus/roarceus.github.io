import { escapeScene } from '@/lib/state/run';

import { urlWith } from './deep-link';

/**
 * Esc on the dashboard (concept behavior inventory §4): clears the skill filter, else goes back to the
 * about view and the home camera. No command runs, so the URL drops its `?run=` here. A form keeps its
 * Esc, so a drafted message isn't lost. Returns a function that stops it.
 */
export function startSceneKeys(): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (event.target instanceof Element && event.target.closest('form')) return;
    if (escapeScene() === 'home') window.history.replaceState(window.history.state, '', urlWith(undefined));
  };
  document.addEventListener('keydown', onKeyDown);
  return () => {
    document.removeEventListener('keydown', onKeyDown);
  };
}
