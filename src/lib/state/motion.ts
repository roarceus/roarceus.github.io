import { atom, onMount } from 'nanostores';

/** The scene's Pause motion button (WCAG 2.2.2, #264): its heartbeats start by themselves and never end. */
export const $motionPaused = atom(false);

/**
 * Whether the visitor asked for reduced motion (design doc stage-4 §12), in their system or with Pause
 * motion, live: turning it on mid-glide stops the scene's motion at once. Read while something listens,
 * so it never touches `window` on the server.
 */
const QUERY = '(prefers-reduced-motion: reduce)';

export const $reducedMotion = atom(false);

onMount($reducedMotion, () => {
  const media = typeof matchMedia === 'function' ? matchMedia(QUERY) : undefined;
  const update = () => {
    $reducedMotion.set($motionPaused.get() || (media?.matches ?? false));
  };
  const stop = $motionPaused.subscribe(update);
  media?.addEventListener('change', update);
  return () => {
    stop();
    media?.removeEventListener('change', update);
  };
});
