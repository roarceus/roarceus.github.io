# 0010. Inline the page transition opt-in, allowed by hash

- **Status:** accepted
- **Date:** 2026-12-09
- **Deciders:** Sohan Patil

## Context

Stage 5 Task 7 (#207, design §4 "Between pages") adds CSS cross-document view transitions:
`@view-transition { navigation: auto; }` inside `prefers-reduced-motion: no-preference`. The plan said
the CSP stays unchanged and the CSS stays in files (ADR 0004: `style-src 'self'` plus Astro's hashes).

With the rule only in `global.css`, Chromium skipped the transition into `/plain/` every time, from
`/` and from a project page, at desktop and Pixel 7 sizes, with "Transition was aborted because of
invalid state. ViewTransition opt-in disabled". WebKit ran it, and Chromium ran it from `/plain/` to
a project page. It wasn't reduced-motion emulation (it failed with none), WebGL, the media query
wrapper, or any one script: `/plain/` failed whenever its first frame came before
`DOMContentLoaded`, while two or more module scripts were still loading. A render-blocking
`<link rel="expect">` didn't help. The same rule in an inline `<style>` in the head worked 16 of 16
times. Our reading is that Chromium settles the new page's opt-in before the external stylesheet
applies; we haven't confirmed that in Chromium's source.

## Decision

The opt-in rule, still inside the reduced-motion query, ships as an inline `<style is:inline>` in
`BaseLayout`'s head, from the constant `VIEW_TRANSITION_STYLE` in
`src/components/layout/view-transition.ts`. Its hash goes into `style-src` through
`security.csp.styleDirective.hashes`, computed by `inlineHash()` (renamed from `scriptHash()`) from the
same constant, as ADR 0004 already does for the 2D map's hold script. The timings
(`::view-transition-*`) stay in `global.css`.

## Alternatives considered

- **Keep the rule in `global.css` only:** Chromium, our main browser, would cut instead of fade into the
  plain view, which is the page the top bar's switch leads to.
- **`<link rel="expect" blocking="render">`:** tried; Chromium still skipped the transition.
- **`'unsafe-inline'` in `style-src`:** defeats the point of the CSP.

## Consequences

- `style-src` gains one fixed hash. `check-csp.mjs` and the e2e CSP guard still fail on any inline
  style without a matching hash, and the constant and its hash can't drift apart.
- `tests/static/motion.test.ts` checks that the inline rule and the timings both stay inside the
  reduced-motion query, and `tests/static/no-raw-html.test.ts` allowlists `BaseLayout`'s `set:html`
  for the constant.
- If a later Chromium applies an external opt-in in time, the rule can move back to `global.css` and
  the hash can go.
