import { useSyncExternalStore } from 'react';

/**
 * The one-screen desktop layout (ADR 0005, ADR 0008): a screen at least 900px wide that isn't a phone on
 * its side. The `desk` variant in src/styles/global.css is the same query; every other screen gets the
 * phone page (`phone`).
 */
export const DESK_QUERY =
  'screen and (min-width: 56.25rem) and ((min-width: 64rem) or (min-height: 30.0625rem) or (pointer: fine))';

/**
 * Phones and tablets held upright, where the cluster's nodes stand in two columns (ADR 0008). The same query
 * as the `upright` variant in src/styles/global.css.
 */
export const UPRIGHT_QUERY = '(width < 56.25rem) and (orientation: portrait)';

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => {
        list.removeEventListener('change', onChange);
      };
    },
    () => window.matchMedia(query).matches,
    // False on the server, so the HTML is the wide layout until hydration.
    () => false,
  );
}

const subscribeNever = () => () => undefined;

/**
 * False on the server and during hydration, true after. An island renders exactly its server HTML
 * until this is true, so state that changed before it hydrated (another island already ran a
 * command) can't cause a hydration mismatch.
 */
export const useHydrated = (): boolean =>
  useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );

/** True on the one-screen desktop layout. */
export const useDesk = (): boolean => useMediaQuery(DESK_QUERY);
