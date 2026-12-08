# roarceus.github.io

[![CI](https://github.com/roarceus/roarceus.github.io/actions/workflows/ci.yml/badge.svg)](https://github.com/roarceus/roarceus.github.io/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/roarceus/roarceus.github.io/badge)](https://scorecard.dev/viewer/?uri=github.com/roarceus/roarceus.github.io)

My portfolio (I'm **Sohan Patil**, a software engineer in DevOps, cloud, and full stack), built as an
interactive Kubernetes cluster: explore with `kubectl`-style commands or a clickable cluster map, or
switch to a plain, recruiter-friendly view.

**Live:** https://roarceus.github.io/

![The plain view: the top bar, name, title, location, open-to-work status, links, and an on-this-page sidebar](docs/assets/screenshot.png)

Coming next, already in PR previews behind a flag: the cluster dashboard on `/`.

![The cluster dashboard: three career nodes with their project pods, the details of a described pod, and the terminal paging kubectl get pods output](docs/assets/screenshot-dashboard.png)

## Status

**v0.4.0 is live: Stage 3 (terminal engine) is done.** Stage 3 made the
dashboard's terminal real: `kubectl`-style commands with real-looking output, Tab completion, history, and
clickable names and chips that run in place. In windows at least 900 pixels wide the dashboard fits one
screen as one edge-to-edge grid split by thin lines, and nothing scrolls: long output and long details
page like `less`
([ADR 0005](docs/adr/0005-3d-cluster-one-screen.md)). The dashboard stays behind the `clusterDashboard`
flag, on in PR previews and off in production, until the 3D cluster (Stage 4) makes it whole. Direction:
[ADR 0002](docs/adr/0002-design-direction-tool-and-game.md), the UI is the tool, the cluster is the game
([design](docs/plans/stage-3-design.md), [plan](docs/plans/stage-3.md)). Next, Stage 4: a 3D cluster
built from our concept, with a 2D map for everyone else ([design](docs/plans/stage-4-design.md),
[plan](docs/plans/stage-4.md)). From [ADR 0007](docs/adr/0007-concept-is-the-design.md) the concept
(`docs/concepts/cluster-3d-concept.html`) is the design, exactly: the rest of Stage 4 brings the colors,
layout, terminal, panel, chips, and commands in line with it
([inventory](docs/plans/concept-behavior-inventory.md), [gap audit](docs/plans/concept-gap-audit.md)). Progress:
[`docs/STATUS.md`](docs/STATUS.md) · [project board](https://github.com/users/roarceus/projects/1) ·
[changelog](CHANGELOG.md) (from v0.1.0).

## Features

Planned per stage ([SPEC §11](docs/SPEC.md)):

| Stage                        | Version | What ships                                                                                                    |
| ---------------------------- | ------- | ------------------------------------------------------------------------------------------------------------- |
| 0 — Foundation               | 0.1.0   | Scaffold, quality gates, CI, PR previews, releases, placeholder page                                          |
| 1 — Content and plain view   | 0.2.0   | Schema-validated content, full plain portfolio, project pages, updates + RSS, contact form, SEO, sitemap, 404 |
| 2 — Design system and layout | 0.3.0   | Tokens, components, top bar, shorter plain view, dashboard shell (flagged), mobile cluster mode               |
| 3 — Terminal engine          | 0.4.0   | `kubectl`-style commands, autocomplete, history, clickable output                                             |
| 4 — 3D cluster               | 0.5.0   | 3D scene and 2D map of nodes and pods, boot sequence, pod interior, synced with the terminal                  |
| 5 — Polish                   | 0.6.0   | Transitions, states, OG images                                                                                |
| 6 — Game layer               | 0.7.0   | The concept's delete, scale, chaos, and rollout; badges, easter eggs                                          |
| 7 — Hardening                | 1.0.0   | Accessibility and performance passes, cross-browser checks, launch                                            |

### The terminal (Stage 3, in previews)

- **Commands:** `get` (nodes, experience, pods, certificates, achievements, events, componentstatuses, all;
  `-o wide`, `-o yaml`, `-o name`, `-l skill=<name>`) in the concept's columns,
  `describe node|pod|certificate|achievement` as one line (the panel has the rest), the control plane in
  `-n kube-system`, `top skills`, `logs updates -f` (`get events` prints the same), `apply -f contact.yaml`,
  `port-forward github|linkedin`, `config use-context plain`, `about` (or `cluster-info`), `version`,
  `help`, `clear`. `kubectl` (or `k`) in front is optional: `get nodes` works too. Errors read like
  kubectl's, with a "Did you mean this?" suggestion.
- **Inside a pod** (behind `podInterior`, on in previews): `exec -it <pod> -- sh` steps in, and there
  `get configmap`, `get secret`, `describe svc`, `get events`, and `decode <pod>` (or the one pipeline
  `get secret <pod>-story -o jsonpath='{.data.story}' | base64 -d`) read the pod's stack, story, and
  links, each in its own panel view; `exit`, Esc, the crumbs (`sohan-cluster / <node> / pod/<name>`), or
  any other command leaves. The pod panel's Step inside button steps in too, as do the scene's
  `Step inside <pod>` button and a double click on a pod; phones get a Leave button. `get events --for
pod/<name>` works anywhere. Inside, the map shows the pod's room: the container and its ConfigMap,
  Secret, Service, and Events, each opening its view. In 3D the camera dives into the pod and backs out
  to see the room (the Secret turns, the Service spins, dots flow along the links; still under reduced
  motion); on the 2D map they're tiles.
- **Chips:** seven two-line chips (label and command) run the main views. `Step inside a pod`,
  `Break something`, and `Self-heal` wait behind flags until their commands exist.
- **Typing:** Tab completes commands, flags, and names; Up and Down walk the history; Ctrl+C and Ctrl+L work.
- **Clicking:** chips, table names, and help entries run in place; without JavaScript they are plain-view links.
- **Detail panel:** opens on the about panel (`kubectl cluster-info`: status, counts, and my GitHub and
  LinkedIn) with nothing selected, and follows every `describe` with kubectl-style fields; a pod's
  `skill=` labels run `get pods -l skill=<name>`. Lists open their own views: `get nodes` (experience and education), `get pods`,
  `top skills`, `get pods -l skill=<name>`, `get certificates` (which also selects the first),
  `get achievements`, and `logs updates`; each row runs its command. It never scrolls on the desktop
  layout: long views page with Previous and Next. Esc, the About chip, and `clear`
  go back to the about panel (Esc clears a skill filter first).
- **Links:** every view has a shareable `?run=` URL (read-only commands only), and Back and Forward step
  through views.
- **Contact:** `apply -f contact.yaml`, or the top bar Contact button on the dashboard, opens a contact form
  shaped like a YAML manifest in the detail panel. Validation errors and results print in the terminal.

### The cluster map (Stage 4, in previews)

- **Layout:** a 2D map drawn from the same layout as the 3D scene: the control plane in the
  middle, nodes around it sized to their pods, past eras faded and cordoned at the back left, certificates
  and achievements as markers, Pending pods behind the scheduler.
- **Clicking:** every object runs its `describe` in place; without JavaScript it links to the plain view.
- **In sync:** the selection follows any command, click, or link, and `get pods -l skill=<name>` dims the
  pods that didn't use it.
- **Phones** get the cluster full screen with a row of buttons, the nodes in two columns when held upright.
  Details and the contact form open in a window over it.
- **3D scene (behind the `cluster3d` flag):** at every window size with WebGL2 ([ADR 0008](docs/adr/0008-3d-at-every-size.md)), the scene loads lazily and draws
  the static cluster (platforms, control plane, pods, certificate and award markers) from the same layout
  as the map, then the map fades out. The selection and the skill filter light the same objects as on the
  map. On phones it loads after the page settles, with lighter graphics and the phone's own node
  arrangement, and keeps the selected object clear of the details window. A lost
  WebGL context, a scene that can't start, or one that moves at under 25 fps for 3 s of motion after
  the boot shows the map with a notice and a "Try 3D again" button; a restored context brings the
  scene back. Clicking an object runs its `describe` (dragging orbits the
  camera, which stays above the ground and near the cluster; Esc or the About chip resets it), and a keyboard list of
  every object appears when it takes focus. Node, component, and certificate labels show
  where there's room; pod and achievement names show on hover or focus, and a declutter pass keeps labels
  off each other, the crumbs, and the legend. Selecting an object glides the camera to it (Esc glides
  back, a drag takes over), a selected pod gets a floating `pod/<slug> <Phase>` label, and a skill filter lights
  the pods that used it. Commands send packets from the bottom of the view, by the terminal, along their
  real Kubernetes route: a `get` or `describe` reads etcd through the apiserver and what it names pulses on
  the reply, `logs` goes through a kubelet, and what kubectl answers by itself sends nothing. The kubelets,
  the control plane's included, take turns sending the apiserver a heartbeat. With reduced motion the
  camera cuts and nothing flies. On the first visit of a session (behind the `bootSequence` flag), the
  scene rises piece by piece while the terminal runs `kubectl get nodes --watch`; `Skip boot`, a press on
  the scene, or any command skips it, and phones rise with no lines. Reduced motion and `?run=` links skip
  it. While 3D loads, the stage shows only its ground, not the 2D map: a tiny script in the head holds
  the map back and the loader lets it show if 3D can't run, or after 6 seconds. Browsers without WebGL2,
  and phones that would draw the scene in software (no GPU, or one the browser won't use), keep the 2D
  map.

Everything stays reachable without typing (clickable map, command chips, plain view), works from 320px to
2560px, and respects reduced motion.

## Tech stack

Astro 7 (static output) · React 19 islands · nanostores for shared island state · TypeScript 6 (strict) · Tailwind CSS 4 with CSS-variable
design tokens · self-hosted Inter and JetBrains Mono (Fontsource) · Vitest 5 · Playwright 1.65 + axe ·
Lighthouse CI · GitHub Pages. Choices and version pins: [ADR-0001](docs/adr/0001-stack-and-tooling.md).
The 3D scene uses three.js 0.187.0 from npm in a lazy chunk with its own budget
([ADR-0006](docs/adr/0006-plain-three-js.md)); the pod room is a second lazy chunk, budgeted too.

## Architecture

```mermaid
flowchart LR
  subgraph src["src/ (dependency direction →)"]
    pages["pages/<br/>routes"] --> layouts["layouts/"]
    pages --> components["components/<br/>Astro + React islands"]
    layouts --> components
    components --> recipes["components/ui/recipes.ts<br/>shared class recipes"]
    components --> lib["lib/<br/>framework-free TS<br/>(url, content, cluster data, kubectl helpers)"]
    layouts --> lib
    lib --> types["types/"]
    config["config/<br/>site, build info, feature flags"]
    styles["styles/<br/>tokens.css (design tokens)"] -.->|CSS variables| components
    pages --> config
    layouts --> config
  end
  content[("content/<br/>YAML + Markdown")] -.->|astro:content, read only via lib/content| lib
  src -->|astro build| dist["dist/<br/>static HTML, CSS, fonts"]
```

How a command runs (Stage 3): every way in goes through one function, and the islands only read stores.

```mermaid
flowchart LR
  input["typed input<br/>chips, names, help"] --> run["runCommand<br/>lib/state/run.ts"]
  deep["?run= links<br/>Back / Forward"] --> run
  topbar["top bar Contact<br/>(data-run)"] --> run
  run --> parser["parser<br/>lib/parser"]
  parser --> registry["registry + commands<br/>lib/commands"]
  snapshot[("cluster.&lt;hash&gt;.json<br/>content snapshot")] -.->|loaded once| registry
  registry -->|plain data, never HTML| stores["nanostores<br/>$terminal, $selection"]
  stores --> terminal["Terminal island<br/>output, paging"]
  stores --> panel["DetailPanel island<br/>details, contact form (lazy)"]
```

`lib/` never imports React, Astro, or UI code (enforced by ESLint and dependency-cruiser), so all logic is
unit-testable. The one exception is `lib/content/queries.ts`, the adapter that reads `astro:content`, sorts
entries, and runs the content integrity check; everything it calls is pure. Every internal URL goes through `url()` (`src/lib/utils/url.ts`), written without a
leading slash (`url('plain/')`), so the same build works at `/` and under `/pr-preview/pr-<N>/`; a test
fails on hardcoded root paths.

## Getting started

Requires Node **26.13.1** (`.nvmrc`) and pnpm **12.23.0**. Full guide, including Windows notes:
[`docs/runbooks/local-setup.md`](docs/runbooks/local-setup.md).

```sh
pnpm install    # also installs the git hooks
pnpm dev        # http://localhost:4321
pnpm check      # what CI runs, except e2e
```

Build the way a PR preview does: `BASE_PATH=/pr-preview/pr-0/ pnpm build` (Git Bash needs
`MSYS2_ENV_CONV_EXCL=BASE_PATH` in front; PowerShell: `$env:BASE_PATH='/pr-preview/pr-0/'; pnpm build`).

Unfinished features sit behind build-time flags in `src/config/features.ts`, all off by default and
never turned on for production. Turn one on for a local build with
`PUBLIC_ENABLED_FLAGS=clusterDashboard pnpm build` (PowerShell: `$env:PUBLIC_ENABLED_FLAGS='clusterDashboard'`);
an unknown flag name fails the build.

## Scripts

| Script                                     | What it does                                                                                                                        |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev` / `pnpm build` / `pnpm preview` | Dev server / static build into `dist/` / serve `dist/`                                                                              |
| `pnpm typecheck`                           | `astro check` (TypeScript + Astro files)                                                                                            |
| `pnpm lint` / `pnpm lint:fix`              | ESLint: type-aware TypeScript, Astro, React, a11y, import order and cycles                                                          |
| `pnpm format` / `pnpm format:check`        | Prettier (with Astro and Tailwind class sorting)                                                                                    |
| `pnpm knip`                                | Unused files, exports, and dependencies                                                                                             |
| `pnpm depcruise`                           | Dependency direction (`lib/` free of UI code, React, Astro) and no cycles                                                           |
| `pnpm test` / `pnpm test:watch`            | Unit tests (Vitest), including the hardcoded root path check                                                                        |
| `pnpm test:coverage`                       | Unit tests with coverage thresholds (`src/lib` ≥ 90%, overall ≥ 80%)                                                                |
| `pnpm test:e2e`                            | Playwright + axe on the built site; one engine: `--project="chromium-*"`; dashboard specs need a flag build and `--grep @dashboard` |
| `pnpm test:visual`                         | Visual regression (baselines revisited in Stage 7)                                                                                  |
| `pnpm test:smoke`                          | Smoke tests against a deployed URL: `SMOKE_BASE_URL=https://…/ pnpm test:smoke`                                                     |
| `pnpm lhci`                                | Lighthouse CI against `dist/` (home, plain view, a project, updates, 404) with the mobile budgets                                   |
| `pnpm check`                               | Format check, lint, typecheck, knip, depcruise, tests with coverage, build                                                          |

## Project structure

```
.github/        workflows, composite setup action, issue/PR templates, labels, commit convention
.husky/         pre-commit (lint-staged) and commit-msg (commitlint) hooks
docs/           SPEC, STATUS, plans, ADRs, runbooks, postmortems, content guide, concepts (design prototypes)
public/         served as-is: favicon, resume, share image (og-image.png), .nojekyll
src/
  components/   cluster/ (dashboard stage, the detail panel island and its views), layout/ (top bar and site mark, footer, SEO head
                tags), plain/ (plain view sections and jump chips), terminal/ (the terminal island: input, output
                renderer shared with the detail panel, live region), ui/ (button, chip, panel,
                kubectl table, expander, status pill, tags, links; shared class recipes in recipes.ts)
  config/       site metadata, build info (version + commit), feature flags
  content/      portfolio content (YAML + Markdown); schemas registered in content.config.ts
  layouts/      page layouts (BaseLayout sets meta tags; Astro writes the hashed CSP, ADR 0004)
  lib/content/  Zod schemas, query helpers, integrity check, cluster data (nodes, pods, kubectl rows), and the
                terminal's content snapshot (served as cluster.<hash>.json when the dashboard flag is on)
  lib/commands/  terminal commands (registry, get/describe/top/logs/apply and friends, Tab completion, a small
                YAML writer); each returns plain data the terminal renders, never HTML
  lib/parser/   terminal command parser (pure: tokens, flags, kubectl-style errors)
  lib/state/    shared terminal state (nanostores): output, history, selection, the snapshot loader, the one
                run path, and ?run= deep links
  lib/perf/     JavaScript budget math (script graphs from built HTML, limit checks) for check-budgets.mjs
  lib/seo/      share metadata, JSON-LD, and CSP helpers
  lib/utils/    framework-free helpers: url() for the base path, dates, contrast ratios, kubectl ages and names,
                flags, did-you-mean suggestions
  pages/        routes (plus rss.xml, robots.txt, and the 404 page)
  styles/       tokens.css (design tokens, AA-checked by tokens.test.ts; --scene-* only for the cluster
                scene, ADR 0002) and global.css
tests/
  e2e/          Playwright specs (fail on any console error)
  smoke/        post-deploy checks against a live URL
  static/       repo-wide checks (hardcoded root paths, scene tokens only in the cluster and game folders)
  visual/       screenshot baselines (revisited in Stage 7)
```

Target layout for later stages: [SPEC §3](docs/SPEC.md).

## CI/CD

```mermaid
flowchart LR
  pr["Pull request"] --> ci["ci.yml<br/>quality · build · e2e ×3 · dashboard e2e ×3 · Lighthouse · links · dep review"]
  pr --> title["pr-title.yml<br/>validate + labels"]
  pr --> preview["preview.yml<br/>/pr-preview/pr-N/ + smoke"]
  ci --> ok{"ci-ok + validate<br/>required"}
  title --> ok
  ok -->|squash merge| main["main"]
  main --> rp["release.yml<br/>release-please updates release PR"]
  rp -->|merge release PR| tag["tag vX.Y.Z + GitHub Release"]
  tag --> deploy["deploy to gh-pages root"] --> smoke["smoke tests on production"]
```

| Workflow        | Runs on             | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`        | PRs, `main`         | Format, lint, typecheck, knip, dependency rules, unit tests + coverage, `pnpm audit` (high, prod deps), build (also under a preview base path, and a second build with the `clusterDashboard` flag, whose terminal data file must stay under 30 KB gzipped), a CSP audit of every built page (ADR 0004), JavaScript budgets from `.github/budgets.json` (dashboard island code without the shared React runtime, the dashboard startup total, the lazy 3D scene and pod room chunks, and production page scripts; limits and reasons in the file), Playwright + axe on Chromium, Firefox, and WebKit across desktop, phone, and tablet sizes (the `@dashboard` specs run against the flag build; any CSP violation fails a test), Lighthouse mobile budgets on home, the plain view, a project page, updates, the 404 page, and the dashboard home (perf ≥ 90, a11y/best practices/SEO ≥ 95; the noindex 404 page skips only the indexing audit), offline link check, dependency review. `ci-ok` passes only if all pass. |
| `pr-title.yml`  | PRs                 | PR title is a Conventional Commit with an allowed type and scope, ≤ 72 chars (it becomes the squash commit). Adds `type:` and `area:` labels.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `preview.yml`   | PRs                 | Builds under `/pr-preview/pr-<N>/` with unfinished features on (`PUBLIC_ENABLED_FLAGS=clusterDashboard,cluster3d,bootSequence,podInterior`), deploys to `gh-pages`, comments the URL, smoke-tests it, removes it on close.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `release.yml`   | `main`, manual      | release-please (GitHub App token) keeps a release PR open; merging it tags, deploys production, and smoke-tests it. Manual run with a tag = rollback.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `codeql.yml`    | PRs, `main`, weekly | CodeQL security and quality queries (JavaScript/TypeScript).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `scorecard.yml` | `main`, weekly      | OpenSSF Scorecard supply-chain checks (Security tab and badge).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `scheduled.yml` | weekly, quarterly   | Smoke tests, external links, and Lighthouse against production; a failure opens one `ops` issue that closes itself on recovery. Quarterly content-review issue.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `labels.yml`    | `main`, manual      | Syncs labels from `.github/labels.yml`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

Required status checks on `main`: **`ci-ok`** and **`validate`**. All actions are pinned to commit SHAs
and every job declares least-privilege permissions.

**Releases:** feature PRs merge to `main`; release-please keeps a `chore(release): release x.y.z` PR with
the version bump and changelog; merging it deploys. Pre-1.0, each stage is a minor release. Runbooks:
[releasing](docs/runbooks/releasing.md) · [rolling back](docs/runbooks/rolling-back.md) ·
[hotfixing](docs/runbooks/hotfixing.md).

**Dependencies:** Renovate opens grouped, pinned update PRs on Monday mornings; only devDependency patches
merge themselves (after CI passes). Node majors are manual (LTS). Security fixes open right away.

## Manual setup (done once, in GitHub)

These can't be automated from the repo; all are done for this repo.

1. Actions → General: read-only `GITHUB_TOKEN`; require actions pinned to full commit SHAs; leave "Allow
   GitHub Actions to create and approve pull requests" off.
2. Advanced Security: secret scanning + push protection, Dependabot alerts, private vulnerability
   reporting; CodeQL default setup off (`codeql.yml` replaces it).
3. GitHub App for release-please (Contents, Pull requests, Issues: read/write; this repo only) →
   variable `RELEASE_APP_ID`, secret `RELEASE_APP_PRIVATE_KEY`.
4. Rulesets: `protect-main` (PRs, squash only, linear history, no force push or deletion, required checks
   `ci-ok` and `validate`) and `protect-release-tags` (`v*` can't be updated or deleted). Exports:
   [`docs/github/rulesets/`](docs/github/rulesets/).
5. Pages: deploy from branch `gh-pages`, `/ (root)`. Environment `github-pages` allows `main` and `gh-pages`.
6. Renovate GitHub App installed on this repo only.
7. Still to do: uptime monitor for https://roarceus.github.io/ (after v0.1.0); Web3Forms and GoatCounter
   keys and `public/resume.pdf` (Stage 1).

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) (branches, Conventional Commits, PR process) and
[`SECURITY.md`](SECURITY.md) for reporting vulnerabilities. Working rules for AI-assisted changes:
[`CLAUDE.md`](CLAUDE.md).

## License

Code is [MIT](LICENSE). Site content (text, images, and the resume) is copyright Sohan Patil, all rights
reserved.
