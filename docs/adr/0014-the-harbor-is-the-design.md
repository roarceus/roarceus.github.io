# 0014. The harbor is the design

- **Status:** accepted
- **Date:** 2026-12-16
- **Deciders:** Sohan Patil

## Context

[ADR 0007](0007-concept-is-the-design.md) made the first concept the design: a dashboard with the 3D cluster in one
pane, a details panel beside it, and a terminal under it. It works, but it looks like a tool with a 3D picture in it.
Before 1.0.0 I want visitors to feel dropped into a cluster (SPEC §11, Stage 8).

We compared directions, built a clickable concept of the one I picked, and I approved it on 2026-12-16:
`docs/concepts/harbor-concept.html` (issue #300, PR #301).

## Decision

**The harbor concept is the design.** The cluster is a harbor at dusk that fills the screen. Islands are nodes,
containers are pods, a lighthouse island is the control plane, and the visitor has a ship. The details and the
terminal float over it and fold away. Where an older concept, design doc, ADR, or SPEC text differs in look or
layout, the harbor wins. What differs today is in the [gap audit](../plans/harbor-gap-audit.md), and the choices
behind it are in the [Stage 8 design](../plans/stage-8-design.md).

This supersedes ADR 0007, and changes parts of others:

- **[ADR 0002](0002-design-direction-tool-and-game.md):** the accent is orange, not blue. The scene no longer has to
  look like Mini Metro. The chrome still has no glow. It may use one gradient: the shade behind the header, which
  keeps text readable over the scene.
- **[ADR 0005](0005-3d-cluster-one-screen.md):** one screen stays. The fixed three-pane grid goes.
- **[ADR 0008](0008-3d-at-every-size.md):** 3D at every size, the 900px breakpoint, and the phone page stay. The
  panel beside the scene becomes a floating card.
- **[ADR 0012](0012-self-heal-and-namespace-corner.md):** Self-heal stays. The namespace moves from the corner text
  into the crumbs.

These rules carry over from ADR 0007 or replace its exceptions:

1. **WCAG AA and 44px targets.** Where a concept value fails, we change only that value, as little as possible.
2. **Fake things are real here.** The version, the contact form, the plain view, and the arrival's events, which
   report the page's actual loading.
3. **Engineering rules stay.** three.js from npm, no CDN, no `innerHTML`, content through `lib/content`, base-path
   URLs, React. The concept's code is a picture to match, not code to paste.
4. **Our commands and their output stay** exactly as they are. The concept shortens some.
5. **Packets follow real Kubernetes, per command** (ADR 0007, exception 6). `kubectl` is the ship.
6. **The control plane has a kubelet, kubelets heartbeat in turn, and a cordoned node's kubelet still reports,
   fainter** (exceptions 7 and 9). Past islands show it as a dim light on a post. Since 2026-12-22 (#311) a small gull
   carries each one, with a green message, where a plain ball flew. It never ends, so it must not distract: one gull at a
   time, every 6.5 seconds, slow, and without a glow. Each node reports about every 45 seconds, not every 13.
7. **A node holds 12 pods:** seven on the ground, then five on a second level. My projects always stand on the ground.
   Extra replicas wait on their island's barge. This replaces exception 10.
8. **The arrival replaces the boot** (exception 8): once per session, skippable, never longer than the loading plus
   its own short flight, and none with reduced motion, `?run=`, or the flat map.
9. **Pause motion stays** (exception 11) and now covers the sea, the beam, and the ring too. When only those move, the
   scene draws at most 30 frames a second, or 60 while a heartbeat flies (changed 2026-12-22, #311): at 30 it looked
   choppy.
10. **No trademarks:** no Docker whale, no Kubernetes wheel (SPEC §5).
11. **The more recent job stands in front** (added 2026-12-18, #306). The concept has capgemini front right and
    mastercontrol back right. We swap them, in both arrangements: the places go to the live nodes by recency, front
    left, front right, then back right. Each place keeps the concept's pier. On wide screens the
    barges moved to the islands' outer sides, and the right islands' cranes are mirrored, so each crane reaches its
    barge (#308). Rule 15 replaces the places (2026-12-23); the crane's side still follows the barge.
12. **Visitors can steer the ship** (added 2026-12-21, #329). In the concept it only sails by itself. It stays an extra:
    it starts with a button or a click on the ship, nothing needs it, and its code loads only then. The camera stays
    behind the ship meanwhile, and `Dock` floats over the pier it means.
13. **The harbor lies in a bay** (added 2026-12-22, #339 to #341). The concept's sea has no edge. Ours has a shore all
    around, animals, and things to find. Past its opening the ship loses the cluster and is brought back. All of it is
    an extra, as the helm is, and loads after the harbor shows. The [bay design](../plans/stage-8-bay-design.md) has it.
14. **The lighthouse is brick red and white,** not teal, which got lost against the sea (2026-12-22, #339). Red keeps
    its meaning everywhere else: a failing pod.
15. **The islands stand around the lighthouse** (added 2026-12-23). The concept has them in rows behind each other, and home
    shows every node. Ours are bigger, each with a landmark beside its containers, never behind them, and stand by the kind of work (direction) and its age
    (distance), balanced but never mirrored. Home is a low view of the lighthouse island and the sunset, so it no longer
    shows every node: free look, scrolling out, the object list, and the commands do. From above, a dashed line groups them
    by `role`. The [islands design](../plans/stage-8-islands-design.md) has it. The 2D map has the concept's look and this
    order, closer together so its pods stay big enough to click (added 2026-12-25, #313).
16. **I stand at a booth on `personal`** (added 2026-12-23), drawn in the harbor's style, and hand out a postcard form, a short
    resume, and links. It's an addition: everything there can be reached without it, and `Contact` and `Resume` don't change.
17. **The harbor has sound, off by default** (added 2026-12-24, #350). The concept is silent. A visitor turns it on with one button
    and nothing is told by sound alone. It's made in code: no files, no new address, no dependency. The
    [sound design](../plans/stage-8-sound-design.md) has it.

18. **The harbor's controls are three small groups, and the header is two lines** (added 2026-12-25, #359). The concept has a
    terminal across the whole bottom with ten buttons, and a header with a tagline, a health pill, and the version. On the
    real page that hid much of the sea. A control now shows when it has something to do: the sections swap in where
    `Explore` was, never as a menu over the scene, and the pill, `Self-heal`, the color key, and `Show details` come and go.
    A line slides in under a button on hover, since a filled background got lost against the sea. `Take the helm`
    is always bright. The [Stage 8 plan](../plans/stage-8.md) (Task 12b) has the sizes.

## Alternatives considered

- **Keep the dashboard and restyle it:** cheapest, but the 3D stays a picture in a pane.
- **A cluster-first scene without the harbor, or a blend of both:** I tried mockups of each. The harbor was the one I
  wanted to click on.
- **A world you drive around in, like bruno-simon.com:** fun, but a recruiter would have to learn to drive before
  reading anything. The ship can be steered since #329, but nothing depends on it.
- **Build it behind a flag and switch once:** both scenes would ship to every visitor until then (design §3).

## Consequences

- The scene's parts are replaced one PR at a time on `main`. Each PR works by itself, but the look is mixed until the
  last one, so nothing is released between 0.8.2 and 0.9.0.
- The 3D download grows. I expect 165 to 180 KB against 159.5 KB today. Past 180,000 bytes we stop and decide.
  (2026-12-30: we did, several times. Stage 8 ends at 194,980 bytes with a limit of 195,000. The reason for each raise is in
  `.github/budgets.json`.)
- The scene never stands still by itself, so it uses more battery than today's. The cap on its frames, pausing
  in hidden tabs, and `Pause motion` limit that.
- `docs/concepts/cluster-3d-concept.html` and its audit stay as a record.
- Every UI PR is compared with the harbor concept side by side at 1280x800 and 375x812, and lists what differs.
