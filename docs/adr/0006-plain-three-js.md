# 0006. Plain three.js for the 3D cluster scene

- **Status:** accepted
- **Date:** 2026-11-29
- **Deciders:** Sohan Patil

## Context

[ADR 0005](0005-3d-cluster-one-screen.md) made the 3D cluster the desktop view in v1.0 and kept the library
choice from [ADR 0002](0002-design-direction-tool-and-game.md), React Three Fiber and drei, "confirmed
against measured bundle sizes" in Stage 4's design. The approved concept
([`docs/concepts/cluster-3d-concept.html`](../concepts/cluster-3d-concept.html)) is about 590 lines of plain
three.js, and the Stage 4 goal is to port it as closely as we can.

We measured both options on 2026-11-27 in a scratch folder: three `0.187.0`, `@react-three/fiber` `9.8.2`,
`@react-three/drei` `10.7.9`, bundled with esbuild `0.28.2`, minified ES modules, React external (the
dashboard already ships it as a shared chunk), gzip level 9:

| Option                                                             | Gzipped |
| ------------------------------------------------------------------ | ------- |
| Plain three.js (everything the concept uses, plus OrbitControls)   | 141 KB  |
| React Three Fiber and drei, minimal (`Canvas`, `OrbitControls`)    | 249 KB  |
| React Three Fiber and drei, typical (plus `Html`, `Edges`, `Line`) | 258 KB  |

## Decision

We build the scene with **plain three.js and a thin React wrapper** (design doc
[§4 and §6](../plans/stage-4-design.md)). This supersedes ADR 0002's library choice; its design rules and
ADR 0005's decisions still hold.

- three is pinned exactly at `0.187.0` (published 2026-10-30) and `@types/three` at `0.187.0`, from npm and
  bundled. No CDN, so the CSP stays `'self'` (ADR 0004).
- Named ES-module imports only, from `three` and `three/addons/controls/OrbitControls.js`, so unused
  parts tree-shake.
- three.js code lives only in `src/components/cluster/scene3d/` (a dependency-cruiser rule); `lib/` never
  imports it. One adapter module is the only bridge from the stores to three.js objects.
- The scene is a lazy chunk behind the `cluster3d` flag (on in previews, off in production). It loads only
  on a screen at least 1024x700 with WebGL2 (three.js r163 and later need WebGL2); everyone else, and a
  scene that fails to load or start, keeps the 2D map.
- The chunk gets its own budget, `sceneBytes` in `.github/budgets.json`: 141 KB plus 10%, 158720 bytes
  gzipped. The phone, plain-view, and startup budgets don't change. If our scene code pushes the chunk
  over, we come back with numbers instead of raising the limit quietly.

## Alternatives considered

- **React Three Fiber and drei (ADR 0002's pick):** declarative JSX that fits React, but 108 to 117 KB more
  gzipped, and the concept would be rewritten rather than ported, which makes matching it harder.
- **React Three Fiber without drei:** still about 245 KB; it pulls in all of three.js for its JSX
  catalogue.
- **A CDN build of three.js:** needs a new external origin in the CSP and gives up our pinned, bundled
  copy; browsers partition caches by site now, so it wouldn't load faster either.

## Consequences

- We own the render loop, which makes render on demand, pausing while hidden, and the low frame rate
  fallback simple.
- We keep scene objects in sync with the stores ourselves, through the one adapter, unit-tested with a
  fake scene.
- Cleanup is ours too: every geometry, material, texture, and listener is disposed on unmount, checked by
  an e2e test that mounts the scene several times (Task 7).
- Upgrading three.js is a deliberate change: Renovate proposes it, and we review the release notes and
  the chunk size before merging.
