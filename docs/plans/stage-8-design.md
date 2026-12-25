# Stage 8: UI refresh design

_Written 2026-12-16. Status: approved 2026-12-16, with the concept and the plan._

Stage 8 gives the main page a new look and ships 0.9.0 (SPEC §11). No feature changes: every command, button, and
link we have today still works. The concept is `docs/concepts/harbor-concept.html` (PR #301): open it in a browser
and click it. [ADR 0014](../adr/0014-the-harbor-is-the-design.md) makes it the design, and the
[gap audit](harbor-gap-audit.md) lists what differs from the site today.

## 1. Intent

A visitor should feel dropped into a running cluster, not parked in front of a dashboard. The cluster is a harbor at
dusk: islands are nodes, containers are pods, a lighthouse island is the control plane, and the visitor has a ship.
It fills the screen, and everything else floats over it and folds away.

It still has to do the old job first: my name, what I do, `Plain view`, and `Resume` are readable within a second,
and an infrastructure engineer finds nothing on screen that Kubernetes wouldn't do.

**Anti-goals:** copying bruno-simon.com (it was an inspiration, nothing more); new features or commands; a ship you
drive (maybe Missions); making anyone wait for an animation; the Docker whale or the Kubernetes wheel (trademarks).

## 2. Decisions

From our talks on 2026-12-16:

1. **Landing.** The details and the terminal's output start folded. The tagline and `Open to work` sit under my name.
   Selecting something opens the details. Typing a command opens the terminal.
2. **Arrival.** You start inside a container on the ship. `pod/visitor` gets real events (Scheduled, Pulling, Pulled,
   Created, Started) as the real loading happens, then the doors open and the camera flies out. Once per session.
   `Skip` and Esc end it. Repeat visits, `?run=` links, reduced motion, and the flat map go straight in. Nothing is
   ever slowed down to make it last. It replaces today's boot.
3. **Color.** Orange is the visitor: the ship, the selection, the main button. Red, yellow, and green mean pod status
   and nothing else, so the lighthouse is cream and teal. (Since 2026-12-22 it's brick red: [bay design](stage-8-bay-design.md) §7.)
4. **Plain view.** The same clean page in the harbor's colors, with one still picture of the harbor on top. No 3D.
5. **Scale.** Seven containers stand on an island's ground, then five on a second level: 12 a node, today's limit. My
   own projects always stand on the ground. Extra replicas wait on that island's barge as `Pending`, oldest first.
6. **Always dusk.** One time of day, one set of colors.
7. **The ship** sails by itself to the island you select.

Calls I made while planning, to check when reviewing:

- **A run that only prints text opens the terminal**, whatever started it, when it has no details to show (`version`,
  Self-heal). Otherwise a chip could answer into a folded box. On phones the window shows it, as today.
- **Hide on the desk keeps the selection, and so does Close on a phone** (it cleared it until #329).
- **The namespace stays visible** (#260): crumbs read `sohan-cluster / projects / northeastern`, or `kube-system`
  for the control plane. At home the tagline has that place.
- **A chip shows only its name.** Its command moves to the tooltip and the terminal's echo.
- **When a container with another on top is deleted, the top one comes down**, then rises again as the new pod lands
  under it. My project never ends up on the second level.
- **The idle sea, beam, and gears draw at 30 frames a second at most.** Today the page stops drawing when nothing
  moves. This harbor always moves, so we cap what that costs. Anything you caused still runs at full speed.
- **A past island's kubelet is a dim light on a post.** The concept leaves it out, but that kubelet still reports.
- **The site's footer line leaves `/`**, and its privacy link moves to the about view.
- **Phones get no shadows**, as today.

## 3. Approaches

How to get from today's scene to the harbor:

1. **Replace the parts in place, one PR each (chosen).** The stores, commands, packet routes, picking, labels, the
   keyboard list, and the tests stay. First the colors and the layout, then the islands, containers, control plane,
   ship, room, and arrival swap in. Every PR leaves a complete, working site, and the tests keep covering it.
   The cost: between PRs the look is mixed.
2. Build the harbor beside the old scene behind a flag, and switch at the end. The live look changes once, but both
   scenes ship in the same files until then, every test needs both, and the last PR is huge.
3. Drop the concept's code in and wire it up. Fastest to see, but it's one untyped file with none of our tests,
   keyboard list, or fallbacks, so we would rewrite it anyway.

**No flag, and no release until the end.** Merging to `main` doesn't deploy; only merging the release PR does. So we
leave the release PR open until Task 14. If production breaks meanwhile, we roll back to `v0.8.2`, and a hotfix
either waits or goes out with the look as it stands. This is the one place the plan bends CLAUDE.md's flag rule, and
it can because each PR is complete.

## 4. The page

**Desk (900px and wider).** The scene fills the window. Over it:

| Place        | What                                                                                                                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Top left     | My name (26px, 32px from 1800px wide), role, then tagline and `Open to work`, or the crumbs when something is selected                                                                 |
| Top right    | Health, version, `Plain view`, `Resume`, `Contact` (orange)                                                                                                                            |
| Right        | The details card: 372px wide (420px from 1800px), 92px from the top, with `Hide`. It pages when long, as now                                                                           |
| Bottom       | One card: the output (124px, when open), the prompt with `Show terminal` or `Hide terminal`, and the ten buttons. `Step inside a pod`, `Break something`, and `Self-heal` are outlined |
| Above bottom | The legend on the left, `Pause motion` and `Show details` on the right                                                                                                                 |

The site's footer line moves off `/`: its links are in the plain view's footer, and the privacy link joins the about
view, so it stays one tap away. Under 560px high the page scrolls, as now (WCAG 1.4.10).

**Under 900px.** Only the harbor, the header, and one row of buttons that scrolls sideways. No prompt, output, legend,
or tagline. Details open in a window over the bottom, or on the right half in landscape. Nothing else scrolls. The
islands stand in two columns when the screen is upright.

**The scene centers itself in what the cards leave free.** Opening or folding a card slides the picture; it doesn't
zoom or jump.

## 5. The harbor

| In the cluster     | In the harbor                                                                                                     |
| ------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Node               | An island with a hex concrete yard, a tower crane, a pier, and its name in the water                              |
| Cordoned node      | A gray island further out, ringed by orange buoys, with no crane or pier                                          |
| Pod                | A container in its status color, always with its name on hover, focus, or selection                               |
| Replica            | The same container, on free ground first, then on the second level                                                |
| Pending replica    | A yellow container on the island's barge                                                                          |
| Failing pod        | A red container that smokes                                                                                       |
| kubelet            | A hut on the pier with a light that blinks in turn with the others (heartbeats)                                   |
| apiserver          | The lighthouse: every request goes through it                                                                     |
| etcd               | Three stacked tanks                                                                                               |
| scheduler          | A signal mast whose arrow spins when it places a pod                                                              |
| controller-manager | A ring that keeps turning: the control loop                                                                       |
| Certificates       | Gold flags by the lighthouse, half raised while in progress                                                       |
| Awards             | Gold flags on the island where I earned them                                                                      |
| kubectl            | Your ship. Requests leave it as a light                                                                           |
| Inside a pod       | The inside of a container: ConfigMap is a board, Secret a safe, Service a life ring, Events a logbook on a barrel |

**Requests follow real routes**, the ones we have (ADR 0007, exception 6). Only the end points move: `kubectl` is the
ship, and a kubelet is its hut. Strings of lights join the piers to the lighthouse. Nothing goes from one worker node
to another.

**Cranes follow the game's steps.** A pod's Terminating phase is a lift out, ContainerCreating a lift in. The steps
decide the timing, so the terminal's lines and the crane agree, and reduced motion jumps to the end.

**The flat map** (no WebGL2, a lost context, a slow machine, or no JavaScript) draws the same harbor from above, from
the same layout: islands, containers with a shifted second level, the lighthouse island, barges, the ship.

## 6. What it costs

Measured on 2026-12-16, gzipped, bundled with our rolldown:

| What                                         | Bytes   |
| -------------------------------------------- | ------- |
| three.js parts we need, alone                | 133,709 |
| The concept's whole scene, three.js included | 164,457 |
| Our scene today (limit 160,046)              | 159,545 |

The concept's number has no React labels, keyboard list, or fallbacks, and ours has those but none of the harbor. I
expect 165 to 180 KB at the end. Each scene PR sets the limit to what it measured plus 1 KB, with the reason in
`budgets.json`. **If a PR would pass 180,000 bytes, we stop and decide together.** The arrival and the container's
inside stay in their own files, loaded only when needed.

On the concept, an RTX 4050 ran about 144 fps with 100 to 131 draw calls. Slower machines and real phones are untested
until Task 13. The fallback to the flat map stays.

## 7. Accessibility

- Everything stays reachable without the mouse and without typing: the buttons, the keyboard list of objects, the
  names in the water.
- Every text color passes WCAG AA on the cards and, from screenshots, over the scene. Targets stay 44px.
- The folded cards are truly hidden, their buttons say `aria-expanded`, and output still reaches the live region.
- Reduced motion: no arrival, sailing, cranes, sea, beam, or lights. Every change lands at once.
- `Pause motion` stops all of it too (WCAG 2.2.2).

## 8. Out of scope

A drivable ship, missions, weather or a day cycle, light theme, new content, Dependabot triage, TypeScript 7.
Visual regression tests are decided in Stage 9. The ship you steer (#329), [the bay](stage-8-bay-design.md), and
[sound](stage-8-sound-design.md) (#350) came in later.

## 9. Tests

- **Unit:** layout, slots, settling, barges, insets, ship path, crane path, beacon timing, arrival rules.
- **Component:** details, terminal, and arrival overlay, folded and open.
- **E2e:** today's suites keep passing, updated where the layout changed, plus folding, stacking, barge, arrival, and
  the flat map. No test is dropped without a replacement for what it checked.
- **By eye, each UI PR:** the site beside the concept at 1280x800 and 375x812, and sizes from 320 to 2560.
