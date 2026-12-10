# Stage 6: Game layer design

Spec: SPEC §8 (Game layer), §11 (Stage 6), §5 (scene-only flair, ADR 0002), §7 (Commands), §10b;
the [behavior inventory](concept-behavior-inventory.md) §1 and §6 (the spec for every game output line);
the [gap audit](concept-gap-audit.md) P10 to P13. Plan: [`stage-6.md`](stage-6.md).

## 1. Intent

The concept's game commands make the cluster feel alive: break a pod, watch Kubernetes fix it, scale a
deployment and see the replicas land. They show that I understand how a cluster heals itself, in a way a
recruiter can poke at. Badges, the explored % and a few easter eggs reward looking around. The content
is the point; the game is the garnish (SPEC §8).

- **Goals:** `delete pod`, `chaos start`, `rollout restart`, and `scale` exactly as the concept does
  them (output, tones, states, packets, timings); badges and "cluster explored: N%" that persist; six
  easter eggs; GoatCounter page views and command events.
- **Non-goals:** game state that survives a reload (only badges and the explored list persist); missions,
  XP, ranks, and timed incidents (Stages 9 and 10); sound.
- **Anti-goals:** anything that hides or delays the content (a visitor who never plays must not notice
  a cost); flair in the chrome (no glow, no confetti, no toast); output that doesn't read as real
  `kubectl`; sending what a visitor typed to anyone.

## 2. Decisions (2026-12-10, from my answers)

1. **Split:** 6a state and `delete pod`, 6b `chaos start` and `rollout restart`, 6c `scale`, 6d badges
   and explored %, 6e easter eggs, 6f GoatCounter, 6g sign-off. One PR per task.
2. **Scene budget:** raise `sceneBytes` by about 3 KB in total, in the PRs that need it, each to the
   measured size plus 1 KB, with the reason in `budgets.json`'s `$comment`. No second scene chunk.
3. **Badges** show in a `get badges` table and its panel list; an unlock prints one terminal line. The
   explored % is one mono line at the bottom of the about view. Nothing new in the top bar.
4. **Explored %** counts content views only (§6.2); game commands don't count.
5. **Easter eggs:** I approve the drafts in §7 before 6e starts.
6. **GoatCounter** stays in Stage 6 as 6f, blocked until I create the account and the site code. If it
   isn't ready when 6e merges, 6f moves to Stage 7 and 6g goes ahead without it.
7. **Badges:** exactly SPEC's four.
8. **Resets:** pod states, replicas, and chaos reset on reload and on leaving `/`. Badges and the
   explored list persist in `localStorage`.

## 3. Architecture

- **Game state** is a runtime overlay on the static snapshot, in `src/lib/game/` (pure, no DOM) with
  its store in `src/lib/state/game.ts`. Per pod: a phase override (`ContainerCreating`, `Terminating`,
  `CrashLoopBackOff`, or the snapshot's own phase) and a size target (1 or 0.05). Per original pod: its
  replicas (`<slug>-r2` to `<slug>-r4`). `get`, `describe`, the panel, both maps, and the health pill
  read the snapshot through one function, `withGame(snapshot, game)`, so nothing else learns about the
  overlay. This needs an ADR (0011): the snapshot stops being the only source of pod state.
- **Sequences:** a game command returns its first lines and a `game` action. A sequencer in
  `lib/state/game.ts` plays the action as a list of timed steps built by a pure function in `lib/game/`
  (set phase, set size, send a route, wait, print the final lines). Unit tests assert the step list;
  the sequencer only runs it. Under reduced motion every wait is 0 and no packets are sent, so the
  final state and every line land at once (SPEC §5).
- **Ordering** (my call after the builder check): a sequence plays outside the run queue, so commands
  typed during it run at once (the visitor keeps reading while a pod heals). A game command that arrives
  while a sequence plays waits for it, and so does anything typed after that command: typed order always
  holds, and two sequences never fight over one pod.
- **Screen steps:** a sequence's "select", "glide", and "panel refresh" steps apply only while the
  visitor's selection is still the one the command set; once they open something else, the sequence
  keeps changing pod state and prints its final lines, but leaves the panel and camera alone. The final lines print as a new terminal entry with no echo line, so they show on
  the desk layout even if another result came in between, and `aria-live` announces them once.
- **Lazy game chunk:** the four game commands, the easter eggs, and `get badges` load in one lazy chunk
  on the first game verb, through one loader (Vite adds preload bytes per call site, as with the
  interior). The island keeps the game verb names, the store, `withGame`, the sequencer, and the
  explored tracker.
- **Budgets** (my call): the game chunk gets its own key, `gameBytes`, set to its measured size plus
  10% (as `roomBytes`). `islandBytes`, `startupBytes`, and `pages["index.html"]` are re-baselined to the
  measured size plus 10% in the PR that crosses them, as #143 and #106 did, with the reason in the
  `$comment`. `sceneBytes` follows decision 2.
- **Seeded randomness:** `lib/game/random.ts` is a small seeded generator (mulberry32). `chaos start`
  sorts its candidates by slug and takes `floor(rng() * n)`. Production seeds from the clock. Unit
  tests pass a generator; the fixtures build exposes `window.__game.seed(n)` and `__game.state()` (no
  hook in production, like `__scene3d`).
- **Flag:** everything sits behind `chaosMode`. Off: the game verbs are unknown commands, the two chips
  and the panel buttons stay hidden, the pill stays fixed, no badge or explored line shows, nothing is
  stored. GoatCounter gets its own flag, `analytics`. CI's dashboard build turns on
  `fixtures,chaosMode`; the production e2e build keeps both off, which proves the gate.

## 4. Game commands (output from inventory §1 and §6, exactly)

Tones: ok green, warn amber, bad red, cmd muted. "Ready node" means a node that isn't cordoned
(`SchedulingDisabled`); unscheduled pods have no node.

| Command                                                            | First lines                                                                                        | Final lines                                                                                                                                 | Errors                                                                                              |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `delete pod <slug>`                                                | `pod "<slug>" deleted` (warn); `controller-manager: replicaset wants 1, has 0` (cmd)               | `pod "<slug>" deleted` (warn); `<slug>   Terminating > ContainerCreating > Running` (ok); `the controller recreated it: self-healing` (cmd) | Unscheduled or cordoned: `error: only pods on Ready nodes can be recreated here` (bad)              |
| `chaos ...` (any args)                                             | `chaos: <slug> is in CrashLoopBackOff` (bad); `hint: kubectl rollout restart deploy/<slug>` (warn) | none                                                                                                                                        | No candidate left: `chaos: every pod is already failing` (bad, my wording, the concept has no case) |
| `rollout restart deploy/<slug>` (or bare `<slug>`; originals only) | `deployment.apps/<slug> restarted` (ok)                                                            | that line again; `<slug>   1/1   Running` (ok); `badge unlocked: survived chaos` (warn)                                                     | Not found or unscheduled: `Error from server (NotFound): deployments.apps "<slug>" not found` (bad) |
| `scale deploy/<slug> --replicas=<n>`                               | `deployment.apps/<slug> scaled to <n>` (ok)                                                        | none                                                                                                                                        | Bad target or n outside 1..4: `error: try scale deploy/<pod on a Ready node> --replicas=1..4` (bad) |

**Sequences** (timings from the concept; `HOP_MS` 420 per packet hop as today):

- **Delete:** select the pod; Terminating (red), shrink to 5%; packets apiserver > controller-manager >
  apiserver, then apiserver > scheduler > apiserver, then apiserver > `kubelet/<node>`, each waiting for
  the last; grow back as ContainerCreating (amber); 900 ms; Running (green, even if it was Completed);
  panel refresh; final lines.
- **Chaos:** pick (seeded) a pod on a Ready node that isn't already failing; CrashLoopBackOff (red,
  shaking); the pill turns `1 pod failing` (`<n> pods failing` for more); `get pods` shows `0/1`;
  select it with a glide; first lines. Clones are candidates too; for a clone the hint names its
  original (`rollout restart deploy/<original>`), as a real replica belongs to its deployment (my call).
- **Rollout restart:** first line; select; Terminating, shrink; one packet apiserver > controller-manager
  > apiserver > scheduler > apiserver > kubelet; grow, ContainerCreating, 800 ms, Running; pill back to
  > `All pods healthy` when nothing else fails; panel refresh; final lines. It restarts the original and
  > every clone of it together. The badge line prints on every restart (concept), so any restart unlocks
  > `survived-chaos` and `get badges` always agrees with what printed (my call).
- **Scale up:** per new replica, a request then a packet apiserver > scheduler > apiserver > kubelet, then
  `<slug>-r<i>` appears in the node's next free slot as ContainerCreating, Running after 700 ms. A node
  holds at most 12 pods; past that, scaling stops adding (the output still says `scaled to <n>`, as the
  concept). **Scale down** removes the newest clones. Then select the node (glide) with the node panel.
- **Clones:** `get pods` lists them (after their original); their panel is the original's, with no Step
  inside, `delete pod`, or `scale to 3` button; `exec` into one prints
  `error: replicas share the same insides, step into the original pod` (bad). `delete pod <clone>` and
  chaos work on them like any pod. Clones never move existing pods: slots are laid out for
  `max(12, count)` so adding up to 12 changes nothing else.
- **`get pods` READY:** `0/1` for CrashLoopBackOff, Terminating, and ContainerCreating; `1/1` otherwise.
  The STATUS column shows the overlay phase.

## 5. Where it shows (states per size)

|               | Phone (under 768)                                                                     | Tablet (768 to 1023)    | Desktop (1024 and up)   |
| ------------- | ------------------------------------------------------------------------------------- | ----------------------- | ----------------------- |
| Chips         | Break something and Self-heal join the chip row (ten, as the concept)                 | same                    | same                    |
| Output        | the window over the map opens with the result; final lines replace it when they print | terminal, latest result | terminal, latest result |
| Pod states    | 3D (or 2D) pod color, size, shake                                                     | same                    | same                    |
| Health pill   | hidden (as today); the pod's color and the window say it                              | shown                   | shown                   |
| Panel buttons | `delete pod` and `scale to 3` under Step inside in the pod window, 44px targets       | pod panel               | pod panel               |
| Badges        | `get badges` from the explored line's link                                            | same                    | same                    |

- **Pod colors** come from the existing tokens: Running `--status-running`, ContainerCreating and
  Pending `--status-pending`, Terminating and CrashLoopBackOff `--status-failed`, Completed
  `--status-completed` (`--scene-*` equivalents in the scene). Color is never the only signal: the
  phase is always in the terminal line, `get pods`, the panel, the floating label, and the keyboard
  object list (`aria-label` gains the phase).
- **Motion:** shrink and grow ease toward their target (inventory §4); the crash shake is a small x
  jitter in `adapter.step` and a CSS keyframe on the 2D map, both only with motion allowed. The pill's
  color changes without animation (chrome, SPEC §5).
- **Health pill:** `TopBar.astro` gets a tiny module script that subscribes to the game store and sets
  the text and a `data-health` attribute (ok and bad pill tokens). Not a live region; the terminal line
  already announces the failure.
- **2D map:** `map-sync.ts` also subscribes to the game store: it sets `data-phase` and a scale on pods,
  and adds or removes clone circles at the positions `lib/scene/layout.ts` gives.
- **Panel buttons** (concept: pod view `delete pod`, `scale to 3`): RunLinks like Step inside, shown only
  with `chaosMode`, keyboard reachable, visible focus, 44px hit areas. No confirm dialog: the action
  heals itself, which is the joke, and every step is announced.

## 6. Badges and explored %

### 6.1 Badges

| Name (`get badges` NAME) | Unlocks when                                                              | Line printed once                            |
| ------------------------ | ------------------------------------------------------------------------- | -------------------------------------------- |
| `first-command`          | any command runs (a chip counts)                                          | `badge unlocked: first command` (warn)       |
| `all-nodes`              | every node's detail has been viewed (`describe node` or a node click)     | `badge unlocked: viewed all nodes` (warn)    |
| `survived-chaos`         | any `rollout restart` runs (the concept prints the line on every restart) | (the restart's own concept line, every time) |
| `easter-egg`             | any easter egg runs                                                       | `badge unlocked: found an easter egg` (warn) |

`get badges` (also `get badge`, `get badges.game`):

```
NAME             STATUS     HINT
first-command    Unlocked   run any command
all-nodes        Locked     describe every node
survived-chaos   Locked     restart a deployment
easter-egg       Locked     not every command is kubectl
cluster explored: 42%
```

STATUS is ok for Unlocked, muted for Locked; the panel shows the same as a list view (`badges`). The
unlock line prints after the command's own output, in the same entry. `first-command` unlocks on the
first command, so a new visitor sees it once.

### 6.2 Explored %

`seen / total`, rounded down, from one set of keys: every node (`node/<name>`), every original pod
(`pod/<slug>`), every certificate and achievement, `updates` (`logs updates` or `get events`), and
`interior` (stepping inside any pod). A key is seen when its detail opens in the panel by any route
(command, click, chip, deep link). Lists don't mark their items. The about view's last line is
`cluster explored: 42%  get badges` with `get badges` as a RunLink (12px mono, `--text-muted`, AA on
`--surface-1`). At 100% it reads `cluster explored: 100%`.

### 6.3 Storage

One key, `roarceus.game.v1`: `{"badges": [...], "seen": [...]}`. Every read and write is in try/catch
(private mode, a full quota, a disabled store); on any failure the game works for the visit and stores
nothing. Bad JSON, unknown badge names, and keys for content that no longer exists are dropped on read.
No timestamps, nothing about the visitor. Writes happen only on a change.

## 7. Easter eggs (drafts for my approval before 6e)

Each unlocks `easter-egg`; none sends packets; all are hidden from `help` and completion.

| Input                         | Output                                                                                                                                                                                                               |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sudo <anything>`             | `Error from server (Forbidden): sudo is not a verb here. RBAC already trusts you, try it without sudo.` (warn)                                                                                                       |
| `rm -rf /` (and `rm -rf /*`)  | `Error from server (Forbidden): admission webhook "no-rm-rf.cluster.local" denied the request: nice try` (bad)                                                                                                       |
| `get secrets` (outside a pod) | `Error from server (Forbidden): secrets is forbidden: User "visitor" cannot list resource "secrets" in API group "" in the namespace "default"` (bad); `hint: step inside a pod, its secrets are open to you` (warn) |
| `vim`, `vi`, `nano`           | `vim: not installed in this image. You are safe, no :q! needed.` (warn)                                                                                                                                              |
| `k9s`                         | `k9s: no TTY here. Click around the cluster instead, it is the same idea.` (warn)                                                                                                                                    |
| `whoami`, `auth whoami`       | table `ATTRIBUTE VALUE`, `Username visitor`, `Groups [system:authenticated curious-people]`                                                                                                                          |

## 8. GoatCounter (6f)

No third-party script. A page view and each known command send one GET to
`https://<site code>.goatcounter.com/count` (an image request, `navigator.sendBeacon` where it works),
so the CSP gains only that origin in `img-src` and `connect-src`. Events carry the verb and resource
only (`cmd/get-pods`, `cmd/delete-pod`), never names, flags, or anything typed; unknown commands send
`cmd/unknown`. Nothing is sent from previews, the fixtures build, or with the flag off. The site code
lives in `src/config/site.ts` (public). The README's manual setup gains the account step. This is a new
external endpoint: approving this design approves it (CLAUDE.md Security).

## 9. Accessibility and review (UI UX Pro Max checklist)

- Color is never alone (§5). New text pairs use existing AA tokens only.
- Reduced motion: no shrink, grow, shake, or packets; same lines, same final state.
- Input never blocks during a sequence; Esc and other commands still work.
- Every new control is a real button or link with a 44px hit area and the shared focus ring.
- `aria-live` announces the first lines and the final lines; unlock lines are part of an entry, not a
  toast. Badges aren't a modal or an overlay.
- No layout shift: the explored line reserves its row in the about view; the pill's width is set by its
  longest text (`1 pod failing` vs `All pods healthy`).
- axe runs on `/` with the game mid-sequence and after it, motion on and off, at 320, 768, 1280.

## 10. Testing

- **Unit (TDD):** `lib/game/` (overlay, `withGame`, step lists per command, rng, candidate pick,
  explored math, storage parse and write with a throwing store), each game command's output and errors,
  `get pods` READY and STATUS with the overlay, easter eggs, `get badges`.
- **Component:** the panel's game buttons with the flag on and off; the about view's explored line.
- **E2e (`@dashboard`, flags `fixtures,chaosMode`):** each command's flow at 1280x800 and 1024x700, plus
  320 and 768 for the chips, the window, and the buttons; reduced motion lands at once; a seeded
  `chaos start` picks a known pod; a reload resets pods and keeps badges; with storage throwing, the
  game still works. Phases are read through `__game.state()` and the terminal, not pixels.
- **Production build e2e:** the game verbs are unknown and the chips hidden (the gate).
- **Screenshots:** concept vs site at 1280x800 and 1024x700 in each command PR, listing any deliberate
  difference.

## 11. Left to the builder

The exact step list shape, where `withGame` is applied in each command, the shrink and grow easing,
the shake's amplitude and period (small, readable, under the concept's look), the clone circle markup on
the 2D map, and how the sequencer cancels on leaving `/`.
