# roarceus.github.io — Project Spec

My portfolio (I'm **Sohan Patil**, software engineer: DevOps / cloud / full stack).
Theme: an interactive Kubernetes cluster. Visitors explore my career with `kubectl`-style
commands or by clicking a live 3D cluster ([ADR 0005](adr/0005-3d-cluster-one-screen.md)). A plain, recruiter-friendly view is always one click away.
The cluster view's look comes from the harbor concept, `docs/concepts/harbor-concept.html`
([ADR 0014](adr/0014-the-harbor-is-the-design.md)); where this spec and the concept differ in look or layout, the
concept wins except for the ADR's rules. Changes to this spec are logged at the end (Changelog).

This document is the source of truth. If something here conflicts with a quick instruction in chat,
ask before deviating. Record any significant deviation as an ADR in `docs/adr/`.

---

## 1. Goals and non-goals

**Goals**
- Memorable, original, interactive UI that signals "this person knows cloud-native."
- Zero friction for non-technical visitors: every piece of content reachable without typing.
- Production-grade repo: CI/CD, PR previews, semantic versioning, tests, budgets, docs.
- Content is data. Updating experience, projects, or updates never requires touching components.
- Fast, accessible, SEO-friendly. Plain content is pre-rendered HTML.

**Non-goals**
- No backend, no database, no server runtime (GitHub Pages is static).
- No light theme. Dark only.
- No CMS. Content is edited as YAML/Markdown in the repo.

---

## 2. Hosting and URLs

- Repo: `roarceus/roarceus.github.io` (public). Site: `https://sohanpatil.dev/`
  ([ADR 0013](adr/0013-custom-domain.md)); the old `roarceus.github.io` address redirects to it, so the repo
  keeps its name.
- Production lives at the root of the `gh-pages` branch.
- PR previews live at `https://sohanpatil.dev/pr-preview/pr-<N>/` on the same branch.
- The old site (`roarceus/portfolio`, served at `/portfolio/`) is a separate repo. I took the
  site down in 2026, so `/portfolio/` answers 404, and no redirect is needed.

**Base path rule (critical):** builds read `BASE_PATH` from the environment (default `/`).
Preview builds set it to `/pr-preview/pr-<N>/`. Every internal link, asset, font, image, and
fetch must go through Astro's `import.meta.env.BASE_URL` (wrap it in a small `url()` helper).
Never hardcode a leading `/`. Add a test or lint check that catches hardcoded root paths.

---

## 3. Stack

Use the latest **stable** version of each tool at the time of setup, verify it, and pin exact versions.
Package manager: **pnpm**. Node: current **LTS**, pinned in `.nvmrc` and `package.json#engines`.

| Concern | Choice | Notes |
|---|---|---|
| Framework | Astro (static output) | Pre-rendered pages; interactive parts as React islands |
| Interactive UI | React + TypeScript (strict) | Islands only: terminal and detail panel |
| Styling | Tailwind CSS + CSS variables | Design tokens as CSS variables (section 5) |
| Animation | CSS, and our own scene code in 3D | Respect `prefers-reduced-motion` everywhere |
| Cluster | Plain three.js ([ADR 0006](adr/0006-plain-three-js.md)), and a server-drawn SVG map of the same harbor from above | Lazy-loaded; the 2D map is the fallback |
| Terminal | Custom React component | Not xterm.js: we need clickable output, links, and accessibility |
| State (islands) | nanostores ([ADR 0003](adr/0003-nanostores-for-island-state.md)) | Shared state between terminal, map, and detail panel |
| Content | Astro content collections, YAML + Markdown, Zod schemas | Build fails on invalid content |
| Fonts | JetBrains Mono (system/terminal), Inter (reading), self-hosted via Fontsource | No external font requests |
| Contact form | Web3Forms | Access key is public-safe; keep it in config, not hardcoded in components |
| Analytics | GoatCounter | Privacy-friendly, no cookies. Track page views plus command usage as events |
| OG images | Made by `pnpm og` with Playwright and committed ([runbook](runbooks/share-image.md)) | One per project and update; other pages use the home card |
| RSS | `@astrojs/rss` for updates | |
| Sitemap | `@astrojs/sitemap` | Exclude `pr-preview/` |

### Project structure
Production-grade layout. New top-level folders or changes to this structure need an ADR.

```
.
├── .github/
│   ├── workflows/              # see section 10, GitHub Actions workflows
│   ├── ISSUE_TEMPLATE/
│   ├── pull_request_template.md
│   ├── CODEOWNERS
│   └── labeler.yml
├── .claude/settings.json       # shared Claude Code permissions (committed)
├── .husky/                     # pre-commit, commit-msg
├── docs/
│   ├── SPEC.md  STATUS.md  architecture.md  content-guide.md
│   ├── plans/                  # stage-N.md
│   ├── adr/                    # NNNN-title.md
│   ├── runbooks/  audits/  postmortems/  concepts/
│   └── github/rulesets/        # exported ruleset JSON
├── public/                     # resume.pdf, favicon, og/ share cards (served as-is)
├── src/
│   ├── assets/                 # pictures the build resizes: harbor.webp, made by `pnpm harbor`
│   ├── components/
│   │   ├── ui/                 # buttons, chips, panels, tables; shared class recipes in recipes.ts
│   │   ├── layout/             # header on /, top bar and footer elsewhere, SEO head tags
│   │   ├── plain/              # plain-view sections (Astro components)
│   │   ├── cluster/            # the stage, 2D map, detail panel island, contact manifest
│   │   │   └── scene3d/        # the lazy three.js scene; adapter.ts is its only bridge to the stores
│   │   └── terminal/           # React island: input, output renderer, chips
│   ├── config/                 # site metadata, public keys, build info, feature flags, chips
│   ├── content/                # content entries (YAML + Markdown); registered in src/content.config.ts
│   ├── layouts/                # Astro page layouts
│   ├── lib/                    # framework-agnostic TypeScript (no React, no DOM)
│   │   ├── analytics/          # GoatCounter counts, with no third-party script
│   │   ├── commands/           # registry + one module per command; game/ is a lazy chunk
│   │   ├── contact/            # contact form validation and submission
│   │   ├── parser/             # command parser
│   │   ├── content/            # Zod schemas + query helpers (the only way components read content)
│   │   ├── game/               # the game layer, pure: overlay and each command's steps
│   │   ├── markdown/  perf/  seo/
│   │   ├── scene/              # layout and behavior for both maps, with no three.js
│   │   ├── state/              # stores shared by islands, the one run path, ?run= links
│   │   └── utils/              # url()/base path, dates, formatting
│   ├── pages/                  # routes
│   └── styles/                 # tokens.css, global.css
├── tests/
│   ├── e2e/                    # Playwright specs
│   ├── smoke/                  # checks against a live URL
│   ├── static/                 # repo-wide checks (root paths, tokens, share cards)
│   ├── visual/                 # pictures of four pages, compared in CI
│   └── fixtures/  support/
├── astro.config.mjs  tsconfig.json  playwright.config.ts  vitest.config.ts
├── eslint, prettier, commitlint, lighthouserc, knip, dependency-cruiser configs
├── release-please-config.json  .release-please-manifest.json  renovate.json
├── .nvmrc  package.json  pnpm-lock.yaml  .gitignore  .env.example
└── README.md  CHANGELOG.md  CONTRIBUTING.md  SECURITY.md  CLAUDE.md
```

**Conventions**
- Components: `PascalCase.tsx` / `PascalCase.astro`. Everything else: `kebab-case.ts`.
- Unit tests sit next to the code (`parser.test.ts`); e2e and visual tests live in `tests/`.
- Path aliases (`@/components`, `@/lib`, `@/config`, ...); no deep `../../../` imports.
- **Dependency direction:** `pages` → `layouts`/`components` → `lib`. `lib/` never imports from
  `components/`, React, or the DOM, so all logic is unit-testable. Components read content only through `lib/content`.
- No barrel files that re-export whole folders (they hurt tree-shaking); small, explicit exports.
- One component or module per file; files stay focused (split anything growing past ~250 lines).
- Config values (links, keys, site metadata) live in `src/config/`, never inline in components.

**Enforced in CI**
- **dependency-cruiser** (or ESLint `import/no-restricted-paths`): enforces the dependency direction and blocks circular imports.
- **knip**: fails on unused files, exports, and dependencies, so dead code can't accumulate.
- TypeScript strict with `noUncheckedIndexedAccess`; ESLint and Prettier as above.

---

## 4. Information architecture

| Route | Purpose |
|---|---|
| `/` | Cluster dashboard (default). Pre-rendered 2D map, name, and links; islands hydrate on top |
| `/plain/` | Full plain portfolio: one scrollable, print-friendly page with all sections, the harbor picture on top, and links to each section, `About` first, that scroll there smoothly |
| `/projects/<slug>/` | Static project detail page (shareable, SEO) |
| `/updates/` | Updates list; `/updates/<slug>/` per entry; `/rss.xml` feed |
| `/resume.pdf` | Resume download (a file I supply in `public/`) |
| `/404` | Themed: `Error from server (NotFound): page "<path>" not found` + links home |

**Always-visible simple controls** (on every page, from the end of the arrival on `/`): name, `Plain view` / `Cluster view` toggle, `Resume`,
`Contact`. These never hide behind interaction. Other pages show them in a top bar with a footer under the page.
On `/` they are in a header over the scene (#305): my name (the page's one `h1`, 26px, 32px from 1800px), role (14px
everywhere: it must outsize the 2D map's labels, which can paint late, to stay the largest paint) with
`Open to work` (only while `openToWork` is true), or the crumbs in their place while something is selected
(`sohan-cluster / <node> / pod/<slug>`, each step back a link that runs its command, and `exit` inside a pod).
The three buttons share one plate on the right, `Contact` in orange. The health pill shows only while a pod fails, and
the version is in the about view (#359). `/` has no footer: its privacy link is at the end of the about view, and the
plain view's footer has the rest.

**Phones and upright tablets (under 900px wide):** `/` is only the 3D cluster, full screen, with no page scroll
([ADR 0008](adr/0008-3d-at-every-size.md)). Tapping an object opens its details in a window over the scene, and
a row of buttons along the bottom covers the rest, so typing is never needed. The plain view stays one tap away
in the header.

**No-JS:** `/` must show the 2D map, my name, and links to all sections without JavaScript.

**One playground** ([ADR 0005](adr/0005-3d-cluster-one-screen.md)): with JavaScript on, the cluster view never
sends visitors to another page. The sections under `Explore`, table names, nodes, pods, and control plane components run
their command in place: output in the terminal, details in the detail panel (a window over the scene on phones).
On desktop the whole portfolio lives on one fixed screen: no page scroll, and no scrolling inside any panel
(long content pages instead, see "Responsive and mobile requirements"). The URL follows along as `?run=<command>` (for example
`/?run=kubectl+describe+pod+asktrace`) through the History API, so Back and Forward step through what was
viewed and links can be shared. A query string, so it never clashes with in-page anchors.
`?run=` accepts only read-only commands (`get`, `describe`, `top`, `logs` without `-f`, `version`, `help`,
`cluster-info`) up to 200 characters; anything else is ignored and the page loads normally. Only the `Plain view` toggle and
`kubectl config use-context plain` go to `/plain/`, plus real outbound links (`port-forward`, project repos
and demos, Resume), which open in a new tab. Contact runs `kubectl apply -f contact.yaml` and opens the form
in the panel, from the terminal and the header. Sections and names stay real links underneath, so
without JavaScript they still reach the plain view.

### Responsive and mobile requirements
Mobile is a first-class target, not an afterthought. Build mobile-first and scale up.

- **Supported widths:** every page works from **320px** to **2560px** wide, portrait and landscape.
  Reference breakpoints: `sm 640`, `md 768`, `lg 1024`, `xl 1280`, `2xl 1536` (Tailwind defaults).
- **Layouts per size** (the concept's, [ADR 0007](adr/0007-concept-is-the-design.md); 3D at every size,
  [ADR 0008](adr/0008-3d-at-every-size.md)):
  - **Desk, from 900px wide:** one fixed screen ([ADR 0005](adr/0005-3d-cluster-one-screen.md)). The 3D scene
    (2D map without WebGL2) fills the window, and the header and two cards float over it
    ([ADR 0014](adr/0014-the-harbor-is-the-design.md)): the details on the right (372px wide, 420px from 1800px),
    and three small groups of buttons along the bottom (#359): the terminal's prompt at the left, `Explore` and
    `Take the helm` in the middle, and `Pause motion`, the speaker (`Sound`), and `Hide buttons` at the right. They
    take half the width at most from 1280px, and `Hide buttons` leaves only itself. `Explore` swaps in seven sections
    in its own place, never over the scene, with the command as a tooltip and the one on show marked. The prompt opens
    its output (124px) above itself, with `Next` on its last line: up to three buttons that go on from the last result (section 7). While a
    pod fails, `Self-heal` and `Break something` stand beside the helm. One thing is open at a time. The color key shows
    only while something is selected, filtered, or failing, and `Show details` only when there's something to go back to (not the contact form).
    The details and the output start folded. What a row of a list opened has a way back on top (`‹ Skills`), to the page
    of the list it was on; what a command, a shared link, or the map opened has none (#380).
    A run with a view opens the details; a typed run, a game command, or one that only prints text opens the
    output. `Hide` keeps the selection. The cluster centers in what the open cards leave free. Nothing scrolls,
    neither the page nor any card: the details split long content into pages (Previous, `1 / 2`, Next), and the
    terminal shows only the latest result and pages a long one (`-- more (1/2) -- Space for next page`). Under
    560px tall, or a little over it with both cards open, the page itself scrolls, so content is never cut off
    (WCAG 1.4.10).
  - **Under 900px (phones, upright tablets, 200% zoom):** my name with the three buttons beside it, my role with `Open to work`
    (the buttons go last at 320px, and sideways there's no pill), then the 3D scene, with no page scroll, no side panel, and no terminal. Details open in a window over the lower part of the scene
    and page when long. One plate of buttons stands over the scene's bottom: `Explore`, the helm, pause, and sound, or
    the sections in one line that slides, with the two that act at its end. Nodes stand in an upright arrangement.
  - Print uses normal flow, and shows both cards unfolded. So does the desk layout without JavaScript.
- **No horizontal page scroll at any width.** Wide content (tables, YAML, code) scrolls inside its own container.
  Terminal tables reflow or switch to a stacked "card" format on narrow screens.
- **Touch:** tap targets ≥ 44×44px with adequate spacing; nothing depends on hover (hover only enhances);
  no tiny drag targets; map supports tap to select and does not hijack page scrolling.
- **Mobile browser quirks (handle explicitly):**
  - Inputs use ≥ 16px font size so iOS Safari doesn't zoom on focus.
  - Use `dvh`/`svh` units (not `100vh`) for full-height layouts, so browser toolbars don't cut content.
  - Respect safe-area insets (`env(safe-area-inset-*)`) for notches and home indicators.
  - The on-screen keyboard must not cover the terminal input or the contact form fields.
  - Disable double-tap zoom delays via proper `touch-action`; never disable pinch zoom.
- **Performance on mobile:** test against Lighthouse's mobile profile (throttled CPU and network).
  Islands hydrate lazily (`client:visible` / `client:idle`); the plain layout works before any JS loads.
- **Images and fonts:** responsive images (`astro:assets`, modern formats, explicit width/height to avoid layout shift);
  `font-display: swap`; preload only the critical font. CLS < 0.1.
- **Text:** fluid type scale (`clamp()`), readable line lengths (~60–80 characters), and layouts that survive
  200% browser zoom and long words (e.g. long tech names, URLs).

---

## 5. Design system

**The harbor is the design** ([ADR 0014](adr/0014-the-harbor-is-the-design.md)). Its concept,
`docs/concepts/harbor-concept.html`, sets the colors, type, sizes, and proportions; the
[harbor gap audit](plans/harbor-gap-audit.md) lists what differed before Stage 8 built it.
Dark only, always dusk: deep sea blue-greens with one warm accent. The dusk sky has low-poly clouds, lit pink and orange from the
sun's side, in colors of their own (`--scene-cloud-*`, `--scene-breeze`), so another time of day can change them (#371).

**The UI is the tool, the cluster is the game** ([ADR 0002](adr/0002-design-direction-tool-and-game.md)).
The chrome (top bar, panel, terminal, plain view, forms, content pages) has no glow and no gradients,
except the shade behind the floating header (ADR 0014) and the one behind a share card's text. Flair lives only in the scene (`src/components/cluster/`): motion, 3D, packets,
and game mechanics, using the `--scene-*` tokens, and a test keeps those out of everything else.

**Palette** (the concept's `:root`; our token names; every text and control pair passes AA):

| Token | Concept name | Value | Use |
|---|---|---|---|
| `--bg` | `--bg` | `#07131B` | Page background, inputs |
| `--surface-1` | none | `#0D1F28` | Panel, terminal, top bar |
| `--surface-2` | `--lift` | `#13303C` | Hover, floating label |
| `--chip` | none | `#12262F` | Command chip fill |
| `--card` | `--card` | `rgb(7 19 27 / 94%)` | Cards that float over the scene |
| `--border` | `--line` | `#2B4C59` | Hairlines between areas |
| `--border-strong` | `--line-2` | `#5D8290` | Button and chip outlines |
| `--border-input` | none | `#60808C` | Input edges |
| `--text` | `--text` | `#EEF5F6` | Primary text |
| `--text-muted` | `--muted` | `#A9BFC6` | Secondary text, echo lines |
| `--accent`, `--primary` | `--accent` | `#FF8A4C` | The selection, the main button (hover `#FF9D68`) |
| `--on-accent` | `--on-accent` | `#1F0D04` | Text on the main button |
| `--accent-soft` | `--link` | `#FFB48F` | Links, row buttons, prompt, focus ring |
| `--accent-fill` | none | `#3A2012` | The current section's chip |
| `--status-running` | `--ok` | `#62D977` | Running, success |
| `--status-pending` | `--warn` | `#F2C14B` | Creating, Pending, hints |
| `--status-failed` | `--bad` | `#FF8078` | CrashLoopBackOff, Terminating, errors |
| `--status-completed` | `--done` | `#A9C4E6` | Completed |
| `--cfg` | `--cfg` | `#55D3A8` | ConfigMaps, skill selectors and bars |
| `--sec` | `--sec` | `#BBAEFF` | Secrets, decoded text |
| `--gold` | `--gold` | `#EBCB6D` | Certificates and awards |
| `--scene-packet` | `--req` | `#9FDCFF` | Requests, Services, control plane outlines |

Pills and alerts put the status color on its own dark fill: running `#10301F`, pending `#2E2610`, failed `#3A1A1A`,
completed `#182A36`. The other scene colors are in `src/styles/tokens.css`.

**Orange is the visitor: the ship, the selection, and the main button** (links and focus rings use its soft shade).
**Red, yellow, and green mean health:** pod status, the green message of a kubelet's heartbeat, and the amber buoys of a cordoned node (3D;
the 2D map says `cordoned`). Awards are gold.

**Status colors are the site's state language.** Use them consistently: project status, cluster health,
chaos, form validation.

**Typography:** JetBrains Mono for anything "system" (labels, terminal, tables, metadata, eyebrows, kv),
Inter for reading (titles, prose, chip labels). Sizes from the concept: body 14px/1.5, panel title 600
19px, prose 13.5px, eyebrows, kv, and rows 12px mono, crumbs 12.5px mono, terminal output 12.5px/1.6, input 14px
(16px on touch, so iOS doesn't zoom), buttons 13px, pills 12px, labels, legend, and skill chips 11px. My
name in the header 26px (32px from 1800px, 21px on phones). Sizes in rem so 200% zoom works.

**Targets:** every control has a 44x44px hit area. Where the concept draws it smaller, the drawn size
stays and the hit area grows invisibly (gap audit §6).

**Motion:** quick for UI (150 to 300ms); the scene's timings are the concept's (inventory §4 to §7).
With `prefers-reduced-motion`: no arrival, packets, heartbeats, pulses, or glides; every state change lands
at once. The harbor's `Pause motion` button does the same until the page reloads (WCAG 2.2.2). Sound has its own button (section 7).

**Trademarks:** the Kubernetes name and logo belong to the Linux Foundation / CNCF. Use "Kubernetes" and
`kubectl` descriptively, but never use the official Kubernetes logo (the helm wheel) or a close copy as the
site's logo, favicon, or branding. Our mark is an original hexagon. Same for cloud provider logos: only in
a skills/tech context, never as branding.

**The harbor in pictures** (Stage 8, Task 12): one still picture of the scene, `src/assets/harbor.webp`, stands on top of the plain view
(all of it in a frame as wide as the page's column, edge to edge and cropped to 16:9 under 640px) and fills the share cards, whose
text stays left of the lighthouse island. At most 60 KB on a phone and 160 KB on a desk. `pnpm harbor` makes it again.
Our mark is a dark hexagon with an orange outline, my initials, and a green status dot.

**Accuracy matters:** terminal output must look like real `kubectl` output (aligned columns, uppercase
headers, realistic errors). The concept's strings are the spec; where it's terse, it stays terse.

---

## 6. Content model

All content lives in `src/content/` and is validated by Zod schemas in `src/lib/content/schemas/`, registered
in `src/content.config.ts` (Astro 5+ location) (the "CRDs"). Both views (plain and cluster) render from the same data.

Collections (adjust fields as needed, but keep this shape):

- **profile** (single file): name, title, location, tagline, about (markdown), links (GitHub, LinkedIn, email), resume path, open-to-work flag.
- **experience**: slug, org, role, type (`work` | `education` | `teaching`), location, start, end (or `present`), summary, highlights (list, each may include a metric), tech (list), node label (e.g. `capgemini`).
- **education**: slug, school, degree, field, start, end, location, highlights.
- **projects**: slug, name, tagline, description (markdown), status (`running` = active, `completed`, `pending` = planned), node (which experience/education node it "runs on"; optional, absent = unscheduled, e.g. this site), tech, links (repo, demo), highlights, featured flag, order.
- **skills**: category, items with optional proficiency level (used by `kubectl top skills`).
- **certifications**: name, issuer, status (`issued` | `in-progress`), date, credential URL.
- **achievements**: title, date, description, link.
- **updates** (Markdown files): title, date, tags, summary, body. I will keep posting these.
- **privacy**: one entry, the `/privacy/` page: title, description, intro, sections, contact line.
- **booth**, **bottle**, **intro**: one entry each, my words at the booth, in the bottle, and on the arrival card with a line per
  island (section 7 and 9). The fields are in the [content guide](content-guide.md).

### Content sourcing (Stage 1)
1. Read the old portfolio repo `roarceus/portfolio` on GitHub and extract its content.
2. Map it into the collections above.
3. Apply the **current facts** below, which override anything outdated in the old site.
4. Write `docs/content-review.md` listing every item that is outdated, missing, vague, or needs a number,
   so I can fill gaps. Use clearly marked `TODO(sohan)` placeholders, never invented facts.

### Current facts (source of truth)
- ~3 years of software engineering experience across the stack. Main languages TypeScript and Python, some Java; React. Java stays out of the profile text and the skills list; projects that used it still show it.
- **Capgemini** (joined 2021, India): software engineer on web applications for an OCT (optical coherence tomography) medical imaging system used in heart procedures. Built Node.js APIs and React dashboards showing patient and physician data, heart imaging data, and DICOM images with filtering, including a real-time monitoring dashboard. Large images lived in object storage; the database held metadata and pointers. Results: ~40% faster data retrieval (Redis caching + PostgreSQL indexing) and ~25% lower API latency (sending only new readings and smaller per-update payloads).
- **Northeastern University**: Master's (focus on DevOps and application development). Graduated spring 2026.
- **MasterControl**: DevOps Engineer co-op. Projects there include an AI agent framework for Gradle rollouts (LangGraph + Claude Code) and a GitOps deployment bot (GitHub App / Probot).
- **Teaching assistant** for a cloud computing course at Northeastern for one semester (after the co-op).
- Currently: based in the San Francisco Bay Area (moved August 2026; shown as "San Francisco Bay Area", not a city), job searching, **CKA** certified (December 2026), and studying for the **CKAD**.
- Notable projects to include (details from the old repo, project READMEs, and me): **askTRACE** (Kafka / GKE / RAG, GCP Terraform, Jenkins CI), **AWS infrastructure automation with Terraform** (webapp + serverless, CI/CD), a **GitOps deployment-gating bot** and an **AI agent framework for large-scale code migrations** (both internal to MasterControl: never use their internal names publicly), **SafeHaven** (MERN refugee portal).
- Exact dates, metrics, links, and contact details not listed here: `TODO(sohan)`.

---

## 7. Cluster metaphor and command reference

### Mapping
Full table: [ADR 0005](adr/0005-3d-cluster-one-screen.md) §5. Every kind of content has a thing in the scene, a
view in the panel, and a real command.
- **Cluster** = Sohan's career. Name: `sohan-cluster`. The **control plane** (apiserver, etcd, scheduler,
  controller-manager, and a kubelet that runs them) sits in the middle and animates real request flows. In the terminal they are the
  kubeadm static pods in `kube-system` (`etcd-control-plane` and so on; short names work too). In 3D it is the
  lighthouse island (#309): the apiserver is the lighthouse, brick red and white (#339), whose beam turns; etcd is the tanks; the
  scheduler is a mast whose arrow spins once when a route passes it; the controller manager is a turning ring; and its
  kubelet is the hut. The island is the `control-plane` node: `describe node control-plane` selects it.
- **Nodes** = organizations/eras, drawn as islands at dusk ([ADR 0014](adr/0014-the-harbor-is-the-design.md)): `capgemini`, `northeastern`, `mastercontrol`
  (labels: `role=work|education|teaching`). A node is declared by the `node` field of an experience or
  education entry. Older eras (`mumbai` for the Bachelor's, `sparks-foundation` for the 2020 internship) set
  `cluster: false`: they appear as gray, cordoned islands at the edge (`Ready,SchedulingDisabled`), ringed by buoys
  and with no crane or pier, with their projects on them. A built-in `personal` node (`role=personal`) holds side projects.
- **Where the islands are (#343):** around the lighthouse, on every side. The direction is the kind of work (work, education and
  teaching, personal), and the distance is the age: the past ones are furthest out, at the sunset. The
  home view is low, from behind the lighthouse island. From high above, a dashed line and a tag such as `role=work  3 nodes` go around each kind.
- **What each island was (#343):** a landmark beside the hexagon its containers stand on, picked by the entry's `landmark`: a campus, a control tower with
  a gate, an imaging lab, a workshop (`personal`), an old college, or a shed; the harbor office for an entry that picks none.
  Around them stand things from the entry's work, such as robots on `mastercontrol`'s lane, with a clear path to the pier.
  At most one small thing moves on an island, and none with reduced or paused motion. They load after the first picture, and
  without them the islands are plain. Not on the flat map.
- **From above (#313):** the 2D map, for browsers without WebGL2 or JavaScript, and in print, is the concept's flat map: the same harbor
  as hexagons, in the 3D order (work on the left with the newest further up, education upper right, `personal` lower right, past
  ones furthest out, or on top held upright), but closer together, so a pod is 24px or more from 375x812 up. A name says
  `Ready, 2 pods` or `cordoned`; drawn small, only the name. The visitor's ship lies below the lighthouse and fades over to the
  selected island. Barges come up as in 3D. Where pods are smaller than 24px (320x568, 360x640, 844x390, and 1024x700 or less with the
  details open), the island's details list the same ones. Nodes past its places go in rows of two below.
- **My booth (#344):** a stall on a deck beside `personal`'s pier, with me behind the counter and the sign `svc/sohan`. A click on it,
  the object list, and `kubectl describe svc sohan` take the camera there and the ship to `personal`. I hand out a postcard
  (the contact form, sent as `contact.yaml` is), a short resume made from the content, GitHub, LinkedIn, and a notice board. The
  details and the terminal fold meanwhile. `Leave the booth` stays at the island, and any other command, the helm, a pod, Esc, or a
  turned phone ends the visit too. On an upright phone the view of `personal` is along its pier, so the booth is in it (#354).
  A half-written postcard is kept until the page closes. It loads after the landmarks, its
  cards with the first visit, and it fades out from far away. Everything on it can be reached without it. Not on the flat map.
- **The plunger (#367):** a small raft with a box, a red handle, and the bubble `Don't press`. A click, a tap, or the object list runs
  `chaos start`, as the `Break something` button does. Its words come first: the camera stays for 1.2 seconds, then
  goes to a pod that's still well, which breaks about half a second after it gets there, as the terminal says so. Whoever moves on or
  drags meanwhile keeps the camera, and the pod breaks where it is. The bubble says `Told you!` meanwhile, and about three and a half
  seconds after the press the handle is up again. It only ever breaks: the next press breaks another pod, and with none left the
  bubble says `Nothing left!` and the terminal that every pod is failing already. Healing is `Self-heal`'s. It drifts very slowly, turns only in curves, rocks with the water, and never follows the visitor. It starts
  left of the lighthouse, passes behind it once a round, and comes to the water between `capgemini` and `personal` only for those who
  stay; on an upright screen it goes from the left to the front. It never drifts in front of the control plane before that, and its bubble fades out behind the
  tower. The ship's trips go around it, and by hand the ship slides along it. It waits while it's pointed at or focused, and holds
  still with reduced or paused motion. It loads after the booth. On the flat map it stays left of the control plane. Inside a pod
  phones have `Break something` beside `Leave`, or below it held sideways.
- **Names (#343):** certificates always show theirs. A part of the control plane shows its name only while it is
  pointed at, focused, or selected, or its island is selected.
- **Kubelets** = the hut on the grass beside each island's pier, clear of the path (#365). Its light blinks when the kubelet reports to the apiserver; a
  cordoned island only has a dim light on a post.
- **`kubectl`** = the visitor's orange ship (#310), a small feeder ship with its name on the stern, a bridge, two
  containers, and lights: red to port, green to starboard, white on the mast (#331). It's named `you` while nothing is selected and no skill filter is on. It
  lies in front of the lighthouse and sails to the selected island, or to the island of the pod you're inside. A request leaves from
  it as a glowing light, goes to the lighthouse and on, and its reply lands on the ship wherever that is by then. Strings
  of lights join the lighthouse to each live island.
- **Taking the helm (#329):** `Take the helm`, or a click on the ship, lets the visitor steer it: W, A, S, and D, the arrow
  keys, or the left mouse button or a finger held where it should go. From any view the camera goes behind the ship and
  looks where the bow points, and it turns with the ship: W sails ahead, A and D turn, and S backs up. Holding the right
  mouse button, or two fingers, looks around; letting go returns behind the ship. Holding Shift or the round `Boost`
  button sails 1.7 times as fast with a stronger wake, a little smoke from the funnel, and the bow up, straight ahead if nothing else steers. The wheel and a pinch still zoom, and a
  quick click or tap still selects. The ship slides along shores, piers, rocks, and barges and can go anywhere in the bay; a barge
  under water isn't in its way. Taking the helm clears the selection and closes the details. Near a pier,
  `Dock` appears over it with its key, E (an anchor on touch screens), and parks the ship; only then is the island
  selected. `Leave the helm` or Esc ends it, and so does anything that selects. The keys never steer while the
  prompt or another field has focus. While the mouse or a finger steers, the ship's searchlight shines where it points, in
  place of the cursor, and lights the water, pier, or island there; a quick click never flashes it. With reduced or paused motion the ship still moves while steered, with no wake and
  no gliding camera: the view cuts to the bow's direction instead of turning, and the searchlight is there at once. Nothing needs it: every island is still a click or a command away. Not on the flat map or in a pod.
- **The bay (#339):** the harbor lies in a wide bay with a shore all around: beaches, cliffs, pines, a village, and hills, with
  the setting sun in its one opening, which the ship can sail out of. Lit buoys line the ways out and move aside for the ship. A shipwreck, a sea cave, a
  camp, and a bottle are there to find; they're scenery, and hold nothing that isn't elsewhere, except the bottle's few words. The ship never goes
  through land, nor does the camera at its helm, and selecting anything sails the ship there from anywhere. With nothing selected (Esc, say) it stays where it is, and a trip it's on goes on (#386). Leaving the helm lets it coast to rest, as letting go of a key does (#387). The bay loads after the harbor shows and
  fades in; without it (offline, say) the ship stays in the harbor. With reduced or paused motion it's all there, and still. Not on the flat map.
- **The animals (#340):** a humpback whale comes up at random in view, blows twice, and dives with its tail up, only where all
  of it has open water. Seals lie on rocks and on two beaches: near the ship they slide in head first, look at it from the
  water, and climb out again. One to three dolphins swim along soon after a visitor sails, then every 30 to 60 seconds. A fishing boat works the west side. Rings,
  splashes, foam, and mist follow them. The ship never goes through any of them, by hand or on a trip. They're scenery, load
  after the bay, and hold still or stay away with reduced or paused motion. Not on the flat map.
- **Clouds and a breeze (#371):** a few big clouds with thin bands above them drift slowly around the sky, to the right wherever one looks,
  and fade before they'd reach the sun. Every 25 to 70 seconds a breeze crosses the view for five seconds: a few faint streaks, two with a
  curl, and the gold flags wave harder. It never catches a click. With reduced or paused motion the clouds hold still and there's
  no breeze. They load after the bay. Not on the flat map, in the plain view's picture, or on the share cards.
- **Losing the connection (#341):** past the last buoys in the bay's opening a warning counts down ten seconds while the sun
  sets and fog and flickering lights come in. Heading home stops it and brings the sun and the connection back. The clouds go dark
  with it, and no breeze starts until it's over. At zero the whole page goes black behind
  kubectl's own error (`Unable to connect to the server: net/http: TLS handshake timeout`), and then either the lighthouse's
  beam finds the ship (four times in five) or a whale carries it on its back, into the bay's mouth. Nothing steers the ship until it's back.
  From the black until then only the harbor is on the page: the header, the cards, and the buttons fade in once the ship is back,
  and what had the focus has it again. Esc skips to that. Nothing flashes more than three times a second.
  With reduced or paused motion there are only the messages and a cut. Its code loads with the helm.
- **The bottle (#341):** holds a short message from me (`src/content/bottle.yaml`) on a sheet of paper, with a button to the contact
  form. It opens by a click or tap on the bottle from anywhere, by `Read` or E beside it at the helm, and from the
  keyboard's list of objects. Esc closes it. The plain view leaves it out, since it says nothing about my work.
- **Sound (#350):** off until a visitor turns it on with the speaker beside `Pause motion`, which this browser remembers. Then
  there's the sea and the wind, which swells with a breeze, quiet music, the ship's horn and engine, the cranes, the animals, the storm and both rescues, the bottle, a far-off boom as a pod breaks, and a note for a
  new badge. All of it is made in code, in a chunk that only turning it on loads. Inside a container it's muffled, but a badge stays clear, and at my
  booth the music comes from a radio. Nothing is told by sound alone, `Pause motion` doesn't mute it, and a hidden tab is silent. A visitor
  who left it on hears it after their first click or key, since browsers play nothing before that. Not on the flat map.
- **The beam (#332):** the lighthouse shines both ways, narrow at the lamp and wider and softer outward, a little down.
  It turns clockwise from above, as lighthouses usually do. It lights the water, islands, containers, and ship as it passes, and stands still with reduced or paused motion.
- **Cursors (#333, #338):** no browser cursor shows on any page, and each of ours says what the thing under it does. Over the 3D harbor the mouse is a navy arrow with an orange edge, a crane hook over what a click
  picks, a captain's cap over the ship, a loop of rope while dragging, and a spyglass while looking around at the helm.
  Each falls back on a normal cursor. They work inside a pod too (#311). Every link, button, and field has one:
  opened doors for stepping inside, a storm for breaking something, a life ring for repairs, an anchor for stopping or
  docking, a bottle for writing to me, a chart for the resume, a ship sailing away for another site, an hourglass for
  waiting ([all 20](concepts/harbor-cursors.html)). The normal ones stay for anyone who asks for more contrast or forced colors. Nothing loads without a mouse.
- **Pods** = projects, drawn as containers in their status color, scheduled on the node where they were built. Pod
  status mirrors project status. Each live island has a crane that carries them in and out; a failing one smokes.
  Only planned projects (none today) and replicas a full node can't hold have no node: they wait as Pending pods ("unscheduled"), a replica on
  its node's barge and a project on a raft behind the control plane, and `describe` shows them on `Node: <none>`.
- **Inside a pod** (`kubectl exec -it <pod> -- sh`): the container (name, purpose), a ConfigMap (the tech
  stack), a Secret (the project write-up, base64 until decoded), a Service (links as ports), and Events
  (dates and related updates). It's drawn as the inside of a container (#311): teal walls you see through from outside, a
  plank floor, cargo along the walls, and an open door onto the dark. The app box in the middle has the color the pod has outside, red while it crashes and green once healed (#362), joined by dotted
  links to a chalkboard (ConfigMap), a safe (Secret), a life ring in the doorway (Service), and a barrel with a logbook
  (Events). The one whose details show grows 15% up from the floor, on both maps. The ring turns slowly and dots flow along the links, never with reduced or paused motion. The flat map draws
  the same room from the front. Labels leave out the pod's name on phones and wherever the flat map is drawn small.
  A page from before a deploy reloads once and steps inside, since the deploy removed the files it needs (#346). If that
  doesn't help, or offline, it leaves the pod again.
- **Skills** = labels: `get pods -l skill=<name>` lights up every pod that used it.
- **Certifications** = gold flags on the lighthouse island, like cert-manager certificates; one still in progress flies
  at about half the pole.
- **Namespaces** = a real cluster's five; only `projects` and `kube-system` hold pods
  ([ADR 0012](adr/0012-self-heal-and-namespace-corner.md)).
- Real achievements = `achievements` resource, shown as gold flags on their node's rim. Game unlocks = **badges**
  (different word on purpose).

### Commands
`kubectl ` and `k ` are optional (`get nodes` works). The full list, with every output line, tone, and
effect on the scene, panel, camera, and packets, is the
[behavior inventory](plans/concept-behavior-inventory.md) §1; that file is the spec for commands. In short:

| Command | Result |
|---|---|
| `help` | The concept's five lines |
| `about`, `cluster-info` | About me; panel back to the about view; camera home |
| `get nodes` | Nodes table (`control-plane` first); panel: experience and education |
| `get pods -n projects`, `get projects` | Pods table; panel: projects |
| `get pods -l skill=<name>` | Matching pods; the scene lights them; panel: the skill |
| `top skills` | Top 12 skills with `#` bars; panel: skills with bars |
| `get certificates`, `describe certificate <id>` | Certifications (CKA issued, CKAD `in-progress`) |
| `get achievements`, `describe achievement <id>` | Achievements; their nodes pulse |
| `logs updates`, `get events` | Updates, newest first; their nodes pulse |
| `describe node <name>`, `describe pod <slug or component>` | One line in the terminal, details in the panel |
| `describe svc sohan` | My booth in 3D; on the flat map the Service with my links |
| `apply -f contact.yaml` | Contact form as a YAML manifest in the panel (it really sends) |
| `get namespaces`, `describe namespace <name>` | The five namespaces; the two that hold pods link to them |
| `get deployments`, `describe deploy/<pod>` | Each scheduled project with its live replicas |
| `config use-context plain` | Goes to `/plain/` |
| `exec -it <pod> -- sh`, `exit`, and inside: `get configmap`, `get secret`, `decode <slug>`, `describe svc`, `get events` | The pod interior ("Inside a pod" above) |
| `delete pod`, `scale deploy/<pod> --replicas=1..4`, `chaos start`, `rollout restart deploy/<pod>`, `get badges`, `delete badges --all` | Game commands (section 8) |
| `clear`, Ctrl+L | Clear the terminal |

Unknown commands print `error: unknown command "<words>"` and `Did you mean this? kubectl <closest>`.
Every command's packet route is real Kubernetes (reads stop at etcd; only `exec` and `logs` reach a
kubelet; writes run the controller loop; local commands send none): gap audit §8, ADR 0007 exception 6.
Commands we shipped before ADR 0007 that the concept lacks (`version`, `port-forward`, `get all`, `get cs`,
`get experience`, `-o wide|yaml`, `logs -f`) keep working; `help` doesn't list them (gap audit §8).

### Terminal behavior
- History (Up/Down); Tab completion stays as an extra.
- **While the prompt is empty (#361)** the open terminal shows `Next` under the output: up to three commands that go on from the
  last result, such as `Step inside it`, `Run 3 copies`, and `Delete it` after one project. `Projects`, `Step inside a pod`, and
  `Break something` are there at the start and after any other result. While a pod fails, `Self-heal` comes first,
  then the way to a broken pod. On a broken pod, `Fix it` heals that one, and `Look at another broken pod` goes round the others, if there are any. Esc on the way home brings back what the terminal started with. Inside a pod there
  are four: the next two things in the room after the one that's open (ConfigMap, Read the secret, Service, Events, Container, and
  round again), `Break something`, and `Leave`.
- **While you type (#361)** a list takes the place of the output and `Next`. It suggests one word at a time: whole commands
  first, one per row with a plain name each, then the names a command takes, in columns, my featured projects first. Letters match
  anywhere in a command, its plain name, or a pod's name, so `skills` finds `kubectl top skills`.
  Nothing is picked until an arrow is pressed, so Enter runs exactly what was typed. Picking (Enter, Tab, a click, or a tap) fills the
  word in and never runs the line. Esc closes the list, and so does leaving the prompt. A line out of the history opens none until it's edited.
  When not all fit, the last line says which ones show (`1 to 5 of 16`), with `Back` and `More` for the other pages. The arrows go on
  to them too. A press on those buttons leaves the focus in the prompt, and what is picked goes along to the new page.
  When a word matches nothing, the list says so and shows what could be in its place: `Nothing matches "z". After k get you can use:`.
  It stays out of a line that runs, such as one with a short name (`k get svc`).
  The box keeps its size: five rows, or four under that message. On touch screens it's three, or two when there are more pages or a message. Screen readers
  hear how many there are and which one is picked.
- Ten buttons run a command visibly, with it as their tooltip (section 4 says where each is): the seven sections (About,
  Experience, Projects, Skills, Certifications, Achievements, Updates), and Step inside a pod, Break something, and
  Self-heal.
- Clicking anything in the scene runs its command in the terminal, glides the camera to it, and shows a
  floating label on a selected pod. A double click on a pod steps inside it. Esc leaves a pod, else clears
  the skill filter, else goes back to the about view.
- On the desk layout the output starts folded (section 4) and shows only the latest result; a long result pages
  (`-- more (1/2) -- Space for next page`; Space outside the input shows the next page).
- Nothing in the terminal or the scene loads a new page (see "One playground" in section 4); an e2e test
  fails if clicking a section, a row, a node, or a pod navigates away.
- Output region uses `aria-live="polite"`; input is a real labeled `<input>`; full keyboard support,
  including a keyboard list of every scene object.

### Architecture
- `src/lib/commands/`: a registry where each command is one module (`name`, `aliases`, `parse`, `run`, `complete`).
- Parser is a pure function, heavily unit-tested.
- Commands return structured results (table, detail, yaml, error, action) that a renderer turns into UI, so output is testable without the DOM.

---

## 8. Game layer (Stage 6)

As in the concept (inventory §6), except where [ADR 0012](adr/0012-self-heal-and-namespace-corner.md) says. Game
state is an overlay on the content ([ADR 0011](adr/0011-game-state-overlay.md)), and pod states reset on reload:
- **Self-healing:** `delete pod <slug>` on a Ready node: the pod terminates and goes, the request goes
  through the controller-manager, the scheduler, and the kubelet, and it comes back
  (`Terminating` → `ContainerCreating` → `Running`). In 3D the island's crane carries the pod out to the pier and
  sets the new one down, in step with the terminal's lines; a pod that stood on top waits on the ground meanwhile.
  Several pods come back one after another. The `Self-heal`
  button (`delete po --field-selector=status.phase=Failed`) heals every crashed pod in the order it crashed.
- **Chaos:** the `Break something` button (`chaos start`) puts a random pod in `CrashLoopBackOff`, until none is left. In 3D the
  container shakes, flashes, and turns red over about a second while its smoke grows; with reduced or paused motion it's just red. A red
  health pill shows; `rollout restart deploy/<slug>` fixes it, one pod at a time when it has replicas.
- **From inside a pod (#362):** `chaos start` crashes that pod, prints `command terminated with exit code 137`, and puts the visitor
  outside to see it. If it can't break (it's failing already, or its node is cordoned), another one breaks, and the visitor steps out to that. Self-heal
  steps out too; `delete pod` and the others keep the visitor inside. Opening something else that stands in the harbor (another project,
  an island, a certificate, a skill's projects) steps outside to it (#366); a list, help, or a mistake doesn't. A crashing pod's events end with a `BackOff` warning.
- **The camera (#362):** on a desk, a command that acts on a pod shows its whole island with the crane, between the open
  terminal and the details. A click on a pod goes closer, and opening or closing the terminal moves nothing.
- **Scale:** `scale deploy/<slug> --replicas=1..4` adds or removes replica pods on the same node,
  the newest removed first.
  A node holds 12 pods; a replica that doesn't fit waits as `Pending`, and the oldest is placed when room frees.
  Seven stand on the ground (more when the node has more projects of its own) and the rest on top of them. My projects
  always stand on the ground, and no replica stands over an empty place.
  Waiting replicas stand on their node's barge, at most 8, then a `+N pending` label. In 3D the barge comes up from
  under the water for the first one, the replicas then appear on its deck, and it sinks after the last; with reduced motion it's there or gone at once.
  On a wide screen it lies beside the island's crane, which lifts each replica from it to its place; on an upright
  phone there's no room there, so a replica shrinks off the barge and comes up by the pier.
  A replica can't be entered, and its panel is its pod's, without the game buttons.
- **Badges:** unlock for exploring (first command, viewed all nodes, survived chaos, found an easter egg). Show "cluster explored: N%". Persist in `localStorage` (wrapped in try/catch). `delete badges --all` clears both; the next command then earns `first command` again.
- **Easter eggs:** `sudo` (polite refusal), `rm -rf /` (admission webhook denies it), `vim` (the exit joke), `k9s`, `whoami`.
- On phones the window shows a game command's lines, not the pod panel it opens.
- Keep the humor light. The content is the point; the game is the garnish.

---

## 9. The arrival (Stage 8)

The loading screen of `/` ([ADR 0014](adr/0014-the-harbor-is-the-design.md), rule 8). On the first visit of a session
the visitor starts inside a closed container on the ship. It's in the page's HTML as a drawing, so it shows at the first
paint, with my name, my role, and `Skip` over it. `Plain view`, `Resume`, and `Contact` come with the harbor, one `Skip`
away.

- **Events for `pod/visitor`**, each printed when it really happened. Four of them open one of the four door locks,
  always one after another: `Scheduled` (the page is here), `Pulled` (the 3D code is, with the measured time), `Created`
  (the harbor is built), and `Started` (its first frame is drawn, and the bay and what stands on the islands are there, which it waits for
  for up to a second, #388). `Pulling` opens none; after 6 seconds it says
  `still pulling image "harbor"`. Desk lists them all; phones show the latest one.
- **Then** the doors open (0.6 s) and the camera flies out over the harbor to the home view (2.2 s). Nothing else is
  added to the loading time. What loads behind the closed doors is there whole; what comes later fades in. On desk the terminal gets `$ kubectl cluster-info`,
  `Kubernetes control plane is running`, and `Try Explore below, or double-click a pod to step inside it`.
- **It ends at any point** with `Skip`, Esc, any command, or coming back to the tab. `Skip` from the keyboard moves focus
  to my name.
- **When the harbor can't come** (no graphics, a failed download, start, or data file), the flat map shows at once. After
  15 seconds of loading it shows too, and 3D takes over if it still arrives.
- **Never** with reduced motion, with `?run=`, without WebGL2, or on a repeat visit in the same session. Those wait for
  3D for up to 6 seconds, as before.

**The arrival card (#362):** once per session, after the arrival or where there is none, a paper card says what the site is and asks
for the purpose of visit. `Hiring` lists the islands I worked and studied on, `Looking around` starts the turn of the light, and
`Here for the kubectl` opens the terminal (on phones, which have none, it lists the pods). It goes with an answer, `Close`, Esc, a
press beside it, or anything else that opens, and never shows on a `?run=` link. It doesn't take the focus. The words are in
`src/content/intro.yaml`.

**The turn of the light (#362):** the camera goes around behind the lighthouse with its beam, past every island in turn, and says
what each one is, in about 15 seconds. The buttons at the bottom wait until it's over. `Skip`, a key, a press, or a scroll ends it.
With reduced motion it's a cut to each island, 2.5 seconds each. `Show me around` in the about view plays it again. The 2D map has
none. The stops come from the layout, so a new island joins by itself, but it needs its line in `intro.yaml` or the build fails.

---

## 10. Repo, quality, and CI/CD

### Repo conventions
- Trunk-based. `main` is protected (no direct commits or pushes) and head branches are deleted after merge.
  Every change starts on a new branch cut from the latest `main` (`feat/...`, `fix/...`, `chore/...`, `docs/...`, `ci/...`);
  branches are never reused. Full rules in `CLAUDE.md` → Git workflow.
- The branch ruleset must target `main` only. `gh-pages` is written by workflows (production and PR previews),
  so it must not require PRs or status checks, and must not be auto-deleted.
- **Conventional Commits** everywhere. PRs are squash-merged, so the **PR title** must be a valid conventional commit (enforced in CI).
- Docs: `README.md` (short, about 120 lines at most: what a visitor needs, with links to the rest; the sections are in `CLAUDE.md`), `docs/architecture.md` (Mermaid diagrams), `CONTRIBUTING.md`, `CHANGELOG.md` (generated), `docs/adr/` (one ADR per major decision, starting with the stack choice), `docs/content-guide.md` (how to add an update/project).
- Copyright: all rights reserved, for the code and the content ([ADR 0015](adr/0015-all-rights-reserved.md)). There is no `LICENSE` file, and the README says so.
  `CONTRIBUTING.md` says that I don't take contributions.

### Commit and PR format
- **commitlint** (`@commitlint/config-conventional` base) with `type-enum` and `scope-enum` matching
  the lists in `CLAUDE.md`, header max 72, body max line length 100. Runs on `commit-msg` via Husky.
- **PR title check** (`amannn/action-semantic-pull-request`, SHA-pinned) using the **same** types and scopes,
  so a PR title can never pass CI with a type or scope commitlint would reject. Keep the lists in one shared
  config file that both read, or add a test that they match.
- **`.github/pull_request_template.md`** with this structure:

  ```markdown
  ## Summary
  <!-- What does this PR do, and why? 1–3 sentences. -->

  ## Stage
  <!-- e.g. Stage 1 — Content and plain view (SPEC §11), or "N/A" -->

  ## Type of change
  - [ ] feat — new feature
  - [ ] fix — bug fix
  - [ ] perf / refactor / style
  - [ ] docs / test / build / ci / chore
  - [ ] Breaking change (title uses `!`)

  ## Changes
  <!-- Bulleted list of the notable changes. -->

  ## Screenshots / preview
  <!-- Preview URL (posted by the preview bot) and before/after screenshots for UI changes. -->

  ## How was this tested?
  <!-- Unit, e2e, manual steps. -->

  ## Checklist
  - [ ] PR title is a valid Conventional Commit (it becomes the squash commit)
  - [ ] `pnpm check` passes locally
  - [ ] Tests added or updated
  - [ ] Preview checked on desktop and mobile widths
  - [ ] No hardcoded root paths (base-path helper used)
  - [ ] Accessibility: keyboard, focus, contrast, reduced motion
  - [ ] README updated if this changes anything it describes
  - [ ] Docs / ADR / STATUS updated if behavior or architecture changed
  - [ ] CHANGELOG not edited by hand (release-please owns it)

  ## Related
  <!-- Closes #N / Refs #N / ADR links -->
  ```
- **Issue templates** in `.github/ISSUE_TEMPLATE/`: `feature.yml`, `bug.yml`, `content-update.yml`
  (for new updates, projects, or role changes), plus `config.yml` disabling blank issues.
- **Labels:** auto-apply labels from the PR title type and changed paths (`actions/labeler`, SHA-pinned),
  e.g. `type: feat`, `area: terminal`, `area: content`. Keep the label definitions in the repo.
- **CODEOWNERS:** `* @roarceus`.

### Local quality gates
- TypeScript strict, ESLint (with Astro, React, a11y, and import plugins), Prettier (with Astro plugin).
- Husky + lint-staged on pre-commit; commitlint on commit-msg.
- Scripts: `dev`, `build`, `preview`, `lint`, `format`, `typecheck`, `test`, `test:e2e`, `check` (all of the above).

### Tests
- **Vitest**: command parser, command registry, content helpers, base-path helper.
- **Playwright**: plain view renders all sections; header and top-bar controls work; terminal runs core commands; clicking a node updates the panel; phones show the full-screen cluster; 404 page.
  - **Browser and device matrix** (Playwright projects, run in CI on every PR): Chromium, Firefox, and WebKit
    on desktop (1280×800 and 1920×1080), plus emulated iPhone SE (320/375 wide), iPhone 15, Pixel 7, and iPad,
    in portrait and at least one landscape case.
  - **Responsive assertions on every key page and width:** no horizontal overflow
    (`document.documentElement.scrollWidth <= window.innerWidth`), header and top-bar controls visible and tappable,
    no overlapping or clipped interactive elements.
  - **Visual regression (#405):** pictures of the plain view, a project page, the 404 page, and the flat map, on a phone and a
    desk, in Chromium on Linux ([runbook](runbooks/updating-visual-baselines.md)). None of the 3D harbor: graphics cards differ.
  - **Runtime errors fail tests:** every e2e test fails on any uncaught exception or `console.error`.
- **Component tests**: Vitest + React Testing Library (happy-dom) for the islands: terminal input, history, autocomplete,
  output rendering, chips, map selection, detail panel, contact form validation and error states.
  Query by role and label (as a user would), not by class names.
- **Content tests**: schema validation runs at build, plus tests that every project's `node` points to a real
  experience entry, slugs are unique, dates are ordered, and all internal links resolve.
- **Coverage thresholds** (enforced in CI, Vitest + v8): `src/lib/**` ≥ 90% lines and branches; overall ≥ 80%.
  Coverage report uploaded as a CI artifact and summarized in the PR.
- **Keyboard and a11y e2e**: full keyboard-only flows (tab through the header or top bar, run a command, open a node,
  submit contact form), visible focus, and correct focus return when panels and sheets close.
- **Contact form**: network calls mocked in tests (success, validation error, server error, offline).
- **Post-deploy smoke tests**: after each PR preview deploy and each production deploy, a small Playwright suite
  runs against the live URL (pages load, assets resolve under the base path, no console errors, resume link works).
  A failed production smoke test fails the release workflow visibly.
- **Determinism**: tests freeze time, seed any randomness (chaos mode), and disable animations, so results never
  depend on timing. No arbitrary `waitForTimeout`; wait on state.
- **Flaky tests**: retries allowed in CI only (max 2) and reported. A test that flakes gets fixed or quarantined
  with an issue, never silently retried forever.
- **axe** (via Playwright) on key pages: zero serious/critical violations.
- **Lighthouse CI** with budgets: Performance ≥ 90 (mobile), Accessibility ≥ 95, Best Practices ≥ 95, SEO ≥ 95. The plain view ships minimal JS; islands load lazily.
- **Link check** (lychee) on the built site.

### GitHub Actions workflows
Pin every third-party action to a full commit SHA (with the version in a comment). Use least-privilege `permissions:` per job. Use concurrency groups.

1. **`ci.yml`** (pull_request, push to main): install (cached pnpm), lint, typecheck, knip, dependency rules, unit tests with coverage, `pnpm audit`, build, CSP and JavaScript budgets (`.github/budgets.json`), Playwright + axe on three engines, Lighthouse CI, link check, dependency review. Playwright runs the production build, and the `@dashboard` specs on a second build with the `fixtures` flag. The `ci-ok` job passes only if all of them do; `ci-ok` and `validate` (`pr-title.yml`) are the required status checks.
2. **`pr-title.yml`**: validate PR title as a conventional commit, and label the PR from its title and changed paths.
3. **`preview.yml`** (pull_request opened/synchronize/reopened/closed): build with `BASE_PATH=/pr-preview/pr-<N>/` and deploy with `rossjrw/pr-preview-action` to `gh-pages` under `pr-preview/`. It comments the URL on the PR and removes the preview when the PR closes. Skip for PRs from forks.
4. **`release.yml`** (push to main): run **release-please** (manifest mode). It maintains a release PR with the changelog and version bump. When that PR is merged, it creates the tag and GitHub Release, and **the same workflow then builds and deploys production** in a job conditioned on `release_created`.
   - Important: releases created with `GITHUB_TOKEN` do not trigger other workflows, so the deploy must live in this workflow, not in a separate `on: release` workflow.
   - Production deploy writes to the root of `gh-pages` (e.g. `JamesIves/github-pages-deploy-action` with `clean-exclude: pr-preview/`) so it never wipes previews. Use the `github-pages` environment for the deploy job.
   - Inject the version and commit SHA at build time (used by `kubectl version` and the footer).
5. **`codeql.yml`**: CodeQL for JavaScript/TypeScript, also weekly.
6. **`scorecard.yml`**: OpenSSF Scorecard, with the README badge.
7. **`scheduled.yml`**: weekly checks on production and the quarterly content review issue (section 10b).
8. **`labels.yml`**: syncs labels from `.github/labels.yml`.

### Versioning
- SemVer via release-please. Each stage ships as a minor release (`0.1.0`, `0.2.0`, ...). Stage 7 ships `0.8.0`,
  right after the move to `sohanpatil.dev`, and its later fixes as `0.8.x`;
  Stage 8 ships `0.9.0`, and Stage 9 ships `1.0.0` with a `Release-As: 1.0.0` commit footer.
- Production only changes when a release PR is merged. That merge is the promotion step.

### Dependencies and security
- **Renovate** (`renovate.json`): grouped minor/patch updates, weekly on Monday mornings (security fixes at any time), automerge for dev-dependency patches only if CI passes, pin action digests.
- Dependabot security alerts on. No secrets in the repo. Public keys (Web3Forms, GoatCounter site code) live in a config file.

### Manual setup I do in GitHub and other accounts
The list is in [`docs/runbooks/github-setup.md`](runbooks/github-setup.md): repo settings, rulesets, apps, Pages, the
domain, and the accounts for analytics, the contact form, search, and uptime. Claude Code can't do them all.

---

## 10b. Software lifecycle and operations

The project follows a full company-style lifecycle. Every phase below has an owner artifact in the repo.

### Plan
- **Backlog:** GitHub issues from templates, grouped by stage milestones, tracked on a free [GitHub Projects board](https://github.com/users/roarceus/projects/1)
  (columns: Backlog → Ready → In progress → In review → Done). Labels for type, area, and priority (`p0`–`p2`).
- **Definition of Ready** (before an issue is worked on): clear problem statement, acceptance criteria as
  checkboxes, scope and out-of-scope, affected areas, and a test approach. Issue templates prompt for these.
- **Definition of Done:** see `CLAUDE.md`. An issue closes only when its acceptance criteria are met and verified.

### Design
- **ADRs** for architecture and tooling decisions (`docs/adr/`, with a template and status: proposed/accepted/superseded).
- **UI design review:** for UI-heavy work (Stages 2, 4, 5, 6, 8), post a design proposal first (layout description,
  states, mobile/tablet/desktop behavior, and a quick static mockup or screenshots in the PR or issue) and get
  approval before full implementation.
- **Feature flags:** unfinished or experimental features ship behind build-time flags in `src/config/features.ts`
  (today only `fixtures`, for tests), default off in production until approved. Flags are removed once a feature is stable.

### Build
- Branching, commits, and PRs: `CLAUDE.md` rules. Small PRs, drafts while in progress.
- **Self-review before "ready for review":** Claude Code reviews its own diff (use the code-review skill or a review
  subagent) for bugs, edge cases, accessibility, security, naming, dead code, and spec compliance, fixes findings,
  and summarizes the review in the PR.

### Verify
- Testing: section 10 "Tests". Preview deploy per PR. Manual check of the preview on a real phone for UI changes.

### Secure
- **Secret scanning with push protection**, **Dependabot security alerts**, and **private vulnerability reporting**
  enabled (manual settings).
- **Dependency review** on every PR (`actions/dependency-review-action`, SHA-pinned): fails on new high/critical
  vulnerabilities and on disallowed licenses (allow MIT, Apache-2.0, BSD, ISC, and similar permissive licenses).
- **CodeQL** (section 10) and `pnpm audit` in CI (fail on high/critical in production dependencies).
- **Content Security Policy** via `<meta http-equiv="Content-Security-Policy">` (GitHub Pages can't set headers):
  self-hosted scripts, styles, and fonts only, plus the analytics and contact-form endpoints. No inline event handlers.
  Astro writes the tag with a hash for each inline script and style it emits, never `'unsafe-inline'`
  ([ADR 0004](adr/0004-astro-hashed-csp.md)); CI audits every built page.
- External links and the resume open in a new tab with `rel="noopener noreferrer"`, in every view. No third-party scripts.
- `SECURITY.md` explaining how to report a vulnerability.

### Release
- release-please (section 10) produces the version, changelog, tag, and GitHub Release.
- **Release checklist** in the release PR description (auto-filled template): CI green, preview verified,
  smoke tests passed, README/STATUS current, any manual steps listed.
- Pre-1.0: each stage is a minor release. Post-1.0: strict SemVer (features = minor, fixes = patch,
  breaking URL/content-structure changes = major).

### Deploy
- Production deploys only from a release (section 10), followed by automatic production smoke tests.
- Environments: **local** (`pnpm dev`), **preview** (per PR), **production** (`github-pages` environment).

### Operate and monitor
- **Scheduled workflow** (`scheduled.yml`, weekly): production smoke tests, link check on the live site
  (external links rot), and Lighthouse against production. On failure, it opens (or updates) a single issue
  labeled `ops` instead of failing silently.
- **Uptime:** a free external monitor (e.g. UptimeRobot) pinging the homepage, alerting me by email.
- **Analytics review:** GoatCounter tracks page views and command usage; use it to see which sections and
  commands people actually use, and feed that back into the backlog.

### Incidents, hotfixes, and rollback
- **Rollback:** `release.yml` also supports `workflow_dispatch` with a `tag` input that rebuilds and redeploys
  any previous release tag to production. This is the first response to a bad release.
- **Hotfix:** new `fix/...` branch from `main` → PR → merge → release-please patch release. Same gates, no shortcuts.
- **Postmortem** for anything that broke production: short doc in `docs/postmortems/` (what happened, impact,
  timeline, root cause, fix, follow-up issues). Blameless.

### Maintain
- Renovate weekly (section 10). Node LTS upgrades tracked as issues.
- **Quarterly content review:** a scheduled workflow opens a "Content review" issue every quarter
  (update roles, projects, skills, resume, and certifications; refresh screenshots).
- Remove expired feature flags and dead code; knip and dependency-cruiser keep this honest.

### Document
- `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md` (generated).
- `docs/`: `SPEC.md`, `STATUS.md`, `architecture.md`, `audits/`, `plans/`, `adr/`, `postmortems/`, `content-guide.md`, and **runbooks** in
  `docs/runbooks/`: local setup, GitHub setup, adding content (update, project, role), share cards, releasing, rolling back, hotfixing,
  rotating public keys, the custom domain, and updating visual baselines.

### Review and improve
- **Stage sign-off:** at the end of each stage, a short demo summary (what shipped, screenshots, preview/production
  links), plus a brief retrospective in the stage's plan, linked from `docs/STATUS.md`: what went well, what didn't, and what to change next stage.

### Launch (with Stage 7's release)
- Privacy note page (analytics and contact form data handling), favicon and OG images verified, Google Search
  Console verified and sitemap submitted, README screenshot/GIF updated.

---

## 11. Stages

Each stage: its own branch and PR, CI green, preview reviewed by me, merged, then a release.
**Stop after each stage** and wait for my go-ahead before starting the next.

### Stage 0: Foundation → v0.1.0
Scaffold Astro + React + TS + Tailwind; all tooling (section 10), including commitlint, the PR title check,
the PR and issue templates, labels, and CODEOWNERS; a `.gitignore` that merges the Astro defaults with
`CLAUDE.local.md`, `.claude/settings.local.json`, `.env*` (keeping `.env.example`), and test/Lighthouse output
folders; all workflows; release-please config;
Renovate config; README/CONTRIBUTING/ADR-0001; `docs/STATUS.md` and `docs/plans/` (with `stage-0.md`);
GitHub milestones for all eight stages; labels and a GitHub Projects board; ADR and postmortem templates;
`SECURITY.md`; initial runbooks; dependency review and `pnpm audit` in CI; `scheduled.yml` (weekly ops checks,
quarterly content-review issue); rollback via `workflow_dispatch` in `release.yml`; `src/config/features.ts`; base-path helper with tests; a minimal placeholder
page showing name and version. **Done when:** a PR gets a working preview URL, CI is green, and merging the
release PR deploys production at `https://sohanpatil.dev/`.

### Stage 1: Content and plain view → v0.2.0
Zod schemas; content extracted from `roarceus/portfolio` plus current facts; `docs/content-review.md`;
complete `/plain/` page with all sections, project pages, updates + RSS, contact form, resume link,
SEO metadata, sitemap, 404. **Done when:** the plain view is a complete, shippable portfolio and passes all budgets.

### Stage 2: Design system and layout shell → v0.3.0
Tokens, typography, components (button, badge/status pill, panel, table); top bar with always-visible
controls; dashboard grid on `/` (cluster area, detail panel, docked terminal) with static placeholders;
mobile layout. **Done when:** layout matches section 4 and 5 at desktop and mobile sizes.

### Stage 3: Terminal engine → v0.4.0
Parser, registry, all v1 commands (section 7), structured output renderer, history, autocomplete,
chips, accessibility. **Done when:** every command works and is unit-tested; e2e covers the core ones; chips
and table names run in place without leaving `/` (section 4, "One playground").

### Stage 4: 3D cluster → v0.5.0
The 3D scene ([ADR 0005](adr/0005-3d-cluster-one-screen.md)) behind the `cluster3d` flag, lazy-loaded where
WebGL2 is available ([ADR 0008](adr/0008-3d-at-every-size.md)): hexagon nodes, pods, the control plane, cordoned past eras, unscheduled pods,
certificates and achievement markers, request packets and kubelet heartbeats (a small gull with a message), selection with camera glide and
a floating label, skills as label selectors, a boot sequence (the arrival since Stage 8, section 9), going inside a pod (`exec`:
container, ConfigMap, Secret, Service, Events), and two-way sync with the terminal, panel, and `?run=` URL.
From [ADR 0007](adr/0007-concept-is-the-design.md) the whole page matches the concept: tokens, the terminal
and proportions, panel content, chips, legend, crumbs, scene motion, and the phone view, in the PRs
planned in the [gap audit](plans/concept-gap-audit.md) §7.
Built with plain three.js (chosen in the [Stage 4 design](plans/stage-4-design.md)). A 2D
map with the same data is the fallback for browsers without WebGL, and replaces the Stage
2 placeholder cards (nodes sized to their pods, no empty boxes from 768px to 2560px). Likely split into
several PRs at planning. **Done when:** everything in the scene is clickable and keyboard reachable (an
accessible list mirrors it), clicks echo commands in the terminal, nothing on the one-screen layout scrolls,
the page matches the concept side by side at 1280x800 and 1024x700 (differences only where the gap audit
allows them), the plain-view budget is unchanged, and Lighthouse mobile stays at 90 or more.

### Stage 5: Polish → v0.6.0
Transitions, empty/loading/error states, OG images. (The boot sequence and the pod dive moved into Stage 4
with its design; the phone layout became the full-screen scene in Stage 4, ADR 0008.)

### Stage 6: Game layer → v0.7.0
The concept's game commands (section 8, gap audit P10 to P13): `delete pod` with self-healing, `scale`,
`chaos start`, and `rollout restart`; then badges, easter eggs, and GoatCounter command events.

### Stage 7: Hardening → v0.8.0
Full accessibility audit, performance pass, cross-browser check (Chrome, Firefox, Safari, mobile Safari),
final content review together, docs pass, the launch items. `0.8.0` ships right
after the move to `sohanpatil.dev`; the audits' fixes and the sign-off ship as `0.8.x`.

### Stage 8: UI refresh → v0.9.0
The cluster becomes a harbor at dusk that fills the screen ([ADR 0014](adr/0014-the-harbor-is-the-design.md),
[design](plans/stage-8-design.md), [plan](plans/stage-8.md)): islands are nodes, containers are pods, a lighthouse
island is the control plane, and the details and the terminal fold away. No feature changes. Sections 4, 5, 7, and 9
describe the site as it is. Nothing was released between `0.8.2` and `0.9.0`.

### Stage 9: 1.0.0 readiness → v1.0.0
No new features. I use the site and collect feedback, try it on real devices, fix or accept the known issues, catch up
on maintenance (Dependabot alerts, dependencies, config leftovers), decide on visual regression tests, and read
everything one last time.

### Later stages ([ADR 0002](adr/0002-design-direction-tool-and-game.md))
Each ships behind a feature flag, off in production until approved. The old "3D cluster view" stage
is gone: [ADR 0005](adr/0005-3d-cluster-one-screen.md) moved it into Stages 4 to 6, and its performance
rules still hold (plain three.js, lazy-loaded, WebGL detection with automatic 2D fallback, low-poly
instanced meshes, render on demand, a capped pixel ratio, paused when hidden).

### Stage 10: Missions → v1.1.0
A guided tour ("Take the 60-second tour"), visitor rank (Intern to Cluster Admin), and XP.

### Stage 11: Incidents → v1.2.0
A timed incident mini-game (best time stored locally), a hidden namespace (the control plane itself is visible from Stage 4). Its sound
came earlier, in Stage 8 (#350).

---

## Changelog

- **2026-12-30** (Stage 8 Task 14, #316, [ADR 0015](adr/0015-all-rights-reserved.md)): the code is all rights reserved, no longer MIT, and I don't take
  contributions. Changed sections 3 and 10. Section 6 lists the booth, bottle, and intro content.
- **2026-12-28** (Stage 8 Task 12f, #367): a plunger on a raft drifts around the harbor and breaks something, and a pod
  breaks in front of the visitor, with a far-off boom, instead of turning red at once. Added both to sections 7 and 8.
- **2026-12-27** (Stage 8 Task 12e, #371): the dusk sky has clouds, and a breeze crosses the harbor now and then. Added them to
  sections 5 and 7.
- **2026-12-25** (Stage 8 Task 12, #314, #355): the plain view has a picture of the harbor, an `About` link, and smooth scrolling;
  the share cards show the harbor, and the mark is orange. Changed sections 3, 4, and 5.
- **2026-12-25** (Stage 8 Task 10f, #350): visitors can turn on the harbor's sound, which came forward from Stage 11. Changed
  sections 4, 5, 7, and 11.
- **2026-12-24** (Stage 8 Task 10c, #341): the ship can leave the bay, where it loses its connection and is brought back, and the
  bottle has a message. Changed section 7's bay.
- **2026-12-24** (Stage 8 Task 10b, #340): a whale, seals, dolphins, and a fishing boat live in the bay. Added them to
  section 7.
- **2026-12-23** (Stage 8 Task 10e, #344): I stand at a booth on `personal` and hand things out. Added it to section 7, and
  `describe svc sohan` to the commands.
- **2026-12-23** (Stage 8 Task 10d, #343): bigger islands around the lighthouse, placed by kind of work and age, each with a
  landmark, and a low home view. Changed the nodes in section 7.
- **2026-12-23** (Stage 8 Task 10a, #339): the harbor lies in a bay the ship can sail, and the lighthouse is brick red and
  white. Changed the ship and the control plane in section 7.
- **2026-12-21** (Stage 8, #329): visitors can steer the ship and dock it. Changed section 4's buttons and the ship in
  section 7.
- **2026-12-20** (Stage 8 Task 7, #309): the control plane is the lighthouse island, certificates and awards are gold
  flags, and the island is the `control-plane` node. Changed the mapping in section 7.
- **2026-12-16** (Stage 8 Task 2, #304): the scene fills the desk screen, and the details and the terminal output
  float over it and start folded. Changed the layouts in section 4 and the terminal behavior in section 7.
- **2026-12-16**: Stage 8 ships `0.9.0`, not `1.0.0`. A new Stage 9 (1.0.0 readiness, no new features) ships `1.0.0`,
  so Missions is Stage 10 and Incidents Stage 11. Visual regression tests are decided in Stage 9.
- **2026-12-16** ([ADR 0014](adr/0014-the-harbor-is-the-design.md)): the harbor concept is the design for Stage 8.
  Changed Stage 8 in section 11; the other sections follow with the tasks.
- **2026-12-16** (Stage 7 docs pass, #268): the README is short (about 120 lines at most), and manual setup moved
  to a runbook. Stage 8 ships `1.0.0`. Visual regression tests wait until after Stage 8. Brought up to date with
  what we built: the stack table, the folder tree, the workflow list, namespaces, deployments, Self-heal, and
  the facts about my CKA.
- **2026-12-15** ([ADR 0013](adr/0013-custom-domain.md)): the site's address is `https://sohanpatil.dev/`.
  Stage 7 releases `0.8.0` right after the move, and its later fixes as `0.8.x`.
- **2026-12-14**: Stage 7 ships `0.8.0`, not `1.0.0`, with the launch items. A new Stage 8 (UI refresh,
  concept first, no feature changes) comes next, so Missions is Stage 9 and Incidents Stage 10. Which
  stage ships `1.0.0` is open.

- **2026-12-12**: the "3D cluster view" stage is gone from section 11 (its ADR 0005 note and
  performance rules moved under the post-1.0 intro), so Missions is Stage 8 and Incidents Stage 9.
  Stage headings use a colon.
- **2026-12-04** ([ADR 0008](adr/0008-3d-at-every-size.md)): 3D at every size; the desk layout starts at 900px
  wide; under that the page is only the 3D cluster, full screen. Changed section 4 and Stage 4 in section 11.
- **2026-12-01** ([ADR 0007](adr/0007-concept-is-the-design.md)): the concept became the design. Rewrote
  section 5 (concept palette and type, AA fixes), section 7 (commands and terminal behavior from the
  concept), section 8 (the concept's game commands), section 9 (the concept's boot), the phone and
  responsive rules in section 4 (the concept's stack replaces plain-first phones and the bottom sheet),
  and the Stage 4 to 6 scope in section 11.
