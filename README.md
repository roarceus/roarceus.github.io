# roarceus.github.io

[![CI](https://github.com/roarceus/roarceus.github.io/actions/workflows/ci.yml/badge.svg)](https://github.com/roarceus/roarceus.github.io/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/roarceus/roarceus.github.io/badge)](https://scorecard.dev/viewer/?uri=github.com/roarceus/roarceus.github.io)

My portfolio (I'm **Sohan Patil**, a software engineer in DevOps, cloud, and full stack), built as an
interactive Kubernetes cluster: explore it in 3D, click around the cluster map, type `kubectl`-style
commands in the terminal, or switch to a plain, recruiter-friendly view.

**Live:** https://sohanpatil.dev/

![The 3D cluster dashboard: hexagonal node platforms with their project pods around the control plane, the about panel on the right, and the terminal with command chips below](docs/assets/screenshot-dashboard.png)

![The plain view: the top bar, name, title, location, open-to-work status, links, and an on-this-page sidebar](docs/assets/screenshot.png)

## Status

**v0.8.0 is live, and Stage 6 (the game layer) is done.** The home page is the 3D cluster dashboard from Stage 4, built from
our concept (`docs/concepts/cluster-3d-concept.html`, the design from
[ADR 0007](docs/adr/0007-concept-is-the-design.md)); [ADR 0009](docs/adr/0009-cluster-on-by-default.md)
turned it on in production. Stage 6 added the concept's four game commands, badges and cluster
explored, six easter eggs, and GoatCounter page views and command events
([design](docs/plans/stage-6-design.md), [plan](docs/plans/stage-6.md),
[ADR 0011](docs/adr/0011-game-state-overlay.md)); see [The game](#the-game). Stage 7 (hardening, 0.8.x)
is in progress ([design](docs/plans/stage-7-design.md), [plan](docs/plans/stage-7.md)). Progress:
[`docs/STATUS.md`](docs/STATUS.md), the [project board](https://github.com/users/roarceus/projects/1), and the [changelog](CHANGELOG.md) (from
v0.1.0).

| Stage | Name                     | Version | Status      | What ships                                                                                                 |
| ----- | ------------------------ | ------- | ----------- | ---------------------------------------------------------------------------------------------------------- |
| 0     | Foundation               | 0.1.0   | Done        | Scaffold, quality gates, CI, PR previews, releases, placeholder page                                       |
| 1     | Content and plain view   | 0.2.0   | Done        | Schema-validated content, plain portfolio, project pages, updates and RSS, contact form, SEO, sitemap, 404 |
| 2     | Design system and layout | 0.3.0   | Done        | Tokens, components, top bar, shorter plain view, dashboard shell, mobile cluster mode                      |
| 3     | Terminal engine          | 0.4.0   | Done        | `kubectl`-style commands, autocomplete, history, clickable output                                          |
| 4     | 3D cluster               | 0.5.0   | Done        | 3D scene and 2D map of nodes and pods, boot sequence, pod interior, synced with the terminal               |
| 5     | Polish                   | 0.6.0   | Done        | Transitions, loading, error, and empty states, a share card per page                                       |
| 6     | Game layer               | 0.7.0   | Done        | The concept's delete, scale, chaos, and rollout; badges, cluster explored, easter eggs, GoatCounter events |
| 7     | Hardening                | 0.8.x   | In progress | Accessibility and performance passes, cross-browser checks, launch                                         |
| 8     | UI refresh               | TBD     | Planned     | A new concept for the main UI, then the UI changes it shows; no feature changes                            |
| 9     | Missions                 | 1.1.0   | Planned     | A guided 60-second tour, visitor rank (Intern to Cluster Admin), XP                                        |
| 10    | Incidents                | 1.2.0   | Planned     | A timed incident mini-game, a hidden namespace, optional sound effects (off by default)                    |

Stages and their scope: [SPEC §11](docs/SPEC.md). Stage 8 refreshes the main UI with no feature changes;
Stages 9 and 10 each ship behind a feature flag until approved ([ADR 0002](docs/adr/0002-design-direction-tool-and-game.md)).

## Features

### The 3D cluster

- **The scene:** node platforms (my jobs and schools) around the control plane, each with its project
  pods, plus certificate and award markers. Past eras sit faded and cordoned at the back left; Pending
  pods wait behind the control plane (beside it on phones). three.js loads lazily, at every window size with WebGL2
  ([ADR 0008](docs/adr/0008-3d-at-every-size.md)).
- **Clicking:** every object runs its `describe` in place. Dragging orbits the camera, which stays above
  the ground and near the cluster; selecting an object glides the camera to it, and Esc or the About chip
  glides back. A keyboard list of every object appears when the scene takes focus.
- **Labels:** nodes, components, and certificates are labeled where there's room; pods and achievements
  show their names on hover or focus. A declutter pass keeps labels off each other, the crumbs, and the
  legend. A selected pod gets a floating `pod/<slug> <Phase>` label.
- **Packets:** commands send packets along their real Kubernetes route. A `get` or `describe` reads etcd
  through the apiserver, and what it names pulses on the reply; `logs` goes through a kubelet; what
  kubectl answers by itself sends nothing. The kubelets take turns sending the apiserver a heartbeat.
  `Pause motion`, in the scene's corner, stops everything that moves.
- **Boot:** on the first visit of a session the scene rises piece by piece while the terminal runs
  `kubectl get nodes --watch`. `Skip boot`, a press on the scene, or any command skips it; reduced motion
  and `?run=` links skip it too.
- **In sync:** the selection follows any command, click, or link, and `get pods -l skill=<name>` lights
  the pods that used it (on the 2D map, it dims the rest).

### The terminal

- **Commands:** `get` (nodes, experience, pods, certificates, achievements, events, componentstatuses,
  namespaces, deployments, all; `-o wide`, `-o yaml`, `-o name`, `-l skill=<name>`) in the concept's
  columns, `describe node|pod|certificate|achievement|namespace|deploy`, the control plane in
  `-n kube-system`, `top skills`,
  `logs updates -f`, `apply -f contact.yaml`, `port-forward github|linkedin`, `config use-context plain`,
  `about` (or `cluster-info`), `version`, `help`, and `clear`, plus the game's `delete pod`,
  `chaos start`, `rollout restart`, `scale`, `get badges`, and `delete badges --all`. `kubectl` (or `k`)
  in front is optional.
  Errors read like kubectl's, with a "Did you mean this?" suggestion.
- **Namespaces and deployments:** `get namespaces` lists a real cluster's five; only `projects` and
  `kube-system` hold pods, and their rows list them. The stage's corner names `projects` (or
  `kube-system` for a control plane component, and no namespace for a node, which is cluster-scoped;
  [ADR 0012](docs/adr/0012-self-heal-and-namespace-corner.md)). `get deployments` lists each scheduled
  project with its live replicas (READY `3/3` after `scale`, `0/1` while its pod is down, `1/2` while a replica waits for room), and
  `describe deploy/<pod>` shows the replicas, the selector, and the image.
- **Typing:** Tab completes commands, flags (never one already typed, like `--all` or `--replicas`),
  and names, a pod's `configmaps`, `secrets`, and `services` included; Up and Down walk the history;
  Ctrl+C and Ctrl+L work. Outside a pod, those three answer NotFound with a link to step inside.
- **Chips:** the concept's ten two-line chips (label and command) run the main views,
  `Step inside a pod` included, and the game's `Break something` (`chaos start`) and `Self-heal`
  (`delete po --field-selector=status.phase=Failed`).
- **Detail panel:** opens on the about panel (status, counts, and my GitHub and LinkedIn) and follows
  every `describe` with kubectl-style fields. Lists (`get nodes`, `get pods`, `top skills`,
  `get certificates`, `get achievements`, `logs updates`) open their own views, and each row runs its
  command. On the desktop layout it never scrolls: long views page with Previous and Next.
- **Links:** every view has a shareable `?run=` URL (read-only commands only), and Back and Forward step
  through views.
- **Contact:** `apply -f contact.yaml`, or the top bar's Contact button, opens a contact form shaped like
  a YAML manifest in the detail panel. Errors and results print in the terminal.

### The game

Game state is a runtime overlay on the snapshot ([ADR 0011](docs/adr/0011-game-state-overlay.md)) that
the terminal, the panel, both maps, and the 3D scene all show; pod states reset on reload.

- **`delete pod <pod>`** (or the pod panel's `delete pod` button): the pod goes Terminating, the
  controller-manager and the scheduler recreate it, and it comes back Running (self-healing). In 3D its
  packets fly the request and each controller's hop in turn. `delete pod a b c` deletes several, and they
  come back one after another in the order typed.
- **Self-heal** (the chip, `delete po --field-selector=status.phase=Failed`, or `pods`) heals what
  Break something broke: every pod in CrashLoopBackOff, replicas included, recovers in the order it
  crashed, each the way `delete pod` recreates it, and the pill returns to `All pods healthy`. With nothing failing it
  prints kubectl's `No resources found in projects namespace.`, says every pod is healthy, links
  `chaos start`, and changes nothing. Real Kubernetes calls a CrashLoopBackOff pod Running, a stretch
  [ADR 0012](docs/adr/0012-self-heal-and-namespace-corner.md) accepts.
- **`chaos start`** (the Break something chip) puts a random pod on a Ready node in CrashLoopBackOff: it
  turns red and shakes, the health pill reads `1 pod failing`, and the hint links the `rollout restart`
  that will fix it (a tap runs it, phones included); Self-heal fixes it too.
- **`rollout restart deploy/<pod>`** restarts the pod and its replicas, sends one packet through the
  controller-manager and the scheduler to the kubelet, and brings them back Running, which returns the
  pill to `All pods healthy`.
- **`scale deploy/<pod> --replicas=1..4`** adds replicas (`<pod>-r2` and up) on the pod's node, each
  after a packet through the scheduler to the kubelet, then opens the node's panel. Scaling down opens
  the node's panel first, then takes the newest replicas down one at a time: each goes Terminating and
  shrinks, then is deleted, adding a `pod "<pod>-rN" deleted` line under the command's output.
  A replica can't be entered. The pod panel's `scale to 3` button runs it; a replica's panel is its
  pod's, without those buttons.
- **Pending pods:** a node holds at most 12 pods. Each replica that doesn't fit gets kubectl's
  `FailedScheduling` line and waits as `Pending`, oldest first, behind the control plane (at most 8 cubes,
  then a `+N pending` label; `get pods` lists them all). `describe pod` shows why it waits. When another
  deployment on that node scales down, the oldest one moves in, with kubectl's `Scheduled` line. Scaling
  its own deployment down takes the waiting ones first. `Break something` and `Self-heal` skip them.
- **Badges:** four unlock as you go (first command, viewing every node, a restart, an easter egg), each
  printing one line under the command that earned it. `get badges` lists them with the share of the
  cluster you've explored (every node, pod, certificate, and achievement, the updates, and a pod's
  insides), and the about view ends with that percent and a `get badges` link, at every percent. Both
  are kept in `localStorage` (`roarceus.game.v1`). `delete badges --all` clears both and starts over.
- **Easter eggs:** five answer a few things a visitor might type that aren't kubectl; none shows in
  `help` or Tab completion, and their lines are in the design's §7.
- **Phones:** the window shows a game command's lines, not the pod panel it opens.
- **Analytics:** GoatCounter counts page views and each command as its verb and resource only (no
  names, flags, or arguments), with no third-party script. Nothing is sent from previews, local builds,
  or a browser opted out with `?count=off`.

### Inside a pod

`exec -it <pod> -- sh` steps into a project's pod. There, `get configmap`, `get secret`, `get svc` (in
kubectl's columns, or `-o yaml`), `describe svc`, `get events`, and `decode <pod>` (or the pipeline
`get secret <pod>-story -o jsonpath='{.data.story}' | base64 -d`) read the pod's stack, story, and
links, each in its own panel view, whose top line is the command that opened it. The pod panel's Step inside button, the scene's `Step inside <pod>`
button, and a double click on a pod step in too. `exit`, Esc, the crumbs
(`sohan-cluster / <node> / pod/<name>`), the top bar's Contact button, or a ConfigMap key's skill chip
leaves; any other command,
a typo or an error included, keeps you inside. The map shows the pod's room (the
container with its ConfigMap, Secret, Service, and Events): in 3D the camera dives into the pod, and on the
2D map they're tiles.

### The 2D map and fallbacks

- **The same layout in SVG:** the map is drawn on the server from the same layout as the 3D scene, so
  every object works without JavaScript too, as a link into the plain view.
- **Fallbacks:** browsers without WebGL2, and phones that would draw the scene in software, keep the 2D
  map. A lost WebGL context, a 3D chunk that fails to load, a scene that can't start, or one that stays
  under 25 fps for 3 seconds of motion after the boot switches to the map with a notice and a "Try 3D
  again" button. While 3D loads, a tiny script in the head holds the map back, so the stage shows only
  its ground; if the data file fails, the map shows at once.
- **A failed data file:** the terminal prints kubectl's `Unable to connect to the server` line with a
  Retry button, announced to screen readers. On phones it takes the button row's place until Retry
  loads the data.
- **Empty lists:** a list with nothing in it prints kubectl's `No resources found` line (with
  `in <namespace> namespace.` for namespaced kinds), and a field with no value reads `<none>`.

### Phones and layout

- **From 900px wide:** one screen and no page scroll: the scene beside the detail panel, the terminal
  underneath ([ADR 0005](docs/adr/0005-3d-cluster-one-screen.md)).
- **Under 900px:** the cluster full screen with a row of buttons and an upright node arrangement, with
  lighter graphics. Details and the contact form open in a window over it.

### The plain view and pages

A plain portfolio (`/plain/`) for a quick read: experience, projects, skills, education,
certifications, awards, updates, and the contact form. Each project has its own page, updates have an RSS
feed, and every page has share metadata with its own 1200x630 share card: each project and update
gets a card with its title, and every other page the home card. The top bar's view switch moves between
the two views. [`/privacy/`](https://sohanpatil.dev/privacy/) says what the site counts and where
contact messages go: every footer links it, and so do both contact forms (the dashboard has no footer).

### Accessibility

Everything is reachable without typing (clickable map, command chips, plain view), works from 320px to
2560px, and respects reduced motion (3D also has a `Pause motion` button): the camera cuts, nothing flies, and pages load without the 200ms
crossfade they get otherwise ([ADR 0010](docs/adr/0010-inline-view-transition-opt-in.md)). With motion on, a new
terminal result and the panel's view fade in (150ms) and the phone's details window slides up (200ms);
it closes at once, so focus goes straight back. The terminal output is an
`aria-live` region. axe finds no WCAG A or AA failure on each kind of page at 320, 375, 768, 1024, 1280, and
2560 wide and at 200% zoom, as it loads with motion off and with motion on (on `/`, after a command's
fades), on every project and update page at 1280, and on the 3D scene and the 2D map in each of their
states; the design tokens are checked for WCAG AA contrast.

## Tech stack

- Astro 7 (static output) with React 19 islands and nanostores for shared island state
- TypeScript 6 (strict) and Tailwind CSS 4 with CSS-variable design tokens
- three.js 0.187.0 from npm, in a lazy chunk with its own budget
  ([ADR 0006](docs/adr/0006-plain-three-js.md)); the pod room is a second lazy chunk, budgeted too
- Self-hosted Inter and JetBrains Mono (Fontsource)
- Vitest 5, Playwright 1.65 with axe, Lighthouse CI
- GitHub Pages, on my own domain ([ADR 0013](docs/adr/0013-custom-domain.md))

Choices and version pins: [ADR 0001](docs/adr/0001-stack-and-tooling.md).

## Architecture

```mermaid
flowchart LR
  subgraph src["src/ (dependency direction left to right)"]
    pages["pages/<br/>routes"] --> layouts["layouts/"]
    pages --> components["components/<br/>Astro + React islands"]
    layouts --> components
    components --> scene3d["components/cluster/scene3d/<br/>three.js scene (lazy)"]
    components --> recipes["components/ui/recipes.ts<br/>shared class recipes"]
    components --> lib["lib/<br/>framework-free TS<br/>(content, commands, parser, state, game)"]
    scene3d --> scene["lib/scene/<br/>layout, labels, packets,<br/>motion, room"]
    components --> scene
    scene --> lib
    layouts --> lib
    lib --> types["types/"]
    config["config/<br/>site, build info, feature flags"]
    styles["styles/<br/>tokens.css (design tokens)"] -.->|CSS variables| components
    pages --> config
    layouts --> config
  end
  content[("content/<br/>YAML + Markdown")] -.->|astro:content, read only via lib/content| lib
  src -->|astro build| dist["dist/<br/>static HTML, CSS, JS chunks, fonts"]
  src -->|pnpm og: fixtures-only card pages,<br/>screenshot with Playwright| og["public/og/<br/>share cards, committed"]
  og -->|copied as-is| dist
```

How `/` loads: the page is static HTML with the 2D map already drawn, and the heavy parts are separate
chunks that load only when they're needed.

```mermaid
flowchart LR
  html["index.html<br/>2D map (SVG), panel, terminal"] --> island["islands at startup<br/>terminal, detail panel"]
  html -.->|preload| snapshot[("cluster.&lt;hash&gt;.json<br/>content snapshot")]
  island -->|WebGL2| scenechunk["Scene3D chunk<br/>three.js + scene code"]
  scenechunk -->|step inside| room["room chunk<br/>the pod's room in 3D"]
  island -->|exec| interior["interior chunk<br/>commands inside a pod"]
  island -->|game command, egg| gamechunk["game chunk<br/>delete, chaos, rollout, scale, badges, eggs"]
  island -->|contact| contact["ContactManifest chunk<br/>the contact form"]
  html -.->|every page| goat["analytics chunk<br/>GoatCounter page view"]
  scenechunk -.->|no WebGL2, lost context, low fps| html
```

How a command runs: every way in goes through one function, and the islands only read stores.

```mermaid
flowchart LR
  input["typed input<br/>chips, names, help"] --> run["runCommand<br/>lib/state/run.ts"]
  deep["?run= links<br/>Back / Forward"] --> run
  clicks["map and scene clicks<br/>top bar Contact"] --> run
  run --> parser["parser<br/>lib/parser"]
  run -.->|verb and resource| goat["lib/analytics<br/>GoatCounter event"]
  parser --> registry["registry + commands<br/>lib/commands"]
  snapshot[("cluster.&lt;hash&gt;.json<br/>content snapshot")] -.->|loaded once| live["$liveSnapshot<br/>snapshot + game overlay"]
  game["game sequencer<br/>lib/state/game.ts"] -->|phases, replicas| live
  live --> registry
  registry -->|plain data, never HTML| stores["nanostores<br/>$terminal, $selection"]
  stores --> terminal["Terminal island<br/>output, paging"]
  stores --> panel["DetailPanel island<br/>details, contact form"]
  stores --> adapter["scene3d/adapter.ts<br/>the only bridge to three.js"]
  live --> adapter
  live --> maps["2D maps<br/>map-sync.ts"]
```

`lib/` never imports React, Astro, three.js, or UI code (enforced by ESLint and dependency-cruiser), so
all logic is unit-testable. The one exception is `lib/content/queries.ts`, the adapter that reads
`astro:content`, sorts entries, and runs the content integrity check; everything it calls is pure. Only
`scene3d/adapter.ts` turns store state into three.js objects. Every internal URL goes through `url()`
(`src/lib/utils/url.ts`), written without a leading slash (`url('plain/')`), so the same build works at
`/` and under `/pr-preview/pr-<N>/`; a test fails on hardcoded root paths.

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

### Feature flags

Build-time flags live in `src/config/features.ts`, and production builds use their defaults. One
remains, off: `fixtures` (test-only pages and hooks). CI's second build sets it, so the `@dashboard` e2e
can set the game's state through the test-only `window.__game` hook. The Stage 4 cluster flags were
removed in Stage 5 once the dashboard shipped ([ADR 0009](docs/adr/0009-cluster-on-by-default.md)), and
Stage 6's `chaosMode` (the game) and `analytics` (GoatCounter) at its sign-off. New unfinished features
go behind a new flag, off in production. Turn flags on for a local build with
`PUBLIC_ENABLED_FLAGS=fixtures pnpm build` (PowerShell: `$env:PUBLIC_ENABLED_FLAGS='fixtures'`). The
variable can only turn flags on, and an unknown flag name fails the build.

## Scripts

| Script                                     | What it does                                                                                                                                                                                                                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm dev` / `pnpm build` / `pnpm preview` | Dev server / static build into `dist/` / serve `dist/`                                                                                                                                                                                                                         |
| `pnpm typecheck`                           | `astro check` (TypeScript + Astro files)                                                                                                                                                                                                                                       |
| `pnpm lint` / `pnpm lint:fix`              | ESLint: type-aware TypeScript, Astro, React, a11y, import order and cycles                                                                                                                                                                                                     |
| `pnpm format` / `pnpm format:check`        | Prettier (with Astro and Tailwind class sorting)                                                                                                                                                                                                                               |
| `pnpm knip`                                | Unused files, exports, and dependencies                                                                                                                                                                                                                                        |
| `pnpm depcruise`                           | Dependency direction (`lib/` free of UI code, React, Astro) and no cycles                                                                                                                                                                                                      |
| `pnpm test` / `pnpm test:watch`            | Unit tests (Vitest), including the hardcoded root path check                                                                                                                                                                                                                   |
| `pnpm test:coverage`                       | Unit tests with coverage thresholds (`src/lib` at least 90%, overall at least 80%)                                                                                                                                                                                             |
| `pnpm test:e2e`                            | Playwright + axe on the built site; one engine: `--project="chromium-*"`; `@dashboard` specs need a `fixtures` build and `--grep @dashboard`                                                                                                                                   |
| `pnpm test:visual`                         | Visual regression (baselines revisited in Stage 7)                                                                                                                                                                                                                             |
| `pnpm test:smoke`                          | Smoke tests against a deployed URL: `SMOKE_BASE_URL=https://sohanpatil.dev/ pnpm test:smoke`                                                                                                                                                                                   |
| `pnpm lhci`                                | Lighthouse CI against `dist/` (the dashboard home, plain view, a project, updates, privacy, 404) with the mobile budgets                                                                                                                                                       |
| `pnpm og`                                  | Renders the 1200x630 share cards (home, each project, each update) into `public/og/` with Playwright's Chromium and writes `public/og/manifest.json`; run it after changing a project, an update, the profile, or the card template (a static test fails when a card is stale) |
| `pnpm check`                               | Format check, lint, typecheck, knip, depcruise, tests with coverage, build                                                                                                                                                                                                     |

## Project structure

```
.github/        workflows, composite setup action, issue/PR templates, labels, budgets, commit convention
.husky/         pre-commit (lint-staged) and commit-msg (commitlint) hooks
docs/           SPEC, STATUS, plans, ADRs, runbooks, postmortems, content guide, concepts (design prototypes)
public/         served as-is: favicon, resume, share cards (og/, from pnpm og; each page links its own), .nojekyll
src/
  components/   cluster/ (the dashboard stage, 2D map, detail panel island and its views, contact manifest),
                cluster/scene3d/ (the lazy three.js scene: loader, adapter, picking, labels, packets, boot,
                camera, room, fps watch), layout/ (top bar, footer, SEO head tags), plain/ (plain view
                sections), terminal/ (the terminal island), ui/ (buttons, chips, panels, kubectl tables;
                shared class recipes in recipes.ts)
  config/       site metadata, build info (version + commit), feature flags, command chips
  content/      portfolio content (YAML + Markdown); schemas registered in content.config.ts
  layouts/      page layouts (BaseLayout sets meta tags and the page transition opt-in; Astro writes the
                hashed CSP, ADR 0004 and 0010)
  lib/commands/ terminal commands (registry, get/describe/top/logs/apply/exec and friends, Tab completion,
                a small YAML writer); each returns plain data the terminal renders, never HTML;
                game/ holds the game commands, a lazy chunk like the pod interior
  lib/analytics/ GoatCounter counts with no third-party script: page views, and command events as verb
                and resource only (`cmd/get-pods`); never from previews, fixtures, or an opted-out browser
  lib/contact/  contact form validation and submission (Web3Forms), and the line under both forms
  lib/content/  Zod schemas, query helpers, integrity check, cluster data, and the terminal's content
                snapshot (served as cluster.<hash>.json)
  lib/game/     the game layer, pure: the snapshot overlay (withGame), each command's steps, seeded random
                numbers
  lib/markdown/ Markdown helpers: code highlighting, external links, plain text
  lib/parser/   terminal command parser (pure: tokens, flags, kubectl-style errors)
  lib/perf/     JavaScript budget math (script graphs from built HTML, limit checks) for check-budgets.mjs
  lib/scene/    the cluster's layout and behavior for both maps, with no three.js: layout, objects, labels
                and declutter, packets, motion, boot, the pod room
  lib/seo/      share metadata, share card paths and hashes, JSON-LD, and CSP helpers
  lib/state/    shared state (nanostores): output, history, selection, scene mode, the snapshot loader,
                the one run path, ?run= deep links, and the game store and its sequencer
  lib/utils/    framework-free helpers: url() for the base path, dates, contrast ratios, kubectl ages and
                names, flags, did-you-mean suggestions
  pages/        routes (plus rss.xml, robots.txt, the 404 page, and the snapshot)
  styles/       tokens.css (design tokens, AA-checked by tokens.test.ts; --scene-* only for the cluster
                scene, ADR 0002) and global.css
tests/
  e2e/          Playwright specs (fail on any console error); conventions in tests/e2e/CLAUDE.md
  smoke/        post-deploy checks against a live URL
  static/       repo-wide checks (hardcoded root paths, scene tokens only in the cluster and game folders)
  visual/       screenshot baselines (revisited in Stage 7)
```

Target layout for later stages: [SPEC §3](docs/SPEC.md).

## CI/CD

```mermaid
flowchart LR
  pr["Pull request"] --> ci["ci.yml<br/>quality, build, e2e on 3 engines,<br/>dashboard e2e on 3 engines,<br/>Lighthouse, links, dep review"]
  pr --> title["pr-title.yml<br/>validate + labels"]
  pr --> preview["preview.yml<br/>/pr-preview/pr-N/ + smoke"]
  ci --> ok{"ci-ok + validate<br/>required"}
  title --> ok
  ok -->|squash merge| main["main"]
  main --> rp["release.yml<br/>release-please updates release PR"]
  rp -->|merge release PR| tag["tag vX.Y.Z + GitHub Release"]
  tag --> deploy["deploy to gh-pages root"] --> smoke["smoke tests on production"]
```

| Workflow        | Runs on             | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`        | PRs, `main`         | Format, lint, typecheck, knip, dependency rules, unit tests and coverage, `pnpm audit` (high, prod deps). Builds production, a second build with the test-only `fixtures`, and both again under a preview base path. Checks the CSP of every built page (ADR 0004), the terminal data file (under 30 KB gzipped), and the JavaScript budgets in `.github/budgets.json` (island, dashboard startup, the lazy 3D scene, pod room, and game chunks, and production page scripts). Playwright and axe on Chromium, Firefox, and WebKit at desktop, tablet, and phone sizes: the production build, and the `@dashboard` specs on the `fixtures` build (any CSP violation fails a test). Lighthouse mobile budgets (performance at least 90; accessibility, best practices, and SEO at least 95) on the dashboard home, the plain view, a project page, updates, and the 404 page. Offline link check and dependency review. `ci-ok` passes only if all pass. |
| `pr-title.yml`  | PRs                 | PR title is a Conventional Commit with an allowed type and scope, at most 72 characters (it becomes the squash commit). Adds `type:` and `area:` labels.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `preview.yml`   | PRs                 | Builds the production build under `/pr-preview/pr-<N>/`, deploys it to `gh-pages`, comments the URL, smoke-tests it, and removes it on close.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `release.yml`   | `main`, manual      | release-please (GitHub App token) keeps a release PR open; merging it tags, deploys production, and runs the tag's smoke tests. A manual run with a tag is a rollback.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `codeql.yml`    | PRs, `main`, weekly | CodeQL security and quality queries (JavaScript/TypeScript).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `scorecard.yml` | `main`, weekly      | OpenSSF Scorecard supply-chain checks (Security tab and badge).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `scheduled.yml` | weekly, quarterly   | Smoke tests, external links, and Lighthouse against production; a failure opens one `ops` issue that closes itself on recovery. Quarterly content-review issue.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `labels.yml`    | `main`, manual      | Syncs labels from `.github/labels.yml`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

Required status checks on `main`: **`ci-ok`** and **`validate`**. All actions are pinned to commit SHAs
and every job declares least-privilege permissions.

**Releases:** feature PRs merge to `main`; release-please keeps a `chore(release): release x.y.z` PR with
the version bump and changelog; merging it deploys. Pre-1.0, each stage is a minor release. Runbooks:
[releasing](docs/runbooks/releasing.md), [rolling back](docs/runbooks/rolling-back.md),
[hotfixing](docs/runbooks/hotfixing.md), and [the custom domain](docs/runbooks/custom-domain.md).

**Dependencies:** Renovate opens grouped, pinned update PRs on Monday mornings; only devDependency patches
merge themselves (after CI passes). Node majors are manual (LTS). Security fixes open right away.

## Manual setup (done once, in GitHub and GoatCounter)

These can't be automated from the repo; all are done for this repo except the uptime monitor.

1. Actions, General: read-only `GITHUB_TOKEN`; require actions pinned to full commit SHAs; leave "Allow
   GitHub Actions to create and approve pull requests" off.
2. Advanced Security: secret scanning and push protection, Dependabot alerts, private vulnerability
   reporting; CodeQL default setup off (`codeql.yml` replaces it).
3. GitHub App for release-please (Contents, Pull requests, Issues: read/write; this repo only), with
   variable `RELEASE_APP_ID` and secret `RELEASE_APP_PRIVATE_KEY`.
4. Rulesets: `protect-main` (PRs, squash only, linear history, no force push or deletion, required checks
   `ci-ok` and `validate`) and `protect-release-tags` (`v*` can't be updated or deleted). Exports:
   [`docs/github/rulesets/`](docs/github/rulesets/).
5. Pages: deploy from branch `gh-pages`, `/ (root)`. Environment `github-pages` allows `main` and `gh-pages`.
6. Renovate GitHub App installed on this repo only.
7. GoatCounter account with site code `roarceus` (https://roarceus.goatcounter.com), set in
   `src/config/site.ts`. To stop counting my own visits in
   a browser, I open https://sohanpatil.dev/?count=off once in it (`?count=on` undoes it).
8. Custom domain `sohanpatil.dev`: verified in my GitHub account, DNS records at Namecheap, set in the
   repo's Pages settings with Enforce HTTPS ([runbook](docs/runbooks/custom-domain.md)). The old
   `roarceus.github.io` address redirects to it.
9. Still to do: an uptime monitor for https://sohanpatil.dev/.

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) (branches, Conventional Commits, PR process) and
[`SECURITY.md`](SECURITY.md) for reporting vulnerabilities. Working rules for AI-assisted changes:
[`CLAUDE.md`](CLAUDE.md).

## License

Code is [MIT](LICENSE). Site content (text, images, and the resume) is copyright Sohan Patil, all rights
reserved.
