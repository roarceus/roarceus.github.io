/**
 * The one-screen desktop layout (ADR 0005, ADR 0008): a screen at least 900px wide that isn't a phone on
 * its side. The `desk` variant in src/styles/global.css is the same query; every other screen gets the
 * phone page (`phone`).
 */
export const DESK_QUERY =
  'screen and (min-width: 56.25rem) and ((min-width: 64rem) or (min-height: 30.0625rem) or (pointer: fine))';

/** True on the one-screen desktop layout, right now. Islands that follow it use `useDesk`. */
export const onDesk = (): boolean => typeof window === 'undefined' || window.matchMedia(DESK_QUERY).matches;
