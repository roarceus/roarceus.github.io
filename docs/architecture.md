# Architecture

How the code fits together. The folder tree is in [SPEC §3](SPEC.md), and the reasons behind the choices are
in the [ADRs](adr/).

## Code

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
    config["config/<br/>site, build info, feature flags"]
    styles["styles/<br/>tokens.css (design tokens)"] -.->|CSS variables| components
    pages --> config
    layouts --> config
  end
  content[("content/<br/>YAML + Markdown")] -.->|astro:content, read only via lib/content| lib
  src -->|astro build| dist["dist/<br/>static HTML, CSS, JS chunks, fonts"]
  src -->|pnpm og: fixtures-only card pages,<br/>screenshot with Playwright| og["public/og/<br/>share cards, committed"]
  og -->|copied as-is| dist
  src -->|pnpm harbor: the 3D scene,<br/>screenshot on a GPU| harbor["src/assets/harbor.webp<br/>the harbor picture, committed"]
  harbor -->|plain view, share cards| src
```

## How the home page loads

The page is static HTML with the 2D map already drawn, and the heavy parts are separate
chunks that load only when they're needed.

```mermaid
flowchart LR
  html["index.html<br/>2D map (SVG), panel, terminal,<br/>the arrival's drawing"] --> island["islands at startup<br/>terminal, detail panel"]
  html -.->|preload| snapshot[("cluster.&lt;hash&gt;.json<br/>content snapshot")]
  island -->|WebGL2| scenechunk["Scene3D chunk<br/>three.js + scene code"]
  island -->|first visit| card["ArrivalCard chunk"]
  island -->|open terminal| suggest["Suggestions chunk<br/>the list while you type, Next, Tab"]
  island -->|exec| interior["interior chunk<br/>commands inside a pod"]
  island -->|game command, egg| gamechunk["game chunk<br/>delete, chaos, rollout, scale, badges, eggs"]
  island -->|contact| contact["ContactManifest chunk<br/>the contact form"]
  html -.->|every page| goat["analytics chunk<br/>GoatCounter page view"]
  scenechunk -.->|no WebGL2, lost context, low fps| html
```

The 3D scene has lazy chunks of its own. What loads by itself comes after the harbor's first frame, and the harbor works
without it.

```mermaid
flowchart LR
  scene["Scene3D chunk"] -->|first visit| flight["flight<br/>the doors open"]
  scene -->|by itself| bay["bay<br/>the land around the harbor"]
  bay --> animals["animals"]
  bay --> air["air<br/>clouds, breeze"]
  scene -->|by itself| landmarks["landmarks<br/>what stands on the islands"]
  landmarks --> booth["booth"]
  booth --> plunger["plunger"]
  scene -->|step inside| room["room<br/>the pod's room in 3D"]
  scene -->|take the helm| helm["helm<br/>steering the ship"]
  helm --> signal["signal<br/>losing the connection"]
  scene -->|visit| boothcard["BoothCard"]
  scene -->|read| bottle["BottleNote"]
  scene -->|show me around| turn["turn<br/>the turn of the light"]
  scene -->|sound on| sound["sound"]
```

## How a command runs

Every way in goes through one function, and the islands only read stores.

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
