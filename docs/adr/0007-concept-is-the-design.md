# 0007. The concept is the design

- **Status:** superseded by [0014](0014-the-harbor-is-the-design.md), which keeps the exceptions that still apply
- **Date:** 2026-12-01
- **Deciders:** Sohan Patil

## Context

[ADR 0005](0005-3d-cluster-one-screen.md) made the 3D cluster the desktop view and pointed at the concept
([`docs/concepts/cluster-3d-concept.html`](../concepts/cluster-3d-concept.html)) as the look to port. Through
Stage 4 we treated it as a reference, not a spec: the Stage 2 tokens stayed (accent `#326ce5`, not the
concept's `#3d7bff`), the terminal kept its Stage 3 chips and output, the panel grew its own views, and the
plans moved the concept's game commands (`delete`, `scale`, `rollout`, `chaos`) to Stage 6. Side by side at
1280x800 the site reads as a different product: other colors, a narrower terminal beside the panel, five
one-line chips instead of ten two-line ones, a three-item legend, no list views in the panel.

On 2026-12-01 I decided the site must match the concept exactly.

## Decision

The concept file is the design. Where any earlier plan, design doc, or SPEC text differs from it, the
concept wins: UI, colors, typography, panel proportions, the full-width terminal, every command and its
output, every chip and button and what it does, and the features it shows that we haven't built yet (the
boot, the pod interior, `delete`, `scale`, `rollout`, `chaos`).

This supersedes the parts of the Stage 4 design ([`stage-4-design.md`](../plans/stage-4-design.md)), the
Stage 4 plan, and the Stage 5 and 6 scope in SPEC §11 that differ from the concept. What the concept does
is written down in [`concept-behavior-inventory.md`](../plans/concept-behavior-inventory.md); what we ship
today against it, and the PR that closes each gap, is in
[`concept-gap-audit.md`](../plans/concept-gap-audit.md).

Exceptions, and only these (6 to 8 were decided after review, the same day; 9 and 10 later):

1. **The `personal` node stays.** Side projects need a home, and it's already in the content model. It
   takes the free spot at the back left; the other nodes stand where the concept puts them.
2. **WCAG AA and 44px targets stay.** Where a concept value fails, we change only that value, by the
   smallest amount that passes, so the look holds (the audit lists each one).
3. _(Replaced 2026-12-04 by [ADR 0008](0008-3d-at-every-size.md).)_ **Phones get the concept's own stack** (scene, panel, terminal, top to bottom, as its 900px media query
   does) with the 2D map, not 3D. 3D stays at 1024x700 and up with WebGL2 (ADR 0005, ADR 0006).
4. **Things that are fake in the concept are real here:** the version is the build's version, the
   contact form sends, `config use-context plain` goes to `/plain/`, and fonts are self-hosted (the CSP
   stays `'self'`). The `concept, not final UI` tag is dropped.
5. **Engineering rules from CLAUDE.md and SPEC §3 stay:** plain three.js from npm (no CDN), no
   `innerHTML`, content read through `lib/content`, base-path URLs, flags for unfinished work. The concept
   builds its DOM with strings; we build the same DOM with React.
6. **Packets follow real Kubernetes, per command** (decided 2026-12-01). Each hop is a real API call:
   reads go kubectl, apiserver, etcd, and back to kubectl, and the named object pulses when the reply
   lands; only `exec` and `logs` reach a kubelet; writes run the controller loop through the apiserver;
   local commands send nothing. The concept's single route (with a kubelet hop on every describe) and
   our #135 route (from the object) both bend this. The full table is in the gap audit §8.
7. **The control plane gets a kubelet**, as in a kubeadm cluster, where it runs the control plane's
   static pods. It heartbeats like every node and serves `logs updates`. Cordoned nodes keep a fainter
   heartbeat (`Ready,SchedulingDisabled` means the kubelet still reports), and `rollout restart` brings
   the new pod up before the old one stops, as a rolling update does. The concept's output lines stay.
8. **Small product calls** (gap audit §8): Resume stays in the top bar; the view switch there has a symbol
   (added 2026-12-03); the boot is skipped on repeat visits within a session; shipped commands the concept
   lacks keep working.
9. **Scene motion** (decided 2026-12-03, #150): the home view pulls back in a narrow or portrait window, so
   every node shows; the scheduler doesn't spin, so the scene can stop drawing when nothing moves; and the
   kubelets heartbeat in turn instead of at random.
10. **Pending pods stand on open ground** (decided 2026-12-14, #280), behind the control plane, or beside it
    on an upright phone. The concept floats them by the scheduler, over the back right platform. With the
    replicas a full node has no room for there can be 8, which hid that node's pods and ran off a phone's
    right edge.
11. **A Pause motion button** (decided 2026-12-15, #264), in the scene's bottom right corner once Skip boot is
    gone, drawn like it. The heartbeats start by themselves and never end, so WCAG 2.2.2 asks for a way to
    stop them on the page, and the concept has none.

## Alternatives considered

- **Keep the concept as a reference, tune by eye:** this is what we did, and it drifted. A reference with
  no checklist can't be checked.
- **Match the look, keep our own commands and output:** the commands are half of the concept's feel
  (`chaos: safehaven is in CrashLoopBackOff`, `Step inside`); keeping two vocabularies would leave the
  drift in place.

## Consequences

- Stage 4 grows: tokens, terminal and proportions, panel content, chips/legend/crumbs, scene motion, and
  the phone stack land first, then the boot and the pod interior. `delete`, `scale`, `rollout`, and
  `chaos` follow in the concept's form (planned PRs and issues in the gap audit).
- Every UI PR is checked against the concept side by side at 1280x800 and 1024x700 before it's marked
  ready, and lists any deliberate difference (an AA fix, an exception above).
- Shipped extra commands keep working, but `help` prints the concept's five lines. Shipped chrome the
  concept lacks goes: the Home button, the stage header row, the top bar's Open to work pill, Copy link,
  and the panel footer.
- Some earlier calls are reversed: the Stage 2 palette, the #135 packet route (it left the object), and
  the phone plain-first default.
