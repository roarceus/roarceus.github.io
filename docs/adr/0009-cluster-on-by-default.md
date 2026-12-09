# 0009. The cluster is on by default in production

- **Status:** accepted
- **Date:** 2026-12-08
- **Deciders:** Sohan Patil

## Context

Stage 4 shipped the cluster dashboard, the 3D scene, the boot, and the pod interior behind four build-time
flags (`clusterDashboard`, `cluster3d`, `bootSequence`, `podInterior`). SPEC §10b keeps a flag off in
production until I approve the feature. Every flag defaulted to `false` in `src/config/features.ts`, and
`PUBLIC_ENABLED_FLAGS` turned them on in previews and in CI's dashboard build. Release builds never set it,
so v0.5.0 would have shipped with the cluster still off. On 2026-12-08 I approved all four for v0.5.0 (#200).

`resolveFlags` can only turn a flag on, never off, and a name that isn't a flag fails the build.

## Decision

The four approved flags default to `true` in `src/config/features.ts`. `fixtures` (test-only pages) and
`chaosMode` (Stage 6) stay `false`. Production is still "the defaults": `release.yml` sets no flags, and
CI's plain `pnpm build` is exactly what ships.

The flags stay in the code for now, so a feature can be turned off with a one-line PR. SPEC §10b removes a
flag once its feature is stable; that's a Stage 5 task, together with the pre-dashboard hero on `/`
(`HomeHero`), which only renders with `clusterDashboard` off and has no e2e test from here on.

## Alternatives considered

- **Keep the defaults `false` and set `PUBLIC_ENABLED_FLAGS` in `release.yml`:** production would then be a
  list in one workflow, CI's `pnpm build` (Lighthouse, the e2e job, the weekly check's baseline) would
  build something else unless `ci.yml` copied the list, and the two lists could drift.
- **Remove the four flags now:** the cleanest end state, but it deletes the quick way back for a release
  that turns out to have a problem on real devices (iOS Safari and slow GPUs are still untested), and it
  makes this PR much larger.

## Consequences

- CI's production build (`dist`) now has the dashboard on `/`; its e2e, Lighthouse, and budget checks cover
  the live site's first screen. `dist-dashboard` is the same build plus `fixtures`, for the `@dashboard`
  specs that need the test pages and hooks.
- Turning a feature off takes a PR that sets its default back to `false` and a release; a quick rollback
  is still redeploying the previous tag (SPEC §10b, `release.yml`).
- The release smoke test checks out the deployed tag, so a rollback to a tag from before this change runs
  the smoke checks that match its build.
- Follow-up done in Stage 5 (#204): the four flags and `HomeHero` are gone, so the dashboard always
  builds and turning it off now takes a code change, not a default. A quick rollback is still
  redeploying the previous tag.
