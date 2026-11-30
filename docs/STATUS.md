# Status

_Last updated: 2026-11-29_

## Current stage

**Stage 4 (3D cluster): in progress, sub-stage 4b.** v0.4.0 is live (Stage 3, release #79). Design:
[`plans/stage-4-design.md`](plans/stage-4-design.md); plan: [`plans/stage-4.md`](plans/stage-4.md) (native
execution); [milestone](https://github.com/roarceus/roarceus.github.io/milestone/5) (#97 to #109, plus #81).
The dashboard stays behind `clusterDashboard`, and the scene behind `cluster3d` (both on in previews).

- **Done in 4a:** Task 1, the content model (#97): cordoned eras stay on the map, a built-in `personal` node
  for side projects, only pending projects unscheduled, update and achievement links, snapshot v2 with
  project stories (6.5 KB gzipped). Task 2, the commands (#98): the control plane in `kube-system`,
  `get cs`, `describe certificate|achievement`, Pending pods as `Unschedulable`, and the
  `get pods -l skill=` filter (`$sceneFilter`). Task 3, the layout model (#99), shared by the map and the
  scene. Task 4, the 2D map (#100): SVG from 768px, every object a link that runs in place, selection and
  skill filter synced; phones keep the cards. Task 5, docs (#101): SPEC §7, §9, §11, README.
- **4b (approved 2026-11-29, six PRs):** 4b-1 the one-screen proportions (#115, this PR): the panel takes
  the right column's full height, the terminal sits under the scene. At 1024x700 the map grows from 107
  to 240px and a pod fits on one page (was 6). 4b-2 (#102, this PR): ADR 0006 (plain three.js), three
  `0.187.0`, the `cluster3d` flag, and the lazy loader with its own budget. Next: 4b-3, the static scene.

## Stage 3 in short

Shipped #77 to #94 (parser, snapshot, commands, store, hashed CSP, terminal and panel islands, one-screen
layout, paging, deep links, contact manifest). At sign-off: 927 unit tests, e2e 1119 production and 347
`@dashboard`, Lighthouse mobile 100 everywhere (404 SEO 63 by design). Retrospective lessons we carry into
Stage 4: check forms and long content at 1024x700 before a UI PR; update the plan in the same PR when an ADR
changes direction; measure bundle changes before proposing size fixes.

## Next steps

1. 4b-3 to 4b-6 (Tasks 7 and 8): the static scene, adapter, picking, labels, one PR at a time.
2. Carried over: submit the sitemap in Google Search Console; check the share card in a link inspector
   (runbook: `docs/runbooks/share-image.md`); set up the uptime monitor (M10); decide on Renovate's
   queued TypeScript 7 PR.

## Open questions

- Older project dates and eras are still open in `docs/content-review.md`.
- Global `~/.npmrc` uses `registry=http://`; switching it to `https://` is my call (the repo is pinned).

## Known issues

- At 1024x700 the terminal shows 3 paged lines, so wide tables take many pages (`get pods -o wide`: 23),
  and the chips wrap to two rows below about 1110px wide. The panel shows the same results in full.
- Map pods are under the 24px target size at 1024x700 (bigger since #115); the panel, terminal, and plain
  view give each pod a full-size control (WCAG 2.5.8's equivalent-control exception).
- The no-JS contact form post flaked once on WebKit at 320px (not seen in 25 runs before). Watching it.
- GitHub Pages serves only the root `404.html`, so a missing page under a PR preview shows production's
  404 page.
- Scorecard shows 8 findings (repo age, solo reviews, fuzzing, best-practices badge, early commits without
  CI/SAST, security policy before #28). Several clear over time; the rest are expected for a solo static site.
- Claude Code sessions must source `~/.ssh/agent.env` before git network commands (passphrase-protected
  `id_roarceus` key) and refresh PATH for fnm's Node 26.
- Git Bash rewrites `BASE_PATH=/...`; use `MSYS2_ENV_CONV_EXCL=BASE_PATH` (runbook: local setup).
