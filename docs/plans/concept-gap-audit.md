# Concept gap audit

Each item in [`concept-behavior-inventory.md`](concept-behavior-inventory.md), marked **shipped** (matches),
**different** (exists, doesn't match), or **missing**, with the files and the planned PR (table at the end).
Checked against `main` at `5900532` (v0.4.0 plus #144) on 2026-12-01, with screenshots at 1280x800 and
1024x700. [ADR 0007](../adr/0007-concept-is-the-design.md) sets the rules; its exceptions are not gaps.

## 1. Colors

`src/styles/tokens.css` against the concept's `:root` (`L11`). Names stay ours (components already use them);
values move to the concept's.

| Concept         | Value                  | Ours today                  | Value                           | Mark                 | PR  |
| --------------- | ---------------------- | --------------------------- | ------------------------------- | -------------------- | --- |
| `--bg`          | `#0a0e14`              | `--bg`                      | `#0a0e14`                       | shipped              |     |
| `--surface`     | `#111823`              | `--surface-1`               | `#111722`                       | shipped (P1)         | P1  |
| `--surface-2`   | `#162030`              | `--surface-2`               | `#18202e`                       | shipped (P1)         | P1  |
| `--line`        | `#243145`              | `--border`                  | `#243044`                       | shipped (P1)         | P1  |
| `--line-2`      | `#33435c`              | `--border-strong`           | `#5f6d85`                       | shipped (P1, AA fix) | P1  |
| `--text`        | `#e7edf5`              | `--text`                    | `#e6edf3`                       | shipped (P1)         | P1  |
| `--muted`       | `#97a5b8`              | `--text-muted`              | `#8b98a9`                       | shipped (P1)         | P1  |
| `--accent`      | `#3d7bff`              | `--accent`                  | `#326ce5`                       | shipped (P1, AA fix) | P1  |
| `--accent-soft` | `#8fb3ff`              | `--accent-soft`             | `#5b8def`                       | shipped (P1)         | P1  |
| `--ok`          | `#3fb950`              | `--status-running`          | `#3fb950`                       | shipped              |     |
| `--warn`        | `#e3a12f`              | `--status-pending`          | `#d29922`                       | shipped (P1)         | P1  |
| `--bad`         | `#f2554b`              | `--status-failed`           | `#f85149`                       | shipped (P1)         | P1  |
| `--done`        | `#9aabc3`              | `--status-completed`        | `#8b98a9`                       | shipped (P1)         | P1  |
| `--cfg`         | `#2fbf8f`              | none                        |                                 | shipped (P1)         | P1  |
| `--sec`         | `#a594f9`              | none                        |                                 | shipped (P1)         | P1  |
| `--gold`        | `#d9b85c`              | `--scene-gold` (scene only) | `#d9b85c`                       | shipped (P1)         | P1  |
| pill ok         | `#7fe29d` on `#11301c` | running pill                | `--status-running` on `#0f2a17` | shipped (P1)         | P1  |
| pill bad        | `#ff9a92` on `#3a1414` | failed pill                 | `--status-failed` on `#3a1414`  | shipped (P1)         | P1  |
| primary hover   | `#2f6aea`              |                             |                                 | shipped (P1)         | P1  |
| stage bg        | `#0d121a`              | `--scene-bg`                | `#0d121a`                       | shipped              |     |

**Scene colors** (`scene3d/palette.ts`, `--scene-*` tokens):

| Item                                                                                                     | Concept                           | Ours                              | Mark         | PR  |
| -------------------------------------------------------------------------------------------------------- | --------------------------------- | --------------------------------- | ------------ | --- |
| platform, control plane, components, kubelet, links, ground, grid, gold, cordoned edge, pod edge, lights | as inventory §4                   | same values                       | shipped      |     |
| platform selected                                                                                        | `#0f2a5c`                         | `#0e2350`                         | shipped (P1) | P1  |
| platform edge                                                                                            | `#34445e`                         | `#2e3a4f`                         | shipped (P1) | P1  |
| edge selected                                                                                            | `#5b8fff`                         | accent                            | shipped (P1) | P1  |
| component selected emissive                                                                              | `#2a55c8`                         | check in P1                       | shipped (P1) | P1  |
| Completed / Pending / Failed pods                                                                        | `#9aabc3` / `#e3a12f` / `#f2554b` | `#8b98a9` / `#d29922` / `#f85149` | shipped (P1) | P1  |
| packets                                                                                                  | `#7aa7ff`                         | `#5b8def`                         | shipped (P1) | P1  |
| heartbeats                                                                                               | `#3f6e52`                         | fainter packet color              | different    | P5  |
| filter match                                                                                             | emissive `#0f5a3e`, others 12%    | accent glow 0.3, others 25%       | different    | P5  |
| fog                                                                                                      | 48 to 90                          | 1.1x to 2x distance               | different    | P5  |

## 2. Typography

Same families (Inter, JetBrains Mono); ours are self-hosted variable fonts (exception 4). Sizes:

| Element                     | Concept                        | Ours                            | Mark                    | PR  |
| --------------------------- | ------------------------------ | ------------------------------- | ----------------------- | --- |
| body                        | 14px/1.5                       | 16px                            | shipped (P2, dashboard) | P2  |
| panel title                 | 600 19px                       | text-xl 20px                    | different               | P3  |
| eyebrow, kv, rows           | mono 12px                      | mono 14px                       | different               | P3  |
| prose                       | 13.5px                         | 16px                            | different               | P3  |
| terminal output             | mono 12.5px/1.6                | mono 14px/20px                  | shipped (P2)            | P2  |
| input                       | mono 14px                      | mono 14px (16px rule on phones) | shipped (see §6)        |     |
| chips                       | 12.5px label + 10.5px command  | one line mono 14px              | different               | P4  |
| buttons                     | 13px (pager 12px)              | mono 14px semibold              | shipped (P2; pager P3)  | P2  |
| pills                       | mono 500 12px                  | text-xs                         | shipped (P1)            | P1  |
| labels, legend, skill chips | mono 11px (certs 10px)         | text-xs 12px                    | different               | P4  |
| brand / name                | mono 500 15px / Inter 600 16px | similar, name text-base         | shipped (P2)            | P2  |

## 3. Layout

| Item             | Concept                                                                       | Ours                                                                                                      | Mark                  | PR                    |
| ---------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------- | --------------------- |
| grid             | top bar / scene + 360px aside / full-width terminal                           | aside spans scene and terminal rows, 20rem (26rem from 1280)                                              | shipped (P2)          | P2                    |
| terminal output  | 120px, latest result, `-- more (i/n) -- Space for next page` as the last line | 60 to 140px, `-- more (p/N) --` beside the echo line, Previous/Next buttons by the input                  | shipped (P2)          | P2                    |
| prompt row       | `$` and a full-width input; nothing else                                      | input plus Previous, Next, Collapse                                                                       | shipped (P2)          | P2                    |
| top bar          | brand, health pill, version, name + title, Plain view, Contact                | brand, `Ready` pill, version, name + title, `Open to work` pill, Plain view, Resume, Contact (with icons) | shipped (P2; pill P4) | P2 (Resume stays, §8) |
| stage header     | none (crumbs inside the scene)                                                | `namespace: career` / `N/N nodes ready, M pods` row                                                       | different             | P4                    |
| Home button      | none (Esc, About chip)                                                        | top right of the scene                                                                                    | different (drop, §8)  | P4                    |
| panel footer     | pager only                                                                    | Copy link, pager, version and source line                                                                 | different (drop, §8)  | P3                    |
| below 900px      | page scrolls, one column: scene 58vh, panel (min 420px), terminal             | phones: plain-first with Launch cluster, bottom sheet; tablets stacked                                    | different             | P6                    |
| one fixed screen | from 900px wide, any height                                                   | from 1024x700 (ADR 0005, WCAG 1.4.10)                                                                     | different, keep ours  |                       |

## 4. Behavior

| Item (inventory §)                                                       | Mark        | Notes                                                                                 | PR        |
| ------------------------------------------------------------------------ | ----------- | ------------------------------------------------------------------------------------- | --------- |
| `kubectl`/`k` optional (§1)                                              | different   | ours: bare words are `command not found`                                              | P3        |
| `help` text                                                              | different   | ours has 20 clickable rows                                                            | P3        |
| `clear`                                                                  | shipped     | (Ctrl+L too, an extra)                                                                |           |
| `about`                                                                  | missing     | not a verb today                                                                      | P3        |
| `cluster-info` output                                                    | different   | ours prints name, links, debug line                                                   | P3        |
| `config use-context plain`                                               | shipped     | real navigation (exception 4); concept string differs only because it's a demo        |           |
| `get nodes` table and panel                                              | different   | ours `NAME STATUS ROLES AGE VERSION`; no `control-plane` row; no experience list view | P3        |
| `get pods -l skill=` table, panel, scene                                 | different   | ours: no skill panel view, no filter text                                             | P3, P4    |
| `get pods` / `get projects` table and panel                              | different   | ours `NAME READY STATUS RESTARTS AGE`; no projects list view                          | P3        |
| `top skills` table and panel                                             | different   | ours `NAME CATEGORY LEVEL USAGE` with bars; no skills view                            | P3        |
| `get certificates`, `describe certificate`                               | different   | ours: no list view, no select-first, other output                                     | P3        |
| `get achievements`, `describe achievement`                               | different   | ours: no list view, no pulses per award                                               | P3, P5    |
| `logs updates`, `get events`                                             | different   | ours: `date  title: summary`, events is a timeline table; no updates view, no pulses  | P3, P5    |
| `describe node / pod / component` one-liners and hints                   | different   | ours print full describe blocks                                                       | P3        |
| `apply -f contact.yaml`                                                  | different   | ours: other output and validation strings; real send stays                            | P3        |
| unknown command error                                                    | different   | ours `error: unknown command "<w>" for "kubectl"`                                     | P3        |
| `exec`, `exit`, `decode`, inside commands                                | shipped     | behind `podInterior`; their panel views shipped in P9a (#107)                         | P8, P9a   |
| `delete pod`                                                             | missing     |                                                                                       | P10       |
| `chaos`                                                                  | missing     | flag `chaosMode` only                                                                 | P12       |
| `rollout restart`                                                        | missing     |                                                                                       | P13       |
| `scale`                                                                  | missing     |                                                                                       | P11       |
| ten two-line chips                                                       | different   | ours five one-line chips                                                              | P4        |
| `Step inside <slug>` scene button                                        | shipped     | (P9c, #191: top right, pods with a node)                                              | P9c       |
| `Skip boot`                                                              | shipped     | (P7: a button skip also prints the closing lines)                                     | P7        |
| pod panel buttons                                                        | partly      | Step inside (P9a, shipped), delete pod (P10), scale to 3 (P11)                        | P9 to P11 |
| skill chips as buttons                                                   | different   | ours are tags, not buttons                                                            | P3        |
| rows                                                                     | different   | ours are links with pills                                                             | P3        |
| list views (certs, awards, skills, projects, experience, updates, skill) | missing     |                                                                                       | P3        |
| home view text                                                           | different   | ours: title line, Status as a pill, Nodes and Pods as links, other hint               | P3        |
| node, pod, component, certificate, achievement views                     | different   | other fields and layout                                                               | P3        |
| contact view                                                             | different   | strings and layout                                                                    | P3        |
| panel paging                                                             | shipped     | (ours measures too; footer differs, see §3)                                           | P3        |
| legend six items                                                         | different   | ours: Running, Pending, Completed pills                                               | P4        |
| crumbs                                                                   | shipped     | inside a pod the concept's crumbs (P9a); phones get a Leave button                    | P4, P9a   |
| filter text                                                              | different   | ours `-l skill=<x>`                                                                   | P4        |
| floating label                                                           | different   | ours adds `on <node>`                                                                 | P4        |
| health pill                                                              | different   | ours `Ready` only                                                                     | P4, P12   |
| Esc                                                                      | shipped     | clears the filter, else home; inside a pod it runs `exit` (P9a)                       | P4, P9a   |
| node labels                                                              | different   | ours: two-line `SchedulingDisabled`; cert labels absent from chrome check             | P4        |
| packets route                                                            | different   | ours (#135) leave the object; concept leaves kubectl and adds a kubelet hop           | P5        |
| hop timing                                                               | different   | ours 180 to 400 ms by length; concept 420 ms per hop                                  | P5        |
| heartbeats                                                               | different   | ours every 5 s from every kubelet; concept 1.8 s, one random node                     | P5        |
| pulses                                                                   | different   | ours on packet arrival; concept on achievements and updates, hex rings                | P5        |
| camera home, FOV, limits                                                 | different   | FOV 38 shipped; ours fit-to-box home, 0.5x to 1.6x zoom, 80 degrees                   | P5        |
| glide                                                                    | different   | ours ease in-out 900 ms, focus 0.8x/0.6x of home; concept ease-out, fixed distances   | P5        |
| hover lift, selected lift, crash shake                                   | different   | ours scale on selection                                                               | P5, P12   |
| click on nothing                                                         | different   | ours runs `cluster-info` and homes                                                    | P5        |
| double click enters a pod                                                | shipped     | (P9c, #191: 350 ms, about the same spot, keeps the first click's pod)                 | P9c       |
| Space pages the terminal                                                 | shipped     | (P2: anywhere but a control, so Space still presses buttons)                          | P2        |
| Up/Down history                                                          | shipped     | (plus Tab completion, an extra)                                                       |           |
| boot                                                                     | shipped     | (P7: once per session; phones rise with no lines)                                     | P7        |
| pod interior scene                                                       | shipped     | the 2D room (#190) and the 3D room (#191; phones drop the slug from tags)             | P9b, P9c  |
| unscheduled pods float and bob                                           | different   | ours: a still row by the scheduler                                                    | P5        |
| keyboard object list                                                     | extra, kept | the concept has no keyboard path into the scene (AA)                                  |           |
| `personal` node                                                          | extra, kept | exception 1                                                                           |           |

## 5. Extras we ship that the concept lacks

Tab completion, `version`, `port-forward`, `get all`, `get cs`, `get experience`, `get pods -n kube-system`,
`-o wide|yaml|name`, `logs updates -f`, Ctrl+L, Ctrl+C, `?run=` deep links, Copy link, the Home button,
the stage header row, `Open to work` in the top bar, Resume, the panel footer. Decided in §8.

## 6. AA conflicts and minimal fixes

Contrast measured with the WCAG formula on `--bg`, `--surface`, `--surface-2`, and the stage. Every
concept text color passes 4.5:1 on every surface (`--muted` lowest at 6.54 on `--surface-2`; `--bad`
4.81; `--accent` as text 4.27 on `--surface-2`, but the concept never sets text in `--accent`). The
conflicts:

| Conflict                                                                            | Measured              | Minimal fix (P1 unless noted)                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| White on the primary fill `#3d7bff` (Contact, Step inside, Decode, kubectl apply)   | 3.84:1                | Fill primary buttons with `#3870e8` (4.52:1), the nearest darker shade on the same hue; hover keeps `#2f6aea` (4.80). `--accent` stays `#3d7bff` for the mark, bars, and borders.                                                                                                                                    |
| `--line-2` `#33435c` as a control boundary                                          | 1.93 (bg), 1.78, 1.63 | WCAG 1.4.11 needs 3:1 only where the boundary is what identifies the control. Text buttons and chips are identified by their text, so they keep `#33435c`. Inputs (terminal, contact form) need it: `#606c80` (3.64, 3.35, 3.08), the least lightening that passes on all surfaces. Decided in §8.                   |
| `.btn` 36px, pager 32px, chips 40px, skill chips and rows about 20px, crumbs inline | below 44px            | Keep the drawn size; give each a 44px hit area with a transparent `::after` (or padding with a negative margin) where the gap allows; where hit areas would overlap (skill chips, rows, crumbs), raise the row gap just enough that they don't (a few px). Chips go from 40 to 44px min height (P4), barely visible. |
| 11px and 10.5px text (labels, legend, chips' second line)                           |                       | WCAG AA has no size minimum, and these colors pass 4.5:1. Sizes in rem so 200% zoom works (1.4.4); no change.                                                                                                                                                                                                        |
| Input at 14px                                                                       |                       | iOS zooms on focus under 16px: 16px only under `(pointer: coarse)` (P2, P6).                                                                                                                                                                                                                                         |
| `--muted` text on `.chip:hover` `--cfg`                                             | 6.99+                 | none needed                                                                                                                                                                                                                                                                                                          |
| `:focus-visible` 2px `--accent-soft`                                                | 7.84+                 | none needed                                                                                                                                                                                                                                                                                                          |

## 7. Planned PRs

Each has one issue (acceptance criteria from the inventory; #105, #106, and #107 gained the concept's criteria as comments). P1 to P9 in "Stage 4 — 3D cluster"; P10 to
P13 in "Stage 6 — Game layer" (§8), behind `chaosMode`, with their chips and panel buttons
hidden until they ship.

| PR         | Scope                                                                                                                                                                                        | Main files                                                                                                            |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| P1 (#146)  | Tokens: concept palette, `--cfg`, `--sec`, `--gold`, pills, scene colors, AA fixes in §6                                                                                                     | `src/styles/tokens.css`, `tokens.test.ts`, `global.css`, `scene3d/palette.ts`, `ui/recipes.ts`                        |
| P2 (#147)  | Terminal and proportions: full-width terminal, 360px aside, 120px output with the concept's paging line, prompt row, top bar, body type                                                      | `pages/index.astro`, `global.css`, `terminal/Terminal.tsx`, `TerminalInput.tsx`, `usePager.ts`, `layout/TopBar.astro` |
| P3 (#148)  | Panel content and command output: every view in inventory §3, the outputs in §1 for commands we have, `about`, optional `kubectl`, help, unknown error. Split in two if over about 500 lines | `lib/commands/*`, `lib/parser/parse.ts`, `cluster/DetailPanel.tsx`, `ContactManifest.tsx`                             |
| P4 (#149)  | Chips, legend, crumbs: ten two-line chips, six-item legend, crumbs, filter text, floating label, health pill, Esc, labels, stage header removed                                              | `TerminalDock.astro`, `ClusterStage.astro`, `lib/scene/crumbs.ts`, `scene3d/Crumbs.tsx`, `Labels.tsx`, `map-sync.ts`  |
| P5 (#150)  | Scene motion: packet route and timing, heartbeats, pulses, camera home and glide, lifts, bobbing, click on nothing                                                                           | `lib/scene/packets.ts`, `scene3d/packets.ts`, `camera.ts`, `motion.ts`, `adapter.ts`                                  |
| P6 (#151)  | Replaced by ADR 0008: small desktop windows (#174), then the full-screen 3D phone view (#151)                                                                                                | `pages/index.astro`, `BottomSheet.astro`, `ClusterMap.astro`, `global.css`                                            |
| P7         | The boot (#105)                                                                                                                                                                              | `scene3d/boot.ts`, `lib/scene/boot.ts`, `Terminal.tsx`                                                                |
| P8         | Interior commands (#106): `exec`, `exit`, `decode`, inside get/describe                                                                                                                      | `lib/commands/exec.ts`, `get.ts`, `describe.ts`, `lib/state/scene.ts`                                                 |
| P9         | Interior scene (#107): the room, Step inside, double click, crumbs, Esc                                                                                                                      | `scene3d/interior.ts`, `DetailPanel.tsx`, `Crumbs.tsx`                                                                |
| P10 (#152) | `delete pod` and rescheduling                                                                                                                                                                | `lib/commands/delete.ts`, `adapter.ts`                                                                                |
| P11 (#153) | `scale` and replicas                                                                                                                                                                         | `lib/commands/scale.ts`, `lib/scene/layout.ts`, `adapter.ts`                                                          |
| P12 (#154) | `chaos` and CrashLoopBackOff                                                                                                                                                                 | `lib/commands/chaos.ts`, `lib/state/`, `TopBar.astro`                                                                 |
| P13 (#155) | `rollout restart`                                                                                                                                                                            | `lib/commands/rollout.ts`, `adapter.ts`                                                                               |

#108 (tiers, fallbacks) and #109 (audit, side-by-side) stay after P9.

## 8. Decisions (2026-12-01)

I answered the open questions after the first review of this audit; ADR 0007 exceptions 6 to 8 record
the ones that differ from the concept.

1. **Resume stays** in the top bar (SPEC §4's always-visible control), and the view switch
   keeps its symbol (2026-12-03; P2 had dropped it). These are the only top bar differences.
2. **Drop the chrome the concept lacks:** the Home button, the stage header row, the top bar's `Open to
work` pill, Copy link, and the panel's version footer (About, Esc, and the crumb go home; the address
   bar has the `?run=` URL; the version is in the top bar).
3. **Extra commands keep working** (§5), but `help` prints the concept's five lines exactly, and tables
   use the concept's columns (no AGE in `get pods` and `get nodes`).
4. **Borders:** text buttons and chips keep `#33435c` (1.4.11 allows it: their text identifies them);
   inputs use `#606c80`.
5. **Game commands** (P10 to P13) stay in Stage 6, behind `chaosMode`.
6. **The boot is skipped on repeat visits** within a session (`sessionStorage`).
7. **Packets follow real Kubernetes per command** (table below), not the concept's single route or #135's.
8. **The control plane gets a kubelet** (on its back rim, like the nodes' kubelets, no label). Cordoned
   nodes keep a fainter heartbeat. `rollout restart` surges: the new pod runs before the old one stops.
   `delete pod` on a cordoned node keeps the concept's error (a game simplification: the replacement
   would have to land on another org).
9. **Node spots and motion** (2026-12-03, #150): nodes stand where the concept puts them and `personal`
   takes the free spot at the back left. ADR 0007 exception 9 lists the motion differences.

### Packet routes (P5 #150, and P8, P10 to P13 for their commands)

kubectl is the ground under the bottom middle of the current view, toward the terminal (#135's fix for a
fixed spot looking random after a glide). "Read" means kubectl, apiserver, etcd, apiserver, kubectl;
when the reply lands, the object the command names (if any) pulses.

| Command                                                                                                            | Route                                                                                                                                                                                                                                       | Why                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `get` nodes, pods, projects, `-l skill=`, certificates, achievements, events, experience, all, `-o wide/yaml/name` | read                                                                                                                                                                                                                                        | A list or get; these objects live in etcd.                                                                                                     |
| `describe node/pod/certificate/achievement`, `describe pod <component> -n kube-system`                             | read; the target pulses                                                                                                                                                                                                                     | A describe is a get plus an events list; no kubelet.                                                                                           |
| `about`, `cluster-info`                                                                                            | read                                                                                                                                                                                                                                        | Lists the Services in `kube-system`.                                                                                                           |
| `get cs`                                                                                                           | kubectl, apiserver, then scheduler, controller-manager, and etcd in parallel, back to the apiserver, kubectl                                                                                                                                | The apiserver health-checks each one.                                                                                                          |
| `version`                                                                                                          | kubectl, apiserver, kubectl                                                                                                                                                                                                                 | `/version` is answered by the apiserver alone.                                                                                                 |
| `top skills`                                                                                                       | kubectl, apiserver, kubectl                                                                                                                                                                                                                 | Metrics come from the metrics API, not etcd (we don't draw a metrics-server).                                                                  |
| `logs updates`                                                                                                     | kubectl, apiserver, control-plane kubelet, apiserver, kubectl                                                                                                                                                                               | `logs` always goes through the kubelet of the pod's node; updates live on the control plane. The concept's per-node pulses stay as decoration. |
| `logs updates -f`                                                                                                  | the same, then one dot kubelet, apiserver, kubectl per streamed line                                                                                                                                                                        | A stream.                                                                                                                                      |
| `exec -it <pod> -- sh`                                                                                             | kubectl, apiserver, the pod's kubelet, and back, then the dive                                                                                                                                                                              | The real exec path. An unscheduled pod: kubectl, apiserver, kubectl, with `error: pod does not have a host assigned`.                          |
| `exit`, inside commands, `decode`                                                                                  | none                                                                                                                                                                                                                                        | The cluster is hidden inside a pod.                                                                                                            |
| `apply -f contact.yaml` (submit)                                                                                   | read's path as a write                                                                                                                                                                                                                      | Stored through the apiserver.                                                                                                                  |
| `apply` failing validation                                                                                         | kubectl, apiserver, kubectl                                                                                                                                                                                                                 | Rejected before etcd.                                                                                                                          |
| `delete pod`                                                                                                       | 1. kubectl, apiserver, etcd, kubectl; 2. apiserver, kubelet (stops it), apiserver; 3. apiserver, controller-manager, apiserver, etcd (new pod); 4. apiserver, scheduler, apiserver, etcd (bind); 5. apiserver, kubelet, apiserver (Running) | Controllers watch the apiserver and write back through it.                                                                                     |
| `scale`                                                                                                            | kubectl, apiserver, etcd, then steps 3 to 5 per new replica; down: apiserver, kubelet for the newest                                                                                                                                        |                                                                                                                                                |
| `rollout restart`                                                                                                  | kubectl, apiserver, etcd; steps 3 to 5 for the new pod; then step 2 for the old one                                                                                                                                                         | A rolling update with one replica surges first.                                                                                                |
| `chaos start`                                                                                                      | kubectl, apiserver, etcd; then the pod's kubelet, apiserver (the crash report)                                                                                                                                                              | The kubelet reports CrashLoopBackOff.                                                                                                          |
| heartbeats                                                                                                         | every kubelet (control plane included; cordoned fainter) to the apiserver, slow and staggered                                                                                                                                               | Lease renewals.                                                                                                                                |
| `help`, `clear`, `config use-context`, Tab completion, unknown verbs, parse errors                                 | none                                                                                                                                                                                                                                        | Local to kubectl.                                                                                                                              |
| `port-forward github/linkedin`                                                                                     | none                                                                                                                                                                                                                                        | No pod behind those links; it opens a tab.                                                                                                     |

## 9. Side-by-side at the end of Stage 4 (#109, 2026-12-08)

The concept and `main` plus this PR's fix, both at 1280x800 and 1024x700, reduced motion, after the boot.
The layout, palette, type, scene, legend, crumbs, panel, terminal, and chips match. What still differs:

**Deliberate, for AA (ADR 0007 rule 2; measured in §6):**

| Difference                                                                                            | Why                                       |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Primary buttons filled `#3870e8`, not `#3d7bff`                                                       | white text at 4.52:1, not 3.84:1 (1.4.3)  |
| The prompt's border `#606c80`, not `#33435c`; it stands 44px tall                                     | 3:1 for an input's edge (1.4.11); 2.5.8   |
| 44px hit areas on buttons, chips, the pager, rows, and crumbs (drawn sizes unchanged)                 | 2.5.8 and SPEC's 44px touch rule          |
| The prompt is 16px on a coarse pointer                                                                | iOS zooms into inputs under 16px          |
| A keyboard object list beside the scene                                                               | the concept has no keyboard path (2.1.1)  |
| Visible focus rings (`--accent-soft`, 7.84:1 or more)                                                 | 2.4.7                                     |
| Reduced motion skips the boot, glides, packets, and idle motion                                       | 2.3.3                                     |
| Notices (2D fallback, lost context, slow scene) go to the live region                                 | 4.1.3                                     |
| 2D map links name their hint: `pod asktrace, Go, Python, ...`, `node mumbai, SchedulingDisabled, ...` | the visible words are in the name (2.5.3) |

**Decided earlier (ADR 0007 exceptions, §5, §8):** the `personal` node (so `4 Ready`), Resume and the
view switch's symbol in the top bar, eight chips (Break something and Self-heal wait for Stage 6's
`chaosMode`), no `concept, not final UI` tag, and the extra commands.

**Content, not design:** the about panel adds GitHub and LinkedIn rows, and `cluster-info` prints the
site's address and my one-line summary. No project is pending, so there's no `unscheduled` group. The
scene's label priorities show `apiserver`, `controller-manager`, and `CKA issued` where the concept's
fixed camera showed `etcd`, `scheduler`, and `CKAD in-progress`. The ground's tone matches by eye at both
sizes (not measured).
