import { atom, onMount } from 'nanostores';

/**
 * Whether the visitor asked for reduced motion (design doc stage-4 §12), live: turning it on mid-glide
 * stops the scene's motion at once. Read while something listens, so it never touches `window` on
 * the server.
 */
const QUERY = '(prefers-reduced-motion: reduce)';

export const $reducedMotion = atom(false);

onMount($reducedMotion, () => {
  if (typeof matchMedia !== 'function') {
    $reducedMotion.set(false);
    return;
  }
  const media = matchMedia(QUERY);
  const update = () => {
    $reducedMotion.set(media.matches);
  };
  update();
  media.addEventListener('change', update);
  return () => {
    media.removeEventListener('change', update);
  };
});
