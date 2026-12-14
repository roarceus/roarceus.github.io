/**
 * The order `chaos start` crashed pods in (#256), so Self-heal heals them in that order. The game's
 * state keeps phases, not when they changed, so the game chunk keeps this list beside it: a pod that
 * crashes again moves to the end, and one that healed stays listed but no longer fails, so it never
 * matters.
 */
const crashes: string[] = [];

/** Notes that `slug` crashed now. */
export function recordCrash(slug: string): void {
  const at = crashes.indexOf(slug);
  if (at !== -1) crashes.splice(at, 1);
  crashes.push(slug);
}

/** `slugs` in the order they last crashed; any never noted come first, as given. */
export const inCrashOrder = (slugs: readonly string[]): string[] =>
  [...slugs].sort((a, b) => crashes.indexOf(a) - crashes.indexOf(b));
