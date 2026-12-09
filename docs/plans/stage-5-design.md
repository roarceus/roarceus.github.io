# Stage 5: Polish design

- **Status:** approved, 2026-12-08
- **Plan:** [`stage-5.md`](stage-5.md). [Milestone: Stage 5: Polish](https://github.com/roarceus/roarceus.github.io/milestone/6)
- **Spec:** SPEC §11 Stage 5 (transitions, empty, loading, and error states, OG images), §10b (flags), §5
  (tokens, motion), §4 (No-JS, responsive); ADR 0009 (flag removal follow-up).

## 1. Intent

v0.5.0 put the 3D cluster live. Stage 5 makes it feel finished: nothing cuts hard, nothing fails silently,
nothing shows a blank box, and a shared link shows the page it points to. It also pays the debt Stage 4
left: the four cluster flags and `HomeHero`, and three open bugs (#189, #196, #197).

**Goals:** the scope above, shipped as small PRs, released as v0.6.0.

**Non-goals:** new commands or game mechanics (Stage 6), new scene motion, a client-side router, redesigning
anything the concept already decides.

**Anti-goals:** a transition that delays focus, `aria-live`, or input; motion with `prefers-reduced-motion`;
glow or gradients in the chrome (ADR 0002); new runtime dependencies; island or scene bytes for something
CSS can do (the scene chunk has 505 bytes left, the island about 1.3 KB).

## 2. Decisions (2026-12-08, from my answers)

| Question     | Decision                                                                                      | Approaches considered                                                                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transitions  | Both: CSS cross-document view transitions between pages, and CSS transitions in the dashboard | In-page only; pages only. Astro's `ClientRouter` was ruled out: it would swap the one-screen dashboard's DOM, fight the 3D island, and add JS              |
| Share cards  | One card per project and update plus a home card, rendered by Playwright from a template page | satori + resvg (adds two dependencies, resvg-js is MPL-2.0, outside our license allowlist); one refreshed site card (shared links still all look the same) |
| States       | Kubernetes-flavored: real kubectl wording, status colors, plain chrome                        | A plain app look (short neutral text and a retry button)                                                                                                   |
| Flag removal | First PR of the stage                                                                         | Last PR (keeps a one-line off switch longer, but every PR works around dead branches). Rollback stays redeploying the v0.5.0 tag                           |

## 3. States

Every surface, at desk (900px and up) and phone sizes. "Exists" was there in v0.5.0; "Add" is this stage.
Strings are the spec, kubectl style; tones use the status tokens.

| Surface                                         | State                                   | Desk                                                                                                                                                                                                                                                                                                                                                                                                                           | Phone                                                                                                                            |
| ----------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Data file (`cluster.<hash>.json`)               | loading                                 | Exists: commands wait for it                                                                                                                                                                                                                                                                                                                                                                                                   | Exists: buttons wait                                                                                                             |
|                                                 | error                                   | Exists: `Unable to connect to the server: failed to load cluster data` + Retry over the prompt. **Add:** `role="status"`, Retry disabled while it retries, focus to the input                                                                                                                                                                                                                                                  | Exists over the buttons, unannounced. **Add:** it takes the button row's place, `role="status"`, Retry disabled while it retries |
|                                                 | error, 3D hold                          | **Add:** the hold ends at once, so the 2D map shows (it stayed blank for the 6 s hold)                                                                                                                                                                                                                                                                                                                                         | Same                                                                                                                             |
| 3D chunk                                        | loading                                 | Exists: the hold script keeps the 2D map back, then shows it                                                                                                                                                                                                                                                                                                                                                                   | Exists                                                                                                                           |
|                                                 | error                                   | Exists for a lost context (reason line). A failed chunk said `couldn't start`; **Add** its own line: `Showing the 2D map. The 3D view failed to load.`                                                                                                                                                                                                                                                                         | Same                                                                                                                             |
| Contact form                                    | sending, invalid, offline, server error | Exists (kubectl errors)                                                                                                                                                                                                                                                                                                                                                                                                        | Exists                                                                                                                           |
| Updates list (`/updates/`, plain view, RSS)     | empty                                   | **Add:** `No resources found in default namespace.` (muted)                                                                                                                                                                                                                                                                                                                                                                    | Same                                                                                                                             |
| Panel lists (node pods, skills, certs, awards)  | empty                                   | **Add:** `<none>` in the node's Pods and Awards fields, as `kubectl describe` prints, and no heading over an empty pods list. A list view (nodes, pods, skills, certificates, achievements, updates) prints what `get` prints for it under its heading (muted): `No resources found in projects namespace.` for pods, `No resources found in default namespace.` for updates (`get events`), `No resources found` for the rest | Same                                                                                                                             |
| `get` with no match, skill filter with no match | empty                                   | Exists: `No resources found in <ns> namespace.` (`No resources found` when the kind has no namespace)                                                                                                                                                                                                                                                                                                                          | Exists                                                                                                                           |
| Project with no repo or demo                    | empty                                   | **Add:** the links row is left out, never an empty row                                                                                                                                                                                                                                                                                                                                                                         | Same                                                                                                                             |

Task 5 checked each "Exists" row against the code and in Chromium (2026-12-09) and fixed the table: the
phone data error already showed, the error was never announced, and a failed chunk said `couldn't start`.
Task 6 found the project links row already left out (panel, project page, plain cards) and pinned it
with tests; `describe node` in the terminal prints `Pods: <none>` too, so it matches the panel.

## 4. Transitions

All of it lives in CSS, inside `@media (prefers-reduced-motion: no-preference)`, so reduced motion lands
every change at once with no extra code. Timings follow SPEC §5 (UI 150 to 300ms).

- **Between pages:** `@view-transition { navigation: auto; }` in `global.css`. The top bar has
  `view-transition-name: top-bar` and stays still; the root crossfades in 200ms. Firefox (no support yet)
  navigates normally. `?run=` steps are same-document History API changes, so they never start one.
- **Panel view change:** the new view fades in over 150ms (`opacity`), keyed on the class or attribute the
  panel already changes per view.
- **Phone details window:** slides up 16px and fades in over 200ms on open (`@starting-style`); closing is
  instant (no `allow-discrete` tricks, so focus returns at once).
- **Terminal result:** the new result fades in over 150ms. The sr-only live region is untouched.

## 5. Share cards

- **Template:** a fixtures-only page, `src/pages/fixtures/og/[...card].astro`, renders one 1200x630 card
  with our tokens and fonts. Layout: the hexagon mark and site name top left; a mono eyebrow
  (`pod/<slug>` with its status pill for projects, the date for updates, `cluster-info` for home); the
  title in Inter 600 at up to 64px, wrapping to three lines and clamped; one summary line in `--text-muted`;
  a strip of 2D-map hexes along the right edge in the `--scene-*` colors (flair stays in the scene's palette).
- **Script:** `pnpm og` runs `.github/scripts/og-cards.mjs`: builds with `PUBLIC_ENABLED_FLAGS=fixtures`
  into `dist-og`, serves it, screenshots each card with Playwright's Chromium, and writes
  `public/og/home.png`, `public/og/projects/<slug>.png`, `public/og/updates/<slug>.png`, and
  `public/og/manifest.json` (`{ "<kind>/<slug>": "<sha256 of the source file + TEMPLATE_VERSION>" }`).
  Cards are committed, so release builds need no browser.
- **Freshness:** a static test hashes each project and update source file the same way and fails, naming
  `pnpm og`, when a card is missing or stale.
- **Metadata:** `SeoHead` takes an optional `card` path; projects and updates pass theirs, every other page
  uses `og/home.png`. `og-image.png` goes away.

## 6. Flag removal

Delete `clusterDashboard`, `cluster3d`, `bootSequence`, `podInterior` and every off branch, plus
`HomeHero.astro`. `/` without JS keeps the server-rendered 2D map, my name, and chip links (that already
meets SPEC §4's No-JS rule; the SPEC line changes from "the hero" to "the map and links"). `fixtures`,
`chaosMode`, and `resolveFlags` stay.

## 7. Left to the builder

Exact CSS selectors for the in-page transitions, the hex strip's arrangement on the cards, how the OG script
waits for fonts (it must, before each screenshot), and test file names not named in the plan.
