/**
 * The page-to-page transition opt-in (#207, ADR 0010), inline in every page's head (BaseLayout). With
 * the rule only in `global.css`, Chromium skipped the transition into a longer page such as `/plain/`
 * ("ViewTransition opt-in disabled"): it decided before the stylesheet applied. Inline, the opt-in is
 * there from the first byte of the head. The CSP allows it by hash (`astro.config.mjs`). Reduced
 * motion never opts in; the timings stay in `global.css`, inside the same query.
 */
export const VIEW_TRANSITION_STYLE =
  '@media (prefers-reduced-motion: no-preference) { @view-transition { navigation: auto; } }';

/**
 * Inline beside it, allowed by hash too. Firefox 162 drops the leaving page's half of the transition once that page is
 * hidden, which is on every page change, and logs its unhandled promises as errors. The new page's half still runs.
 */
export const VIEW_TRANSITION_SCRIPT = `addEventListener('pageswap',function(e){var v=e.viewTransition;
if(v)[v.ready,v.finished,v.updateCallbackDone].forEach(function(p){p.catch(function(){})})})`;
